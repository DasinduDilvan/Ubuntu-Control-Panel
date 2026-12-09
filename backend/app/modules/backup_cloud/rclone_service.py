import configparser
import shutil
import subprocess
from pathlib import Path
from typing import Any


def executable() -> str | None:
    return shutil.which("rclone")


def run(args: list[str], timeout: int = 20) -> dict[str, Any]:
    binary = executable()
    if not binary:
        return {"ok": False, "error": "rclone is not installed."}

    try:
        result = subprocess.run(
            [binary, *args],
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        return {
            "ok": result.returncode == 0,
            "returncode": result.returncode,
            "stdout": result.stdout.strip(),
            "stderr": result.stderr.strip(),
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"rclone command timed out after {timeout} seconds."}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}


def config_file() -> Path | None:
    result = run(["config", "file"], timeout=5)
    if not result["ok"] or not result["stdout"]:
        return None
    # rclone prints the config path on the first non-empty line.
    return Path(result["stdout"].splitlines()[0]).expanduser()


def version() -> str | None:
    result = run(["version"], timeout=5)
    if not result["ok"] or not result["stdout"]:
        return None
    return result["stdout"].splitlines()[0]


def list_remotes() -> list[dict[str, str]]:
    result = run(["listremotes"], timeout=10)
    if not result["ok"]:
        return []

    config_path = config_file()
    parser = configparser.ConfigParser()
    if config_path and config_path.is_file():
        try:
            parser.read(config_path)
        except (OSError, configparser.Error):
            pass

    remotes: list[dict[str, str]] = []
    for line in result["stdout"].splitlines():
        name = line.strip().removesuffix(":")
        if name:
            remotes.append({
                "name": name,
                "provider": parser.get(name, "type", fallback="unknown"),
            })
    return remotes


def create_google_drive_remote(name: str) -> dict[str, Any]:
    # This creates the remote definition. OAuth authorization is completed separately.
    return run(["config", "create", name, "drive", "scope", "drive"], timeout=30)


def reconnect_remote(name: str) -> dict[str, Any]:
    # OAuth may require a browser and user interaction; this can take time.
    return run(["config", "reconnect", f"{name}:"], timeout=180)


def delete_remote(name: str) -> dict[str, Any]:
    return run(["config", "delete", name], timeout=15)


def check_remote(name: str) -> dict[str, Any]:
    result = run(["about", f"{name}:"], timeout=30)
    if result["ok"]:
        return {"connected": True, "message": result["stdout"] or "Remote is accessible."}
    return {
        "connected": False,
        "message": result.get("stderr") or result.get("error") or "Remote is not accessible.",
    }
