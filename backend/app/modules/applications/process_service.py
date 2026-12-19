
import logging
import os
from datetime import datetime, timezone

import psutil

logger = logging.getLogger(__name__)

CURRENT_UID = os.getuid()
CURRENT_PID = os.getpid()

PROTECTED_PIDS = {1, CURRENT_PID}


def _get_current_user() -> str:
    try:
        return psutil.Process(CURRENT_PID).username()
    except (psutil.Error, OSError):
        return str(CURRENT_UID)


CURRENT_USERNAME = _get_current_user()


def _is_protected_process(process: psutil.Process) -> bool:
    """
    Prevent termination of critical or privileged processes.
    """

    if process.pid in PROTECTED_PIDS:
        return True

    try:
        if process.uids().real == 0:
            return True

        if process.username() != CURRENT_USERNAME:
            return True

        # Protect the backend process and its parent processes.
        current = psutil.Process(CURRENT_PID)

        while current:
            if current.pid == process.pid:
                return True

            current = current.parent()

    except (psutil.Error, OSError):
        return True

    return False


def _get_process_info(process: psutil.Process) -> dict | None:
    try:
        with process.oneshot():
            memory = process.memory_info()
            memory_percent = process.memory_percent()

            command_line = process.cmdline()

            return {
                "pid": process.pid,
                "name": process.name() or "Unknown",
                "username": process.username(),
                "status": process.status(),
                "cpu_percent": process.cpu_percent(interval=None),
                "memory_percent": round(memory_percent, 2),
                "memory_mb": round(
                    memory.rss / (1024 * 1024),
                    2,
                ),
                "command": (
                    " ".join(command_line)[:500]
                    if command_line
                    else None
                ),
            }

    except (
        psutil.NoSuchProcess,
        psutil.AccessDenied,
        psutil.ZombieProcess,
    ):
        return None


def get_running_processes() -> dict:
    """
    Return processes visible to the current user.

    CPU usage is sampled without blocking the API request.
    The first CPU reading for a process may be 0.0.
    """

    processes = []

    for process in psutil.process_iter():
        try:
            if process.status() == psutil.STATUS_ZOMBIE:
                continue

            process_info = _get_process_info(process)

            if process_info:
                processes.append(process_info)

        except (
            psutil.NoSuchProcess,
            psutil.AccessDenied,
            psutil.ZombieProcess,
        ):
            continue

    processes.sort(
        key=lambda item: item["memory_mb"],
        reverse=True,
    )

    return {
        "total": len(processes),
        "processes": processes,
        "updated_at": datetime.now(timezone.utc),
    }


def terminate_running_process(pid: int) -> dict:
    """
    Safely terminate an application process.

    Only processes owned by the current user can be terminated.
    Critical, privileged, backend, and parent processes are protected.
    """

    if pid <= 1:
        raise ValueError("Invalid or protected process ID.")

    try:
        process = psutil.Process(pid)

    except psutil.NoSuchProcess:
        raise ValueError("Process does not exist.")

    if _is_protected_process(process):
        raise PermissionError(
            "This process is protected and cannot be terminated."
        )

    try:
        process_name = process.name() or "Unknown"

        process.terminate()

        try:
            process.wait(timeout=5)

        except psutil.TimeoutExpired:
            raise TimeoutError(
                f"{process_name} did not terminate within 5 seconds. "
                "It has not been forcefully killed."
            )

        logger.info(
            "Terminated process %s (PID %s)",
            process_name,
            pid,
        )

        return {
            "success": True,
            "pid": pid,
            "message": f"{process_name} terminated successfully.",
        }

    except psutil.NoSuchProcess:
        # The process may have exited between the checks.
        return {
            "success": True,
            "pid": pid,
            "message": "Process has already exited.",
        }

    except psutil.AccessDenied:
        raise PermissionError(
            "Permission denied. This application cannot terminate "
            "the selected process."
        )
