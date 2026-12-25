# Ubuntu Control Panel

A local Ubuntu dashboard with React, TypeScript, FastAPI and a GTK WebView. The desktop launcher serves the built frontend and API together on a private loopback port.

## Build and start

Use a regular desktop account. The tested environment uses Python 3.14, Node 22.22, GTK 3, PyGObject and WebKitGTK 4.1. Install the distribution's GTK and WebKit introspection bindings before creating the desktop environment. From the project root, run the following.

```bash
python3 -m venv backend/venv
backend/venv/bin/python -m pip install -r backend/requirements.txt
python3 -m venv --system-site-packages webview/venv
webview/venv/bin/python -m pip install pywebview==6.2.1
(cd frontend && npm ci && npm run build)
./webview/run.sh
```

Rebuild after frontend changes and reopen the window. The launcher chooses a free port, opens the dashboard directly and stops its own server when the window closes. See [desktop service commands](webview/README.md) for optional autostart.

### Browser and development mode

Open http://localhost:5173/ when the browser service is running. No access code is required. The backend checks the Linux owner of each loopback API connection using /proc/net/tcp. Other programs running as your user can make requests. Keep the server local and avoid reverse proxies.

To install the browser service for this user after building, run from the project root.

```bash
mkdir -p ~/.config/systemd/user
sed "s|@ROOT@|$PWD|g" webview/ubuntu-control-panel-browser.service > ~/.config/systemd/user/ubuntu-control-panel-browser.service
systemctl --user daemon-reload
systemctl --user enable --now ubuntu-control-panel-browser.service
```

For live development, stop the browser service with `systemctl --user stop ubuntu-control-panel-browser.service`. Run `backend/venv/bin/python -B -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --no-proxy-headers` and start `npm run dev -- --strictPort` in frontend. After development, stop Vite and run `systemctl --user start ubuntu-control-panel-browser.service`.

## Management

| Page | Controls |
| --- | --- |
| Applications | Launch or uninstall supported packages, terminate eligible processes, manage login entries and install selected updates |
| Services | Select **Manage** to inspect logs, start, stop, restart, reload, enable or disable eligible services. Critical services are restricted. |
| Updates | Refresh APT metadata, check APT, Snap and Flatpak, install individual updates and inspect recent panel installation attempts |
| Security | Unlock UFW on demand, manage rules, toggle the firewall, reload AppArmor profiles, configure installed Fail2ban and control the daily APT upgrade timer |
| Startup & Boot | Add, enable, disable or remove login entries, change eligible service startup states, retry failed services and review boot diagnostics |
| Logs & Diagnostics | Filter and export accessible current-boot entries and find the associated service in Services |
| Devices | Mount and unmount supported removable filesystems through UDisks. Open Ubuntu Disks, Bluetooth, Sound or Printers for additional controls. |
| Automation | Schedule enabled backup rules hourly, daily or weekly, run them immediately or disable the timer |

PolicyKit may prompt for individual system actions. Review each request. A firewall edit can require multiple authorizations. If an edit is interrupted, refresh and review the rules before retrying. The APT timer controls scheduling. The host's unattended-upgrades policy determines which updates can run. Startup edits create per-user overrides and leave system desktop files intact. Removing an override restores the system default.

## Other pages

Overview and Monitoring poll performance data. Device Health, Power & Battery, Storage and Network report local hardware and connectivity. Power profiles depend on hardware support. Missing utilities or journal permissions can limit results.

Backup & Cloud stores rclone rules and restrictions. Automation runs copies sequentially through a systemd user timer and rechecks restrictions before each folder. A missed run can start at login. A restricted run waits until the next scheduled invocation. Disable the timer before moving the project or Python environment, then reapply the schedule. Inspect failures with `journalctl --user -u ubuntu-control-panel-backup.service`.

Notifications shows disk usage warnings, reboot requirements and failed units. Hidden alerts stay hidden until restored. Settings saves preferences in ~/.config/ubuntu-control-panel/panel.json. Update history retains the latest 100 panel attempts in ~/.local/state/ubuntu-control-panel/updates.db and displays the latest 20.

## Appearance

The light theme in [index.css](frontend/src/index.css) uses local Inter, Ubuntu and system font fallbacks, indigo #4f46e5, selected backgrounds #eeefff, canvas #f5f7fa, white surfaces, text #202938 and borders #e8ebf0. Card radii range from 8 to 16 pixels. The dashboard loads no remote fonts.

## Verification

```bash
(cd frontend && npm run lint && npm run build)
PYTHONPATH=backend backend/venv/bin/python -B -m unittest discover -s backend/tests
webview/venv/bin/python -B -m unittest discover -s webview
webview/venv/bin/python -B webview/check_window.py
(cd frontend && npm run test:dashboard)
```

The tests use temporary settings. Unit tests simulate host changes and use systemd-analyze to validate generated units when available. The hidden WebView check requires a GTK session. The browser suite uses installed Chrome and port 18653. It checks all 17 pages, two desktop widths, session handling, startup changes and preference persistence.

Before broad distribution, use a disposable Ubuntu VM for end-to-end PolicyKit approval and cancellation, service operations, package transactions, UFW changes, removable media and a scheduled rclone copy. Verify state after restarting the VM and after a denied request.
