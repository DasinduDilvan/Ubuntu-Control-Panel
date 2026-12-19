
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


PackageSource = Literal["apt", "snap", "flatpak"]


class PackageUpdate(BaseModel):
    name: str
    current_version: str | None = None
    available_version: str | None = None
    source: PackageSource
    is_security: bool = False


class PackageManagerStatus(BaseModel):
    manager: PackageSource
    installed: bool
    update_count: int
    message: str | None = None


class UpdateCheckResponse(BaseModel):
    checked_at: datetime
    total_updates: int
    security_updates: int
    managers: list[PackageManagerStatus]
    updates: list[PackageUpdate]


class UpdateSnapshot(BaseModel):
    total_updates: int
    security_updates: int
    apt_updates: int
    snap_updates: int
    flatpak_updates: int
    checked_at: datetime | None = None


class UpdateCheckRequest(BaseModel):
    refresh_metadata: bool = False


class UpdateInstallRequest(BaseModel):
    source: PackageSource
    packages: list[str] = Field(min_length=1, max_length=100)
    confirm: bool = False


class UpdateInstallResponse(BaseModel):
    success: bool
    message: str
    output: str | None = None


class UpdateHistoryEntry(BaseModel):
    id: str
    source: PackageSource
    packages: list[str]
    success: bool
    message: str
    completed_at: datetime
