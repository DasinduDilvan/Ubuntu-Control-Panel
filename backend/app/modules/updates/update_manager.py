
from datetime import datetime, timezone
import shutil

from app.modules.updates.apt_service import check_apt_updates
from app.modules.updates.snap_service import check_snap_updates
from app.modules.updates.flatpak_service import check_flatpak_updates

from app.modules.updates.schemas import (
    PackageManagerStatus,
    UpdateCheckResponse,
    UpdateSnapshot,
)


def check_all_updates() -> UpdateCheckResponse:
    """Check available updates from all supported package managers."""

    apt_updates, apt_error = check_apt_updates()
    snap_updates, snap_error = check_snap_updates()
    flatpak_updates, flatpak_error = check_flatpak_updates()

    all_updates = apt_updates + snap_updates + flatpak_updates

    managers = [
        PackageManagerStatus(
            manager="apt",
            installed=shutil.which("apt") is not None,
            update_count=len(apt_updates),
            message=apt_error,
        ),
        PackageManagerStatus(
            manager="snap",
            installed=shutil.which("snap") is not None,
            update_count=len(snap_updates),
            message=snap_error,
        ),
        PackageManagerStatus(
            manager="flatpak",
            installed=shutil.which("flatpak") is not None,
            update_count=len(flatpak_updates),
            message=flatpak_error,
        ),
    ]

    return UpdateCheckResponse(
        checked_at=datetime.now(timezone.utc),
        total_updates=len(all_updates),
        security_updates=sum(
            update.is_security for update in all_updates
        ),
        managers=managers,
        updates=all_updates,
    )


def get_update_snapshot() -> UpdateSnapshot:
    """Build a summary from a fresh update check."""

    result = check_all_updates()

    counts = {
        manager.manager: manager.update_count
        for manager in result.managers
    }

    return UpdateSnapshot(
        total_updates=result.total_updates,
        security_updates=result.security_updates,
        apt_updates=counts.get("apt", 0),
        snap_updates=counts.get("snap", 0),
        flatpak_updates=counts.get("flatpak", 0),
        checked_at=result.checked_at,
    )
