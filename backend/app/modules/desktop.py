"""Local diagnostics, removable volumes and per-user panel preferences."""
import json
import os
import subprocess
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Literal

import psutil
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api", tags=["Desktop"])
CONFIG = Path.home() / ".config/ubuntu-control-panel/panel.json"


class Preferences(BaseModel):
    log_limit: Literal[50, 100, 250] = 100
    disk_warning: int = Field(90, ge=50, le=100)
    show_services: bool = True
    dismissed: list[str] = Field(default_factory=list, max_length=500)


@router.get("/settings")
def settings() -> Preferences:
    try:
        return Preferences.model_validate_json(CONFIG.read_text())
    except FileNotFoundError:
        return Preferences()
    except (ValueError, OSError) as exc:
        raise HTTPException(500, "Cannot read panel.json. Check file contents and permissions.") from exc


@router.put("/settings")
def save_settings(data: Preferences):
    try:
        CONFIG.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(mode="w", dir=CONFIG.parent, delete=False) as tmp:
            tmp.write(data.model_dump_json())
        os.replace(tmp.name, CONFIG)
    except OSError as exc:
        raise HTTPException(500, "Could not save preferences.") from exc
    return data


def read_command(*args):
    try:
        result = subprocess.run(args, capture_output=True, text=True, errors="replace", timeout=6)
    except (OSError, subprocess.TimeoutExpired):
        return "", f"{args[0]} unavailable or timed out."
    if result.returncode:
        return "", result.stderr.strip()[:300] or f"{args[0]} failed."
    return result.stdout, result.stderr.strip()[:300]


@router.get("/logs")
def logs(priority: Literal["all", "warning", "err"] = "all"):
    args = ["journalctl", "--no-pager", "-b", "-o", "json", "-n", str(settings().log_limit)]
    if priority != "all":
        args.extend(["-p", priority])
    output, warning = read_command(*args)
    rows = []
    for line in reversed(output.splitlines()):
        try:
            entry = json.loads(line)
            rows.append(dict(title=str(entry.get("_SYSTEMD_UNIT") or entry.get("SYSLOG_IDENTIFIER") or "System"),
                             detail=str(entry.get("MESSAGE", ""))[:4096],
                             time=int(entry["__REALTIME_TIMESTAMP"]) // 1000,
                             group=["Emergency","Alert","Critical","Error","Warning","Notice","Info","Debug"][int(entry["PRIORITY"])]))
        except (ValueError, KeyError, TypeError, IndexError):
            continue
    return dict(rows=rows, warning=warning)


@router.get("/devices")
def devices():
    rows, warning = removable_volumes()
    errors = [warning] if warning else []
    for kind, command in [("USB", ("lsusb",)), ("PCI", ("lspci", "-nn")), ("Block", ("lsblk", "-dn", "-o", "NAME,SIZE,MODEL"))]:
        output, warning = read_command(*command)
        if warning:
            errors.append(warning)
        for line in output.splitlines():
            address, _, name = line.partition(": " if kind == "USB" else " ")
            rows.append(dict(group=kind, title=name.strip() or line, detail=address))
    return dict(rows=rows, warning=" ".join(errors))


@router.get("/notifications")
def notifications():
    prefs = settings()
    rows = []
    percent = psutil.disk_usage("/").percent
    if percent >= prefs.disk_warning:
        rows.append(dict(id="disk", group="Storage", title="Root disk usage is high", detail=f"{percent}% used"))
    if Path("/run/reboot-required").exists():
        rows.append(dict(id="restart", group="Updates", title="Restart required", detail="Restart Ubuntu to finish updates."))
    warning = ""
    if prefs.show_services:
        output, warning = read_command("systemctl", "--failed", "--no-legend", "--plain", "--no-pager")
        for line in output.splitlines():
            if line.strip():
                name = line.split()[0]
                rows.append(dict(id="unit:"+name, group="System", title=name, detail=line[len(name):].strip()))
    return dict(rows=rows, warning=warning)


def removable_volumes():
    raw, warning = read_command("lsblk", "--json", "--tree", "-o",
                                "NAME,TYPE,RM,TRAN,FSTYPE,MOUNTPOINTS,SIZE")
    if not raw:
        return [], warning
    try:
        disks = json.loads(raw)["blockdevices"]
    except (ValueError, KeyError):
        return [], "Cannot read removable device inventory."
    rows = []
    for disk in disks:
        if disk["type"] != "disk" or not (disk["rm"] or disk["tran"] == "usb"):
            continue
        children = disk.get("children", [disk])
        # Never offer operations on drives hosting system filesystems or swap.
        if any(point and not point.startswith(("/media/", "/run/media/"))
               for item in children for point in item["mountpoints"]):
            continue
        for item in children:
            if item.get("children") or item["fstype"] not in {"vfat", "exfat", "ntfs", "ext4", "ext3", "ext2", "btrfs", "xfs"}:
                continue
            mount = next(filter(None, item["mountpoints"]), None)
            rows.append(dict(group="Removable", title=item["name"], volume=item["name"],
                             operation="unmount" if mount else "mount",
                             detail=f"{item['size']} · {item['fstype']} · {mount or 'Not mounted'}"))
    return rows, warning


@router.post("/devices/{name}/{operation}")
def manage_volume(name: str, operation: Literal["mount", "unmount"]):
    volumes, _ = removable_volumes()
    if not any(row["volume"] == name and row["operation"] == operation for row in volumes):
        raise HTTPException(409, "Device state changed or volume is not removable. Refresh the list.")
    try:
        result = subprocess.run(["udisksctl", operation, "-b", "/dev/" + name],
                                timeout=60, capture_output=True, text=True)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise HTTPException(503, "UDisks unavailable or timed out.") from exc
    if result.returncode:
        raise HTTPException(400, result.stderr.strip()[:350] or "Volume operation failed.")
    return {"message": result.stdout.strip()}


@router.post("/tools/{name}")
def launch_tool(name: Literal["disks", "bluetooth", "printers", "sound", "sharing"]):
    args = ["gnome-disks"] if name == "disks" else ["gnome-control-center", name]
    try:
        subprocess.Popen(args, start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError as exc:
        raise HTTPException(503, f"Install {args[0]} to use this control.") from exc
    return {"message": "Requested the Ubuntu settings window."}
