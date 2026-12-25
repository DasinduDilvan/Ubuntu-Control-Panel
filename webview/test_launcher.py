"""Smoke test of the packaged backend lifecycle, without showing a window."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from urllib.request import Request, urlopen

from process_manager import ProcessManager


class LauncherTest(TestCase):
    def test_server_lifecycle(self):
        with TemporaryDirectory() as home, patch.dict(os.environ, HOME=home):
            state = Path(home) / ".local/state/ubuntu-control-panel"
            (state / "logs").mkdir(parents=True)
            manager = ProcessManager()
            try:
                manager.start_services()
                with urlopen(manager.url, timeout=5) as response:
                    self.assertIn(b'id="root"', response.read())
                request = Request(manager.url + "/api/session",
                                  headers={"X-Panel-Request": "1"})
                with urlopen(request, timeout=5) as response:
                    self.assertEqual(response.status, 200)
            finally:
                manager.stop_services()
            self.assertFalse((state / "session").exists())
