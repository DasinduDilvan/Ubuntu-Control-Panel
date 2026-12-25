import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch, Mock

from fastapi import HTTPException
from pydantic import ValidationError

from app.main import app
from app.modules import desktop
from app.modules.backup_cloud import scheduler_service as timer, scheduled
from app.modules.updates import history_service, router


class TestPanel(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for module, key, name in [(desktop, "CONFIG", "settings.json"),
                                  (timer, "UNITS", "units"),
                                  (history_service, "DATABASE", "history.db")]:
            self.enterContext(patch.object(module, key, self.root / name))

    def test_routes(self):
        paths = app.openapi()["paths"]
        for path in ("logs", "devices", "notifications", "settings", "backup-cloud/scheduler", "updates/history"):
            self.assertIn("get", paths["/api/" + path])

    def test_preferences(self):
        prefs = desktop.settings()
        prefs.log_limit = 50
        desktop.save_settings(prefs)
        self.assertEqual(desktop.settings().log_limit, 50)
        with self.assertRaises(ValidationError):
            desktop.Preferences(disk_warning=101)

    def test_journal(self):
        entry = json.dumps(dict(MESSAGE="Text", PRIORITY="3", __REALTIME_TIMESTAMP="53000"))
        with patch.object(desktop, "read_command", return_value=("bad line\n"+entry, "")) as cmd:
            self.assertEqual(desktop.logs("err")["rows"][0]["time"], 53)
            self.assertEqual(cmd.call_args.args[-2:], ("-p", "err"))

    def test_devices_partial(self):
        with patch.object(desktop, "read_command", side_effect=[("", ""), ("", "Missing"), ("", ""), ("sda 10G Disk", "")]):
            data = desktop.devices()
            self.assertEqual(data["rows"][0]["detail"], "sda")
            self.assertEqual(data["warning"], "Missing")

    def test_alerts(self):
        with patch.object(desktop.psutil, "disk_usage", return_value=Mock(percent=91)), \
             patch.object(desktop, "read_command", return_value=("foo.service failed","")):
            ids = [item["id"] for item in desktop.notifications()["rows"]]
            self.assertIn("disk", ids)
            self.assertIn("unit:foo.service", ids)

    def test_timer(self):
        with patch.object(timer, "control", return_value="active") as ctl, \
             patch.object(timer.rclone_service, "executable", return_value="rclone"), \
             patch.object(timer.backup_service, "get_folders", return_value=[{"enabled": True}]):
            self.assertEqual(timer.configure(timer.Schedule(interval="daily"))["interval"], "daily")
            self.assertIn("OnCalendar=daily", (timer.UNITS / timer.TIMER_UNIT).read_text())
            if Path("/usr/bin/systemd-analyze").exists():
                subprocess.run(["systemd-analyze", "verify", *timer.UNITS.iterdir()], check=True)
            timer.configure(timer.Schedule(interval="off"))
            ctl.assert_any_call("disable", "--now", timer.TIMER_UNIT)

    def test_unmanaged_unit(self):
        timer.UNITS.mkdir()
        path = timer.UNITS / timer.SERVICE_UNIT
        path.write_text("custom")
        with self.assertRaises(HTTPException):
            timer.configure(timer.Schedule(interval="daily"))
        self.assertEqual(path.read_text(), "custom")

    def test_scheduled_restrictions(self):
        with patch.object(scheduled, "backup_service") as service:
            service.get_folders.return_value = [{"enabled": False}, {"id": "ok"}]
            service.start_backup.side_effect = ValueError("Wi-Fi restriction")
            self.assertEqual(scheduled.run(), 1)
            service.start_backup.assert_called_once_with("ok")

    def test_apt_cancelled(self):
        with patch.object(router.subprocess, "run", return_value=Mock(returncode=1, stderr="cancelled")):
            with self.assertRaises(HTTPException):
                router.check_updates(router.UpdateCheckRequest(refresh_metadata=True))

    def test_history(self):
        history_service.record(Mock(source="apt", packages=["abc"]), Mock(success=True, message="done"))
        self.assertEqual(history_service.recent()[0].packages, ["abc"])

    def test_service_inventory(self):
        from app.modules.services import service_manager as manager
        with patch.object(manager, "_run_systemctl", side_effect=[
            "a.service enabled\nb.service disabled", "a.service loaded active running Example"
        ]) as cmd:
            data = manager.get_services()
            self.assertEqual((data.running, data.stopped, cmd.call_count), (1, 1, 2))

    def test_service_protection(self):
        from app.modules.services import service_manager as manager
        with patch.object(manager, "_run_systemctl") as cmd:
            with self.assertRaises(PermissionError):
                manager.perform_service_action("ssh.service", "stop")
            with self.assertRaises(ValueError):
                manager.perform_service_action("example.service", "invalid")
            cmd.assert_not_called()

    def test_dpkg_inventory(self):
        from app.modules.applications import installed_service as installed
        path = "/usr/share/applications/test.desktop"
        with patch.object(installed, "_run_command", side_effect=[
            Mock(stdout=f"test: {path}", returncode=1), Mock(stdout="test\t1.2")
        ]):
            self.assertEqual(installed._apt_index()[path], ("test", "1.2"))

    def test_startup_round_trip(self):
        from app.modules.applications import startup_service as startup
        from app.modules.startup_boot import startup_boot_service as boot
        user = self.root / "autostart"
        system = self.root / "system"
        system.mkdir()
        default = system / "example.desktop"
        original = "[Desktop Entry]\nType=Application\nName=Test\nExec=/usr/bin/true\nOnlyShowIn=GNOME;\n"
        default.write_text(original)
        with patch.object(startup, "USER_AUTOSTART_DIR", user), patch.object(startup, "SYSTEM_AUTOSTART_DIRS", [system]):
            startup.update_startup_application(default.name, False)
            self.assertEqual(boot.get_startup_applications().disabled, 1)
            startup.update_startup_application(default.name, True)
            self.assertEqual(boot.get_startup_applications().enabled, 1)
            self.assertIn("OnlyShowIn=GNOME;", (user / default.name).read_text())
            startup.remove_startup_application(default.name)
            self.assertEqual(default.read_text(), original)
            self.assertFalse(boot.get_startup_applications().applications[0].user_managed)
            with self.assertRaises(ValueError):
                startup.remove_startup_application("../example.desktop")

    def test_volume_revalidation(self):
        with patch.object(desktop, "removable_volumes", return_value=([], "")), \
             patch.object(desktop.subprocess, "run") as run:
            with self.assertRaises(HTTPException):
                desktop.manage_volume("sda1", "unmount")
            run.assert_not_called()

    def test_volume_management(self):
        data = {"blockdevices": [
            dict(name="sda", type="disk", rm=True, tran="usb", children=[
                dict(name="sda1", fstype="ext4", mountpoints=["/"], size="100G")]),
            dict(name="sdb", type="disk", rm=True, tran="usb", children=[
                dict(name="sdb1", fstype="ext4", mountpoints=[None], size="64G")])]}
        with patch.object(desktop, "read_command", return_value=(json.dumps(data), "")), \
             patch.object(desktop.subprocess, "run", return_value=Mock(returncode=0, stdout="ok")) as run:
            self.assertEqual(len(desktop.removable_volumes()[0]), 1)
            desktop.manage_volume("sdb1", "mount")
            self.assertEqual(run.call_args.args[0], ["udisksctl", "mount", "-b", "/dev/sdb1"])

    def test_security_page_does_not_prompt(self):
        from app.modules.security import firewall_service as firewall
        with patch.object(firewall, "_cached_firewall_info", None), \
             patch.object(firewall, "_run_ufw_admin") as run:
            firewall.get_firewall_info(authorize=False)
            run.assert_not_called()

    def test_service_state_change(self):
        from app.modules.services import service_manager as manager
        with patch.object(manager, "_run_systemctl", side_effect=[
            "LoadState=loaded\nId=example.service\nDescription=Example", ""
        ]) as cmd:
            self.assertTrue(manager.perform_service_action("example.service", "enable").success)
            cmd.assert_called_with("enable", "example.service", timeout=30)

    def test_stale_rule_is_not_deleted(self):
        from app.modules.security import firewall_service as firewall
        expected = firewall.FirewallRule(number=1, to="443/tcp", action="ALLOW IN", from_address="Anywhere")
        new = firewall._parse_firewall_info("Status: active\n[ 1] 80/tcp ALLOW IN Anywhere")
        with patch.object(firewall, "get_firewall_info", return_value=new), \
             patch.object(firewall, "_run_ufw_admin") as run:
            with self.assertRaises(firewall.FirewallError):
                firewall.delete_firewall_rule(1, expected)
            run.assert_not_called()

    def test_replacement_failure_preserves_firewall_rule(self):
        from app.modules.security import firewall_service as firewall
        info = firewall._parse_firewall_info("Status: active\n[ 1] 80/tcp ALLOW IN Anywhere")
        with patch.object(firewall, "get_firewall_info", return_value=info), \
             patch.object(firewall, "_run_ufw_admin", side_effect=firewall.FirewallError("cancelled")) as run:
            with self.assertRaises(firewall.FirewallError):
                firewall.edit_firewall_rule(1, firewall.FirewallRuleCreate(port=443), info.rules[0])
            self.assertEqual(run.call_count, 1)
            self.assertEqual(run.call_args.args[0][0], "insert")
