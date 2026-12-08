
import re
import subprocess
from pathlib import Path

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

router = APIRouter(
    prefix="/power-battery",
    tags=["Power & Battery"],
)

POWER_SUPPLY = Path("/sys/class/power_supply")

PROFILE_NAMES = {
    "balanced": "balanced",
    "power-saver": "power-saver",
    "performance": "performance",
}


def read_value(path: Path):
    try:
        value = path.read_text().strip()
        return value if value else None
    except (OSError, PermissionError):
        return None


def read_number(path: Path):
    value = read_value(path)

    if value is None:
        return None

    try:
        return int(value)
    except (ValueError, TypeError):
        return None


def run_command(command: list[str], timeout: int = 5):
    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )

        if result.returncode == 0:
            return result.stdout.strip()

    except (OSError, subprocess.TimeoutExpired):
        pass

    return None


def get_power_supplies():
    supplies = []

    if not POWER_SUPPLY.exists():
        return supplies

    for path in POWER_SUPPLY.iterdir():
        supply_type = read_value(path / "type")

        if not supply_type:
            continue

        supplies.append({
            "path": path,
            "name": path.name,
            "type": supply_type.lower(),
        })

    return supplies


def get_power_source(supplies):
    external_sources = []

    for supply in supplies:
        if supply["type"] not in ("mains", "usb", "usb_c"):
            continue

        online = read_number(supply["path"] / "online")

        if online is not None:
            external_sources.append({
                "name": supply["name"],
                "type": supply["type"],
                "online": bool(online),
            })

    connected = any(source["online"] for source in external_sources)

    if connected:
        status = "AC power connected"
    elif external_sources:
        status = "Running on battery"
    else:
        status = "Power source unavailable"

    return {
        "status": status,
        "connected": connected if external_sources else None,
        "sources": external_sources,
    }


def get_battery_information(supplies):
    batteries = [
        supply for supply in supplies
        if supply["type"] == "battery"
    ]

    if not batteries:
        return {
            "available": False,
            "message": "No battery detected on this system.",
        }

    results = []

    for battery in batteries:
        path = battery["path"]

        capacity = read_number(path / "capacity")
        status = read_value(path / "status")

        energy_now = read_number(path / "energy_now")
        energy_full = read_number(path / "energy_full")
        energy_design = read_number(path / "energy_full_design")

        charge_now = read_number(path / "charge_now")
        charge_full = read_number(path / "charge_full")
        charge_design = read_number(path / "charge_full_design")

        voltage_now = read_number(path / "voltage_now")
        current_now = read_number(path / "current_now")
        power_now = read_number(path / "power_now")

        if energy_now is not None and energy_full:
            percentage = round(energy_now / energy_full * 100, 1)
        elif capacity is not None:
            percentage = max(0, min(100, capacity))
        else:
            percentage = None

        health_percentage = None

        if energy_full and energy_design:
            health_percentage = round(
                energy_full / energy_design * 100, 1
            )
        elif charge_full and charge_design:
            health_percentage = round(
                charge_full / charge_design * 100, 1
            )

        if power_now is None and voltage_now and current_now:
            power_now = round(
                voltage_now * current_now / 1_000_000
            )

        if status:
            status = status.lower()

        results.append({
            "name": battery["name"],
            "manufacturer": read_value(path / "manufacturer"),
            "model": read_value(path / "model_name"),
            "technology": read_value(path / "technology"),
            "status": status,
            "percentage": percentage,
            "energy_now_uwh": energy_now,
            "energy_full_uwh": energy_full,
            "energy_design_uwh": energy_design,
            "charge_now_uah": charge_now,
            "charge_full_uah": charge_full,
            "charge_design_uah": charge_design,
            "voltage_now_uv": voltage_now,
            "current_now_ua": current_now,
            "power_now_uw": power_now,
            "health_percentage": health_percentage,
            "cycle_count": read_number(path / "cycle_count"),
            "time_to_empty_seconds": read_number(
                path / "time_to_empty"
            ),
            "time_to_full_seconds": read_number(
                path / "time_to_full"
            ),
        })

    return {
        "available": True,
        "message": None,
        "batteries": results,
    }


def get_power_profiles():
    current = run_command(["powerprofilesctl", "get"])

    available_output = run_command(["powerprofilesctl", "list"])

    if not current:
        return {
            "available": False,
            "current": None,
            "supported": [],
        }

    supported = []

    if available_output:
        for profile in PROFILE_NAMES:
            if re.search(
                rf"(?<![\w-]){re.escape(profile)}(?![\w-])",
                available_output,
            ):
                supported.append(profile)

    if current not in supported:
        supported.append(current)

    return {
        "available": True,
        "current": current,
        "supported": supported,
    }


def get_power_summary(battery, power_source):
    if not battery["available"]:
        return {
            "mode": "AC Power",
            "percentage": None,
            "status": "No battery detected",
        }

    batteries = battery["batteries"]

    if not batteries:
        return {
            "mode": "Unknown",
            "percentage": None,
            "status": "Battery information unavailable",
        }

    percentages = [
        item["percentage"]
        for item in batteries
        if item["percentage"] is not None
    ]

    status_values = [
        item["status"]
        for item in batteries
        if item["status"]
    ]

    if power_source["connected"]:
        mode = "AC Power"
    else:
        mode = "Battery Power"

    return {
        "mode": mode,
        "percentage": (
            round(sum(percentages) / len(percentages), 1)
            if percentages else None
        ),
        "status": ", ".join(status_values) if status_values else "Unknown",
    }


@router.get("/snapshot")
def get_power_battery_snapshot():
    supplies = get_power_supplies()

    power_source = get_power_source(supplies)
    battery = get_battery_information(supplies)
    profiles = get_power_profiles()

    return {
        "power_source": power_source,
        "battery": battery,
        "power_profiles": profiles,
        "summary": get_power_summary(battery, power_source),
    }


class ProfileRequest(BaseModel):
    profile: str


@router.post("/profile")
def change_power_profile(request: ProfileRequest):
    profile = request.profile.lower()

    if profile not in PROFILE_NAMES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported power profile.",
        )

    profiles = get_power_profiles()

    if not profiles["available"]:
        raise HTTPException(
            status_code=503,
            detail="Power profiles are not supported on this system.",
        )

    if profile not in profiles["supported"]:
        raise HTTPException(
            status_code=400,
            detail="This power profile is not supported by your system.",
        )

    try:
        result = subprocess.run(
            ["powerprofilesctl", "set", profile],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )

        if result.returncode != 0:
            raise HTTPException(
                status_code=500,
                detail=result.stderr.strip() or "Unable to change power profile.",
            )

    except subprocess.TimeoutExpired:
        raise HTTPException(
            status_code=504,
            detail="Changing the power profile timed out.",
        )
    except FileNotFoundError:
        raise HTTPException(
            status_code=503,
            detail="powerprofilesctl is not installed.",
        )

    return {
        "success": True,
        "profile": profile,
    }
