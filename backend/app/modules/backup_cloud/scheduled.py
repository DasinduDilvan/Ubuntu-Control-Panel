"""Run enabled folders sequentially under the user's systemd manager."""
import sys
import time

from . import backup_service


def run():
    failed = False
    for folder in backup_service.get_folders():
        if not folder.get("enabled", True):
            continue
        try:
            job = backup_service.start_backup(folder["id"])
            while (status := backup_service.get_job_status(job["job_id"])["status"]) == "running":
                time.sleep(2)
            if status != "success":
                failed = True
        except ValueError as exc:
            print(exc, file=sys.stderr)
            failed = True
    return int(failed)


if __name__ == "__main__":
    sys.exit(run())
