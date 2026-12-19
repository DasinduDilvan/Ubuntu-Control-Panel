
import subprocess

from app.modules.services.service_manager import _validate_service_id
from app.modules.services.schemas import (
    ServiceLogEntry,
    ServiceLogsResponse,
)


def get_service_logs(
    service_id: str,
    limit: int = 100,
) -> ServiceLogsResponse:
    service_id = _validate_service_id(service_id)

    if not 1 <= limit <= 500:
        raise ValueError("Log limit must be between 1 and 500.")

    result = subprocess.run(
        [
            "journalctl",
            "--unit",
            service_id,
            "--lines",
            str(limit),
            "--no-pager",
            "--output=json",
        ],
        capture_output=True,
        text=True,
        timeout=15,
        check=False,
    )

    if result.returncode != 0:
        raise RuntimeError(
            result.stderr.strip() or "Unable to retrieve service logs."
        )

    import json

    logs = []

    for line in result.stdout.splitlines():
        try:
            entry = json.loads(line)
        except json.JSONDecodeError:
            continue

        logs.append(
            ServiceLogEntry(
                timestamp=entry.get("__REALTIME_TIMESTAMP"),
                message=entry.get("MESSAGE", ""),
            )
        )

    return ServiceLogsResponse(
        service_id=service_id,
        total=len(logs),
        logs=logs,
    )
