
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


def allowed_actions(service_id: str) -> list[str]:
    base_name = service_id.removesuffix(".service").split("@", 1)[0]
    if base_name in PROTECTED_SERVICES or base_name.startswith("systemd-") or service_id.endswith("@.service"):
        return []
    if service_id == "apparmor.service":
        return ["reload"]
    return sorted(ALLOWED_ACTIONS)


def get_services() -> ServiceListResponse:
    """Retrieve installed system service units."""

    output = _run_systemctl(
        "list-unit-files",
        "--type=service",
        "--no-legend",
        "--no-pager",
    )

    states = {}
    loaded = _run_systemctl("list-units", "--all", "--type=service", "--plain",
                            "--no-legend", "--no-pager", "--full")
    for row in loaded.splitlines():
        fields = row.split(None, 4)
        if len(fields) == 5:
            states[fields[0]] = fields[1:]

    services = []

    for line in output.splitlines():
        parts = line.split()

        if len(parts) < 2:
            continue

        service_id = parts[0]

        if not service_id.endswith(".service"):
            continue

        load_state, active_state, sub_state, description = states.get(
            service_id, ("not-loaded", "inactive", "dead", None)
        )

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

    output = _run_systemctl("show", service_id, "--property=Id," + ",".join(properties))
    values = dict.fromkeys(properties, "")
    values.update(line.split("=", 1) for line in output.splitlines() if "=" in line)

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
        id=values.get("Id") or service_id,
        actions=allowed_actions(values.get("Id") or service_id),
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

    if action not in allowed_actions(service_id):
        raise PermissionError(
            "This critical system service is protected."
        )

    details = get_service_details(service_id)

    if action not in allowed_actions(details.id):
        raise PermissionError("This critical system service is protected.")

    if details.load_state != "loaded":
        raise ValueError("Service is not available.")

    _run_systemctl(action, service_id, timeout=30)

    return ServiceActionResponse(
        success=True,
        service_id=service_id,
        action=action,
        message=f"Service {service_id} {action} operation completed.",
    )
