"""Manage the panel's own user-level systemd units."""
import subprocess
import sys
from pathlib import Path
from threading import Lock
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel

from . import backup_service, rclone_service

TIMER_UNIT = "ubuntu-control-panel-backup.timer"
SERVICE_UNIT = "ubuntu-control-panel-backup.service"
UNITS = Path.home() / ".config/systemd/user"
MARKER = "# Managed by Ubuntu Control Panel\n"
_lock = Lock()


class Schedule(BaseModel):
    interval: Literal["off", "hourly", "daily", "weekly"]


def control(*args):
    try:
        result = subprocess.run(["systemctl", "--user", *args], capture_output=True, text=True, timeout=12)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise HTTPException(503, "User systemd unavailable or timed out.") from exc
    if result.returncode:
        raise HTTPException(503, result.stderr.strip()[:400] or "Cannot access user systemd.")
    return result.stdout.strip()


def snapshot():
    timer = UNITS / TIMER_UNIT
    try:
        state = control("show", TIMER_UNIT, "-p", "ActiveState", "--value")
        service = control("show", SERVICE_UNIT, "-p", "ActiveState", "--value")
        content = timer.read_text() if timer.exists() else ""
        interval = next((s for s in ("hourly", "daily", "weekly") if f"OnCalendar={s}\n" in content), "off")
        active = interval if state == "active" else "off"
        return dict(available=True, timer=state, service=service, interval=active,
                    message=f"Backup schedule: {active}. Timer: {state}. Service: {service}.")
    except (HTTPException, OSError) as exc:
        return dict(available=False, timer="unknown", service="unknown", interval="off",
                    message=str(exc))


def quote(path):
    return '"' + str(path).replace('\\', '\\\\').replace('"', '\\"').replace('%', '%%') + '"'


def configure(schedule: Schedule):
    with _lock:
        timer, service = UNITS / TIMER_UNIT, UNITS / SERVICE_UNIT
        try:
            for path in (timer, service):
                if path.is_symlink() or (path.exists() and not path.read_text().startswith(MARKER)):
                    raise HTTPException(409, f"Existing unmanaged unit: {path.name}")
            if schedule.interval == "off":
                if timer.exists():
                    control("disable", "--now", TIMER_UNIT)
                return snapshot()
            if not rclone_service.executable() or not any(f.get("enabled", True) for f in backup_service.get_folders()):
                raise HTTPException(400, "Install rclone and save an enabled folder in Backup & Cloud first.")
            control("show", "-p", "Version", "--value")
            UNITS.mkdir(parents=True, exist_ok=True)
            root = Path(__file__).resolve().parents[3]
            service.write_text(MARKER + f"""[Unit]
Description=Ubuntu Control Panel backup
[Service]
Type=oneshot
WorkingDirectory={str(root).replace('%', '%%')}
ExecStart=:{quote(sys.executable)} -m app.modules.backup_cloud.scheduled
""")
            timer.write_text(MARKER + f"""[Unit]
Description=Ubuntu Control Panel scheduled backup
[Timer]
OnCalendar={schedule.interval}
Persistent=true
[Install]
WantedBy=timers.target
""")
            control("daemon-reload")
            control("enable", TIMER_UNIT)
            control("restart", TIMER_UNIT)
            return snapshot()
        except OSError as exc:
            raise HTTPException(500, "Unable to manage user systemd files.") from exc


def run_now():
    service = UNITS / SERVICE_UNIT
    if service.is_symlink() or not service.is_file() or not service.read_text().startswith(MARKER):
        raise HTTPException(409, "Save an active schedule before running it.")
    control("start", "--no-block", SERVICE_UNIT)
