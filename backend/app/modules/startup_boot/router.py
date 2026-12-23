
from fastapi import APIRouter, HTTPException, Query

from app.modules.startup_boot import startup_boot_service as service
from app.modules.startup_boot.schemas import (
    StartupBootSnapshot,
    BootOverview,
    StartupApplicationList,
    ServiceStartupList,
    BootServiceTimingList,
    FailedBootServiceList,
    BootHistoryList,
    ShutdownHistoryList,
    KernelInfo,
    BootLogsResponse,
)


router = APIRouter(
    prefix="/api/startup-boot",
    tags=["Startup & Boot"],
)


@router.get("/snapshot", response_model=StartupBootSnapshot)
def get_snapshot():
    try:
        return service.get_startup_boot_snapshot()
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not load Startup & Boot snapshot: {exc}",
        ) from exc


@router.get("/overview", response_model=BootOverview)
def get_overview():
    try:
        return service.get_boot_overview()
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not read boot overview: {exc}",
        ) from exc


@router.get(
    "/applications",
    response_model=StartupApplicationList,
)
def get_applications():
    try:
        return service.get_startup_applications()
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not read startup applications: {exc}",
        ) from exc


@router.get(
    "/services",
    response_model=ServiceStartupList,
)
def get_services():
    try:
        return service.get_service_startup()
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not read service startup configuration: {exc}",
        ) from exc


@router.get(
    "/slow-services",
    response_model=BootServiceTimingList,
)
def get_slow_services(
    limit: int = Query(default=20, ge=1, le=100),
):
    try:
        return service.get_slow_boot_services(limit=limit)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not analyse boot performance: {exc}",
        ) from exc


@router.get(
    "/failed-services",
    response_model=FailedBootServiceList,
)
def get_failed_services():
    try:
        return service.get_failed_services()
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not read failed services: {exc}",
        ) from exc


@router.get(
    "/history",
    response_model=BootHistoryList,
)
def get_boot_history(
    limit: int = Query(default=20, ge=1, le=100),
):
    try:
        return service.get_boot_history(limit=limit)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not read boot history: {exc}",
        ) from exc


@router.get(
    "/shutdown-history",
    response_model=ShutdownHistoryList,
)
def get_shutdown_history(
    limit: int = Query(default=30, ge=1, le=100),
):
    try:
        return service.get_shutdown_history(limit=limit)
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not read shutdown history: {exc}",
        ) from exc


@router.get("/kernel", response_model=KernelInfo)
def get_kernel_info():
    try:
        return service.get_kernel_info()
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not read kernel information: {exc}",
        ) from exc


@router.get("/logs", response_model=BootLogsResponse)
def get_boot_logs(
    boot: str = Query(default="current", pattern="^(current|previous)$"),
    limit: int = Query(default=100, ge=1, le=500),
):
    try:
        return service.get_boot_logs(
            boot=boot,
            limit=limit,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Could not read boot logs: {exc}",
        ) from exc
