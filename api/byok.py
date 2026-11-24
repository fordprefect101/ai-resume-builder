"""Bring your own key: a visitor's own OpenAI key, used for the one request that carries it.

The website sends the key in the `X-OpenAI-Key` header. It lives only in a context variable for
that request: never stored, never logged, never put in traces or error messages (`redact`).
A request with the person's key is not counted against the daily limit (see usage_limits).
"""

from __future__ import annotations

import contextvars
import logging
import os
import re
from types import SimpleNamespace

OPENROUTER_URL = "https://openrouter.ai/api/v1"
FREE_ROUTER = "openrouter/free"
# Fastest accurate free models on a real resume import (measured 2026-11-23), best first.
# OpenRouter moves to the next one when a model is busy or fails.
DEFAULT_FREE_MODEL = "particle-ai/particle-1:free"
FREE_FALLBACKS = ("nvidia/nemotron-3-ultra-550b-a55b:free", "dots-studio/dots-3-note-preview:free")
KEY_HEADER = "x-openai-key"
_KEY: contextvars.ContextVar[str | None] = contextvars.ContextVar("own_openai_key", default=None)

# Anything shaped like an OpenAI key, plus the current request's key whatever its shape.
_KEY_SHAPE = re.compile(r"sk-[A-Za-z0-9_\-]{8,}")
HIDDEN = "[hidden key]"


def own_key() -> str | None:
    return _KEY.get()


def has_own_key() -> bool:
    return bool(_KEY.get())


def api_key() -> str | None:
    """The visitor's own key for this request, else the server's key."""
    return _KEY.get() or os.getenv("OPENAI_API_KEY") or None


def redact(text):
    """Hide any key in a piece of text. Non-text values come back unchanged."""
    if not isinstance(text, str):
        return text
    key = _KEY.get()
    if key:
        text = text.replace(key, HIDDEN)
    return _KEY_SHAPE.sub(HIDDEN, text)


class NotFreeModel(ValueError):
    """The OpenRouter model setting names something that could cost money."""


def openrouter_active() -> bool:
    """Text AI uses free OpenRouter models, unless this visitor brought their own OpenAI key."""
    return not _KEY.get() and bool((os.getenv("OPENROUTER_API_KEY") or "").strip())


def free_model() -> str:
    model = (os.getenv("OPENROUTER_MODEL") or DEFAULT_FREE_MODEL).strip()
    if model != FREE_ROUTER and not model.endswith(":free"):
        raise NotFreeModel("Only free OpenRouter models are allowed.")
    return model


def text_api_key() -> str | None:
    """The key text AI will use. Voice keeps using `api_key`, which is always OpenAI."""
    if openrouter_active():
        return os.environ["OPENROUTER_API_KEY"].strip()
    return api_key()


def _clean_json(text: str) -> str:
    """Free models sometimes wrap JSON in a code fence or a sentence."""
    start, end = text.find("{"), text.rfind("}")
    return text[start : end + 1] if start != -1 and end > start else text


def _free_chat(**kwargs):
    from openai import OpenAI

    wants_json = (kwargs.get("response_format") or {}).get("type") == "json_object"
    kwargs["model"] = free_model()
    kwargs["extra_body"] = {
        **(kwargs.get("extra_body") or {}),
        "reasoning": {"exclude": True},
        # A second lock: OpenRouter must refuse any provider that charges for this request.
        "provider": {"max_price": {"prompt": 0, "completion": 0}, "data_collection": "allow"},
    }
    if kwargs["model"] == DEFAULT_FREE_MODEL:
        kwargs["extra_body"]["models"] = [DEFAULT_FREE_MODEL, *FREE_FALLBACKS]
    response = OpenAI(
        api_key=text_api_key(), base_url=OPENROUTER_URL, timeout=60, max_retries=1
    ).chat.completions.create(**kwargs)
    if not response.choices:
        raise RuntimeError("free_ai_unavailable: the free model returned nothing")
    message = response.choices[0].message
    if wants_json and message.content:
        message.content = _clean_json(message.content)
    return response


class _FreeCompletions:
    def create(self, **kwargs):
        return _free_chat(**kwargs)


class _FreeResponses:
    """The app's two tidy-up calls use OpenAI's Responses format; OpenRouter gets them as chat."""

    def create(self, *, input, text=None, **_ignored):
        wants_json = ((text or {}).get("format") or {}).get("type") == "json_object"
        extra = {"response_format": {"type": "json_object"}} if wants_json else {}
        response = _free_chat(messages=input, **extra)
        return SimpleNamespace(output_text=response.choices[0].message.content or "")


class _FreeClient:
    chat = SimpleNamespace(completions=_FreeCompletions())
    responses = _FreeResponses()


def make_client():
    if openrouter_active():
        return _FreeClient()

    from openai import OpenAI

    return OpenAI(api_key=api_key())


class _RequestClient:
    """Stands in for an OpenAI client: each use builds one with this request's key."""

    def __getattr__(self, name):
        return getattr(make_client(), name)


client = _RequestClient()


class OwnKeyMiddleware:
    """Pure ASGI, so the key is set in the same context the endpoint runs in."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        value = None
        for name, raw in scope.get("headers", []):
            if name == KEY_HEADER.encode():
                value = raw.decode("latin-1").strip() or None
                break
        token = _KEY.set(value)
        try:
            return await self.app(scope, receive, send)
        finally:
            _KEY.reset(token)


class RedactFilter(logging.Filter):
    """Keeps keys out of every log line, including formatted exceptions."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            record.msg = redact(record.getMessage())
            record.args = None
            if record.exc_info:
                import traceback

                record.exc_text = redact("".join(traceback.format_exception(*record.exc_info)))
                record.exc_info = None
        except Exception:  # logging must never break a request
            pass
        return True


def install_log_redaction() -> None:
    root = logging.getLogger()
    for handler in root.handlers:
        handler.addFilter(RedactFilter())
    root.addFilter(RedactFilter())
    for name in ("contact", "uvicorn.error", "uvicorn"):
        logging.getLogger(name).addFilter(RedactFilter())
