
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator


# ---------------------------------------------------------
# Security checks
# ---------------------------------------------------------

class SecurityCheck(BaseModel):
    id: str
    name: str
    status: Literal["active", "inactive", "warning", "unknown"]
    description: str
    recommendation: str | None = None


# ---------------------------------------------------------
# Firewall
# ---------------------------------------------------------

FirewallAction = Literal["allow", "deny", "limit"]
FirewallProtocol = Literal["tcp", "udp"]


class FirewallRule(BaseModel):
    number: int | None = None
    to: str
    action: str
    from_address: str


class FirewallInfo(BaseModel):
    installed: bool
    status: str
    enabled: bool
    default_incoming: str | None = None
    default_outgoing: str | None = None
    rules: list[FirewallRule] = Field(default_factory=list)
    message: str | None = None


class FirewallRuleCreate(BaseModel):
    port: int = Field(ge=1, le=65535)
    action: FirewallAction = "allow"
    protocol: FirewallProtocol = "tcp"
    source: str | None = None

    @field_validator("source")
    @classmethod
    def validate_source(cls, value: str | None) -> str | None:
        if value is None or value.strip().lower() in {"", "anywhere"}:
            return None

        import ipaddress

        try:
            ipaddress.ip_network(value.strip(), strict=False)
        except ValueError as exc:
            raise ValueError(
                "Source must be a valid IP address or CIDR network."
            ) from exc

        return value.strip()


class FirewallActionResponse(BaseModel):
    success: bool
    message: str


# ---------------------------------------------------------
# Protection services
# ---------------------------------------------------------

class ProtectionServiceInfo(BaseModel):
    id: str
    name: str
    installed: bool
    status: str
    enabled: bool | None = None
    description: str
    recommendation: str | None = None


# ---------------------------------------------------------
# Automatic updates
# ---------------------------------------------------------

class AutomaticUpdatesInfo(BaseModel):
    timer_active: bool = False
    installed: bool
    active: bool
    enabled: bool | None = None
    description: str
    recommendation: str | None = None


# ---------------------------------------------------------
# Security snapshot
# ---------------------------------------------------------

class SecuritySnapshot(BaseModel):
    checked_at: datetime
    security_score: int
    security_level: Literal["good", "moderate", "low", "unknown"]
    checks: list[SecurityCheck]
    firewall: FirewallInfo
    protection_services: list[ProtectionServiceInfo]
    automatic_updates: AutomaticUpdatesInfo
