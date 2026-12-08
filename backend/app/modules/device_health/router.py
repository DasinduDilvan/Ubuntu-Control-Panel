
import json
import platform
import shutil
import socket
import subprocess
from pathlib import Path

import psutil
from fastapi import APIRouter

router = APIRouter(
    prefix="/device-health",
    tags=["Device Health"],
)


def read_file(path: str) -> str | None:
    try:
        value = Path(path).read_text().strip()
        return value if value else None
    except (OSError, PermissionError):
        return None


def run_command(command: list[str], timeout: int = 5) -> str | None:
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


def get_system_overview() -> dict:
    cpu_info = {}

    cpu_model = read_file("/proc/cpuinfo")
    if cpu_model:
        for line in cpu_model.splitlines():
            if line.lower().startswith("model name"):
                cpu_info["model"] = line.split(":", 1)[-1].strip()
                break

    memory = psutil.virtual_memory()

    return {
        "hostname": socket.gethostname(),
        "manufacturer": read_file("/sys/class/dmi/id/sys_vendor"),
        "model": read_file("/sys/class/dmi/id/product_name"),
        "bios_version": read_file("/sys/class/dmi/id/bios_version"),
        "bios_date": read_file("/sys/class/dmi/id/bios_date"),
        "architecture": platform.machine(),
        "operating_system": platform.platform(),
        "kernel": platform.release(),
        "processor": cpu_info.get("model", platform.processor() or "Unknown"),
        "logical_cores": psutil.cpu_count(logical=True),
        "physical_cores": psutil.cpu_count(logical=False),
        "memory_total_bytes": memory.total,
    }


def get_temperatures() -> list[dict]:
    results = []

    try:
        sensors = psutil.sensors_temperatures(fahrenheit=False)
    except (AttributeError, OSError):
        sensors = {}

    for sensor_name, readings in sensors.items():
        for reading in readings:
            current = reading.current

            if current is None:
                continue

            label = reading.label or sensor_name

            results.append({
                "sensor": sensor_name,
                "label": label,
                "current_celsius": round(current, 1),
                "high_celsius": (
                    round(reading.high, 1)
                    if reading.high is not None else None
                ),
                "critical_celsius": (
                    round(reading.critical, 1)
                    if reading.critical is not None else None
                ),
            })

    return results


def get_fans() -> list[dict]:
    results = []

    try:
        sensors = psutil.sensors_fans()
    except (AttributeError, OSError):
        sensors = {}

    for sensor_name, readings in sensors.items():
        for reading in readings:
            results.append({
                "sensor": sensor_name,
                "label": reading.label or sensor_name,
                "speed_rpm": reading.current,
            })

    return results


def get_disks() -> list[dict]:
    disks = []

    output = run_command([
        "lsblk",
        "--json",
        "--bytes",
        "--output",
        "NAME,MODEL,SIZE,TYPE,TRAN,ROTA",
    ])

    if not output:
        return disks

    try:
        devices = json.loads(output).get("blockdevices", [])
    except (json.JSONDecodeError, AttributeError):
        return disks

    for device in devices:
        if device.get("type") != "disk":
            continue

        disks.append({
            "name": device.get("name"),
            "model": (device.get("model") or "").strip() or "Unknown",
            "size_bytes": device.get("size"),
            "transport": device.get("tran"),
            "rotational": device.get("rota"),
            "smart_status": "unavailable",
            "smart_message": "SMART status has not been checked.",
        })

    return disks


def get_smart_status(disks: list[dict]) -> list[dict]:
    if not shutil.which("smartctl"):
        return disks

    scan = run_command(["sudo", "-n", "smartctl", "--scan"])
    if not scan:
        for disk in disks:
            disk["smart_message"] = (
                "SMART information unavailable. "
                "smartctl permission may be required."
            )
        return disks

    scanned_devices = []

    for line in scan.splitlines():
        parts = line.split()
        if parts:
            scanned_devices.append(parts[0])

    for disk in disks:
        device_path = f"/dev/{disk['name']}"

        if device_path not in scanned_devices:
            disk["smart_message"] = (
                "SMART scan did not identify this device."
            )
            continue

        output = run_command([
            "sudo",
            "-n",
            "smartctl",
            "-H",
            "-j",
            device_path,
        ])

        if not output:
            disk["smart_message"] = (
                "SMART status unavailable. "
                "Administrator permission may be required."
            )
            continue

        try:
            data = json.loads(output)
            smart = data.get("smart_status", {})
            passed = smart.get("passed")

            if passed is True:
                disk["smart_status"] = "healthy"
                disk["smart_message"] = "SMART health check passed."
            elif passed is False:
                disk["smart_status"] = "warning"
                disk["smart_message"] = "SMART health check reported a failure."
            else:
                disk["smart_message"] = (
                    "The drive did not provide a clear SMART health result."
                )

        except (json.JSONDecodeError, AttributeError):
            disk["smart_message"] = "Unable to read SMART information."

    return disks


def get_hardware_components() -> list[dict]:
    components = []

    cpu = platform.processor()
    components.append({
        "name": "Processor",
        "model": cpu or "Information unavailable",
        "status": "detected" if cpu else "unavailable",
    })

    components.append({
        "name": "Memory",
        "model": f"{round(psutil.virtual_memory().total / (1024 ** 3), 2)} GB",
        "status": "detected",
    })

    gpu_output = run_command(["lspci"])
    gpu_lines = []

    if gpu_output:
        gpu_lines = [
            line for line in gpu_output.splitlines()
            if "vga compatible controller" in line.lower()
            or "3d controller" in line.lower()
            or "display controller" in line.lower()
        ]

    if gpu_lines:
        for index, gpu in enumerate(gpu_lines, start=1):
            components.append({
                "name": f"Graphics {index}",
                "model": gpu.split(":", 2)[-1].strip(),
                "status": "detected",
            })
    else:
        components.append({
            "name": "Graphics",
            "model": "Information unavailable",
            "status": "unavailable",
        })

    board = read_file("/sys/class/dmi/id/board_name")
    components.append({
        "name": "Motherboard",
        "model": board or "Information unavailable",
        "status": "detected" if board else "unavailable",
    })

    return components


def get_alerts(
    temperatures: list[dict],
    disks: list[dict],
) -> list[dict]:
    alerts = []

    for sensor in temperatures:
        current = sensor["current_celsius"]

        if current >= 95:
            alerts.append({
                "severity": "critical",
                "title": f"High temperature: {sensor['label']}",
                "message": f"Sensor temperature is {current} °C.",
            })
        elif current >= 85:
            alerts.append({
                "severity": "warning",
                "title": f"Elevated temperature: {sensor['label']}",
                "message": f"Sensor temperature is {current} °C.",
            })

    for disk in disks:
        if disk["smart_status"] == "warning":
            alerts.append({
                "severity": "critical",
                "title": f"Disk health warning: {disk['name']}",
                "message": disk["smart_message"],
            })

    return alerts


@router.get("/snapshot")
def device_health_snapshot():
    overview = get_system_overview()
    temperatures = get_temperatures()
    fans = get_fans()
    disks = get_smart_status(get_disks())
    components = get_hardware_components()
    alerts = get_alerts(temperatures, disks)

    return {
        "overview": overview,
        "temperatures": temperatures,
        "fans": fans,
        "disks": disks,
        "components": components,
        "alerts": alerts,
    }
