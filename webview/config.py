
from pathlib import Path

# Project directories
WEBVIEW_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = WEBVIEW_DIR.parent

FRONTEND_DIR = PROJECT_ROOT / "frontend"
BACKEND_DIR = PROJECT_ROOT / "backend"

# Python environments
WEBVIEW_PYTHON = WEBVIEW_DIR / "venv" / "bin" / "python"
BACKEND_PYTHON = BACKEND_DIR / "venv" / "bin" / "python"

BACKEND_HOST = "127.0.0.1"
STARTUP_TIMEOUT = 90
HEALTH_CHECK_INTERVAL = 1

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
