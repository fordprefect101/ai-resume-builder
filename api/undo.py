import json

MAX_UNDO = 20


_TABLES = ("resume_undo", "resume_redo")


def _push(cur, table: str, session_id: str, payload) -> None:
    assert table in _TABLES
    cur.execute(
        f"""
        INSERT INTO {table} (session_id, payload)
        VALUES (%s, %s::jsonb)
        """,
        (session_id, json.dumps(payload)),
    )
    cur.execute(
        f"""
        DELETE FROM {table}
        WHERE id IN (
          SELECT id FROM {table}
          WHERE session_id = %s
          ORDER BY created_at DESC, id DESC
          OFFSET %s
        )
        """,
        (session_id, MAX_UNDO),
    )


def _pop(cur, table: str, session_id: str):
    assert table in _TABLES
    cur.execute(
        f"""
        SELECT id, payload
        FROM {table}
        WHERE session_id = %s
        ORDER BY created_at DESC, id DESC
        LIMIT 1
        """,
        (session_id,),
    )
    row = cur.fetchone()
    if not row:
        return None
    row_id, payload = row
    cur.execute(f"DELETE FROM {table} WHERE id = %s", (row_id,))
    return payload


def push_undo(cur, session_id: str, payload) -> None:
    """Save current payload before a mutation. Trims old entries."""
    _push(cur, "resume_undo", session_id, payload)


def pop_undo(cur, session_id: str):
    """
    Return the most recent undo payload, or None.
    Deletes that row so undo is one-shot per entry.
    """
    return _pop(cur, "resume_undo", session_id)


def push_redo(cur, session_id: str, payload) -> None:
    """Keep the record as it was just before an undo, so Redo can bring it back."""
    _push(cur, "resume_redo", session_id, payload)


def pop_redo(cur, session_id: str):
    return _pop(cur, "resume_redo", session_id)


def clear_redo(cur, session_id: str) -> None:
    """A new change ends the redo chain."""
    cur.execute("DELETE FROM resume_redo WHERE session_id = %s", (session_id,))