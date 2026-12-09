from typing import Literal
from pydantic import BaseModel, Field, field_validator


class RemoteCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    provider: Literal["drive"] = "drive"


class BackupFolder(BaseModel):
    id: str | None = None
    source: str = Field(min_length=1, max_length=4096)
    remote: str = Field(min_length=1, max_length=100)
    destination: str = Field(min_length=1, max_length=4096)
    enabled: bool = True
    exclude_patterns: list[str] = Field(default_factory=list)

    @field_validator("exclude_patterns")
    @classmethod
    def clean_exclude_patterns(cls, values: list[str]) -> list[str]:
        if len(values) > 100:
            raise ValueError("A maximum of 100 exclude patterns is allowed.")
        return [value.strip() for value in values if value.strip()]


class BackupFoldersUpdate(BaseModel):
    folders: list[BackupFolder] = Field(default_factory=list)


class BackupRestrictions(BaseModel):
    wifi_restriction_enabled: bool = False
    allowed_ssids: list[str] = Field(default_factory=list)
    ac_power_only: bool = False

    @field_validator("allowed_ssids")
    @classmethod
    def clean_ssids(cls, values: list[str]) -> list[str]:
        if len(values) > 50:
            raise ValueError("A maximum of 50 Wi-Fi networks is allowed.")
        return list(dict.fromkeys(value.strip() for value in values if value.strip()))


class BackupRestrictionsUpdate(BaseModel):
    settings: BackupRestrictions


class BackupRunRequest(BaseModel):
    folder_id: str = Field(min_length=1)
