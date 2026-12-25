from .history_service import recent
from .schemas import UpdateHistoryEntry
import subprocess
from fastapi import APIRouter, HTTPException, status

from app.modules.updates.schemas import (
    UpdateCheckRequest,
    UpdateCheckResponse,
    UpdateSnapshot,
)
from app.modules.updates.update_manager import (
    check_all_updates,
    get_update_snapshot,
)

router = APIRouter(
    prefix="/api/updates",
    tags=["Updates"],
)


@router.get("/", response_model=UpdateCheckResponse)
def get_updates():
    """Return the latest available update information."""
    try:
        return check_all_updates()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Unable to retrieve updates: {exc}",
        ) from exc


@router.get("/snapshot", response_model=UpdateSnapshot)
def get_updates_snapshot():
    """Return update counts grouped by package manager."""
    try:
        return get_update_snapshot()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Unable to retrieve update summary: {exc}",
        ) from exc


@router.post("/check", response_model=UpdateCheckResponse)
def check_updates(request: UpdateCheckRequest):
    if request.refresh_metadata:
        try:
            result = subprocess.run(
                ["pkexec", "/usr/bin/apt-get", "update"],
                timeout=300, capture_output=True, text=True, errors="replace",
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise HTTPException(503, "APT refresh unavailable or timed out.") from exc
        if result.returncode:
            raise HTTPException(400, result.stderr.strip()[-500:] or "APT refresh cancelled or failed.")

    try:
        return check_all_updates()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Update check failed: {exc}",
        ) from exc

@router.get("/history", response_model=list[UpdateHistoryEntry])
def update_history():
    return recent()
