
#!/usr/bin/env bash

set -e

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

WEBVIEW_PYTHON="$ROOT/webview/venv/bin/python"
MAIN_FILE="$ROOT/webview/main.py"

if [ ! -x "$WEBVIEW_PYTHON" ]; then
    echo "Error: WebView Python environment not found."
    exit 1
fi

if [ ! -f "$MAIN_FILE" ]; then
    echo "Error: WebView main.py not found."
    exit 1
fi

cd "$ROOT"

exec "$WEBVIEW_PYTHON" "$MAIN_FILE"
