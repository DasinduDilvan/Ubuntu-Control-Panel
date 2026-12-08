
import ipaddress
import re
import subprocess
import socket
from datetime import datetime, timezone
from pathlib import Path

import psutil
from fastapi import APIRouter

router = APIRouter(
    prefix="/network",
    tags=["Network"],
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

        if result.returncode != 0:
            return None

        return result.stdout.strip()

    except (FileNotFoundError, subprocess.TimeoutExpired, OSError):
        return None


def get_default_gateway():
    try:
        with open("/proc/net/route", "r", encoding="utf-8") as file:
            next(file)

            for line in file:
                fields = line.split()

                if len(fields) < 8:
                    continue

                interface, destination, gateway, flags = (
                    fields[0], fields[1], fields[2], fields[3]
                )

                if destination != "00000000":
                    continue

                if not (int(flags, 16) & 0x2):
                    continue

                gateway_ip = ipaddress.IPv4Address(
                    bytes.fromhex(gateway)[::-1]
                )

                return {
                    "interface": interface,
                    "address": str(gateway_ip),
                }

    except (OSError, ValueError, IndexError):
        pass

    return None


def get_network_manager_devices():
    output = run_command([
        "nmcli",
        "-t",
        "-f",
        "DEVICE,TYPE,STATE,CONNECTION",
        "device",
        "status",
    ])

    devices = {}

    if not output:
        return devices

    for line in output.splitlines():
        fields = line.split(":", 3)

        if len(fields) < 4:
            continue

        device, device_type, state, connection = fields

        devices[device] = {
            "type": device_type,
            "state": state,
            "connection": connection or None,
        }

    return devices


def get_wifi_interfaces():
    output = run_command(["iw", "dev"])

    if not output:
        return []

    interfaces = []

    for line in output.splitlines():
        match = re.match(r"\s*Interface\s+(.+)", line)

        if match:
            interfaces.append(match.group(1).strip())

    return interfaces


def get_wifi_details(interface):
    output = run_command([
        "iw",
        "dev",
        interface,
        "link",
    ])

    if not output or "Not connected" in output:
        return {
            "connected": False,
            "ssid": None,
            "signal_dbm": None,
            "frequency_mhz": None,
            "tx_bitrate_mbps": None,
        }

    ssid = None
    signal = None
    frequency = None
    bitrate = None

    for line in output.splitlines():
        line = line.strip()

        if line.startswith("SSID:"):
            ssid = line.split(":", 1)[1].strip()

        elif line.startswith("signal:"):
            match = re.search(r"-?\d+", line)
            if match:
                signal = int(match.group())

        elif line.startswith("freq:"):
            match = re.search(r"\d+", line)
            if match:
                frequency = int(match.group())

        elif line.startswith("tx bitrate:"):
            match = re.search(r"([\d.]+)", line)
            if match:
                bitrate = float(match.group(1))

    return {
        "connected": True,
        "ssid": ssid,
        "signal_dbm": signal,
        "frequency_mhz": frequency,
        "tx_bitrate_mbps": bitrate,
    }


def get_interface_speed(interface):
    speed_file = Path("/sys/class/net") / interface / "speed"

    try:
        speed = int(speed_file.read_text().strip())

        if speed > 0:
            return speed

    except (OSError, ValueError):
        pass

    return None


def get_interfaces():
    addresses = psutil.net_if_addrs()
    stats = psutil.net_if_stats()
    counters = psutil.net_io_counters(pernic=True) or {}

    manager_devices = get_network_manager_devices()
    wifi_interfaces = get_wifi_interfaces()

    interfaces = []

    for name, address_list in addresses.items():
        interface_stats = stats.get(name)
        interface_counters = counters.get(name)

        ip_addresses = []
        ipv6_addresses = []
        mac_address = None

        for address in address_list:
            if address.family == socket.AF_PACKET:
                mac_address = address.address

            elif address.family == socket.AF_INET:
                ip_addresses.append(address.address)

            elif address.family == socket.AF_INET6:
                ipv6_addresses.append(address.address.split("%")[0])

        manager_info = manager_devices.get(name, {})

        if name in wifi_interfaces:
            interface_type = "wifi"
        elif name == "lo":
            interface_type = "loopback"
        elif manager_info.get("type") == "ethernet":
            interface_type = "ethernet"
        else:
            interface_type = "other"

        wifi = (
            get_wifi_details(name)
            if interface_type == "wifi"
            else None
        )

        interfaces.append({
            "name": name,
            "type": interface_type,
            "is_up": interface_stats.isup if interface_stats else False,
            "speed_mbps": get_interface_speed(name),
            "mtu": interface_stats.mtu if interface_stats else None,
            "mac_address": mac_address,
            "ipv4_addresses": ip_addresses,
            "ipv6_addresses": ipv6_addresses,
            "connection": manager_info.get("connection"),
            "manager_state": manager_info.get("state"),
            "wifi": wifi,
            "traffic": {
                "bytes_sent": interface_counters.bytes_sent,
                "bytes_received": interface_counters.bytes_recv,
                "packets_sent": interface_counters.packets_sent,
                "packets_received": interface_counters.packets_recv,
                "errors_in": interface_counters.errin,
                "errors_out": interface_counters.errout,
                "dropped_in": interface_counters.dropin,
                "dropped_out": interface_counters.dropout,
            } if interface_counters else None,
        })

    return interfaces


def get_active_connections():
    output = run_command([
        "nmcli",
        "-t",
        "-f",
        "NAME,TYPE,DEVICE",
        "connection",
        "show",
        "--active",
    ])

    connections = []

    if not output:
        return connections

    for line in output.splitlines():
        fields = line.split(":", 2)

        if len(fields) != 3:
            continue

        name, connection_type, device = fields

        connections.append({
            "name": name,
            "type": connection_type,
            "device": device,
        })

    return connections


def get_network_summary(interfaces, gateway):
    active_interfaces = [
        interface
        for interface in interfaces
        if interface["is_up"] and interface["type"] != "loopback"
    ]

    wifi_interfaces = [
        interface
        for interface in interfaces
        if interface["type"] == "wifi"
    ]

    connected_wifi = next(
        (
            interface for interface in wifi_interfaces
            if interface["wifi"] and interface["wifi"]["connected"]
        ),
        None,
    )

    active_interface = next(
        (
            interface for interface in active_interfaces
            if interface["ipv4_addresses"]
            and interface["type"] != "other"
        ),
        None,
    )

    return {
        "connection_status": (
            "connected" if gateway else "disconnected"
        ),
        "active_interface": (
            active_interface["name"] if active_interface else None
        ),
        "ipv4_address": (
            active_interface["ipv4_addresses"][0]
            if active_interface else None
        ),
        "default_gateway": gateway["address"] if gateway else None,
        "active_interface_count": len(active_interfaces),
        "total_interface_count": len(interfaces),
        "wifi_connected": connected_wifi is not None,
        "wifi_ssid": (
            connected_wifi["wifi"]["ssid"]
            if connected_wifi else None
        ),
    }


@router.get("/snapshot")
def get_network_snapshot():
    interfaces = get_interfaces()
    gateway = get_default_gateway()
    connections = get_active_connections()

    return {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "summary": get_network_summary(interfaces, gateway),
        "gateway": gateway,
        "interfaces": interfaces,
        "connections": connections,
    }
