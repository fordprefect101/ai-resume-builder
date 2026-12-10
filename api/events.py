"""Simple first-party tracking: a handful of named events, nothing personal.

The browser sends `{visitor, name, props}`. `visitor` is a random id the browser made up;
only known event names and small numeric props are kept, so no resume text can land here
even by mistake. A browser gets at most DAILY_CAP events a day. Failures never reach the
person: the endpoint always answers 204.
"""

from __future__ import annotations

import json
import logging
import os
import re

import psycopg
from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

from auth import get_current_user

router = APIRouter()
log = logging.getLogger(__name__)

EVENT_NAMES = {"visit", "resume_started", "suggestion_shown", "suggestion_kept", "pdf_download"}
# Allowed props per event: short labels or small whole numbers only.
PROP_KEYS = {"way", "count"}
DAILY_CAP = 200
_VISITOR = re.compile(r"^[A-Za-z0-9-]{8,64}$")
_LABEL = re.compile(r"^[a-z_]{1,24}$")


class EventIn(BaseModel):
    visitor: str
    name: str
    props: dict | None = None


def clean_props(props: dict | None) -> dict:
    out: dict = {}
    for key, value in (props or {}).items():
        if key not in PROP_KEYS:
            continue
        if isinstance(value, bool):
            continue
        if isinstance(value, int) and 0 <= value <= 1000:
            out[key] = value
        elif isinstance(value, str) and _LABEL.match(value):
            out[key] = value
    return out


def record_event(visitor: str, name: str, props: dict | None, user_id: str | None) -> bool:
    """Store one event. False when it was dropped (unknown name, bad id, over the cap)."""
    if name not in EVENT_NAMES or not _VISITOR.match(visitor):
        return False
    with psycopg.connect(os.getenv("DATABASE_URL") or "") as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT count(*) FROM events WHERE visitor = %s AND at > now() - interval '1 day'",
                (visitor,),
            )
            if cur.fetchone()[0] >= DAILY_CAP:
                return False
            cur.execute(
                "INSERT INTO events (visitor, user_id, name, props) VALUES (%s, %s, %s, %s)",
                (visitor, user_id, name, json.dumps(clean_props(props))),
            )
        conn.commit()
    return True


@router.post("/events", status_code=204)
def post_event(body: EventIn, request: Request) -> Response:
    try:
        user = get_current_user(request)
        record_event(body.visitor, body.name, body.props, str(user["id"]) if user else None)
    except Exception:  # tracking must never break the app
        log.warning("event not recorded", exc_info=True)
    return Response(status_code=204)
