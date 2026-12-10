"""Version history — snapshot + operation log per meaningful mutation."""

from __future__ import annotations

import json
from pathlib import Path

import psycopg

DATABASE_URL = None


def _db_url() -> str:
    import os

    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return url


def _run_sql_files(*names: str) -> None:
    """Run db/<name> files in order. They only create what is missing."""
    with psycopg.connect(_db_url()) as conn:
        with conn.cursor() as cur:
            for name in names:
                sql = (Path(__file__).parent / "db" / name).read_text()
                for stmt in (s.strip() for s in sql.split(";")):
                    if stmt:
                        cur.execute(stmt)
        conn.commit()


def ensure_base_schema() -> None:
    """Resume and undo tables. Must run before ensure_auth_schema, which alters them."""
    _run_sql_files("schema.sql", "undo.sql")


def ensure_v2_schema() -> None:
    _run_sql_files("v2.sql", "usage.sql", "mcp.sql", "events.sql")


def record_version(
    cur,
    session_id: str,
    version_num: int,
    payload: dict,
    operations: list[dict],
    summary: str,
) -> None:
    cur.execute(
        """
        INSERT INTO career_versions
          (session_id, version_num, operations, payload_snapshot, summary)
        VALUES (%s, %s, %s::jsonb, %s::jsonb, %s)
        ON CONFLICT (session_id, version_num) DO UPDATE
          SET operations = EXCLUDED.operations,
              payload_snapshot = EXCLUDED.payload_snapshot,
              summary = EXCLUDED.summary
        """,
        (
            session_id,
            version_num,
            json.dumps(operations),
            json.dumps(payload),
            summary,
        ),
    )


def list_versions(cur, session_id: str, limit: int = 50) -> list[dict]:
    cur.execute(
        """
        SELECT version_num, summary, operations, created_at
        FROM career_versions
        WHERE session_id = %s
        ORDER BY version_num DESC
        LIMIT %s
        """,
        (session_id, limit),
    )
    rows = cur.fetchall()
    return [
        {
            "version": row[0],
            "summary": row[1],
            "operations": row[2],
            "createdAt": row[3].isoformat() if row[3] else None,
        }
        for row in rows
    ]


def get_version_snapshot(cur, session_id: str, version_num: int) -> dict | None:
    cur.execute(
        """
        SELECT payload_snapshot
        FROM career_versions
        WHERE session_id = %s AND version_num = %s
        """,
        (session_id, version_num),
    )
    row = cur.fetchone()
    return row[0] if row else None


# Saves the server makes by itself after a check finishes. Each merges its result
# into the latest record (never undoable), so it cannot undo what a person typed.
BACKGROUND_TOOLS = {"check_contact", "tidy_up", "import_cleanup", "check_project_links"}


def only_background_since(cur, session_id: str, base_version: int, current_version: int) -> bool:
    """
    True when every save after `base_version` up to `current_version` was a
    background check. Then a page edit made on `base_version` is not out of date:
    nobody else changed the resume, the server only added check results.
    """
    if base_version > current_version:
        return False
    if base_version == current_version:
        return True
    cur.execute(
        """
        SELECT version_num, operations
        FROM career_versions
        WHERE session_id = %s AND version_num > %s AND version_num <= %s
        """,
        (session_id, base_version, current_version),
    )
    rows = cur.fetchall()
    if len(rows) != current_version - base_version:
        return False
    for _num, operations in rows:
        ops = operations if isinstance(operations, list) else []
        if not ops or not all(
            isinstance(op, dict) and op.get("type") == "TOOL" and op.get("tool") in BACKGROUND_TOOLS
            for op in ops
        ):
            return False
    return True
