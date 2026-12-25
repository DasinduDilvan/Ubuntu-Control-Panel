#!/usr/bin/env bash

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

WEBVIEW_PYTHON="$ROOT/webview/venv/bin/python"
MAIN_FILE="$ROOT/webview/main.py"

SERVICE_DIR="$HOME/.config/systemd/user"
SERVICE_FILE="$SERVICE_DIR/ubuntu-control-panel.service"


if [[ ! -x "$WEBVIEW_PYTHON" ]]; then
    echo "Error: WebView Python environment not found."
    exit 1
fi

if [[ ! -f "$ROOT/frontend/dist/index.html" ]]; then
    echo "Build the dashboard first with npm run build in frontend."
    exit 1
fi

if [[ ! -f "$MAIN_FILE" ]]; then
    echo "Error: main.py not found."
    exit 1
fi


mkdir -p "$SERVICE_DIR"

cat > "$SERVICE_FILE" <<EOF
[Unit]
Description=Ubuntu Control Panel Desktop Application
After=graphical-session.target
Wants=graphical-session.target

[Service]
Type=simple
WorkingDirectory=$ROOT
ExecStart="$WEBVIEW_PYTHON" "$MAIN_FILE"
Environment=PYTHONUNBUFFERED=1
Restart=no

[Install]
WantedBy=graphical-session.target
EOF

systemctl --user daemon-reload

systemctl --user enable ubuntu-control-panel.service

echo ""
echo "Ubuntu Control Panel autostart installed."
echo "Service: $SERVICE_FILE"
echo ""
echo "Start manually with:"
echo "systemctl --user start ubuntu-control-panel.service"
