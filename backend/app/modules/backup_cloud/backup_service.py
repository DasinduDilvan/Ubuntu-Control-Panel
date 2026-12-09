import json
import os
import subprocess
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from . import rclone_service, wifi_service


APP_DIR = Path.home() / ".config" / "ubuntu-control-panel" / "backup-cloud"
LOG_DIR = APP_DIR / "logs"
SETTINGS_FILE = APP_DIR / "settings.json"

_processes: dict[str, subprocess.Popen] = {}
_process_lock = threading.Lock()


def _default_settings() -> dict[str, Any]:
    return {
        "folders": [],
        "restrictions": {
            "wifi_restriction_enabled": False,
            "allowed_ssids": [],
            "ac_power_only": False,
        },
    }


def _ensure_directories() -> None:
    APP_DIR.mkdir(parents=True, exist_ok=True)
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    try:
        os.chmod(APP_DIR, 0o700)
        os.chmod(LOG_DIR, 0o700)
    except OSError:
        pass


def load_settings() -> dict[str, Any]:
    _ensure_directories()
    if not SETTINGS_FILE.exists():
        return _default_settings()

    try:
        data = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            return _default_settings()
        defaults = _default_settings()
        defaults.update(data)
        if not isinstance(defaults.get("folders"), list):
            defaults["folders"] = []
        if not isinstance(defaults.get("restrictions"), dict):
            defaults["restrictions"] = _default_settings()["restrictions"]
        return defaults
    except (OSError, json.JSONDecodeError):
        return _default_settings()


def save_settings(data: dict[str, Any]) -> None:
    _ensure_directories()
    temporary_file = SETTINGS_FILE.with_suffix(".tmp")
    temporary_file.write_text(json.dumps(data, indent=2), encoding="utf-8")
    try:
        os.chmod(temporary_file, 0o600)
    except OSError:
        pass
    temporary_file.replace(SETTINGS_FILE)
    try:
        os.chmod(SETTINGS_FILE, 0o600)
    except OSError:
        pass


def get_folders() -> list[dict]:
    return load_settings()["folders"]


def save_folders(folders: list[dict]) -> list[dict]:
    data = load_settings()
    saved: list[dict] = []
    for folder in folders:
        item = dict(folder)
        item["id"] = item.get("id") or str(uuid.uuid4())
        saved.append(item)
    data["folders"] = saved
    save_settings(data)
    return saved


def get_restrictions() -> dict:
    return load_settings()["restrictions"]


def save_restrictions(settings: dict) -> dict:
    data = load_settings()
    data["restrictions"] = settings
    save_settings(data)
    return settings


def _validate_source_folder(source: str) -> Path:
    path = Path(source).expanduser().resolve()
    home = Path.home().resolve()

    if not path.exists():
        raise ValueError(f"Source folder does not exist: {path}")
    if not path.is_dir():
        raise ValueError(f"Source path is not a directory: {path}")
    if path == Path("/") or path == home:
        raise ValueError("Select a specific folder. Backing up / or the entire home directory is not allowed.")
    return path


def _validate_destination(destination: str) -> str:
    value = destination.strip().replace("\\", "/").strip("/")
    if not value:
        return ""
    parts = Path(value).parts
    if any(part in (".", "..") for part in parts):
        raise ValueError("Destination must not contain '.' or '..' path segments.")
    return value


def _restrictions_satisfied() -> tuple[bool, str]:
    settings = get_restrictions()

    if settings.get("wifi_restriction_enabled"):
        connected_ssid = wifi_service.current_ssid()
        allowed_ssids = settings.get("allowed_ssids", [])
        if not connected_ssid or connected_ssid not in allowed_ssids:
            return False, (
                f"Wi-Fi restriction is active. Current network "
                f"'{connected_ssid or 'not connected'}' is not allowed."
            )

    if settings.get("ac_power_only"):
        supply_root = Path("/sys/class/power_supply")
        external_power_detected = False

        if supply_root.exists():
            for supply in supply_root.iterdir():
                try:
                    supply_type = (supply / "type").read_text().strip()
                    online = (supply / "online").read_text().strip()
                    if supply_type in {"Mains", "USB", "USB_C"} and online == "1":
                        external_power_detected = True
                        break
                except OSError:
                    continue

        if not external_power_detected:
            return False, "External power is not detected. The AC-power restriction prevented this backup."

    return True, "All backup restrictions are satisfied."


def start_backup(folder_id: str) -> dict:
    folder = next((item for item in get_folders() if item.get("id") == folder_id), None)
    if folder is None:
        raise ValueError("Backup folder configuration was not found.")
    if not folder.get("enabled", True):
        raise ValueError("This backup folder is disabled.")

    binary = rclone_service.executable()
    if not binary:
        raise ValueError("rclone is not installed. Install it with: sudo apt install rclone")

    allowed, reason = _restrictions_satisfied()
    if not allowed:
        raise ValueError(reason)

    source = _validate_source_folder(folder["source"])
    remote_name = folder["remote"].strip()
    configured_remotes = {item["name"] for item in rclone_service.list_remotes()}
    if remote_name not in configured_remotes:
        raise ValueError(f"rclone remote '{remote_name}' is not configured.")

    destination = _validate_destination(folder["destination"])
    remote_target = f"{remote_name}:{destination}" if destination else f"{remote_name}:"

    command = [
        binary,
        "copy",
        str(source),
        remote_target,
        "--create-empty-src-dirs",
        "--stats",
        "2s",
        "--stats-one-line",
        "--log-level",
        "INFO",
    ]

    for pattern in folder.get("exclude_patterns", []):
        clean_pattern = str(pattern).strip()
        if clean_pattern:
            command.extend(["--exclude", clean_pattern])

    job_id = str(uuid.uuid4())
    log_file = LOG_DIR / f"{job_id}.log"

    try:
        with log_file.open("a", encoding="utf-8") as output:
            process = subprocess.Popen(
                command,
                stdout=output,
                stderr=subprocess.STDOUT,
                text=True,
                start_new_session=True,
            )
    except OSError as exc:
        raise ValueError(f"Could not start rclone: {exc}") from exc

    with _process_lock:
        _processes[job_id] = process

    return {
        "job_id": job_id,
        "status": "running",
        "started_at": datetime.now(timezone.utc).isoformat(),
        "source": str(source),
        "destination": remote_target,
    }


def get_job_status(job_id: str) -> dict:
    with _process_lock:
        process = _processes.get(job_id)

    if process is None:
        return {
            "job_id": job_id,
            "status": "unknown",
            "message": "This job is not tracked. It may belong to an earlier backend session.",
        }

    return_code = process.poll()
    if return_code is None:
        status = "running"
    else:
        status = "success" if return_code == 0 else "failed"

    return {"job_id": job_id, "status": status, "return_code": return_code}


def get_recent_logs(limit: int = 20) -> list[dict]:
    _ensure_directories()
    log_files = sorted(LOG_DIR.glob("*.log"), key=lambda item: item.stat().st_mtime, reverse=True)
    results = []

    for log_file in log_files[:limit]:
        try:
            stat = log_file.stat()
            # Read only the end of each log file to avoid loading large logs into memory.
            with log_file.open("rb") as stream:
                stream.seek(max(0, stat.st_size - 32_768))
                content = stream.read().decode("utf-8", errors="replace")
            results.append({
                "job_id": log_file.stem,
                "updated_at": datetime.fromtimestamp(stat.st_mtime, timezone.utc).isoformat(),
                "tail": content.splitlines()[-80:],
            })
        except OSError:
            continue

    return results
