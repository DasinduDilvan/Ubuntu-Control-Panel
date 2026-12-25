
import configparser
import logging
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

HOME = Path.home()

DESKTOP_DIRECTORIES = [
    HOME / ".local/share/applications",
    HOME / ".local/share/flatpak/exports/share/applications",
    Path("/var/lib/snapd/desktop/applications"),
    Path("/var/lib/flatpak/exports/share/applications"),
    Path("/usr/local/share/applications"),
    Path("/usr/share/applications"),
]

# Only applications discovered from trusted desktop-entry directories
# can be launched or uninstalled through this service.
_application_cache: dict[str, dict[str, Any]] = {}


def _run_command(
    command: list[str],
    timeout: int = 10,
) -> subprocess.CompletedProcess | None:
    try:
        return subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired, OSError) as exc:
        logger.warning("Command failed: %s", exc)
        return None


def _apt_index() -> dict[str, tuple[str, str | None]]:
    owners = _run_command(["dpkg-query", "-S", "/usr/share/applications/*.desktop",
                           "/usr/local/share/applications/*.desktop"])
    if not owners:
        return {}
    versions = _run_command(["dpkg-query", "-W", "-f=${binary:Package}\t${Version}\n"])
    by_name = dict(line.split("\t", 1) for line in versions.stdout.splitlines()
                   if "\t" in line) if versions else {}
    index = {}
    # dpkg-query can return partial matches with a nonzero exit status.
    for line in owners.stdout.splitlines():
        package, _, path = line.partition(": ")
        if path and package in by_name:
            index[path] = (package, by_name[package])
    return index


def _detect_source(
    desktop_file: Path,
    desktop_id: str,
    apt_index: dict,
) -> tuple[str, str | None, str | None]:
    path = str(desktop_file)

    # Snap desktop entries are exported by snapd.
    if "/snapd/desktop/applications/" in path:
        snap_name = desktop_id.split("_", 1)[0]
        return "snap", snap_name, None

    # Flatpak desktop entries are named after the application ID.
    if "/flatpak/exports/share/applications/" in path:
        flatpak_id = desktop_file.stem
        return "flatpak", flatpak_id, None

    # Try to identify applications installed through APT/dpkg.
    package, version = apt_index.get(path, (None, None))

    if package:
        return "apt", package, version

    return "desktop", None, None


def _parse_desktop_file(
    desktop_file: Path, apt_index: dict,
) -> dict[str, Any] | None:
    parser = configparser.ConfigParser(
        interpolation=None,
        strict=False,
    )

    try:
        parser.read(desktop_file, encoding="utf-8")

        if not parser.has_section("Desktop Entry"):
            return None

        entry = parser["Desktop Entry"]

        if entry.get("Type", "Application") != "Application":
            return None

        if entry.getboolean("Hidden", fallback=False):
            return None

        if entry.getboolean("NoDisplay", fallback=False):
            return None

        if not entry.get("Name"):
            return None

        try_exec = entry.get("TryExec")

        if try_exec and shutil.which(try_exec) is None:
            return None

        desktop_id = desktop_file.stem

        source, package, version = _detect_source(
            desktop_file,
            desktop_id, apt_index,
        )

        return {
            "id": desktop_id,
            "name": entry.get("Name"),
            "comment": entry.get("Comment") or None,
            "version": version,
            "icon": entry.get("Icon") or None,
            "category": entry.get("Categories", "").split(";")[0] or None,
            "source": source,
            "executable": entry.get("Exec") or None,
            "desktop_file": str(desktop_file),
            "can_launch": bool(entry.get("Exec")),
            "package": package,
            "is_system": not desktop_file.is_relative_to(HOME),
        }

    except (
        configparser.Error,
        OSError,
        ValueError,
    ) as exc:
        logger.debug(
            "Unable to read desktop file %s: %s",
            desktop_file,
            exc,
        )
        return None


def list_installed_applications() -> list[dict[str, Any]]:
    """
    Discover installed graphical applications from desktop entries.

    User-level entries take precedence over system-level entries
    when the same desktop ID exists in multiple directories.
    """
    applications: dict[str, dict[str, Any]] = {}

    apt_index = _apt_index()
    for directory in DESKTOP_DIRECTORIES:
        if not directory.is_dir():
            continue

        try:
            desktop_files = sorted(directory.glob("*.desktop"))
        except OSError as exc:
            logger.warning(
                "Cannot read application directory %s: %s",
                directory,
                exc,
            )
            continue

        for desktop_file in desktop_files:
            app = _parse_desktop_file(desktop_file, apt_index)

            if not app:
                continue

            # First matching entry wins because user directories
            # are checked before system directories.
            if app["id"] not in applications:
                applications[app["id"]] = app

    global _application_cache
    _application_cache = applications

    return sorted(
        applications.values(),
        key=lambda app: app["name"].casefold(),
    )


def get_installed_applications() -> dict[str, Any]:
    applications = list_installed_applications()

    # Remove internal service-only fields from API results.
    public_applications = [
        {
            key: value
            for key, value in app.items()
            if key not in {"package", "is_system"}
        }
        for app in applications
    ]

    from datetime import datetime, timezone

    return {
        "total": len(public_applications),
        "applications": public_applications,
        "updated_at": datetime.now(timezone.utc),
    }


def launch_application(app_id: str) -> dict[str, Any]:
    """
    Launch an application using its registered desktop entry.

    The ID must match an application discovered by this service.
    No arbitrary command is accepted from the API caller.
    """
    if not _application_cache:
        list_installed_applications()

    app = _application_cache.get(app_id)

    if not app:
        raise ValueError("Application was not found.")

    if not app.get("can_launch"):
        raise ValueError("This application cannot be launched.")

    if not shutil.which("gtk-launch"):
        raise RuntimeError("gtk-launch is not available on this system.")

    desktop_id = app["id"]

    try:
        process = subprocess.Popen(
            ["gtk-launch", desktop_id],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )

        return {
            "success": True,
            "application_id": app_id,
            "message": f"Launching {app['name']}.",
        }

    except OSError as exc:
        logger.exception("Unable to launch application %s", app_id)
        raise RuntimeError(
            f"Unable to launch {app['name']}: {exc}"
        ) from exc


def uninstall_application(app_id: str) -> dict[str, Any]:
    """
    Request package removal through PolicyKit.

    Only packages identified from trusted installed application
    entries are eligible. User-installed desktop-only entries
    cannot be uninstalled through this operation.
    """
    if not _application_cache:
        list_installed_applications()

    app = _application_cache.get(app_id)

    if not app:
        raise ValueError("Application was not found.")

    if app["source"] not in {"apt", "snap", "flatpak"}:
        raise ValueError(
            "This application is not associated with a supported package manager."
        )

    if not app.get("package"):
        raise ValueError("Could not identify the application's package.")

    package = app["package"]

    if app["source"] == "apt":
        command = [
            "pkexec",
            "apt-get",
            "remove",
            "-y",
            "--",
            package,
        ]

    elif app["source"] == "snap":
        command = [
            "pkexec",
            "snap",
            "remove",
            package,
        ]

    elif app["source"] == "flatpak":
        desktop_file = app["desktop_file"]

        if "/.local/share/flatpak/" in desktop_file:
            command = [
                "flatpak",
                "uninstall",
                "--user",
                "--noninteractive",
                package,
            ]
        else:
            command = [
                "pkexec",
                "flatpak",
                "uninstall",
                "--system",
                "--noninteractive",
                package,
            ]

    else:
        raise ValueError("Unsupported package source.")

    logger.info(
        "Uninstall requested: %s (%s)",
        app["name"],
        app["source"],
    )

    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=600,
            check=False,
        )

    except subprocess.TimeoutExpired as exc:
        raise RuntimeError(
            "Package removal timed out. Check the package manager."
        ) from exc

    except OSError as exc:
        raise RuntimeError(
            f"Unable to start package manager: {exc}"
        ) from exc

    if result.returncode != 0:
        message = (
            result.stderr.strip()
            or result.stdout.strip()
            or "Package removal failed."
        )

        return {
            "success": False,
            "application_id": app_id,
            "message": message,
        }

    # Refresh discovery after successful removal.
    list_installed_applications()

    return {
        "success": True,
        "application_id": app_id,
        "message": f"{app['name']} was successfully removed.",
    }
