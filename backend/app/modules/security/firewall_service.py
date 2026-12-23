
from __future__ import annotations

import re
import shutil
import subprocess
import threading
import time

from app.modules.security.schemas import (
    FirewallInfo,
    FirewallRule,
    FirewallRuleCreate,
    FirewallActionResponse,
)


class FirewallError(Exception):
    pass


CACHE_TTL_SECONDS = 5
COMMAND_TIMEOUT_SECONDS = 30

_cache_lock = threading.Lock()
_cached_firewall_info: FirewallInfo | None = None
_cached_at = 0.0


# ---------------------------------------------------------
# Executables and command execution
# ---------------------------------------------------------

def _executable(name: str) -> str:
    path = shutil.which(name)

    if not path:
        raise FirewallError(f"Required executable '{name}' was not found.")

    return path


def _execute(command: list[str]) -> subprocess.CompletedProcess[str]:
    try:
        return subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=COMMAND_TIMEOUT_SECONDS,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise FirewallError("The firewall command timed out.") from exc
    except OSError as exc:
        raise FirewallError(str(exc)) from exc


def _run_ufw_admin(args: list[str]) -> str:
    command = [
        _executable("pkexec"),
        _executable("ufw"),
        *args,
    ]

    result = _execute(command)

    if result.returncode != 0:
        message = result.stderr.strip() or result.stdout.strip()
        raise FirewallError(
            message or "UFW operation failed or was cancelled."
        )

    return result.stdout.strip()


# ---------------------------------------------------------
# Cache
# ---------------------------------------------------------

def _invalidate_cache() -> None:
    global _cached_firewall_info, _cached_at

    with _cache_lock:
        _cached_firewall_info = None
        _cached_at = 0.0


# ---------------------------------------------------------
# Parse default policies
# ---------------------------------------------------------

def _parse_default(
    default_text: str,
    direction: str,
) -> str | None:

    match = re.search(
        rf"\b([a-zA-Z]+)\s*\({direction}\)",
        default_text,
        re.IGNORECASE,
    )

    return match.group(1).lower() if match else None


# ---------------------------------------------------------
# Parse firewall rules
# ---------------------------------------------------------

def _parse_firewall_rules(output: str) -> list[FirewallRule]:
    rules: list[FirewallRule] = []

    for raw_line in output.splitlines():
        line = raw_line.strip()

        if not line:
            continue

        # Support both:
        # [ 1] 80/tcp ALLOW IN 192.168.0.0/21
        # 80/tcp ALLOW IN 192.168.0.0/21

        numbered_match = re.match(
            r"^\[\s*(\d+)\s*\]\s*(.+)$",
            line,
        )

        if numbered_match:
            rule_number = int(numbered_match.group(1))
            rule_text = numbered_match.group(2).strip()
        else:
            rule_number = None
            rule_text = line

        # Extract action and direction.
        action_match = re.search(
            r"\s+(ALLOW|DENY|REJECT|LIMIT)\s+(IN|OUT)\s+",
            rule_text,
            re.IGNORECASE,
        )

        if not action_match:
            continue

        destination = rule_text[:action_match.start()].strip()
        action = action_match.group(1).upper()
        direction = action_match.group(2).upper()
        source = rule_text[action_match.end():].strip()

        # Remove optional trailing comments.
        source = re.split(
            r"\s+#\s*",
            source,
            maxsplit=1,
        )[0].strip()

        if not destination or not source:
            continue

        # Assign sequential numbers when UFW returns unnumbered rules.
        if rule_number is None:
            rule_number = len(rules) + 1

        rules.append(
            FirewallRule(
                number=rule_number,
                to=destination,
                action=f"{action} {direction}",
                from_address=source,
            )
        )

    return rules


# ---------------------------------------------------------
# Parse complete firewall information
# ---------------------------------------------------------

def _parse_firewall_info(output: str) -> FirewallInfo:

    status_match = re.search(
        r"^\s*Status:\s*(active|inactive)\s*$",
        output,
        re.IGNORECASE | re.MULTILINE,
    )

    if not status_match:
        raise FirewallError(
            "Could not identify the firewall status in UFW output."
        )

    status = status_match.group(1).lower()

    default_match = re.search(
        r"^\s*Default:\s*(.+?)\s*$",
        output,
        re.IGNORECASE | re.MULTILINE,
    )

    default_incoming = None
    default_outgoing = None

    if default_match:
        default_text = default_match.group(1)

        default_incoming = _parse_default(
            default_text,
            "incoming",
        )

        default_outgoing = _parse_default(
            default_text,
            "outgoing",
        )

    rules = _parse_firewall_rules(output)

    return FirewallInfo(
        installed=True,
        status=status,
        enabled=status == "active",
        default_incoming=default_incoming,
        default_outgoing=default_outgoing,
        rules=rules,
        message=None,
    )


# ---------------------------------------------------------
# Get firewall information
# ---------------------------------------------------------

def get_firewall_info() -> FirewallInfo:
    global _cached_firewall_info, _cached_at

    with _cache_lock:
        now = time.monotonic()

        if (
            _cached_firewall_info is not None
            and now - _cached_at < CACHE_TTL_SECONDS
        ):
            return _cached_firewall_info.model_copy(deep=True)

        if not shutil.which("ufw"):
            return FirewallInfo(
                installed=False,
                status="unknown",
                enabled=False,
                rules=[],
                message="UFW is not installed.",
            )

        try:
            # One privileged command.
            # The verbose output includes default policies and rules.
            output = _run_ufw_admin(
                ["status", "verbose"]
            )

            firewall = _parse_firewall_info(output)

            _cached_firewall_info = firewall
            _cached_at = time.monotonic()

            return firewall.model_copy(deep=True)

        except FirewallError as exc:
            return FirewallInfo(
                installed=True,
                status="unknown",
                enabled=False,
                rules=[],
                message=str(exc),
            )


# ---------------------------------------------------------
# Build rule arguments
# ---------------------------------------------------------

def _build_rule_arguments(
    payload: FirewallRuleCreate,
) -> list[str]:

    arguments = [payload.action]

    if payload.source:
        arguments.extend([
            "from",
            payload.source,
            "to",
            "any",
            "port",
            str(payload.port),
            "proto",
            payload.protocol,
        ])
    else:
        arguments.append(
            f"{payload.port}/{payload.protocol}"
        )

    return arguments


# ---------------------------------------------------------
# Create rule
# ---------------------------------------------------------

def create_firewall_rule(
    payload: FirewallRuleCreate,
) -> FirewallActionResponse:

    _run_ufw_admin(
        _build_rule_arguments(payload)
    )

    _invalidate_cache()

    return FirewallActionResponse(
        success=True,
        message="Firewall rule created successfully.",
    )


# ---------------------------------------------------------
# Delete rule
# ---------------------------------------------------------

def delete_firewall_rule(
    rule_number: int,
) -> FirewallActionResponse:

    if rule_number < 1:
        raise FirewallError("Invalid firewall rule number.")

    firewall = get_firewall_info()

    if firewall.status == "unknown":
        raise FirewallError(
            firewall.message or "Could not read firewall rules."
        )

    if not any(
        rule.number == rule_number
        for rule in firewall.rules
    ):
        raise FirewallError("Firewall rule does not exist.")

    _run_ufw_admin([
        "--force",
        "delete",
        str(rule_number),
    ])

    _invalidate_cache()

    return FirewallActionResponse(
        success=True,
        message="Firewall rule deleted successfully.",
    )


# ---------------------------------------------------------
# Edit rule
# ---------------------------------------------------------

def edit_firewall_rule(
    rule_number: int,
    payload: FirewallRuleCreate,
) -> FirewallActionResponse:

    if rule_number < 1:
        raise FirewallError("Invalid firewall rule number.")

    firewall = get_firewall_info()

    if firewall.status == "unknown":
        raise FirewallError(
            firewall.message or "Could not read firewall rules."
        )

    old_rule = next(
        (
            rule
            for rule in firewall.rules
            if rule.number == rule_number
        ),
        None,
    )

    if old_rule is None:
        raise FirewallError("Firewall rule does not exist.")

    _run_ufw_admin([
        "--force",
        "delete",
        str(rule_number),
    ])

    try:
        _run_ufw_admin(
            _build_rule_arguments(payload)
        )
    except FirewallError as exc:
        _invalidate_cache()

        raise FirewallError(
            "The old rule was deleted, but the replacement "
            f"could not be created. Please check your rules. {exc}"
        ) from exc

    _invalidate_cache()

    return FirewallActionResponse(
        success=True,
        message="Firewall rule updated successfully.",
    )


# ---------------------------------------------------------
# Enable / Disable firewall
# ---------------------------------------------------------

def set_firewall_enabled(
    enabled: bool,
) -> FirewallActionResponse:

    if enabled:
        _run_ufw_admin([
            "--force",
            "enable",
        ])

        message = "UFW firewall enabled successfully."

    else:
        _run_ufw_admin([
            "--force",
            "disable",
        ])

        message = "UFW firewall disabled successfully."

    _invalidate_cache()

    return FirewallActionResponse(
        success=True,
        message=message,
    )
