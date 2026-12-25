
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


StartupSource = Literal["user", "system"]


class BootOverview(BaseModel):
    checked_at: datetime
    hostname: str
    kernel: str
    architecture: str
    boot_time: datetime
    uptime_seconds: float
    uptime_human: str
    firmware_time: str | None = None
    loader_time: str | None = None
    kernel_time: str | None = None
    userspace_time: str | None = None
    total_boot_time: str | None = None
    boot_analysis: str | None = None


class StartupApplication(BaseModel):
    id: str
    name: str
    command: str | None = None
    comment: str | None = None
    enabled: bool
    source: StartupSource
    path: str
    hidden: bool = False
    user_managed: bool


class StartupApplicationList(BaseModel):
    total: int
    enabled: int
    disabled: int
    applications: list[StartupApplication] = Field(default_factory=list)


class ServiceStartupEntry(BaseModel):
    manageable: bool
    name: str
    state: str
    preset: str | None = None
    enabled: bool
    description: str | None = None


class ServiceStartupList(BaseModel):
    total: int
    enabled: int
    disabled: int
    masked: int
    services: list[ServiceStartupEntry] = Field(default_factory=list)


class BootServiceTiming(BaseModel):
    service: str
    duration: str
    duration_seconds: float | None = None


class BootServiceTimingList(BaseModel):
    total: int
    services: list[BootServiceTiming] = Field(default_factory=list)


class FailedBootService(BaseModel):
    name: str
    load_state: str
    active_state: str
    sub_state: str
    description: str | None = None


class FailedBootServiceList(BaseModel):
    total: int
    services: list[FailedBootService] = Field(default_factory=list)


class BootHistoryEntry(BaseModel):
    boot_offset: str
    boot_id: str
    period: str


class BootHistoryList(BaseModel):
    total: int
    boots: list[BootHistoryEntry] = Field(default_factory=list)


class ShutdownHistoryEntry(BaseModel):
    event: str
    details: str


class ShutdownHistoryList(BaseModel):
    total: int
    events: list[ShutdownHistoryEntry] = Field(default_factory=list)


class KernelInfo(BaseModel):
    kernel: str
    architecture: str
    command_line: str
    grub_settings: dict[str, str] = Field(default_factory=dict)
    grub_config_path: str = "/etc/default/grub"


class BootLogEntry(BaseModel):
    message: str


class BootLogsResponse(BaseModel):
    boot: str
    total: int
    logs: list[BootLogEntry] = Field(default_factory=list)
    message: str | None = None


class StartupBootSnapshot(BaseModel):
    overview: BootOverview
    startup_applications: int
    enabled_services: int
    failed_services: int
    slow_services: list[BootServiceTiming] = Field(default_factory=list)
    recent_boots: int
