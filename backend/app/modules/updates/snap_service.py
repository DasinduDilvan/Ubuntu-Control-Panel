
import shutil
import subprocess

from app.modules.updates.schemas import PackageUpdate


def check_snap_updates() -> tuple[list[PackageUpdate], str | None]:
    if not shutil.which("snap"):
        return [], "Snap is not installed."

    try:
        result = subprocess.run(
            ["snap", "refresh", "--list"],
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )

        if result.returncode != 0:
            return [], result.stderr.strip() or "Unable to check Snap updates."

        updates = []

        for line in result.stdout.splitlines():
            parts = line.split()

            if len(parts) < 5:
                continue

            if parts[0].lower() == "name":
                continue

            updates.append(
                PackageUpdate(
                    name=parts[0],
                    current_version=None,
                    available_version=parts[1],
                    source="snap",
                    is_security=False,
                )
            )

        return updates, None

    except subprocess.TimeoutExpired:
        return [], "Snap update check timed out."
