
from fastapi import APIRouter, HTTPException, Query
import subprocess
from app.modules.services.service_manager import (
    get_services,
    get_service_details,
    perform_service_action,
)
from app.modules.services.logs_service import get_service_logs


router = APIRouter(
    prefix="/api/services",
    tags=["Services"],
)


@router.get("/snapshot")
def services_snapshot():
    try:
        data = get_services()

        return {
            "total": data.total,
            "running": data.running,
            "stopped": data.stopped,
            "failed": data.failed,
            "updated_at": data.updated_at,
        }

    except (RuntimeError, OSError) as error:
        raise HTTPException(
            status_code=500,
            detail=str(error),
        )


@router.get("")
def list_services():
    try:
        return get_services()

    except (RuntimeError, OSError) as error:
        raise HTTPException(
            status_code=500,
            detail=str(error),
        )


@router.get("/{service_id}")
def service_details(service_id: str):
    try:
        return get_service_details(service_id)

    except ValueError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error),
        )

    except (RuntimeError, OSError) as error:
        raise HTTPException(
            status_code=500,
            detail=str(error),
        )


@router.get("/{service_id}/logs")
def service_logs(
    service_id: str,
    limit: int = Query(default=100, ge=1, le=500),
):
    try:
        return get_service_logs(service_id, limit)

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error),
        )

    except subprocess.TimeoutExpired:
        raise HTTPException(
            status_code=504,
            detail="Log retrieval timed out.",
        )

    except (RuntimeError, OSError) as error:
        raise HTTPException(
            status_code=500,
            detail=str(error),
        )


@router.post("/{service_id}/actions/{action}")
def change_service(service_id: str, action: str):
    try:
        return perform_service_action(service_id, action)
    except PermissionError as exc:
        raise HTTPException(403, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except subprocess.TimeoutExpired as exc:
        raise HTTPException(504, "Service action timed out.") from exc
    except (RuntimeError, OSError) as exc:
        raise HTTPException(503, str(exc)) from exc
