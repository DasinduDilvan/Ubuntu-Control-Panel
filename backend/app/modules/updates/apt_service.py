
import os
import re
import shutil
import subprocess

from app.modules.updates.schemas import PackageUpdate


def _run(command: list[str], timeout: int = 60) -> str:
    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
        env={**os.environ, "LC_ALL": "C"},
    )

    if result.returncode != 0:
        raise RuntimeError(
            result.stderr.strip() or "APT command failed."
        )

    return result.stdout


def check_apt_updates() -> tuple[list[PackageUpdate], str | None]:
    if not shutil.which("apt"):
        return [], "APT is not installed."

    try:
        output = _run(
            ["apt", "list", "--upgradable"],
            timeout=60,
        )
    except (RuntimeError, subprocess.TimeoutExpired) as error:
        return [], str(error)

    updates = []

    for line in output.splitlines():
        if "/" not in line or "[upgradable from:" not in line:
            continue

        match = re.match(
            r"^([^/\s]+)/\S+\s+(\S+)\s+\S+.*"
            r"\[upgradable from:\s*([^\]]+)\]",
            line,
        )

        if not match:
            continue

        package_name, available_version, current_version = match.groups()

        updates.append(
            PackageUpdate(
                name=package_name,
                current_version=current_version.strip(),
                available_version=available_version.strip(),
                source="apt",
                is_security=(
                    "-security" in line.lower()
                    or "security" in line.lower()
                ),
            )
        )

    return updates, None
