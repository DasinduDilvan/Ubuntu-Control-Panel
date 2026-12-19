
from pathlib import Path
import os

# Project directories
WEBVIEW_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = WEBVIEW_DIR.parent

FRONTEND_DIR = PROJECT_ROOT / "frontend"
BACKEND_DIR = PROJECT_ROOT / "backend"

# Python environments
WEBVIEW_PYTHON = WEBVIEW_DIR / "venv" / "bin" / "python"
BACKEND_PYTHON = BACKEND_DIR / "venv" / "bin" / "python"

# Application URLs
BACKEND_URL = "http://127.0.0.1:8000"
FRONTEND_URL = "http://127.0.0.1:5173"

BACKEND_HEALTH_URL = f"{BACKEND_URL}/api/health"

# Server configuration
BACKEND_HOST = "127.0.0.1"
BACKEND_PORT = 8000

FRONTEND_HOST = "127.0.0.1"
FRONTEND_PORT = 5173

STARTUP_TIMEOUT = 90
HEALTH_CHECK_INTERVAL = 1

# Node.js executable
NPM_EXECUTABLE = os.environ.get("NPM_EXECUTABLE", "npm")

# Desktop window
WINDOW_TITLE = "Ubuntu Control Panel"
WINDOW_WIDTH = 1440
WINDOW_HEIGHT = 900
WINDOW_MIN_WIDTH = 900
WINDOW_MIN_HEIGHT = 600

# Application logs
STATE_DIR = Path.home() / ".local" / "state" / "ubuntu-control-panel"
LOG_DIR = STATE_DIR / "logs"
LOG_FILE = LOG_DIR / "desktop-launcher.log"
