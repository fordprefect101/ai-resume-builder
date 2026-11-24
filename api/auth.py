"""Email + password auth. Links go out through Resend; on localhost without it they are printed."""

from __future__ import annotations

import hashlib
import json
import logging
import os
import secrets
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import bcrypt
import psycopg
from fastapi import HTTPException, Request, Response

from contact.shape import EMAIL_RE, normalize_email
from usage_limits import allow_email

logger = logging.getLogger("auth")

COOKIE_NAME = "rb_session"
SESSION_DAYS = 30
VERIFY_HOURS = 48
RESET_HOURS = 2
MIN_PASSWORD = 8

DATABASE_URL = os.getenv("DATABASE_URL")
PUBLIC_APP_URL = os.getenv("PUBLIC_APP_URL", "http://localhost:5173").rstrip("/")


def _db() -> str:
    url = os.getenv("DATABASE_URL") or DATABASE_URL
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return url


def smtp_configured() -> bool:
    return bool(os.getenv("RESEND_API_KEY") and os.getenv("EMAIL_FROM"))


def is_local_app() -> bool:
    host = urllib.parse.urlparse(os.getenv("PUBLIC_APP_URL") or PUBLIC_APP_URL).hostname
    return host in {"localhost", "127.0.0.1", "::1"}


def ensure_auth_schema() -> None:
    sql = (Path(__file__).parent / "db" / "auth.sql").read_text()
    statements = [part.strip() for part in sql.split(";") if part.strip()]
    with psycopg.connect(_db()) as conn:
        with conn.cursor() as cur:
            for statement in statements:
                cur.execute(statement)
        conn.commit()


def validate_email(email: str) -> str:
    value = normalize_email(email)
    if not EMAIL_RE.match(value):
        raise HTTPException(status_code=400, detail="Enter a valid email address")
    return value


def validate_password(password: str) -> str:
    if not isinstance(password, str) or len(password) < MIN_PASSWORD:
        raise HTTPException(
            status_code=400,
            detail=f"Password must be at least {MIN_PASSWORD} characters",
        )
    return password


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def check_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode(), password_hash.encode())
    except ValueError:
        return False


def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def cookie_secure() -> bool:
    return os.getenv("COOKIE_SECURE", "false").lower() == "true"


def set_session_cookie(response: Response, raw_token: str) -> None:
    response.set_cookie(
        COOKIE_NAME,
        raw_token,
        httponly=True,
        samesite="lax",
        secure=cookie_secure(),
        max_age=SESSION_DAYS * 24 * 3600,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/")


def issue_session(cur, user_id: str) -> str:
    raw = secrets.token_urlsafe(32)
    cur.execute(
        """
        INSERT INTO auth_sessions (id, user_id, token_hash, expires_at)
        VALUES (%s, %s, %s, %s)
        """,
        (
            str(uuid.uuid4()),
            user_id,
            _hash_token(raw),
            _now() + timedelta(days=SESSION_DAYS),
        ),
    )
    return raw


def get_current_user(request: Request) -> dict | None:
    raw = request.cookies.get(COOKIE_NAME)
    if not raw:
        return None
    with psycopg.connect(_db()) as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT u.id, u.email, u.email_verified_at
                FROM auth_sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = %s AND s.expires_at > now()
                """,
                (_hash_token(raw),),
            )
            row = cur.fetchone()
    if not row:
        return None
    return {
        "id": str(row[0]),
        "email": row[1],
        "emailVerified": row[2] is not None,
    }


def revoke_session(raw_token: str) -> None:
    with psycopg.connect(_db()) as conn:
        with conn.cursor() as cur:
            cur.execute(
                "DELETE FROM auth_sessions WHERE token_hash = %s",
                (_hash_token(raw_token),),
            )
        conn.commit()


def require_user(request: Request) -> dict:
    user = get_current_user(request)
    if not user:
        raise HTTPException(status_code=401, detail="Log in to continue")
    return user


def require_verified_user(request: Request) -> dict:
    user = require_user(request)
    if not user["emailVerified"]:
        raise HTTPException(
            status_code=403,
            detail="Verify your email before saving or logging in",
        )
    return user


def user_resume_session(cur, user_id: str) -> tuple | None:
    cur.execute(
        """
        SELECT session_id, payload, version
        FROM resume_snapshots
        WHERE user_id = %s
        """,
        (user_id,),
    )
    return cur.fetchone()


def load_snapshot(cur, session_id: str, user: dict | None) -> tuple:
    cur.execute(
        """
        SELECT session_id, payload, version, user_id
        FROM resume_snapshots
        WHERE session_id = %s
        """,
        (session_id,),
    )
    row = cur.fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Resume not found")
    owner = row[3]
    if owner is not None and (user is None or user["id"] != str(owner)):
        raise HTTPException(
            status_code=403,
            detail="This resume belongs to another account",
        )
    return row


def issue_email_token(cur, user_id: str, purpose: str, hours: int) -> str:
    cur.execute(
        """
        UPDATE email_tokens
        SET used_at = now()
        WHERE user_id = %s AND purpose = %s AND used_at IS NULL
        """,
        (user_id, purpose),
    )
    raw = secrets.token_urlsafe(32)
    cur.execute(
        """
        INSERT INTO email_tokens (id, user_id, purpose, token_hash, expires_at)
        VALUES (%s, %s, %s, %s, %s)
        """,
        (
            str(uuid.uuid4()),
            user_id,
            purpose,
            _hash_token(raw),
            _now() + timedelta(hours=hours),
        ),
    )
    return raw


def app_link(kind: str, token: str) -> str:
    return f"{PUBLIC_APP_URL}/?{kind}={token}"


def _send_email(kind: str, email: str, url: str) -> None:
    subject, action, lasts = (
        ("Reset your password", "reset your password", f"{RESET_HOURS} hours")
        if kind == "reset"
        else ("Verify your email", "verify your email", f"{VERIFY_HOURS} hours")
    )
    body = {
        "from": os.environ["EMAIL_FROM"],
        "to": [email],
        "subject": subject,
        "text": (
            f"Open this link to {action}:\n\n{url}\n\n"
            f"It works for {lasts}. If you did not ask for this, you can ignore this email."
        ),
    }
    req = urllib.request.Request(
        "https://api.resend.com/emails",
        data=json.dumps(body).encode(),
        headers={
            "Authorization": f"Bearer {os.environ['RESEND_API_KEY']}",
            "Content-Type": "application/json",
            "User-Agent": "resume-builder/1.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10):
            return
    except (urllib.error.URLError, TimeoutError) as err:
        # The link and key must never reach the logs.
        code = getattr(err, "code", "network")
        logger.error("Could not send %s email (%s)", kind, code)
        raise HTTPException(
            status_code=502,
            detail="We could not send the email. Please try again in a few minutes.",
        ) from None


def deliver_link(kind: str, email: str, token: str) -> str:
    """Email the link. Without email it is printed on localhost and refused anywhere else."""
    url = app_link(kind, token)
    if smtp_configured():
        if not allow_email(email):
            raise HTTPException(
                status_code=429,
                detail="Too many emails today. Please try again tomorrow.",
            )
        _send_email(kind, email, url)
        return url
    if not is_local_app():
        logger.error("Email is not configured: set RESEND_API_KEY and EMAIL_FROM")
        raise HTTPException(
            status_code=503,
            detail="Email is not available right now. Please try again later.",
        )
    logger.warning("AUTH %s link for %s: %s", kind, email, url)
    print(f"[auth] {kind} link for {email}: {url}", flush=True)
    return url


def consume_email_token(cur, raw_token: str, purpose: str) -> str:
    cur.execute(
        """
        SELECT id, user_id, expires_at, used_at
        FROM email_tokens
        WHERE token_hash = %s AND purpose = %s
        """,
        (_hash_token(raw_token), purpose),
    )
    row = cur.fetchone()
    if not row:
        raise HTTPException(status_code=400, detail="This link is invalid")
    token_id, user_id, expires_at, used_at = row
    if used_at is not None:
        raise HTTPException(status_code=400, detail="This link was already used")
    if expires_at < _now():
        raise HTTPException(status_code=400, detail="This link has expired")
    cur.execute(
        "UPDATE email_tokens SET used_at = now() WHERE id = %s",
        (token_id,),
    )
    return str(user_id)
