
from __future__ import annotations

import configparser
import os
import platform
import re
import shutil
import socket
import subprocess
import time

from datetime import datetime, timezone
from pathlib import Path

import psutil

from app.modules.startup_boot.schemas import (
    BootOverview,
    StartupApplication,
    StartupApplicationList,
    ServiceStartupEntry,
    ServiceStartupList,
    BootServiceTiming,
    BootServiceTimingList,
    FailedBootService,
    FailedBootServiceList,
    BootHistoryEntry,
    BootHistoryList,
    ShutdownHistoryEntry,
    ShutdownHistoryList,
    KernelInfo,
    BootLogEntry,
    BootLogsResponse,
    StartupBootSnapshot,
)


COMMAND_TIMEOUT = 20
STARTUP_DIRECTORIES = [
    (Path.home() / ".config" / "autostart", "user"),
    (Path("/etc/xdg/autostart"), "system"),
]


# ---------------------------------------------------------
# Safe command execution
# ---------------------------------------------------------

def _run_command(
    command: list[str],
    timeout: int = COMMAND_TIMEOUT,
) -> subprocess.CompletedProcess[str]:
    try:
        return subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError(
            f"Command timed out: {command[0]}"
        ) from exc
    except OSError as exc:
        raise RuntimeError(str(exc)) from exc


def _command_output(command: list[str]) -> str | None:
    try:
        result = _run_command(command)

        if result.returncode != 0:
            return None

        return result.stdout.strip()

    except RuntimeError:
        return None


def _systemctl_available() -> bool:
    return shutil.which("systemctl") is not None


# ---------------------------------------------------------
# General formatting helpers
# ---------------------------------------------------------

def _format_duration(seconds: float) -> str:
    seconds = max(0, int(seconds))

    days, remainder = divmod(seconds, 86400)
    hours, remainder = divmod(remainder, 3600)
    minutes, seconds = divmod(remainder, 60)

    parts: list[str] = []

    if days:
        parts.append(f"{days}d")

    if hours:
        parts.append(f"{hours}h")

    if minutes:
        parts.append(f"{minutes}m")

    parts.append(f"{seconds}s")

    return " ".join(parts)


def _duration_to_seconds(value: str) -> float | None:
    """
    Convert systemd duration strings into seconds.

    Examples:
    1min 2.345s
    350ms
    2.5s
    1h 2min 3s
    """

    value = value.strip()
    if not value:
        return None

    matches = re.findall(
        r"(\d+(?:\.\d+)?)\s*(ms|us|ns|s|min|h|d)",
        value,
    )

    if not matches:
        return None

    multipliers = {
        "ns": 0.000000001,
        "us": 0.000001,
        "ms": 0.001,
        "s": 1,
        "min": 60,
        "h": 3600,
        "d": 86400,
    }

    total = 0.0

    for number, unit in matches:
        total += float(number) * multipliers[unit]

    return total


# ---------------------------------------------------------
# Boot overview
# ---------------------------------------------------------

def get_boot_overview() -> BootOverview:
    now = time.time()
    boot_timestamp = psutil.boot_time()
    uptime = max(0.0, now - boot_timestamp)

    boot_analysis = _command_output([
        "systemd-analyze",
        "time",
    ])

    firmware_time = None
    loader_time = None
    kernel_time = None
    userspace_time = None
    total_boot_time = None

    if boot_analysis:
        patterns = {
            "firmware_time": r"(\S+(?:\s+\S+)?)\s+firmware",
            "loader_time": r"(\S+(?:\s+\S+)?)\s+loader",
            "kernel_time": r"(\S+(?:\s+\S+)?)\s+kernel",
            "userspace_time": r"(\S+(?:\s+\S+)?)\s+userspace",
        }

        for field, pattern in patterns.items():
            match = re.search(pattern, boot_analysis, re.IGNORECASE)

            if match:
                value = match.group(1).strip()

                if field == "firmware_time":
                    firmware_time = value
                elif field == "loader_time":
                    loader_time = value
                elif field == "kernel_time":
                    kernel_time = value
                elif field == "userspace_time":
                    userspace_time = value

        total_match = re.search(
            r"Startup finished in (.+?)(?:\s+\(|$)",
            boot_analysis,
            re.IGNORECASE,
        )

        if total_match:
            total_boot_time = total_match.group(1).strip()

    return BootOverview(
        checked_at=datetime.now(timezone.utc),
        hostname=socket.gethostname(),
        kernel=platform.release(),
        architecture=platform.machine(),
        boot_time=datetime.fromtimestamp(
            boot_timestamp,
            tz=timezone.utc,
        ),
        uptime_seconds=round(uptime, 2),
        uptime_human=_format_duration(uptime),
        firmware_time=firmware_time,
        loader_time=loader_time,
        kernel_time=kernel_time,
        userspace_time=userspace_time,
        total_boot_time=total_boot_time,
        boot_analysis=boot_analysis,
    )


# ---------------------------------------------------------
# Startup applications
# ---------------------------------------------------------

def _read_desktop_entry(
    path: Path,
    source: str,
) -> StartupApplication | None:

    parser = configparser.ConfigParser(
        interpolation=None,
        strict=False,
    )

    # Preserve desktop-entry key capitalization.
    parser.optionxform = str

    try:
        with path.open("r", encoding="utf-8", errors="replace") as file:
            parser.read_file(file)

        if not parser.has_section("Desktop Entry"):
            return None

        section = parser["Desktop Entry"]

        if section.get("Type", "Application") != "Application":
            return None

        hidden = section.get("Hidden", "false").lower() == "true"

        # A user-level Hidden=true entry disables the matching
        # system autostart entry.
        if hidden:
            return None

        enabled_value = section.get(
            "X-GNOME-Autostart-enabled",
            "true",
        ).lower()

        enabled = enabled_value not in {
            "false",
            "0",
            "no",
        }

        name = section.get("Name", path.stem).strip()

        return StartupApplication(
            id=path.name,
            name=name or path.stem,
            command=section.get("Exec"),
            comment=section.get("Comment"),
            enabled=enabled,
            source=source,
            path=str(path),
            hidden=hidden,
            user_managed=source == "user",
        )

    except (
        OSError,
        configparser.Error,
        UnicodeError,
    ):
        return None


def get_startup_applications() -> StartupApplicationList:
    entries_by_id: dict[str, StartupApplication] = {}

    # System entries are loaded first. User entries override them.
    for directory, source in STARTUP_DIRECTORIES[::-1]:
        if not directory.is_dir():
            continue

        try:
            files = sorted(directory.glob("*.desktop"))
        except OSError:
            continue

        for path in files:
            entry = _read_desktop_entry(path, source)

            if entry is None:
                # A user Hidden=true file must suppress the system
                # entry with the same desktop filename.
                if source == "user" and path.name in entries_by_id:
                    entries_by_id.pop(path.name, None)
                continue

            entries_by_id[entry.id] = entry

    applications = sorted(
        entries_by_id.values(),
        key=lambda item: item.name.lower(),
    )

    enabled_count = sum(1 for item in applications if item.enabled)

    return StartupApplicationList(
        total=len(applications),
        enabled=enabled_count,
        disabled=len(applications) - enabled_count,
        applications=applications,
    )


# ---------------------------------------------------------
# systemd service startup configuration
# ---------------------------------------------------------

def get_service_startup() -> ServiceStartupList:
    if not _systemctl_available():
        return ServiceStartupList(
            total=0,
            enabled=0,
            disabled=0,
            masked=0,
            services=[],
        )

    output = _command_output([
        "systemctl",
        "list-unit-files",
        "--type=service",
        "--no-legend",
        "--no-pager",
    ])

    if output is None:
        return ServiceStartupList(
            total=0,
            enabled=0,
            disabled=0,
            masked=0,
            services=[],
        )

    services: list[ServiceStartupEntry] = []

    for line in output.splitlines():
        parts = line.split(None, 2)

        if len(parts) < 2:
            continue

        name = parts[0]
        state = parts[1].lower()
        preset = parts[2].lower() if len(parts) > 2 else None

        if not name.endswith(".service"):
            continue

        services.append(
            ServiceStartupEntry(
                name=name,
                state=state,
                preset=preset,
                enabled=state == "enabled",
            )
        )

    services.sort(key=lambda item: item.name.lower())

    return ServiceStartupList(
        total=len(services),
        enabled=sum(1 for item in services if item.state == "enabled"),
        disabled=sum(1 for item in services if item.state == "disabled"),
        masked=sum(1 for item in services if item.state == "masked"),
        services=services,
    )


# ---------------------------------------------------------
# Slow boot services
# ---------------------------------------------------------

def get_slow_boot_services(
    limit: int = 20,
) -> BootServiceTimingList:

    if not shutil.which("systemd-analyze"):
        return BootServiceTimingList(total=0, services=[])

    output = _command_output([
        "systemd-analyze",
        "blame",
        "--no-pager",
    ])

    if not output:
        return BootServiceTimingList(total=0, services=[])

    services: list[BootServiceTiming] = []

    for line in output.splitlines():
        match = re.match(
            r"^\s*(\S+)\s+(.+?)\s*$",
            line,
        )

        if not match:
            continue

        duration = match.group(1).strip()
        service = match.group(2).strip()

        seconds = _duration_to_seconds(duration)

        services.append(
            BootServiceTiming(
                service=service,
                duration=duration,
                duration_seconds=seconds,
            )
        )

    services.sort(
        key=lambda item: item.duration_seconds or 0,
        reverse=True,
    )

    selected = services[:max(1, min(limit, 100))]

    return BootServiceTimingList(
        total=len(services),
        services=selected,
    )


# ---------------------------------------------------------
# Failed services
# ---------------------------------------------------------

def get_failed_services() -> FailedBootServiceList:
    if not _systemctl_available():
        return FailedBootServiceList(total=0, services=[])

    output = _command_output([
        "systemctl",
        "--failed",
        "--type=service",
        "--no-legend",
        "--no-pager",
    ])

    if not output:
        return FailedBootServiceList(total=0, services=[])

    services: list[FailedBootService] = []

    for line in output.splitlines():
        parts = line.split(None, 4)

        if len(parts) < 4:
            continue

        name = parts[0]
        load_state = parts[1]
        active_state = parts[2]
        sub_state = parts[3]
        description = parts[4] if len(parts) > 4 else None

        services.append(
            FailedBootService(
                name=name,
                load_state=load_state,
                active_state=active_state,
                sub_state=sub_state,
                description=description,
            )
        )

    return FailedBootServiceList(
        total=len(services),
        services=services,
    )


# ---------------------------------------------------------
# Boot history
# ---------------------------------------------------------

def get_boot_history(
    limit: int = 20,
) -> BootHistoryList:

    output = _command_output([
        "journalctl",
        "--list-boots",
        "--no-pager",
    ])

    if not output:
        return BootHistoryList(total=0, boots=[])

    boots: list[BootHistoryEntry] = []

    for line in output.splitlines():
        parts = line.strip().split(None, 2)

        if len(parts) < 3:
            continue

        offset, boot_id, period = parts

        if not re.fullmatch(r"-?\d+", offset):
            continue

        boots.append(
            BootHistoryEntry(
                boot_offset=offset,
                boot_id=boot_id,
                period=period,
            )
        )

    selected = boots[-max(1, min(limit, 100)):]

    return BootHistoryList(
        total=len(boots),
        boots=list(reversed(selected)),
    )


# ---------------------------------------------------------
# Shutdown and reboot history
# ---------------------------------------------------------

def get_shutdown_history(
    limit: int = 30,
) -> ShutdownHistoryList:

    if not shutil.which("last"):
        return ShutdownHistoryList(total=0, events=[])

    output = _command_output([
        "last",
        "-x",
        "-F",
        "-n",
        str(max(1, min(limit * 3, 100))),
    ])

    if not output:
        return ShutdownHistoryList(total=0, events=[])

    events: list[ShutdownHistoryEntry] = []

    for line in output.splitlines():
        stripped = line.strip()

        if stripped.startswith("reboot "):
            event = "reboot"
        elif stripped.startswith("shutdown "):
            event = "shutdown"
        else:
            continue

        events.append(
            ShutdownHistoryEntry(
                event=event,
                details=stripped,
            )
        )

        if len(events) >= limit:
            break

    return ShutdownHistoryList(
        total=len(events),
        events=events,
    )


# ---------------------------------------------------------
# Kernel and GRUB information
# ---------------------------------------------------------

def get_kernel_info() -> KernelInfo:
    command_line = ""

    try:
        command_line = Path("/proc/cmdline").read_text(
            encoding="utf-8",
            errors="replace",
        ).strip()
    except OSError:
        pass

    grub_path = Path("/etc/default/grub")
    grub_settings: dict[str, str] = {}

    allowed_keys = {
        "GRUB_DEFAULT",
        "GRUB_TIMEOUT",
        "GRUB_TIMEOUT_STYLE",
        "GRUB_CMDLINE_LINUX",
        "GRUB_CMDLINE_LINUX_DEFAULT",
        "GRUB_DISABLE_RECOVERY",
        "GRUB_DISABLE_OS_PROBER",
    }

    try:
        if grub_path.is_file():
            for line in grub_path.read_text(
                encoding="utf-8",
                errors="replace",
            ).splitlines():

                stripped = line.strip()

                if not stripped or stripped.startswith("#"):
                    continue

                match = re.match(
                    r"^([A-Z0-9_]+)\s*=\s*(.*)$",
                    stripped,
                )

                if not match:
                    continue

                key, value = match.groups()

                if key not in allowed_keys:
                    continue

                value = value.strip()

                if (
                    len(value) >= 2
                    and value[0] == value[-1]
                    and value[0] in {"'", '"'}
                ):
                    value = value[1:-1]

                grub_settings[key] = value

    except OSError:
        pass

    return KernelInfo(
        kernel=platform.release(),
        architecture=platform.machine(),
        command_line=command_line,
        grub_settings=grub_settings,
        grub_config_path=str(grub_path),
    )


# ---------------------------------------------------------
# Boot logs
# ---------------------------------------------------------

def get_boot_logs(
    boot: str = "current",
    limit: int = 100,
) -> BootLogsResponse:

    if boot not in {"current", "previous"}:
        raise ValueError("Boot must be 'current' or 'previous'.")

    safe_limit = max(1, min(limit, 500))
    boot_argument = "0" if boot == "current" else "-1"

    output = _command_output([
        "journalctl",
        "-b",
        boot_argument,
        "-p",
        "err",
        "--no-pager",
        "-n",
        str(safe_limit),
        "-o",
        "short-iso",
    ])

    if output is None:
        return BootLogsResponse(
            boot=boot,
            total=0,
            logs=[],
            message=(
                "Boot logs are unavailable. The journal may not "
                "contain the requested boot or permission may be limited."
            ),
        )

    logs = [
        BootLogEntry(message=line)
        for line in output.splitlines()
        if line.strip()
    ]

    return BootLogsResponse(
        boot=boot,
        total=len(logs),
        logs=logs,
        message=None,
    )


# ---------------------------------------------------------
# Combined dashboard snapshot
# ---------------------------------------------------------

def get_startup_boot_snapshot() -> StartupBootSnapshot:
    overview = get_boot_overview()
    applications = get_startup_applications()
    services = get_service_startup()
    failed = get_failed_services()
    slow = get_slow_boot_services(limit=5)
    history = get_boot_history(limit=10)

    return StartupBootSnapshot(
        overview=overview,
        startup_applications=applications.total,
        enabled_services=services.enabled,
        failed_services=failed.total,
        slow_services=slow.services,
        recent_boots=history.total,
    )
