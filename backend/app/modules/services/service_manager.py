
import subprocess
from datetime import datetime, timezone

from app.modules.services.schemas import (
    ServiceInfo,
    ServiceListResponse,
    ServiceDetail,
    ServiceActionResponse,
)


# Services that should not be modified through the dashboard.
PROTECTED_SERVICES = {
    "systemd",
    "systemd-logind",
    "dbus",
    "dbus-broker",
    "polkit",
    "NetworkManager",
    "ssh",
    "sshd",
}


ALLOWED_ACTIONS = {
    "start",
    "stop",
    "restart",
    "reload",
    "enable",
    "disable",
}


def _run_systemctl(*args: str, timeout: int = 10) -> str:
    """Execute a controlled systemctl command."""

    result = subprocess.run(
        ["systemctl", *args],
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )

    if result.returncode != 0:
        raise RuntimeError(
            result.stderr.strip() or "systemctl command failed."
        )

    return result.stdout.strip()


def _get_property(service_id: str, property_name: str) -> str | None:
    try:
        output = _run_systemctl(
            "show",
            service_id,
            f"--property={property_name}",
            "--value",
        )
        return output or None
    except (RuntimeError, subprocess.TimeoutExpired):
        return None


def _validate_service_id(service_id: str) -> str:
    """Accept only valid systemd service unit names."""

    if (
        not service_id.endswith(".service")
        or "/" in service_id
        or "\\" in service_id
        or service_id.startswith("-")
        or not service_id.replace("-", "").replace("_", "")
        .replace(".", "").replace("@", "").isalnum()
    ):
        raise ValueError("Invalid service ID.")

    return service_id


def _is_protected(service_id: str) -> bool:
    base_name = service_id.removesuffix(".service")
    return base_name in PROTECTED_SERVICES


def get_services() -> ServiceListResponse:
    """Retrieve installed system service units."""

    output = _run_systemctl(
        "list-unit-files",
        "--type=service",
        "--no-legend",
        "--no-pager",
    )

    services = []

    for line in output.splitlines():
        parts = line.split()

        if len(parts) < 2:
            continue

        service_id = parts[0]

        if not service_id.endswith(".service"):
            continue

        load_state = _get_property(service_id, "LoadState") or "unknown"
        active_state = _get_property(service_id, "ActiveState") or "unknown"
        sub_state = _get_property(service_id, "SubState") or "unknown"
        description = _get_property(service_id, "Description")

        startup_state = parts[1]

        startup_enabled = (
            True if startup_state in {"enabled", "enabled-runtime"}
            else False if startup_state in {"disabled", "masked"}
            else None
        )

        services.append(
            ServiceInfo(
                id=service_id,
                name=service_id.removesuffix(".service"),
                description=description,
                load_state=load_state,
                active_state=active_state,
                sub_state=sub_state,
                startup_enabled=startup_enabled,
                is_system_service=True,
            )
        )

    running = sum(
        service.active_state == "active"
        for service in services
    )

    failed = sum(
        service.active_state == "failed"
        for service in services
    )

    stopped = sum(
        service.active_state == "inactive"
        for service in services
    )

    return ServiceListResponse(
        total=len(services),
        running=running,
        stopped=stopped,
        failed=failed,
        services=services,
        updated_at=datetime.now(timezone.utc),
    )


def get_service_details(service_id: str) -> ServiceDetail:
    service_id = _validate_service_id(service_id)

    properties = [
        "LoadState",
        "ActiveState",
        "SubState",
        "Description",
        "FragmentPath",
        "MainPID",
        "User",
        "MemoryCurrent",
        "ActiveEnterTimestamp",
        "UnitFileState",
    ]

    values = {}

    for property_name in properties:
        values[property_name] = _get_property(service_id, property_name)

    if values["LoadState"] != "loaded":
        raise ValueError("Service was not found or is not loaded.")

    startup_state = values["UnitFileState"]

    startup_enabled = (
        True if startup_state in {"enabled", "enabled-runtime"}
        else False if startup_state in {"disabled", "masked"}
        else None
    )

    try:
        main_pid = int(values["MainPID"] or 0) or None
    except ValueError:
        main_pid = None

    try:
        memory_bytes = int(values["MemoryCurrent"] or 0)
    except ValueError:
        memory_bytes = None

    return ServiceDetail(
        id=service_id,
        name=service_id.removesuffix(".service"),
        description=values["Description"],
        load_state=values["LoadState"] or "unknown",
        active_state=values["ActiveState"] or "unknown",
        sub_state=values["SubState"] or "unknown",
        startup_enabled=startup_enabled,
        fragment_path=values["FragmentPath"],
        main_pid=main_pid,
        user=values["User"],
        memory_bytes=memory_bytes,
        active_enter_timestamp=values["ActiveEnterTimestamp"],
        is_system_service=True,
    )


def perform_service_action(
    service_id: str,
    action: str,
) -> ServiceActionResponse:
    service_id = _validate_service_id(service_id)

    if action not in ALLOWED_ACTIONS:
        raise ValueError("Unsupported service action.")

    if _is_protected(service_id):
        raise PermissionError(
            "This critical system service is protected."
        )

    details = get_service_details(service_id)

    if details.load_state != "loaded":
        raise ValueError("Service is not available.")

    _run_systemctl(action, service_id, timeout=30)

    return ServiceActionResponse(
        success=True,
        service_id=service_id,
        action=action,
        message=f"Service {service_id} {action} operation completed.",
    )
