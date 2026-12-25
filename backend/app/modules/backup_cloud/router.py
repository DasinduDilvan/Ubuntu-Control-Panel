from pathlib import Path

from fastapi import APIRouter, HTTPException, Query

from . import backup_service, rclone_service, scheduler_service, wifi_service
from .schemas import (
    BackupFoldersUpdate,
    BackupRestrictionsUpdate,
    BackupRunRequest,
    RemoteCreateRequest,
)


router = APIRouter(prefix="/backup-cloud", tags=["Backup & Cloud"])


def _require_remote(remote_name: str) -> None:
    names = {item["name"] for item in rclone_service.list_remotes()}
    if remote_name not in names:
        raise HTTPException(status_code=404, detail=f"rclone remote '{remote_name}' was not found.")


@router.get("/snapshot")
def get_snapshot():
    rclone_installed = rclone_service.executable() is not None
    config_path = rclone_service.config_file() if rclone_installed else None

    return {
        "rclone": {
            "installed": rclone_installed,
            "path": rclone_service.executable(),
            "version": rclone_service.version() if rclone_installed else None,
        },
        "config_exists": bool(config_path and config_path.is_file()),
        "config_path": str(config_path) if config_path else None,
        "remotes": rclone_service.list_remotes() if rclone_installed else [],
        "folders": backup_service.get_folders(),
        "restrictions": backup_service.get_restrictions(),
        "wifi": wifi_service.snapshot(),
        "scheduler": scheduler_service.snapshot(),
        "logs": backup_service.get_recent_logs(5),
    }


@router.post("/accounts")
def create_account(request: RemoteCreateRequest):
    if not rclone_service.executable():
        raise HTTPException(
            status_code=400,
            detail="rclone is not installed. Install it first with: sudo apt install rclone",
        )

    existing_names = {item["name"] for item in rclone_service.list_remotes()}
    if request.name in existing_names:
        raise HTTPException(status_code=409, detail="A remote with this name already exists.")

    result = rclone_service.create_google_drive_remote(request.name)
    if not result["ok"]:
        raise HTTPException(
            status_code=400,
            detail=result.get("stderr") or result.get("error") or "Could not create Google Drive remote.",
        )

    return {
        "created": True,
        "remote": request.name,
        "message": (
            "Remote definition created. Google authorization is a separate step. "
            "Use POST /accounts/{remote}/reconnect to start rclone authorization."
        ),
    }


@router.post("/accounts/{remote_name}/reconnect")
def reconnect_account(remote_name: str):
    _require_remote(remote_name)
    result = rclone_service.reconnect_remote(remote_name)

    if not result["ok"]:
        raise HTTPException(
            status_code=400,
            detail=result.get("stderr") or result.get("error") or "Remote authorization failed.",
        )

    return {
        "ok": True,
        "stdout": result.get("stdout", ""),
        "message": "rclone reconnect command completed.",
    }


@router.get("/accounts/{remote_name}/check")
def check_account(remote_name: str):
    _require_remote(remote_name)
    return rclone_service.check_remote(remote_name)


@router.delete("/accounts/{remote_name}")
def delete_account(remote_name: str):
    _require_remote(remote_name)

    in_use = [
        folder.get("id")
        for folder in backup_service.get_folders()
        if folder.get("remote") == remote_name
    ]
    if in_use:
        raise HTTPException(
            status_code=409,
            detail="This remote is used by one or more backup folders. Remove or edit those folder rules first.",
        )

    result = rclone_service.delete_remote(remote_name)
    if not result["ok"]:
        raise HTTPException(
            status_code=400,
            detail=result.get("stderr") or result.get("error") or "Could not remove remote.",
        )

    return {"ok": True, "message": f"Remote '{remote_name}' was removed from rclone configuration."}


@router.get("/folders")
def get_folders():
    return {"folders": backup_service.get_folders()}


@router.put("/folders")
def put_folders(request: BackupFoldersUpdate):
    configured_remotes = {item["name"] for item in rclone_service.list_remotes()}
    normalized = []

    for folder in request.folders:
        if folder.remote not in configured_remotes:
            raise HTTPException(status_code=400, detail=f"Remote '{folder.remote}' is not configured.")

        source = Path(folder.source).expanduser()
        if not source.is_absolute():
            raise HTTPException(status_code=400, detail="Source folder must be an absolute path.")

        destination = folder.destination.strip().replace("\\", "/").strip("/")
        if any(part in (".", "..") for part in Path(destination).parts):
            raise HTTPException(status_code=400, detail="Destination cannot contain '.' or '..' path segments.")

        item = folder.model_dump()
        item["source"] = str(source)
        item["destination"] = destination
        normalized.append(item)

    return {"folders": backup_service.save_folders(normalized)}


@router.put("/restrictions")
def put_restrictions(request: BackupRestrictionsUpdate):
    settings = request.settings.model_dump()
    if settings["wifi_restriction_enabled"] and not settings["allowed_ssids"]:
        raise HTTPException(
            status_code=400,
            detail="Add at least one allowed Wi-Fi SSID or turn off the Wi-Fi restriction.",
        )
    return {"restrictions": backup_service.save_restrictions(settings)}


@router.post("/run")
def run_backup(request: BackupRunRequest):
    try:
        return backup_service.start_backup(request.folder_id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/jobs/{job_id}")
def get_job(job_id: str):
    return backup_service.get_job_status(job_id)


@router.get("/logs")
def get_logs(limit: int = Query(default=20, ge=1, le=100)):
    return {"logs": backup_service.get_recent_logs(limit)}


@router.get("/scheduler")
def get_scheduler():
    return scheduler_service.snapshot()


@router.put("/scheduler")
def set_scheduler(schedule: scheduler_service.Schedule):
    return scheduler_service.configure(schedule)


@router.post("/scheduler/run")
def run_schedule():
    scheduler_service.run_now()
    return {"message": "Backup requested. Refresh to check the service or inspect Backup & Cloud logs."}
