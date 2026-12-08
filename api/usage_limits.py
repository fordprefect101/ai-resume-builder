"""Daily AI limits per visitor: the one place that counts what costs money.

A visitor is the logged-in user, else the session id (else the network address, for
calls that have neither). Counts live in Postgres, one row per visitor, kind and UTC day,
so the day resets at UTC midnight. Every endpoint that calls a paid model goes through
`charge`; evals check that none skips it.
"""

from __future__ import annotations

import hashlib
import os
from datetime import date, datetime, timedelta, timezone

import psycopg
from fastapi import HTTPException, Request

from byok import has_own_key, openrouter_active

# kind -> (setting name, default per day). Names are spelled out so .env.example can be checked.
LIMITS: dict[str, tuple[str, int]] = {
    "chat": ("DAILY_LIMIT_CHAT", 30),
    "mutate": ("DAILY_LIMIT_MUTATE", 30),
    "realtime": ("DAILY_LIMIT_REALTIME", 5),
    "rewrite": ("DAILY_LIMIT_REWRITE", 20),
    "improve": ("DAILY_LIMIT_IMPROVE", 40),
    "analyze_jd": ("DAILY_LIMIT_ANALYZE_JD", 5),
    "pdf_import": ("DAILY_LIMIT_PDF_IMPORT", 3),
    "enrichment": ("DAILY_LIMIT_ENRICHMENT", 30),
    "email": ("DAILY_LIMIT_EMAIL_PER_ADDRESS", 5),
    "email_total": ("DAILY_LIMIT_EMAIL_TOTAL", 90),
}

# Careful estimate of one use, in millionths of a dollar. The whole-app budget reserves this
# up front because the real cost is only known later. Voice assumes a full-length call.
ESTIMATED_COST_MICROS: dict[str, int] = {
    "chat": 5_000,
    "mutate": 5_000,
    "realtime": 300_000,
    "rewrite": 10_000,
    "improve": 2_000,
    "analyze_jd": 10_000,
    "pdf_import": 10_000,
    "enrichment": 2_000,
}
DEFAULT_DAILY_BUDGET_USD = 5.0

# Plain names for the message shown to the person.
LABELS = {
    "chat": "chat messages",
    "mutate": "resume edits",
    "realtime": "voice calls",
    "rewrite": "point rewrites",
    "improve": "point improvements",
    "analyze_jd": "job tailoring runs",
    "pdf_import": "PDF imports",
    "enrichment": "automatic tidy-ups",
    "email": "emails to this address",
    "email_total": "emails",
}

_CHARGE_SQL = (
    "INSERT INTO usage_counts (visitor, kind, day, count) VALUES (%s, %s, %s, %s) "
    "ON CONFLICT (visitor, kind, day) DO UPDATE SET count = usage_counts.count + EXCLUDED.count "
    "WHERE usage_counts.count + EXCLUDED.count <= %s RETURNING count"
)

_BUDGET_SQL = (
    "INSERT INTO usage_budget (day, spent_micros) VALUES (%s, %s) "
    "ON CONFLICT (day) DO UPDATE SET spent_micros = usage_budget.spent_micros + EXCLUDED.spent_micros "
    "WHERE usage_budget.spent_micros + EXCLUDED.spent_micros <= %s RETURNING spent_micros"
)


def limit_for(kind: str) -> int:
    name, default = LIMITS[kind]
    raw = os.getenv(name)
    try:
        value = int(raw) if raw else default
    except ValueError:
        return default
    return max(value, 0)


def today(now: datetime | None = None) -> date:
    return (now or datetime.now(timezone.utc)).date()


def resets_at(now: datetime | None = None) -> datetime:
    start = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    return datetime.combine(start.date() + timedelta(days=1), datetime.min.time(), timezone.utc)


def visitor_key(request: Request, user: dict | None, session_id: str | None = None) -> str:
    if user:
        return f"user:{user['id']}"
    if session_id:
        return f"session:{session_id}"
    host = request.client.host if request.client else "unknown"
    return f"ip:{host}"


def over_limit_message(kind: str, now: datetime | None = None) -> str:
    now = now or datetime.now(timezone.utc)
    reset = resets_at(now)
    hours = max(1, round((reset - now).total_seconds() / 3600))
    return (
        f"You have used today's free limit for {LABELS[kind]}. It resets at "
        f"{reset:%H:%M} UTC (in about {hours} {'hour' if hours == 1 else 'hours'}). "
        "You can keep going now by adding your own OpenAI key."
    )


def charge_cursor(cur, visitor: str, kind: str, amount: int = 1, now: datetime | None = None) -> bool:
    """Add `amount` to today's count unless that passes the limit. True when allowed."""
    limit = limit_for(kind)
    if amount > limit:
        return False
    cur.execute(_CHARGE_SQL, (visitor, kind, today(now), amount, limit))
    return cur.fetchone() is not None


def daily_budget_micros() -> int:
    """The most the whole app may spend on AI in one UTC day, in millionths of a dollar."""
    raw = os.getenv("DAILY_BUDGET_USD")
    try:
        value = float(raw) if raw else DEFAULT_DAILY_BUDGET_USD
    except ValueError:
        value = DEFAULT_DAILY_BUDGET_USD
    if value != value or value in (float("inf"), float("-inf")):
        value = DEFAULT_DAILY_BUDGET_USD
    return max(int(value * 1_000_000), 0)


def charge_budget_cursor(cur, kind: str, now: datetime | None = None) -> bool:
    """Reserve this use's estimated cost unless that passes today's whole-app budget."""
    amount = ESTIMATED_COST_MICROS[kind]
    budget = daily_budget_micros()
    if amount > budget:
        return False
    cur.execute(_BUDGET_SQL, (today(now), amount, budget))
    return cur.fetchone() is not None


def budget_message(now: datetime | None = None) -> str:
    now = now or datetime.now(timezone.utc)
    reset = resets_at(now)
    return (
        f"Free AI use is full for today. It resets at {reset:%H:%M} UTC. "
        "You can keep going now by adding your own OpenAI key."
    )


def _try_spend(request: Request, user: dict | None, kind: str, session_id: str | None) -> str | None:
    """None when allowed, else what refused it: 'visitor' or 'budget'. Refusals count nothing.

    A request that carries the person's own key costs us nothing, so it is not counted."""
    if has_own_key():
        return None
    visitor = visitor_key(request, user, session_id)
    with psycopg.connect(os.getenv("DATABASE_URL") or "") as conn:
        with conn.cursor() as cur:
            refused = None
            if not charge_cursor(cur, visitor, kind):
                refused = "visitor"
            elif (kind == "realtime" or not openrouter_active()) and not charge_budget_cursor(cur, kind):
                # Free text models cost nothing, so only paid calls use up the budget.
                refused = "budget"
        if refused:
            conn.rollback()
        else:
            conn.commit()
    return refused


def spend(request: Request, user: dict | None, kind: str, session_id: str | None = None) -> bool:
    """Count one use. True when allowed; False when over the visitor's limit or the budget."""
    return _try_spend(request, user, kind, session_id) is None


def charge(request: Request, user: dict | None, kind: str, session_id: str | None = None) -> None:
    """Count one use or refuse with a 429 that says when the limit resets."""
    refused = _try_spend(request, user, kind, session_id)
    if refused:
        raise HTTPException(
            status_code=429,
            detail=budget_message() if refused == "budget" else over_limit_message(kind),
            headers={"Retry-After": str(int((resets_at() - datetime.now(timezone.utc)).total_seconds()))},
        )


def require_voice_access(user: dict | None) -> None:
    """Voice is the costliest feature: on our key it needs a verified account."""
    if has_own_key() or (user and user.get("emailVerified")):
        return
    raise HTTPException(status_code=401, detail="Create a free account to use voice.")


def allow_email(address: str, now: datetime | None = None) -> bool:
    """Count one outgoing email, per address and overall, so the forms cannot be used to spam."""
    digest = hashlib.sha256(address.strip().lower().encode()).hexdigest()
    with psycopg.connect(os.getenv("DATABASE_URL") or "") as conn:
        with conn.cursor() as cur:
            allowed = charge_cursor(cur, f"email:{digest}", "email", now=now) and charge_cursor(
                cur, "all", "email_total", now=now
            )
        if allowed:
            conn.commit()
        else:
            conn.rollback()
    return allowed
