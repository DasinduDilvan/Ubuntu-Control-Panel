
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


# ------------------------------------------
# Running Applications
# ------------------------------------------

class ProcessInfo(BaseModel):
    pid: int
    name: str
    username: str | None = None
    status: str
    cpu_percent: float
    memory_percent: float
    memory_mb: float
    command: str | None = None


class ProcessListResponse(BaseModel):
    total: int
    processes: list[ProcessInfo]
    updated_at: datetime


class ProcessActionResponse(BaseModel):
    success: bool
    pid: int
    message: str


# ------------------------------------------
# Installed Applications
# ------------------------------------------

class InstalledApplication(BaseModel):
    id: str
    name: str
    comment: str | None = None
    version: str | None = None
    icon: str | None = None
    category: str | None = None
    source: Literal["apt", "snap", "flatpak", "desktop"]
    executable: str | None = None
    desktop_file: str | None = None
    can_launch: bool = False


class InstalledApplicationListResponse(BaseModel):
    total: int
    applications: list[InstalledApplication]
    updated_at: datetime


class ApplicationActionResponse(BaseModel):
    success: bool
    application_id: str
    message: str


# ------------------------------------------
# Startup Applications
# ------------------------------------------

class StartupApplication(BaseModel):
    id: str
    name: str
    comment: str | None = None
    command: str
    enabled: bool
    hidden: bool = False
    source: Literal["user", "system"]


class StartupApplicationListResponse(BaseModel):
    total: int
    applications: list[StartupApplication]


class StartupApplicationCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    command: str = Field(min_length=1, max_length=500)
    comment: str | None = Field(default=None, max_length=250)
    enabled: bool = True


class StartupApplicationUpdate(BaseModel):
    enabled: bool


# ------------------------------------------
# Application Updates
# ------------------------------------------

class PackageUpdate(BaseModel):
    name: str
    current_version: str | None = None
    available_version: str | None = None
    source: Literal["apt", "snap", "flatpak"]


class PackageManagerStatus(BaseModel):
    manager: Literal["apt", "snap", "flatpak"]
    installed: bool
    update_count: int
    message: str | None = None


class UpdateCheckResponse(BaseModel):
    checked_at: datetime
    total_updates: int
    managers: list[PackageManagerStatus]
    updates: list[PackageUpdate]


class UpdateInstallRequest(BaseModel):
    packages: list[str] = Field(min_length=1, max_length=100)
    source: Literal["apt", "snap", "flatpak"]


class UpdateInstallResponse(BaseModel):
    success: bool
    message: str
    output: str | None = None


# ------------------------------------------
# Applications Dashboard
# ------------------------------------------

class ApplicationsSnapshot(BaseModel):
    running_count: int
    installed_count: int
    startup_count: int
    available_updates: int
    updated_at: datetime
