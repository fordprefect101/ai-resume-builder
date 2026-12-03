"""
Sign in with Google (OpenID Connect, authorization-code flow with PKCE).

1. /auth/google/start sends the browser to Google with a random `state`, `nonce`
   and PKCE code challenge, remembered in a short-lived cookie.
2. Google sends the browser back to /auth/google/callback with a one-time code.
   The server swaps it for an ID token directly with Google (over TLS, using the
   client secret), checks who the token is for, and logs the person in with the
   same session cookie as email + password login.
3. The browser lands on the app at /?google=ok (or cancelled / failed).

Accounts: matched by Google's stable user id (`sub`) first, then by email. An
existing account with the same email is linked only because Google has verified
that email. If that account was never verified, its password is cleared: someone
may have signed up with this email without owning it.

Settings: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and API_PUBLIC_URL (this API's
address as the browser sees it; the redirect URI is API_PUBLIC_URL +
/auth/google/callback and must be listed in the Google Cloud console).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import ssl
import time
import urllib.parse
import urllib.request
import uuid

import psycopg
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import RedirectResponse

from auth import (
    PUBLIC_APP_URL,
    cookie_secure,
    issue_session,
    set_session_cookie,
    validate_email,
)

logger = logging.getLogger(__name__)
router = APIRouter()

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
ISSUERS = {"https://accounts.google.com", "accounts.google.com"}
STATE_COOKIE = "rb_google"
STATE_PATH = "/auth/google"
STATE_MINUTES = 10


def _client_id() -> str:
    return os.getenv("GOOGLE_CLIENT_ID", "").strip()


def _client_secret() -> str:
    return os.getenv("GOOGLE_CLIENT_SECRET", "").strip()


def google_configured() -> bool:
    return bool(_client_id() and _client_secret())


def _api_base() -> str:
    return os.getenv("API_PUBLIC_URL", "http://localhost:8081").rstrip("/")


def redirect_uri() -> str:
    return f"{_api_base()}{STATE_PATH}/callback"


def cookie_path() -> str:
    """
    The path the browser sees. Live, the API sits behind /api (Caddy strips it),
    so the cookie must be on /api/auth/google or the browser never sends it back.
    """
    return urllib.parse.urlsplit(_api_base()).path.rstrip("/") + STATE_PATH


def _b64url(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def _b64url_decode(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def _db() -> str:
    url = os.getenv("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL is not set")
    return url


class GoogleSignInError(Exception):
    """The answer from Google could not be trusted or used. Nobody is logged in."""


def exchange_code(code: str, verifier: str) -> dict:
    """Swap the one-time code for Google's ID token and return its claims."""
    body = urllib.parse.urlencode(
        {
            "code": code,
            "client_id": _client_id(),
            "client_secret": _client_secret(),
            "redirect_uri": redirect_uri(),
            "grant_type": "authorization_code",
            "code_verifier": verifier,
        }
    ).encode()
    req = urllib.request.Request(
        TOKEN_URL,
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10, context=ssl.create_default_context()) as res:
            data = json.loads(res.read(65536))
    except Exception as err:  # network, HTTP 4xx/5xx, bad JSON
        raise GoogleSignInError(f"token exchange failed: {type(err).__name__}") from err
    token = data.get("id_token") if isinstance(data, dict) else None
    if not isinstance(token, str) or token.count(".") != 2:
        raise GoogleSignInError("no id_token in Google's answer")
    try:
        return json.loads(_b64url_decode(token.split(".")[1]))
    except Exception as err:
        raise GoogleSignInError("id_token could not be read") from err


def check_claims(claims: dict, nonce: str, now: float | None = None) -> tuple[str, str]:
    """
    The token came straight from Google's token endpoint over TLS, so its
    signature need not be checked again (OpenID Connect Core 3.1.3.7); these
    checks make sure it is for this app, this sign-in, and a verified email.
    Returns (google user id, email).
    """
    now = time.time() if now is None else now
    if claims.get("iss") not in ISSUERS:
        raise GoogleSignInError("wrong issuer")
    aud = claims.get("aud")
    if aud != _client_id() and not (isinstance(aud, list) and _client_id() in aud):
        raise GoogleSignInError("token is for another app")
    if not isinstance(claims.get("exp"), (int, float)) or claims["exp"] < now:
        raise GoogleSignInError("token expired")
    if not hmac.compare_digest(str(claims.get("nonce", "")), nonce):
        raise GoogleSignInError("nonce does not match")
    if claims.get("email_verified") is not True:
        raise GoogleSignInError("Google has not verified this email")
    sub = claims.get("sub")
    if not isinstance(sub, str) or not sub:
        raise GoogleSignInError("no user id")
    try:
        email = validate_email(str(claims.get("email", "")))
    except HTTPException as err:
        raise GoogleSignInError("unusable email") from err
    return sub, email


def find_or_create_user(cur, sub: str, email: str) -> str:
    """The account for this Google user: by Google id, then by email, else a new one."""
    cur.execute("SELECT id FROM users WHERE google_sub = %s", (sub,))
    row = cur.fetchone()
    if row:
        return str(row[0])

    cur.execute(
        "SELECT id, google_sub, email_verified_at FROM users WHERE email = %s",
        (email,),
    )
    row = cur.fetchone()
    if row:
        user_id, linked_sub, verified_at = str(row[0]), row[1], row[2]
        if linked_sub and linked_sub != sub:
            raise GoogleSignInError("email already linked to another Google account")
        # Never verified: whoever set that password may not own the email.
        cur.execute(
            """
            UPDATE users
            SET google_sub = %s,
                email_verified_at = COALESCE(email_verified_at, now()),
                password_hash = CASE WHEN %s THEN password_hash ELSE NULL END
            WHERE id = %s
            """,
            (sub, verified_at is not None, user_id),
        )
        return user_id

    user_id = str(uuid.uuid4())
    cur.execute(
        """
        INSERT INTO users (id, email, password_hash, email_verified_at, google_sub)
        VALUES (%s, %s, NULL, now(), %s)
        """,
        (user_id, email, sub),
    )
    return user_id


@router.get("/auth/providers")
def providers():
    """Which sign-in options this server offers, so the app only shows working buttons."""
    return {"google": google_configured()}


@router.get(f"{STATE_PATH}/start")
def google_start():
    if not google_configured():
        raise HTTPException(status_code=404, detail="Google sign-in is not set up")
    state = secrets.token_urlsafe(32)
    nonce = secrets.token_urlsafe(32)
    verifier = secrets.token_urlsafe(64)
    challenge = _b64url(hashlib.sha256(verifier.encode()).digest())
    query = urllib.parse.urlencode(
        {
            "client_id": _client_id(),
            "redirect_uri": redirect_uri(),
            "response_type": "code",
            "scope": "openid email",
            "state": state,
            "nonce": nonce,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "prompt": "select_account",
        }
    )
    response = RedirectResponse(f"{AUTH_URL}?{query}", status_code=302)
    response.set_cookie(
        STATE_COOKIE,
        f"{state}.{nonce}.{verifier}",
        httponly=True,
        samesite="lax",
        secure=cookie_secure(),
        max_age=STATE_MINUTES * 60,
        path=cookie_path(),
    )
    return response


def _back_to_app(result: str) -> RedirectResponse:
    response = RedirectResponse(f"{PUBLIC_APP_URL}/?google={result}", status_code=302)
    response.delete_cookie(STATE_COOKIE, path=cookie_path())
    return response


@router.get(f"{STATE_PATH}/callback")
def google_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    error: str | None = None,
):
    if error:
        return _back_to_app("cancelled")
    saved = (request.cookies.get(STATE_COOKIE) or "").split(".")
    if not code or not state or len(saved) != 3 or not google_configured():
        return _back_to_app("failed")
    saved_state, nonce, verifier = saved
    if not hmac.compare_digest(saved_state, state):
        return _back_to_app("failed")

    try:
        sub, email = check_claims(exchange_code(code, verifier), nonce)
        with psycopg.connect(_db()) as conn:
            with conn.cursor() as cur:
                user_id = find_or_create_user(cur, sub, email)
                token = issue_session(cur, user_id)
            conn.commit()
    except GoogleSignInError as err:
        logger.warning("Google sign-in refused: %s", err)
        return _back_to_app("failed")

    response = _back_to_app("ok")
    set_session_cookie(response, token)
    return response
