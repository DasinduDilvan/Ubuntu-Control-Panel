
from fastapi import APIRouter, HTTPException, Query
import subprocess
from app.modules.services.service_manager import (
    get_services,
    get_service_details,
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
