
import configparser
import logging
import re
import os
from tempfile import NamedTemporaryFile
import uuid
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

HOME = Path.home()

USER_AUTOSTART_DIR = HOME / ".config" / "autostart"
SYSTEM_AUTOSTART_DIRS = [
    Path("/etc/xdg/autostart"),
]

MAX_NAME_LENGTH = 100
MAX_COMMAND_LENGTH = 500


def _read_desktop_file(path: Path) -> configparser.ConfigParser | None:
    parser = configparser.ConfigParser(
        interpolation=None,
        strict=False,
    )

    try:
        # Recover entries saved by older versions with lower-case keys.
        parser.optionxform = str
        parser.read(path, encoding="utf-8")
        keys = ("Type", "Name", "Comment", "Exec", "Terminal", "Hidden", "X-GNOME-Autostart-enabled")
        if parser.has_section("Desktop Entry"):
            entry = parser["Desktop Entry"]
            for key in keys:
                if key.lower() in entry and key not in entry:
                    entry[key] = entry.pop(key.lower())

        if not parser.has_section("Desktop Entry"):
            return None

        return parser

    except (OSError, configparser.Error) as exc:
        logger.warning("Unable to read %s: %s", path, exc)
        return None


def _get_entry_data(
    path: Path,
    source: str,
) -> dict[str, Any] | None:
    parser = _read_desktop_file(path)

    if parser is None:
        return None

    entry = parser["Desktop Entry"]

    if entry.get("Type", "Application") != "Application":
        return None

    name = entry.get("Name", "").strip()
    command = entry.get("Exec", "").strip()

    if not name or not command:
        return None

    hidden = entry.get("Hidden", "").lower() in {"true", "yes", "1"}

    legacy_enabled = entry.get(
        "X-GNOME-Autostart-enabled",
        "true",
    ).strip().lower() != "false"

    return {
        "id": path.name,
        "name": name,
        "comment": entry.get("Comment") or None,
        "command": command,
        "enabled": not hidden and legacy_enabled,
        "hidden": hidden,
        "source": source,
    }


def _collect_desktop_files(
    directories: list[Path],
) -> dict[str, Path]:
    result: dict[str, Path] = {}

    for directory in directories:
        if not directory.is_dir():
            continue

        try:
            for path in sorted(directory.glob("*.desktop")):
                if path.is_file():
                    result.setdefault(path.name, path)

        except OSError as exc:
            logger.warning(
                "Unable to read startup directory %s: %s",
                directory,
                exc,
            )

    return result


def get_startup_applications() -> dict[str, Any]:
    """
    Return user and system XDG Autostart entries.

    User entries override system entries with the same filename.
    Hidden user entries are retained so disabled applications
    remain visible in the management interface.
    """
    USER_AUTOSTART_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    system_files = _collect_desktop_files(
        SYSTEM_AUTOSTART_DIRS
    )

    user_files = _collect_desktop_files(
        [USER_AUTOSTART_DIR]
    )

    all_ids = sorted(
        set(system_files) | set(user_files),
        key=str.casefold,
    )

    applications = []

    for entry_id in all_ids:
        if entry_id in user_files:
            data = _get_entry_data(
                user_files[entry_id],
                "user",
            )

            if not data and entry_id in system_files:
                override = _read_desktop_file(user_files[entry_id])
                if override and override["Desktop Entry"].get("Hidden", "").lower() == "true":
                    data = _get_entry_data(system_files[entry_id], "user")
                    if data:
                        data.update(hidden=True, enabled=False)
            if data:
                applications.append(data)

        elif entry_id in system_files:
            data = _get_entry_data(
                system_files[entry_id],
                "system",
            )

            if data:
                applications.append(data)

    applications.sort(
        key=lambda item: item["name"].casefold()
    )

    return {
        "total": len(applications),
        "applications": applications,
    }


def _validate_entry_id(entry_id: str) -> str:
    if (
        not entry_id.endswith(".desktop")
        or not re.fullmatch(
            r"[A-Za-z0-9_.-]+\.desktop",
            entry_id,
        )
    ):
        raise ValueError("Invalid startup entry ID.")

    return entry_id


def _get_user_entry_path(entry_id: str) -> Path:
    entry_id = _validate_entry_id(entry_id)

    return USER_AUTOSTART_DIR / entry_id


def _write_desktop_entry(
    path: Path,
    values: dict[str, str],
) -> None:
    USER_AUTOSTART_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    parser = configparser.ConfigParser(
        interpolation=None,
    )

    parser.optionxform = str
    parser["Desktop Entry"] = values
    _save_entry(path, parser)


def _save_entry(path, parser):
    USER_AUTOSTART_DIR.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=USER_AUTOSTART_DIR, delete=False) as file:
        parser.write(file, space_around_delimiters=False)
    os.replace(file.name, path)


def update_startup_application(
    entry_id: str,
    enabled: bool,
) -> dict[str, Any]:
    """
    Enable or disable a startup entry.

    For system entries, create a user-level override rather
    than modifying the original system desktop file.
    """
    entry_id = _validate_entry_id(entry_id)

    result = get_startup_applications()

    app = next(
        (
            item
            for item in result["applications"]
            if item["id"] == entry_id
        ),
        None,
    )

    if not app:
        raise ValueError("Startup application was not found.")

    user_path = _get_user_entry_path(entry_id)

    parser = _read_desktop_file(user_path) if user_path.is_file() else None
    if not parser or not parser["Desktop Entry"].get("Exec"):
        system = _collect_desktop_files(SYSTEM_AUTOSTART_DIRS).get(entry_id)
        parser = _read_desktop_file(system) if system else None
    if not parser:
        raise ValueError("Cannot read startup entry.")
    entry = parser["Desktop Entry"]
    entry["Hidden"] = "false" if enabled else "true"
    entry["X-GNOME-Autostart-enabled"] = "true" if enabled else "false"
    _save_entry(user_path, parser)

    return {
        "success": True,
        "application_id": entry_id,
        "message": (
            "Startup application enabled."
            if enabled
            else "Startup application disabled."
        ),
    }


def add_startup_application(
    name: str,
    command: str,
    comment: str | None = None,
    enabled: bool = True,
) -> dict[str, Any]:
    """
    Add a user-level XDG Autostart entry.

    The command is stored as desktop-entry data. It is not
    executed by this service.
    """
    name = name.strip()
    command = command.strip()

    if not name or len(name) > MAX_NAME_LENGTH:
        raise ValueError("Invalid startup application name.")

    if not command or len(command) > MAX_COMMAND_LENGTH:
        raise ValueError("Invalid startup command.")

    if "\n" in name or "\r" in name:
        raise ValueError("Application name cannot contain newlines.")

    if "\n" in command or "\r" in command:
        raise ValueError("Command cannot contain newlines.")

    if comment and (
        len(comment) > 250
        or "\n" in comment
        or "\r" in comment
    ):
        raise ValueError("Invalid startup application comment.")

    USER_AUTOSTART_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    slug = re.sub(
        r"[^a-zA-Z0-9_-]+",
        "-",
        name.lower(),
    ).strip("-")

    entry_id = f"{slug or 'application'}-{uuid.uuid4().hex[:8]}.desktop"

    path = _get_user_entry_path(entry_id)

    values = {
        "Type": "Application",
        "Name": name,
        "Exec": command,
        "Terminal": "false",
        "Hidden": "false" if enabled else "true",
        "X-GNOME-Autostart-enabled": (
            "true" if enabled else "false"
        ),
    }

    if comment:
        values["Comment"] = comment.strip()

    _write_desktop_entry(path, values)

    logger.info("Created startup entry: %s", entry_id)

    return {
        "success": True,
        "application_id": entry_id,
        "message": f"{name} added to startup applications.",
    }


def remove_startup_application(
    entry_id: str,
) -> dict[str, Any]:
    """
    Remove a user-owned startup entry.

    System entries cannot be deleted.
    """
    entry_id = _validate_entry_id(entry_id)

    user_path = _get_user_entry_path(entry_id)

    if not user_path.is_file():
        raise ValueError(
            "Only user-owned startup entries can be removed."
        )

    user_path.unlink()

    logger.info("Removed startup entry: %s", entry_id)

    return {
        "success": True,
        "application_id": entry_id,
        "message": "Startup application removed.",
    }
