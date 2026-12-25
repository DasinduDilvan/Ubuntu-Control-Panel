import subprocess
from typing import Literal

from fastapi import APIRouter, HTTPException, status

from app.modules.security.firewall_service import (
    create_firewall_rule,
    delete_firewall_rule,
    edit_firewall_rule,
    get_firewall_info,
    set_firewall_enabled,
)
from app.modules.security.schemas import (
    FirewallActionResponse,
    FirewallInfo,
    FirewallRuleCreate,
    FirewallRule,
    SecuritySnapshot,
)
from app.modules.security.security_service import get_security_snapshot


router = APIRouter(
    prefix="/api/security",
    tags=["Security"],
)


@router.get(
    "/snapshot",
    response_model=SecuritySnapshot,
)
def security_snapshot():
    try:
        return get_security_snapshot()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Unable to retrieve security information: {exc}",
        ) from exc


@router.get(
    "/firewall",
    response_model=FirewallInfo,
)
def firewall_information():
    try:
        return get_firewall_info()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Unable to retrieve firewall information: {exc}",
        ) from exc


@router.post(
    "/firewall/rules",
    response_model=FirewallActionResponse,
)
def add_firewall_rule(rule: FirewallRuleCreate):
    try:
        result = create_firewall_rule(rule)

        if not result.success:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=result.message,
            )

        return result

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc


@router.put(
    "/firewall/rules/{rule_number}",
    response_model=FirewallActionResponse,
)
def update_firewall_rule(
    rule_number: int,
    rule: FirewallRuleCreate,
    expected: FirewallRule,
):
    if rule_number < 1:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid firewall rule number.",
        )

    try:
        result = edit_firewall_rule(rule_number, rule, expected)

        if not result.success:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=result.message,
            )

        return result

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc


@router.delete(
    "/firewall/rules/{rule_number}",
    response_model=FirewallActionResponse,
)
def remove_firewall_rule(rule_number: int, expected: FirewallRule):
    if rule_number < 1:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid firewall rule number.",
        )

    result = delete_firewall_rule(rule_number, expected)

    if not result.success:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=result.message,
        )

    return result


@router.post(
    "/firewall/enable",
    response_model=FirewallActionResponse,
)
def enable_firewall():
    result = set_firewall_enabled(True)

    if not result.success:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=result.message,
        )

    return result


@router.post(
    "/firewall/disable",
    response_model=FirewallActionResponse,
)
def disable_firewall():
    result = set_firewall_enabled(False)

    if not result.success:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=result.message,
        )

    return result


@router.post("/automatic/{action}")
def automatic_updates(action: Literal["enable", "disable", "install"]):
    if action == "install":
        command = ["pkexec", "/usr/bin/apt-get", "install", "-y", "unattended-upgrades"]
    else:
        command = ["systemctl", action, "--now", "apt-daily-upgrade.timer"]
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=180)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise HTTPException(503, "System operation unavailable or timed out.") from exc
    if result.returncode:
        raise HTTPException(400, result.stderr.strip()[-400:] or "Change cancelled or failed.")
    return {"message": "Automatic updates operation completed."}
