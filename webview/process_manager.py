
import logging
import os
import socket
import subprocess
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

from config import (
    BACKEND_DIR,
    BACKEND_HEALTH_URL,
    BACKEND_HOST,
    BACKEND_PORT,
    BACKEND_PYTHON,
    FRONTEND_DIR,
    FRONTEND_HOST,
    FRONTEND_PORT,
    FRONTEND_URL,
    HEALTH_CHECK_INTERVAL,
    NPM_EXECUTABLE,
    STARTUP_TIMEOUT,
)

logger = logging.getLogger(__name__)


class ProcessManager:

    def __init__(self):
        self.processes = []
        self.log_handle = None

    def _port_is_open(self, host, port):
        try:
            with socket.create_connection((host, port), timeout=1):
                return True
        except OSError:
            return False

    def _url_is_ready(self, url):
        try:
            with urlopen(url, timeout=2) as response:
                return 200 <= response.status < 400
        except (URLError, OSError, TimeoutError):
            return False

    def _wait_until_ready(self, process, url, label):
        deadline = time.monotonic() + STARTUP_TIMEOUT

        while time.monotonic() < deadline:

            if process.poll() is not None:
                raise RuntimeError(
                    f"{label} exited with code {process.returncode}. "
                    "Check the desktop launcher log."
                )

            if self._url_is_ready(url):
                logger.info("%s is ready.", label)
                return

            time.sleep(HEALTH_CHECK_INTERVAL)

        raise TimeoutError(
            f"{label} did not become ready within "
            f"{STARTUP_TIMEOUT} seconds."
        )

    def _start_process(self, command, cwd, label, url, host, port, env):
        # Reuse an already healthy service.
        if self._url_is_ready(url):
            logger.info("%s is already running; reusing it.", label)
            return None

        # Avoid launching another process on an occupied port.
        if self._port_is_open(host, port):
            raise RuntimeError(
                f"Port {port} is occupied, but {label} is not healthy. "
                "Check the existing process before restarting."
            )

        logger.info("Starting %s...", label)

        process = subprocess.Popen(
            command,
            cwd=str(cwd),
            env=env,
            stdout=self.log_handle,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )

        self.processes.append(process)

        self._wait_until_ready(process, url, label)

        return process

    def start_backend(self):
        env = os.environ.copy()

        env["PYTHONPATH"] = str(BACKEND_DIR)
        env["PYTHONUNBUFFERED"] = "1"

        command = [
            str(BACKEND_PYTHON),
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            BACKEND_HOST,
            "--port",
            str(BACKEND_PORT),
        ]

        return self._start_process(
            command=command,
            cwd=BACKEND_DIR,
            label="FastAPI backend",
            url=BACKEND_HEALTH_URL,
            host=BACKEND_HOST,
            port=BACKEND_PORT,
            env=env,
        )

    def start_frontend(self):
        env = os.environ.copy()

        env["BROWSER"] = "none"

        command = [
            NPM_EXECUTABLE,
            "run",
            "dev",
            "--",
            "--host",
            FRONTEND_HOST,
            "--port",
            str(FRONTEND_PORT),
            "--strictPort",
        ]

        return self._start_process(
            command=command,
            cwd=FRONTEND_DIR,
            label="Vite frontend",
            url=FRONTEND_URL,
            host=FRONTEND_HOST,
            port=FRONTEND_PORT,
            env=env,
        )

    def start_services(self):
        logger.info("Starting application services...")

        self.log_handle = open(
            Path.home()
            / ".local/state/ubuntu-control-panel/logs/desktop-launcher.log",
            "a",
            buffering=1,
        )

        self.start_backend()
        self.start_frontend()

        logger.info("All application services are ready.")

    def stop_services(self):
        logger.info("Stopping application-owned services...")

        for process in reversed(self.processes):

            if process.poll() is not None:
                continue

            try:
                process.terminate()
                process.wait(timeout=5)

            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)

            logger.info("Stopped process PID %s.", process.pid)

        self.processes.clear()

        if self.log_handle:
            self.log_handle.close()
            self.log_handle = None
