
import platform
import time

import psutil
from fastapi import APIRouter

router = APIRouter(prefix="/overview", tags=["Overview"])


@router.get("/")
def get_system_overview():
    memory = psutil.virtual_memory()
    disk = psutil.disk_usage("/")
    cpu_percent = psutil.cpu_percent(interval=0.3)

    boot_time = psutil.boot_time()
    uptime_seconds = int(time.time() - boot_time)

    return {
        "system": {
            "hostname": platform.node(),
            "operating_system": platform.system(),
            "kernel_version": platform.release(),
            "architecture": platform.machine(),
        },
        "cpu": {
            "usage_percent": cpu_percent,
            "logical_cores": psutil.cpu_count(logical=True),
            "physical_cores": psutil.cpu_count(logical=False),
        },
        "memory": {
            "total_bytes": memory.total,
            "used_bytes": memory.used,
            "available_bytes": memory.available,
            "usage_percent": memory.percent,
        },
        "disk": {
            "total_bytes": disk.total,
            "used_bytes": disk.used,
            "free_bytes": disk.free,
            "usage_percent": disk.percent,
        },
        "uptime_seconds": uptime_seconds,
    }
