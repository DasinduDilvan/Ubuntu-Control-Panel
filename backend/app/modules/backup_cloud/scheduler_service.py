"""Read-only detection of the optional user-level backup timer.

Automatic timer creation will be implemented after the manual backup API is tested.
"""
import shutil
import subprocess


TIMER_UNIT = "ubuntu-control-panel-backup.timer"
SERVICE_UNIT = "ubuntu-control-panel-backup.service"


def _is_active(unit_name: str) -> str:
    try:
        result = subprocess.run(
            ["systemctl", "--user", "is-active", unit_name],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        value = result.stdout.strip()
        return value or "inactive"
    except (OSError, subprocess.TimeoutExpired):
        return "unknown"


def snapshot() -> dict:
    if not shutil.which("systemctl"):
        return {
            "available": False,
            "service": "unknown",
            "timer": "unknown",
            "message": "systemctl is not available.",
        }

    return {
        "available": True,
        "service": _is_active(SERVICE_UNIT),
        "timer": _is_active(TIMER_UNIT),
        "message": "Timer status only. Automatic schedule creation is not enabled yet.",
    }
