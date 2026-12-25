"""Store recent panel update results without retaining command output."""
import logging
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from .schemas import UpdateHistoryEntry

DATABASE = Path.home() / ".local/state/ubuntu-control-panel/updates.db"


def record(request, result):
    entry = UpdateHistoryEntry(
        id=str(uuid4()), source=request.source, packages=request.packages,
        success=result.success, message=result.message, completed_at=datetime.now(timezone.utc),
    )
    try:
        DATABASE.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with closing(sqlite3.connect(DATABASE)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS history (entry TEXT NOT NULL)")
            db.execute("INSERT INTO history VALUES (?)", (entry.model_dump_json(),))
            db.execute("DELETE FROM history WHERE rowid NOT IN (SELECT rowid FROM history ORDER BY rowid DESC LIMIT 100)")
    except (OSError, sqlite3.Error):
        logging.exception("Could not record package update")


def recent():
    if not DATABASE.exists():
        return []
    with closing(sqlite3.connect(DATABASE)) as db:
        rows = db.execute("SELECT entry FROM history ORDER BY rowid DESC LIMIT 20")
        return [UpdateHistoryEntry.model_validate_json(row[0]) for row in rows]
