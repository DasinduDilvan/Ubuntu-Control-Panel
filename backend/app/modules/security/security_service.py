
import re
import shutil
import subprocess
from pathlib import Path
from datetime import datetime, timezone

from app.modules.security.schemas import (
    SecurityCheck,
    SecuritySnapshot,
    ProtectionServiceInfo,
    AutomaticUpdatesInfo,
)

from app.modules.security.firewall_service import get_firewall_info


COMMAND_TIMEOUT = 10


def _run_command(command: list[str]) -> subprocess.CompletedProcess | None:
    """Execute a system information command safely."""

    try:
        return subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=COMMAND_TIMEOUT,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None


def _service_state(service_name: str) -> dict:
    """Get the installed and running state of a systemd service."""

    systemctl = shutil.which("systemctl")

    if not systemctl:
        return {
            "installed": False,
            "active": False,
            "enabled": False,
            "status": "unknown",
        }

    result = _run_command([
        systemctl,
        "show",
        service_name,
        "--property=LoadState",
        "--property=ActiveState",
        "--property=UnitFileState",
        "--no-pager",
    ])

    if result is None or result.returncode != 0:
        return {
            "installed": False,
            "active": False,
            "enabled": False,
            "status": "unknown",
        }

    properties = {}

    for line in result.stdout.splitlines():
        if "=" in line:
            key, value = line.split("=", 1)
            properties[key.strip()] = value.strip()

    load_state = properties.get("LoadState", "unknown")
    active_state = properties.get("ActiveState", "unknown")
    unit_state = properties.get("UnitFileState", "unknown")

    installed = load_state != "not-found"

    return {
        "installed": installed,
        "active": active_state == "active",
        "enabled": unit_state in {
            "enabled",
            "enabled-runtime",
            "static",
            "indirect",
            "generated",
        },
        "status": active_state if installed else "not_installed",
    }


def _get_apparmor_info() -> dict:
    """Check whether AppArmor is enabled and enforcing."""

    enabled_file = Path("/sys/module/apparmor/parameters/enabled")

    if not enabled_file.exists():
        return {
            "installed": False,
            "active": False,
            "description": "AppArmor kernel support was not detected.",
            "recommendation": "Check whether AppArmor is installed and enabled.",
        }

    try:
        enabled_value = enabled_file.read_text().strip().upper()
    except OSError:
        enabled_value = ""

    if enabled_value != "Y":
        return {
            "installed": True,
            "active": False,
            "description": "AppArmor kernel support is not enabled.",
            "recommendation": "Enable AppArmor to improve application security.",
        }

    aa_status = shutil.which("aa-status")

    if aa_status:
        result = _run_command([aa_status])

        if result and result.returncode == 0:
            output = result.stdout.lower()

            complain_match = re.search(
                r"(\d+)\s+profiles? in complain mode",
                output,
            )

            complain_count = (
                int(complain_match.group(1))
                if complain_match
                else 0
            )

            return {
                "installed": True,
                "active": True,
                "description": (
                    "AppArmor is enabled. "
                    f"{complain_count} profile(s) are in complain mode."
                ),
                "recommendation": (
                    "Review complain-mode profiles and enforce them "
                    "where appropriate."
                    if complain_count
                    else None
                ),
            }

    return {
        "installed": True,
        "active": True,
        "description": "AppArmor kernel support is enabled.",
        "recommendation": (
            "Verify profile enforcement using aa-status."
        ),
    }


def _get_automatic_updates() -> AutomaticUpdatesInfo:
    """Check unattended-upgrades configuration and service state."""

    package_installed = shutil.which("unattended-upgrade") is not None

    config_path = Path("/etc/apt/apt.conf.d/20auto-upgrades")

    update_lists_enabled = False
    unattended_enabled = False

    if config_path.exists():
        try:
            config = config_path.read_text()

            update_match = re.search(
                r'APT::Periodic::Update-Package-Lists\s+"?(\d+)"?',
                config,
            )

            unattended_match = re.search(
                r'APT::Periodic::Unattended-Upgrade\s+"?(\d+)"?',
                config,
            )

            update_lists_enabled = bool(
                update_match and int(update_match.group(1)) > 0
            )

            unattended_enabled = bool(
                unattended_match and int(unattended_match.group(1)) > 0
            )

        except OSError:
            pass

    timer = _service_state("apt-daily-upgrade.timer")

    configured = update_lists_enabled and unattended_enabled

    active = configured and (
        timer["active"] or timer["enabled"]
    )

    recommendation = None

    if not package_installed:
        recommendation = (
            "Install unattended-upgrades to enable automatic "
            "security updates."
        )
    elif not configured:
        recommendation = (
            "Enable automatic package-list updates and unattended "
            "security upgrades in APT configuration."
        )
    elif not active:
        recommendation = (
            "Check the apt-daily-upgrade.timer systemd timer."
        )

    return AutomaticUpdatesInfo(
        timer_active=timer["active"],
        installed=package_installed,
        active=active,
        enabled=configured,
        description=(
            "Automatic security updates are configured and scheduled."
            if active
            else "Automatic security updates are not fully configured."
        ),
        recommendation=recommendation,
    )


def get_security_snapshot() -> SecuritySnapshot:
    """Collect the complete system security snapshot."""

    checks: list[SecurityCheck] = []
    protection_services: list[ProtectionServiceInfo] = []

    # ---------------------------------------------------------
    # 1. UFW FIREWALL
    # ---------------------------------------------------------

    firewall = get_firewall_info(authorize=False)

    if not firewall.installed:
        firewall_status = "warning"
        firewall_description = "UFW is not installed."
        firewall_recommendation = "Install UFW to manage your firewall."

    elif firewall.status == "active" and firewall.enabled:
        firewall_status = "active"
        firewall_description = "UFW firewall is enabled and protecting the system."
        firewall_recommendation = None

    elif firewall.status == "inactive":
        firewall_status = "warning"
        firewall_description = "Firewall is disabled."
        firewall_recommendation = "Review firewall rules before enabling UFW."

    else:
        firewall_status = "unknown"
        firewall_description = (
            firewall.message or "Unable to determine firewall status."
        )
        firewall_recommendation = (
            "Check UFW permissions and PolicyKit authentication."
        )

    checks.append(
        SecurityCheck(
            id="firewall",
            name="UFW Firewall",
            status=firewall_status,
            description=firewall_description,
            recommendation=firewall_recommendation,
        )
    )

    # ---------------------------------------------------------
    # 2. APPARMOR
    # ---------------------------------------------------------

    apparmor = _get_apparmor_info()

    checks.append(
        SecurityCheck(
            id="apparmor",
            name="AppArmor",
            status="active" if apparmor["active"] else "warning",
            description=apparmor["description"],
            recommendation=apparmor["recommendation"],
        )
    )

    protection_services.append(
        ProtectionServiceInfo(
            id="apparmor",
            name="AppArmor",
            installed=apparmor["installed"],
            status="active" if apparmor["active"] else "inactive",
            enabled=apparmor["active"],
            description=apparmor["description"],
            recommendation=apparmor["recommendation"],
        )
    )

    # ---------------------------------------------------------
    # 3. SSH
    # ---------------------------------------------------------

    ssh = _service_state("ssh.service")

    ssh_running = ssh["active"]

    if not ssh["installed"]:
        ssh_status = "active"
        ssh_description = "SSH server is not installed."
        ssh_recommendation = None

    elif ssh_running:
        ssh_status = "warning"
        ssh_description = "SSH server is running and allows remote access."
        ssh_recommendation = (
            "Use SSH key authentication and restrict access "
            "to trusted networks."
        )

    else:
        ssh_status = "active"
        ssh_description = "SSH server is not running."
        ssh_recommendation = None

    checks.append(
        SecurityCheck(
            id="ssh",
            name="SSH Service",
            status=ssh_status,
            description=ssh_description,
            recommendation=ssh_recommendation,
        )
    )

    protection_services.append(
        ProtectionServiceInfo(
            id="ssh",
            name="SSH Server",
            installed=ssh["installed"],
            status=ssh["status"],
            enabled=ssh["enabled"],
            description=ssh_description,
            recommendation=ssh_recommendation,
        )
    )

    # ---------------------------------------------------------
    # 4. FAIL2BAN
    # ---------------------------------------------------------

    fail2ban = _service_state("fail2ban.service")

    if not fail2ban["installed"]:
        fail2ban_status = "warning"
        fail2ban_description = "Fail2ban is not installed."
        fail2ban_recommendation = (
            "Consider installing Fail2ban to protect exposed services "
            "against repeated login attempts."
        )

    elif fail2ban["active"]:
        fail2ban_status = "active"
        fail2ban_description = "Fail2ban service is running."
        fail2ban_recommendation = None

    else:
        fail2ban_status = "warning"
        fail2ban_description = "Fail2ban is installed but not running."
        fail2ban_recommendation = "Review and enable the Fail2ban service."

    checks.append(
        SecurityCheck(
            id="fail2ban",
            name="Fail2ban",
            status=fail2ban_status,
            description=fail2ban_description,
            recommendation=fail2ban_recommendation,
        )
    )

    protection_services.append(
        ProtectionServiceInfo(
            id="fail2ban",
            name="Fail2ban",
            installed=fail2ban["installed"],
            status=fail2ban["status"],
            enabled=fail2ban["enabled"],
            description=fail2ban_description,
            recommendation=fail2ban_recommendation,
        )
    )

    # ---------------------------------------------------------
    # 5. AUTOMATIC UPDATES
    # ---------------------------------------------------------

    automatic_updates = _get_automatic_updates()

    if automatic_updates.active:
        updates_status = "active"
    elif automatic_updates.installed:
        updates_status = "warning"
    else:
        updates_status = "warning"

    checks.append(
        SecurityCheck(
            id="automatic_updates",
            name="Automatic Security Updates",
            status=updates_status,
            description=automatic_updates.description,
            recommendation=automatic_updates.recommendation,
        )
    )

    # ---------------------------------------------------------
    # 6. SECURITY SCORE
    # ---------------------------------------------------------

    total_checks = len(checks)

    active_checks = sum(
        1 for check in checks
        if check.status == "active"
    )

    security_score = round(
        (active_checks / total_checks) * 100
    ) if total_checks else 0

    warning_count = sum(
        1 for check in checks
        if check.status == "warning"
    )

    unknown_count = sum(
        1 for check in checks
        if check.status == "unknown"
    )

    if unknown_count == total_checks:
        security_level = "unknown"
    elif security_score >= 80 and warning_count == 0:
        security_level = "good"
    elif security_score >= 50:
        security_level = "moderate"
    else:
        security_level = "low"

    return SecuritySnapshot(
        checked_at=datetime.now(timezone.utc),
        security_score=security_score,
        security_level=security_level,
        checks=checks,
        firewall=firewall,
        protection_services=protection_services,
        automatic_updates=automatic_updates,
    )
