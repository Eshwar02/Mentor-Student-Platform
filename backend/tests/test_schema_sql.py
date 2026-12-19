"""Guards against drift between the SQLAlchemy models and the Supabase SQL files.

The production outage on the Supabase database came from schema drift: the
models expected columns/types that the SQL scripts did not create. These tests
assert every mapped table and column is provisioned by both the fresh-install
script and the upgrade script.
"""

import re
from pathlib import Path

from app.models import Base

ROOT = Path(__file__).resolve().parents[2]
FULL_SCHEMA = (ROOT / "supabase" / "full_schema.sql").read_text(encoding="utf-8")
UPGRADE = (ROOT / "supabase" / "upgrade_existing.sql").read_text(encoding="utf-8")

def _create_table_columns(sql: str) -> dict[str, set[str]]:
    tables: dict[str, set[str]] = {}
    pattern = re.compile(
        r"create table if not exists public\.(\w+)\s*\((.*?)\n\);", re.IGNORECASE | re.DOTALL
    )
    for name, body in pattern.findall(sql):
        cols = set()
        for line in body.splitlines():
            line = line.strip()
            if not line or line.startswith("--"):
                continue
            match = re.match(r"([a-z_][a-z0-9_]*)\s+", line)
            if match and match.group(1).lower() not in {"constraint", "foreign", "primary", "unique", "check"}:
                cols.add(match.group(1))
        tables[name] = cols
    return tables


def _added_columns(sql: str) -> dict[str, set[str]]:
    added: dict[str, set[str]] = {}
    for table, column in re.findall(
        r"alter table public\.(\w+) add column if not exists (\w+)", sql, re.IGNORECASE
    ):
        added.setdefault(table, set()).add(column)
    return added


def test_full_schema_covers_every_model_table_and_column():
    tables = _create_table_columns(FULL_SCHEMA)
    missing = []
    for table_name, table in Base.metadata.tables.items():
        if table_name not in tables:
            missing.append(f"{table_name}: table missing")
            continue
        for column in table.columns:
            if column.name not in tables[table_name]:
                missing.append(f"{table_name}.{column.name}")
    assert not missing, f"full_schema.sql is missing: {missing}"


def test_upgrade_script_covers_existing_tables():
    created = _create_table_columns(UPGRADE)
    added = _added_columns(UPGRADE)
    missing = []
    for table_name, table in Base.metadata.tables.items():
        available = created.get(table_name, set()) | added.get(table_name, set())
        legacy_columns = {
            "users": {"id", "email", "password_hash", "role"},
            "sessions": {
                "id", "mentor_id", "student_id", "status", "start_time", "scheduled_at",
                "duration_minutes", "language", "code", "created_at",
            },
            "messages": {"id", "session_id", "sender_id", "kind", "message", "timestamp"},
            "code_snapshots": {"id", "session_id", "author_id", "code", "language", "created_at"},
        }
        if table_name in legacy_columns:
            # Tables present in the original 4-table schema (backend/migrations/001_init.sql).
            legacy = legacy_columns[table_name]
            for column in table.columns:
                if column.name not in available and column.name not in legacy:
                    missing.append(f"{table_name}.{column.name}")
        else:
            if table_name not in created:
                missing.append(f"{table_name}: table missing")
                continue
            for column in table.columns:
                if column.name not in available:
                    missing.append(f"{table_name}.{column.name}")
    assert not missing, f"upgrade_existing.sql is missing: {missing}"


def test_json_like_columns_are_text_not_jsonb():
    """WhiteboardEvent.payload maps to Text and stores a JSON string."""
    assert "payload text not null default '{}'" in UPGRADE
    assert "payload jsonb" not in FULL_SCHEMA
    assert "payload jsonb" not in UPGRADE


def test_uuid_like_column_matches_string_mapping():
    """User.auth_user_id maps to String(64); a uuid column rejects bound VARCHAR params."""
    assert "auth_user_id varchar(64)" in UPGRADE
    assert "auth_user_id uuid" not in FULL_SCHEMA
    assert "auth_user_id uuid" not in UPGRADE
