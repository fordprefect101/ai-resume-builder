"""Improve one point: a single model call that offers better wordings of a point the
person already has. Nothing is saved here; the person picks an option on the page and it
is saved like any other edit (so Undo works).

Every option is checked by the same rules as the writing team, with the original point
as the only fact. An option that adds a number, a tool, a big word or a leadership
claim that the original does not have is dropped, never shown.
"""

from __future__ import annotations

import re
from pathlib import Path

from pydantic import BaseModel

from writing import models, records, rules
from writing.analyst import FIELDS, GUIDES

HERE = Path(__file__).parent
PROMPT = (HERE / "prompts" / "improve.md").read_text()
MAX_INPUT_CHARS = 600
MAX_OPTIONS = 3
# Style problems that make an option not worth offering (length is the strength
# score's job, and a slightly long option is still the person's call).
DROP_STYLE = {"first_person", "empty", "too_short", "weak_start"}


class ImproveOut(BaseModel):
    options: list[str]


def _clean(text: str) -> str:
    text = re.sub(r"\s+", " ", str(text or "")).strip()
    return text.rstrip(".").strip()


def keep_option(option: str, original: str, allowed_terms: list[str]) -> bool:
    """True when the option says nothing the original point does not."""
    owner = "me" if any(
        w in rules.OWNERSHIP_CLAIMS for w in re.findall(r"[a-z-]+", original.lower())
    ) else "unclear"
    fact = {"id": "f1", "content": original, "quote": original, "owner": owner}
    issues = rules.check_point({"content": option, "supportedBy": ["f1"]}, [fact], allowed_terms)
    return not any(i["code"] in rules.INVENTION_CODES or i["code"] in DROP_STYLE for i in issues)


def improve_point(text: str, context: dict, field: str = "general") -> tuple[list[str], dict]:
    """(options, trace). `context` names the entry: title, company or project name."""
    original = _clean(text)[:MAX_INPUT_CHARS]
    run = records.Run("improve")
    if len(original.split()) < 2:
        return [], run.as_trace()
    where = ", ".join(f"{k}: {v}" for k, v in context.items() if v)
    guide = GUIDES.get(field) or GUIDES["general"]
    messages = [
        {"role": "system", "content": PROMPT},
        {"role": "user", "content": (
            f"Field: {FIELDS.get(field, FIELDS['general'])}\n"
            f"Advice for this field:\n{guide}\n\n"
            f"Entry: {where or 'not given'}\n"
            f"The point: {original}"
        )},
    ]
    result = models.complete_json("writer", messages, ImproveOut, temperature=0.7)
    run.add(result, messages, name="improve")
    if not result.ok or result.data is None:
        return [], {**run.as_trace(), "error": result.error[:300]}

    allowed = [str(v) for v in context.values() if v]
    seen = {original.lower()}
    options: list[str] = []
    dropped = 0
    for raw in result.data.options:  # type: ignore[attr-defined]
        option = _clean(raw)
        if not option or option.lower() in seen:
            continue
        seen.add(option.lower())
        if keep_option(option, original, allowed):
            options.append(option)
        else:
            dropped += 1
        if len(options) == MAX_OPTIONS:
            break
    return options, {**run.as_trace(), "kept": len(options), "dropped": dropped}
