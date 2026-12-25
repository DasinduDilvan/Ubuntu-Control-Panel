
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
    BACKEND_HOST,
    BACKEND_PYTHON,
    FRONTEND_DIR,
    HEALTH_CHECK_INTERVAL,
    STARTUP_TIMEOUT,
)

logger = logging.getLogger(__name__)


class ProcessManager:

    def __init__(self):
        self.processes = []
        self.log_handle = None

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

    def start_backend(self):
        env = os.environ.copy()
        env.update(PYTHONPATH=str(BACKEND_DIR),
                   PYTHONUNBUFFERED="1", PYTHONDONTWRITEBYTECODE="1")
        # Reserve an independent loopback socket and hand it directly to Uvicorn.
        with socket.socket() as listener:
            listener.bind((BACKEND_HOST, 0))
            port = listener.getsockname()[1]
            self.url = f"http://{BACKEND_HOST}:{port}"
            fd = listener.fileno()
            process = subprocess.Popen(
                [str(BACKEND_PYTHON), "-m", "uvicorn", "app.main:app",
                 "--fd", str(fd), "--no-proxy-headers", "--no-access-log"],
                pass_fds=(fd,), cwd=BACKEND_DIR, env=env,
                stdout=self.log_handle, stderr=subprocess.STDOUT,
                start_new_session=True,
            )
            self.processes.append(process)
            self._wait_until_ready(process, self.url + "/api/health", "FastAPI backend")

    def start_services(self):
        logger.info("Starting application services...")

        self.log_handle = open(
            Path.home()
            / ".local/state/ubuntu-control-panel/logs/desktop-launcher.log",
            "a",
            buffering=1,
        )

        if not (FRONTEND_DIR / "dist/index.html").is_file():
            raise RuntimeError("Build the frontend first with npm run build in frontend.")
        self.start_backend()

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
