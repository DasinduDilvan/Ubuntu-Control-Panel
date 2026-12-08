
from datetime import datetime, timezone

import psutil
from fastapi import APIRouter

router = APIRouter(prefix="/monitoring", tags=["Monitoring"])


@router.get("/snapshot")
def get_monitoring_snapshot():
    # CPU
    cpu_frequency = psutil.cpu_freq()

    cpu = {
        "usage_percent": psutil.cpu_percent(interval=None),
        "per_core_usage": psutil.cpu_percent(interval=None, percpu=True),
        "logical_cores": psutil.cpu_count(logical=True) or 0,
        "physical_cores": psutil.cpu_count(logical=False) or 0,
        "frequency_current_mhz": (
            cpu_frequency.current if cpu_frequency else 0
        ),
        "frequency_max_mhz": (
            cpu_frequency.max if cpu_frequency else 0
        ),
    }

    # Memory
    memory_info = psutil.virtual_memory()
    swap_info = psutil.swap_memory()

    memory = {
        "total_bytes": memory_info.total,
        "used_bytes": memory_info.used,
        "available_bytes": memory_info.available,
        "usage_percent": memory_info.percent,
        "swap_total_bytes": swap_info.total,
        "swap_used_bytes": swap_info.used,
        "swap_percent": swap_info.percent,
    }

    # Disk
    disk_info = psutil.disk_usage("/")
    disk_io = psutil.disk_io_counters()

    disk = {
        "total_bytes": disk_info.total,
        "used_bytes": disk_info.used,
        "free_bytes": disk_info.free,
        "usage_percent": disk_info.percent,
        "read_bytes": disk_io.read_bytes if disk_io else 0,
        "write_bytes": disk_io.write_bytes if disk_io else 0,
        "read_count": disk_io.read_count if disk_io else 0,
        "write_count": disk_io.write_count if disk_io else 0,
    }

    # Network interfaces
    network = []

    interface_stats = psutil.net_if_stats()
    interface_counters = psutil.net_io_counters(pernic=True)

    for interface_name, counters in interface_counters.items():
        stats = interface_stats.get(interface_name)

        network.append({
            "name": interface_name,
            "is_up": stats.isup if stats else False,
            "speed_mbps": stats.speed if stats else 0,
            "bytes_sent": counters.bytes_sent,
            "bytes_received": counters.bytes_recv,
            "packets_sent": counters.packets_sent,
            "packets_received": counters.packets_recv,
            "errors_in": counters.errin,
            "errors_out": counters.errout,
        })

    return {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "cpu": cpu,
        "memory": memory,
        "disk": disk,
        "network": network,
    }
