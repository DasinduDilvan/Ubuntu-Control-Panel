
from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class ServiceInfo(BaseModel):
    id: str
    name: str
    description: str | None = None
    load_state: str
    active_state: str
    sub_state: str
    startup_enabled: bool | None = None
    service_type: str | None = None
    is_system_service: bool = True


class ServiceListResponse(BaseModel):
    total: int
    running: int
    stopped: int
    failed: int
    services: list[ServiceInfo]
    updated_at: datetime


class ServiceDetail(ServiceInfo):
    actions: list[str]
    fragment_path: str | None = None
    main_pid: int | None = None
    user: str | None = None
    memory_bytes: int | None = None
    active_enter_timestamp: str | None = None


class ServiceActionResponse(BaseModel):
    success: bool
    service_id: str
    action: Literal["start", "stop", "restart", "reload", "enable", "disable"]
    message: str


class ServiceLogEntry(BaseModel):
    timestamp: str | None = None
    message: str


class ServiceLogsResponse(BaseModel):
    service_id: str
    total: int
    logs: list[ServiceLogEntry]
