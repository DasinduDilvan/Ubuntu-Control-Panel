
import json
import subprocess
from datetime import datetime, timezone

import psutil
from fastapi import APIRouter

router = APIRouter(
    prefix="/storage",
    tags=["Storage"],
)


def run_command(command: list[str], timeout: int = 5):
    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )

        if result.returncode != 0 and not result.stdout:
            return None

        return result.stdout

    except (FileNotFoundError, subprocess.TimeoutExpired, OSError):
        return None


def get_lsblk_data():
    output = run_command([
        "lsblk",
        "--json",
        "--bytes",
        "--output",
        "NAME,KNAME,PATH,TYPE,SIZE,ROTA,TRAN,FSTYPE,LABEL,UUID,MOUNTPOINTS,MODEL",
    ])

    if not output:
        return []

    try:
        return json.loads(output).get("blockdevices", [])
    except (json.JSONDecodeError, AttributeError):
        return []


def get_media_type(device):
    if device.get("tran") == "nvme" or device.get("name", "").startswith("nvme"):
        return "NVMe SSD"

    if device.get("tran") == "ssd":
        return "SSD"

    if device.get("rota") == 1:
        return "HDD"

    if device.get("rota") == 0:
        return "SSD"

    return "Unknown"


def get_disk_io():
    counters = psutil.disk_io_counters(perdisk=True) or {}

    return {
        name: {
            "read_bytes": values.read_bytes,
            "write_bytes": values.write_bytes,
            "read_count": values.read_count,
            "write_count": values.write_count,
        }
        for name, values in counters.items()
    }


def get_filesystems():
    filesystems = []

    for partition in psutil.disk_partitions(all=False):
        try:
            usage = psutil.disk_usage(partition.mountpoint)

            filesystems.append({
                "device": partition.device,
                "mountpoint": partition.mountpoint,
                "filesystem": partition.fstype,
                "options": partition.opts,
                "total_bytes": usage.total,
                "used_bytes": usage.used,
                "free_bytes": usage.free,
                "usage_percent": usage.percent,
            })

        except (PermissionError, OSError):
            continue

    return filesystems


def get_smart_health(device_path):
    output = run_command(
        ["smartctl", "-H", "-j", device_path],
        timeout=6,
    )

    if not output:
        return {
            "status": "unavailable",
            "message": "SMART information is unavailable",
        }

    try:
        data = json.loads(output)
        smart_status = data.get("smart_status", {})

        if "passed" in smart_status:
            passed = smart_status["passed"]

            return {
                "status": "healthy" if passed else "warning",
                "message": (
                    "SMART health check passed"
                    if passed
                    else "SMART reports a health warning"
                ),
            }

        return {
            "status": "unavailable",
            "message": "SMART health status is not reported",
        }

    except (json.JSONDecodeError, AttributeError):
        return {
            "status": "unavailable",
            "message": "Unable to read SMART information",
        }


def build_disk(device, io_data):
    name = device.get("name", "")
    path = device.get("path") or f"/dev/{name}"
    device_type = device.get("type", "")

    partitions = []

    for child in device.get("children") or []:
        if child.get("type") != "part":
            continue

        partitions.append({
            "name": child.get("name"),
            "path": child.get("path"),
            "size_bytes": child.get("size") or 0,
            "filesystem": child.get("fstype"),
            "label": child.get("label"),
            "uuid": child.get("uuid"),
            "mountpoints": child.get("mountpoints") or [],
        })

    io = io_data.get(name, {})

    return {
        "name": name,
        "path": path,
        "model": device.get("model"),
        "transport": device.get("tran"),
        "media_type": get_media_type(device),
        "size_bytes": device.get("size") or 0,
        "partitions": partitions,
        "io": io,
        "smart": get_smart_health(path),
    }


def get_disks():
    devices = get_lsblk_data()
    io_data = get_disk_io()

    disks = []

    def collect_devices(items):
        for device in items:
            if device.get("type") == "disk":
                disks.append(build_disk(device, io_data))

            collect_devices(device.get("children") or [])

    collect_devices(devices)

    return disks


def get_storage_summary(disks, filesystems):
    total_bytes = sum(item["total_bytes"] for item in filesystems)
    used_bytes = sum(item["used_bytes"] for item in filesystems)
    free_bytes = sum(item["free_bytes"] for item in filesystems)

    usage_percent = (
        round((used_bytes / total_bytes) * 100, 1)
        if total_bytes > 0
        else 0
    )

    partition_count = sum(
        len(disk["partitions"])
        for disk in disks
    )

    return {
        "total_bytes": total_bytes,
        "used_bytes": used_bytes,
        "free_bytes": free_bytes,
        "usage_percent": usage_percent,
        "physical_disk_count": len(disks),
        "partition_count": partition_count,
        "mounted_filesystem_count": len(filesystems),
    }


@router.get("/snapshot")
def get_storage_snapshot():
    disks = get_disks()
    filesystems = get_filesystems()

    return {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "summary": get_storage_summary(disks, filesystems),
        "disks": disks,
        "filesystems": filesystems,
    }
