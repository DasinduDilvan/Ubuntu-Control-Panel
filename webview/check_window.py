"""Run with webview/venv/bin/python -B webview/check_window.py on a GTK desktop."""
import os
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch


def check():
    import webview
    from process_manager import ProcessManager

    (Path.home() / ".local/state/ubuntu-control-panel/logs").mkdir(parents=True)
    manager = ProcessManager()
    results = []

    def verify(window):
        try:
            for _ in range(80):
                if window.run_js("document.querySelectorAll('.sidebar button').length") == 17:
                    results.append("sidebar")
                    break
                time.sleep(.25)
            window.run_js("document.querySelector('button[title=\"Devices\"]').click()")
            for _ in range(40):
                if window.run_js("Boolean(document.querySelector('.desktop-tools .tools-filter'))"):
                    results.append("devices")
                    break
                time.sleep(.25)
        finally:
            window.destroy()

    try:
        manager.start_services()
        window = webview.create_window("Panel smoke test", manager.url,
                                       width=900, height=600, hidden=True)
        webview.start(verify, window, gui="gtk", debug=False)
        assert results == ["sidebar", "devices"], results
        print("GTK WebView session and Devices page passed")
    finally:
        manager.stop_services()


if __name__ == "__main__":
    with TemporaryDirectory() as home, patch.dict(os.environ, HOME=home, XDG_CONFIG_HOME=home,
                                                  XDG_CACHE_HOME=home, XDG_DATA_HOME=home):
        check()
