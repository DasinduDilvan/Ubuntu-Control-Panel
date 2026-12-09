import shutil
import subprocess


def current_ssid() -> str | None:
    nmcli = shutil.which("nmcli")
    if not nmcli:
        return None

    try:
        result = subprocess.run(
            [nmcli, "--terse", "--fields", "ACTIVE,SSID", "device", "wifi"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if result.returncode != 0:
            return None

        for line in result.stdout.splitlines():
            if line.startswith("yes:"):
                # nmcli escapes colons and backslashes in terse output.
                return line[4:].replace(r"\:", ":").replace(r"\\", "\\")
    except (OSError, subprocess.TimeoutExpired):
        return None

    return None


def snapshot() -> dict:
    ssid = current_ssid()
    return {
        "available": shutil.which("nmcli") is not None,
        "connected": ssid is not None,
        "ssid": ssid,
    }
