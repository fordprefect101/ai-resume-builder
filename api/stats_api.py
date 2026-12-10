"""The visitor dashboard's data: the same numbers as stats.py, for the site owner only.

Who counts as the owner comes from ADMIN_EMAILS in the server's settings (comma-separated),
never from the code, since the repo is public. Anyone else, signed in or not, gets 404, so
the endpoint doesn't even admit it exists.
"""

from __future__ import annotations

import os

import psycopg
from fastapi import APIRouter, HTTPException, Query, Request

from auth import get_current_user
from stats import collect

router = APIRouter()


def is_owner(user: dict | None) -> bool:
    owners = {e.strip().lower() for e in (os.getenv("ADMIN_EMAILS") or "").split(",") if e.strip()}
    return bool(user and user.get("emailVerified") and str(user.get("email", "")).lower() in owners)


@router.get("/admin/stats")
def admin_stats(request: Request, days: int = Query(30, ge=1, le=365)) -> dict:
    if not is_owner(get_current_user(request)):
        raise HTTPException(status_code=404, detail="Not Found")
    with psycopg.connect(os.getenv("DATABASE_URL") or "") as conn, conn.cursor() as cur:
        return collect(cur, days)
