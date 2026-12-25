from app.modules.updates.history_service import record

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query, status

from app.modules.applications import (
    process_service,
    installed_service,
    startup_service,
    package_service,
)

from app.modules.applications.schemas import (
    ApplicationsSnapshot,
    ProcessListResponse,
    ProcessActionResponse,
    InstalledApplicationListResponse,
    ApplicationActionResponse,
    StartupApplicationListResponse,
    StartupApplicationCreate,
    StartupApplicationUpdate,
    UpdateCheckResponse,
    UpdateInstallRequest,
    UpdateInstallResponse,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/applications",
    tags=["Applications"],
)


# ---------------------------------------------------------
# Helper
# ---------------------------------------------------------

def _handle_service_error(exc: Exception) -> None:
    """Convert service exceptions into appropriate HTTP errors."""

    logger.warning("Applications service error: %s", exc)

    if isinstance(exc, PermissionError):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        )

    if isinstance(exc, FileNotFoundError):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        )

    if isinstance(exc, ValueError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )

    if isinstance(exc, TimeoutError):
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=str(exc),
        )

    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="An internal applications service error occurred.",
    )


# ---------------------------------------------------------
# Applications Snapshot
# ---------------------------------------------------------

@router.get(
    "/snapshot",
    response_model=ApplicationsSnapshot,
)
def get_applications_snapshot():
    """Return summary counts for the Applications dashboard."""

    try:
        processes = process_service.get_running_processes()
        installed = installed_service.get_installed_applications()
        startup = startup_service.get_startup_applications()
        updates = package_service.check_application_updates()

        return ApplicationsSnapshot(
            running_count=processes["total"],
            installed_count=installed["total"],
            startup_count=startup["total"],
            available_updates=updates.total_updates,
            updated_at=datetime.now(timezone.utc),
        )

    except Exception as exc:
        logger.exception("Failed to create applications snapshot.")
        _handle_service_error(exc)


# ---------------------------------------------------------
# Running Applications
# ---------------------------------------------------------

@router.get(
    "/processes",
    response_model=ProcessListResponse,
)
def get_running_applications():
    """List currently running processes."""

    try:
        return process_service.get_running_processes()

    except Exception as exc:
        logger.exception("Failed to retrieve running processes.")
        _handle_service_error(exc)


@router.post(
    "/processes/{pid}/terminate",
    response_model=ProcessActionResponse,
)
def terminate_application(pid: int):
    """Terminate an application process."""

    try:
        return process_service.terminate_running_process(pid)

    except Exception as exc:
        logger.exception("Failed to terminate process %s.", pid)
        _handle_service_error(exc)


# ---------------------------------------------------------
# Installed Applications
# ---------------------------------------------------------

@router.get(
    "/installed",
    response_model=InstalledApplicationListResponse,
)
def get_installed_applications():
    """List installed desktop applications."""

    try:
        return installed_service.get_installed_applications()

    except Exception as exc:
        logger.exception("Failed to retrieve installed applications.")
        _handle_service_error(exc)


@router.post(
    "/installed/{app_id}/launch",
    response_model=ApplicationActionResponse,
)
def launch_installed_application(app_id: str):
    """Launch an installed application."""

    try:
        return installed_service.launch_application(app_id)

    except Exception as exc:
        logger.exception("Failed to launch application %s.", app_id)
        _handle_service_error(exc)


@router.delete(
    "/installed/{app_id}",
    response_model=ApplicationActionResponse,
)
def uninstall_installed_application(
    app_id: str,
    confirm: bool = Query(
        False,
        description="Explicitly confirm application removal.",
    ),
):
    """
    Uninstall an application.

    Requires ?confirm=true to prevent accidental removal.
    """

    if not confirm:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Uninstallation requires explicit confirmation. "
                "Use ?confirm=true after user confirmation."
            ),
        )

    try:
        return installed_service.uninstall_application(app_id)

    except Exception as exc:
        logger.exception("Failed to uninstall application %s.", app_id)
        _handle_service_error(exc)


# ---------------------------------------------------------
# Startup Applications
# ---------------------------------------------------------

@router.get(
    "/startup",
    response_model=StartupApplicationListResponse,
)
def get_startup_applications():
    """List user and system startup applications."""

    try:
        return startup_service.get_startup_applications()

    except Exception as exc:
        logger.exception("Failed to retrieve startup applications.")
        _handle_service_error(exc)


@router.patch(
    "/startup/{entry_id}",
    response_model=ApplicationActionResponse,
)
def update_startup_application(
    entry_id: str,
    request: StartupApplicationUpdate,
):
    """Enable or disable a startup application."""

    try:
        return startup_service.update_startup_application(
            entry_id=entry_id,
            enabled=request.enabled,
        )

    except Exception as exc:
        logger.exception("Failed to update startup entry %s.", entry_id)
        _handle_service_error(exc)


@router.post(
    "/startup",
    response_model=ApplicationActionResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_startup_application(
    request: StartupApplicationCreate,
):
    """Create a user startup application entry."""

    try:
        return startup_service.add_startup_application(
            name=request.name,
            command=request.command,
            comment=request.comment,
            enabled=request.enabled,
        )

    except Exception as exc:
        logger.exception("Failed to add startup application.")
        _handle_service_error(exc)


@router.delete(
    "/startup/{entry_id}",
    response_model=ApplicationActionResponse,
)
def remove_startup_application(entry_id: str):
    """Remove a user-owned startup application."""

    try:
        return startup_service.remove_startup_application(entry_id)

    except Exception as exc:
        logger.exception("Failed to remove startup entry %s.", entry_id)
        _handle_service_error(exc)


# ---------------------------------------------------------
# Application Updates
# ---------------------------------------------------------

@router.get(
    "/updates",
    response_model=UpdateCheckResponse,
)
def get_application_updates():
    """Check available updates and return the results."""

    try:
        return package_service.check_application_updates()

    except Exception as exc:
        logger.exception("Failed to check application updates.")
        _handle_service_error(exc)


@router.post(
    "/updates/check",
    response_model=UpdateCheckResponse,
)
def check_application_updates():
    """Manually refresh available update information."""

    try:
        return package_service.check_application_updates()

    except Exception as exc:
        logger.exception("Failed to refresh application updates.")
        _handle_service_error(exc)


@router.post(
    "/updates/install",
    response_model=UpdateInstallResponse,
)
def install_application_updates(
    request: UpdateInstallRequest,
):
    """Install explicitly selected application updates."""

    try:
        result = package_service.install_application_updates(
            packages=request.packages,
            source=request.source,
        )
        record(request, result)
        return result

    except Exception as exc:
        logger.exception("Failed to install application updates.")
        _handle_service_error(exc)
