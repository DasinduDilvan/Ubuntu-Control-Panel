
import shutil
import subprocess

from app.modules.updates.schemas import PackageUpdate


def _run_flatpak(command: list[str]) -> str:
    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )

    if result.returncode != 0:
        raise RuntimeError(
            result.stderr.strip() or "Flatpak command failed."
        )

    return result.stdout


def check_flatpak_updates() -> tuple[list[PackageUpdate], str | None]:
    if not shutil.which("flatpak"):
        return [], "Flatpak is not installed."

    try:
        installed_output = _run_flatpak(
            [
                "flatpak", "list", "--app",
                "--columns=application,version",
            ]
        )

        installed_versions = {}

        for line in installed_output.splitlines():
            parts = line.split("\t")

            if len(parts) >= 2:
                installed_versions[parts[0].strip()] = parts[1].strip()

        update_output = _run_flatpak(
            [
                "flatpak", "remote-ls", "--updates",
                "--columns=application,version",
            ]
        )

        updates = []

        for line in update_output.splitlines():
            parts = line.split("\t")

            if len(parts) < 2:
                continue

            app_id = parts[0].strip()
            available_version = parts[1].strip()

            if not app_id:
                continue

            updates.append(
                PackageUpdate(
                    name=app_id,
                    current_version=installed_versions.get(app_id),
                    available_version=available_version or None,
                    source="flatpak",
                    is_security=False,
                )
            )

        return updates, None

    except subprocess.TimeoutExpired:
        return [], "Flatpak update check timed out."
    except RuntimeError as error:
        return [], str(error)
