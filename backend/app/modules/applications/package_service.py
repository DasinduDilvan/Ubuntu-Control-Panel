
import logging
import re
import shutil
import subprocess
from datetime import datetime, timezone
from typing import Literal

from app.modules.applications.schemas import (
    PackageManagerStatus,
    PackageUpdate,
    UpdateCheckResponse,
    UpdateInstallResponse,
)

logger = logging.getLogger(__name__)

CommandSource = Literal["apt", "snap", "flatpak"]

COMMAND_TIMEOUT = 120
INSTALL_TIMEOUT = 1800
MAX_PACKAGES_PER_INSTALL = 100
MAX_OUTPUT_LENGTH = 12000

# Strict validation prevents arbitrary command arguments.
PACKAGE_PATTERNS = {
    "apt": re.compile(
        r"^[a-zA-Z0-9][a-zA-Z0-9+.:~_-]*$"
    ),
    "snap": re.compile(
        r"^[a-z0-9][a-z0-9-]*$"
    ),
    "flatpak": re.compile(
        r"^[A-Za-z0-9_.-]+$"
    ),
}


def _run_command(
    command: list[str],
    timeout: int = COMMAND_TIMEOUT,
) -> subprocess.CompletedProcess[str]:
    """Run a command without invoking a shell."""

    return subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )


def _manager_installed(manager: str) -> bool:
    return shutil.which(manager) is not None


def _parse_apt_updates() -> list[PackageUpdate]:
    updates: list[PackageUpdate] = []

    result = _run_command([
        "apt",
        "list",
        "--upgradable",
    ])

    if result.returncode != 0:
        logger.warning(
            "APT update check failed: %s",
            result.stderr.strip(),
        )
        return updates

    for line in result.stdout.splitlines():
        line = line.strip()

        if not line or line.startswith("Listing"):
            continue

        # Example:
        # package-name/jammy-updates 1.2.3 amd64
        # [upgradable from: 1.2.2]
        match = re.match(
            r"^([^/\s]+)/\S+\s+(\S+)",
            line,
        )

        if not match:
            continue

        package_name = match.group(1)
        available_version = match.group(2)

        current_match = re.search(
            r"\[upgradable from:\s*([^\]]+)\]",
            line,
        )

        current_version = (
            current_match.group(1).strip()
            if current_match
            else None
        )

        updates.append(
            PackageUpdate(
                name=package_name,
                current_version=current_version,
                available_version=available_version,
                source="apt",
            )
        )

    return updates


def _parse_snap_updates() -> list[PackageUpdate]:
    updates: list[PackageUpdate] = []

    result = _run_command([
        "snap",
        "refresh",
        "--list",
    ])

    if result.returncode != 0:
        logger.warning(
            "Snap update check failed: %s",
            result.stderr.strip(),
        )
        return updates

    # Read installed versions.
    installed_versions: dict[str, str] = {}

    installed_result = _run_command([
        "snap",
        "list",
    ])

    if installed_result.returncode == 0:
        for line in installed_result.stdout.splitlines()[1:]:
            parts = line.split()

            if len(parts) >= 2:
                installed_versions[parts[0]] = parts[1]

    for line in result.stdout.splitlines()[1:]:
        parts = line.split()

        if len(parts) < 2:
            continue

        name = parts[0]
        available_version = parts[1]

        if name.lower() in {"all", "name"}:
            continue

        if not PACKAGE_PATTERNS["snap"].fullmatch(name):
            continue

        updates.append(
            PackageUpdate(
                name=name,
                current_version=installed_versions.get(name),
                available_version=available_version,
                source="snap",
            )
        )

    return updates


def _parse_flatpak_updates() -> list[PackageUpdate]:
    updates: list[PackageUpdate] = []

    result = _run_command([
        "flatpak",
        "remote-ls",
        "--updates",
        "--columns=application,version",
    ])

    if result.returncode != 0:
        logger.warning(
            "Flatpak update check failed: %s",
            result.stderr.strip(),
        )
        return updates

    # Read currently installed application versions.
    installed_versions: dict[str, str] = {}

    installed_result = _run_command([
        "flatpak",
        "list",
        "--app",
        "--columns=application,version",
    ])

    if installed_result.returncode == 0:
        for line in installed_result.stdout.splitlines():
            parts = line.split("\t")

            if len(parts) >= 2:
                installed_versions[parts[0].strip()] = (
                    parts[1].strip()
                )

    for line in result.stdout.splitlines():
        parts = line.split("\t")

        if len(parts) < 2:
            parts = line.split()

        if len(parts) < 2:
            continue

        app_id = parts[0].strip()
        available_version = parts[1].strip()

        if not PACKAGE_PATTERNS["flatpak"].fullmatch(app_id):
            continue

        updates.append(
            PackageUpdate(
                name=app_id,
                current_version=installed_versions.get(app_id),
                available_version=available_version or None,
                source="flatpak",
            )
        )

    return updates


def check_application_updates() -> UpdateCheckResponse:
    """
    Check available package updates.

    This function does not install or upgrade packages.
    APT uses the locally available package index.
    Snap and Flatpak query their respective package sources.
    """

    updates: list[PackageUpdate] = []
    managers: list[PackageManagerStatus] = []

    manager_checks = [
        ("apt", "apt-get"),
        ("snap", "snap"),
        ("flatpak", "flatpak"),
    ]

    for manager, executable in manager_checks:
        installed = _manager_installed(executable)

        managers.append(
            PackageManagerStatus(
                manager=manager,
                installed=installed,
                update_count=0,
                message=None if installed else (
                    f"{executable} is not installed."
                ),
            )
        )

        if not installed:
            continue

        try:
            if manager == "apt":
                manager_updates = _parse_apt_updates()

            elif manager == "snap":
                manager_updates = _parse_snap_updates()

            else:
                manager_updates = _parse_flatpak_updates()

            updates.extend(manager_updates)

            # Update the matching manager status.
            for status in managers:
                if status.manager == manager:
                    status.update_count = len(manager_updates)

        except subprocess.TimeoutExpired:
            logger.warning(
                "%s update check timed out.",
                manager,
            )

            for status in managers:
                if status.manager == manager:
                    status.message = "Update check timed out."

        except OSError as exc:
            logger.exception(
                "Unable to check %s updates.",
                manager,
            )

            for status in managers:
                if status.manager == manager:
                    status.message = str(exc)

    return UpdateCheckResponse(
        checked_at=datetime.now(timezone.utc),
        total_updates=len(updates),
        managers=managers,
        updates=updates,
    )


def _validate_packages(
    packages: list[str],
    source: CommandSource,
) -> list[str]:
    if not packages:
        raise ValueError("Select at least one package.")

    if len(packages) > MAX_PACKAGES_PER_INSTALL:
        raise ValueError(
            f"A maximum of {MAX_PACKAGES_PER_INSTALL} packages "
            "can be updated at once."
        )

    pattern = PACKAGE_PATTERNS[source]
    validated: list[str] = []

    for package in packages:
        package = package.strip()

        if not package or not pattern.fullmatch(package):
            raise ValueError(
                f"Invalid {source} package identifier: {package}"
            )

        if package not in validated:
            validated.append(package)

    return validated


def install_application_updates(
    packages: list[str],
    source: CommandSource,
) -> UpdateInstallResponse:
    """
    Install explicitly selected package updates.

    APT and Snap use pkexec for privileged operations.
    Flatpak uses its own authorization mechanism.
    """

    if not _manager_installed(source):
        return UpdateInstallResponse(
            success=False,
            message=f"{source} package manager is not installed.",
        )

    try:
        validated_packages = _validate_packages(
            packages,
            source,
        )

    except ValueError as exc:
        return UpdateInstallResponse(
            success=False,
            message=str(exc),
        )

    if source == "apt":
        command = [
            "pkexec",
            "apt-get",
            "install",
            "--only-upgrade",
            "-y",
            "--",
            *validated_packages,
        ]

    elif source == "snap":
        if len(validated_packages) != 1:
            return UpdateInstallResponse(
                success=False,
                message=(
                    "Snap updates must be installed one package "
                    "at a time."
                ),
            )

        command = [
            "pkexec",
            "snap",
            "refresh",
            validated_packages[0],
        ]

    else:
        command = [
            "flatpak",
            "update",
            "-y",
            *validated_packages,
        ]

    try:
        result = _run_command(
            command,
            timeout=INSTALL_TIMEOUT,
        )

        output = (
            result.stdout.strip()
            or result.stderr.strip()
        )

        output = output[-MAX_OUTPUT_LENGTH:]

        if result.returncode == 0:
            return UpdateInstallResponse(
                success=True,
                message="Selected package updates completed.",
                output=output or "Update completed successfully.",
            )

        return UpdateInstallResponse(
            success=False,
            message=(
                f"{source} update operation failed "
                f"(exit code {result.returncode})."
            ),
            output=output,
        )

    except subprocess.TimeoutExpired:
        return UpdateInstallResponse(
            success=False,
            message="The update operation timed out.",
        )

    except OSError:
        logger.exception(
            "Failed to execute %s update operation.",
            source,
        )

        return UpdateInstallResponse(
            success=False,
            message="Unable to start the package manager.",
        )
