"""Personal keys for the MCP server (Phase 1: Claude Code, Cursor and scripts; OAuth
comes later and these keys stay for those clients).

A key is "rbk_" + 43 random characters, shown once. Only its SHA-256 hash is stored,
plus the first characters so the person can tell keys apart. The person comes only
from a valid key, never from anything a tool call says.
"""

from __future__ import annotations

import hashlib
import secrets
import uuid

import psycopg

from auth import _db

PREFIX = "rbk_"
MAX_KEYS = 10
MAX_NAME = 60


class KeyError_(ValueError):
    pass


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def create_key(user_id: str, name: str) -> dict:
    """A new key. The raw key is in the result once and never stored."""
    name = " ".join(str(name or "").split())[:MAX_NAME] or "My AI assistant"
    raw = PREFIX + secrets.token_urlsafe(32)
    key_id = str(uuid.uuid4())
    with psycopg.connect(_db()) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT count(*) FROM mcp_keys WHERE user_id = %s AND revoked_at IS NULL",
                (user_id,),
            )
            if cur.fetchone()[0] >= MAX_KEYS:
                raise KeyError_(f"You can have up to {MAX_KEYS} keys. Cancel one first.")
            cur.execute(
                """
                INSERT INTO mcp_keys (id, user_id, name, token_hash, prefix)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (key_id, user_id, name, _hash(raw), raw[:8]),
            )
        conn.commit()
    return {"id": key_id, "name": name, "key": raw, "prefix": raw[:8]}


def list_keys(user_id: str) -> list[dict]:
    with psycopg.connect(_db()) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, name, prefix, created_at, last_used_at
                FROM mcp_keys
                WHERE user_id = %s AND revoked_at IS NULL
                ORDER BY created_at DESC
                """,
                (user_id,),
            )
            rows = cur.fetchall()
    return [
        {
            "id": str(r[0]),
            "name": r[1],
            "prefix": r[2],
            "createdAt": r[3].isoformat() if r[3] else None,
            "lastUsedAt": r[4].isoformat() if r[4] else None,
        }
        for r in rows
    ]


def revoke_key(user_id: str, key_id: str) -> bool:
    """Cancel one of the person's own keys. False when there is no such key."""
    try:
        uuid.UUID(str(key_id))
    except ValueError:
        return False
    with psycopg.connect(_db()) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE mcp_keys SET revoked_at = now()
                WHERE id = %s AND user_id = %s AND revoked_at IS NULL
                """,
                (key_id, user_id),
            )
            done = cur.rowcount == 1
        conn.commit()
    return done


def user_for_key(raw: str) -> dict | None:
    """The person a key belongs to ({"id", "keyId"}), or None. Marks the key used."""
    if not isinstance(raw, str) or not raw.startswith(PREFIX) or len(raw) > 200:
        return None
    with psycopg.connect(_db()) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE mcp_keys SET last_used_at = now()
                WHERE token_hash = %s AND revoked_at IS NULL
                RETURNING id, user_id
                """,
                (_hash(raw),),
            )
            row = cur.fetchone()
        conn.commit()
    if not row:
        return None
    return {"id": str(row[1]), "keyId": str(row[0])}
