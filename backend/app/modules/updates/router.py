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
    """
    Manually check updates using locally available package metadata.

    Metadata refresh is not implemented in this version.
    """
    if request.refresh_metadata:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail=(
                "Refreshing package metadata is not available yet. "
                "This operation requires a separate privileged workflow."
            ),
        )

    try:
        return check_all_updates()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Update check failed: {exc}",
        ) from exc