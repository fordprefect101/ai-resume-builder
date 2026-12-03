"""
Formatting marks in resume text written by the page editor.

Marks: **bold**, *italic*, ++underline++, [label](https://link). A literal mark
character is escaped with a backslash (\\*, \\+, \\[, \\], \\\\). Only points and
summaries saved by the page editor carry marks; they are flagged (point
"marks": true, resume "summaryMarks": true). Older text has no flag and is
always shown exactly as written, so a "*" in it never turns into italics.
"""

from __future__ import annotations

import re

_LINK = re.compile(r"(?<!\\)\[((?:\\.|[^\]\\])*)\]\(((?:[^()\s]|\([^()\s]*\))*)\)")
_SAFE_URL = re.compile(r"^(https?://|mailto:)[^\s<>\"']+$", re.IGNORECASE)
_ESCAPED = re.compile(r"\\([\\*+\[\]])")


def safe_url(url: str) -> bool:
    return bool(_SAFE_URL.match(url or ""))


def clean_marks(text: str) -> str:
    """
    Keep allowed marks; a link whose address is not http(s) or mailto keeps its
    label as plain text. Control characters and line breaks are removed.
    """
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", str(text or "")).strip()

    def fix_link(match: re.Match) -> str:
        label, url = match.group(1), match.group(2)
        return match.group(0) if safe_url(url) else label

    return _LINK.sub(fix_link, text)


def plain_text(text: str, *, marks: bool = True) -> str:
    """Text without marks, for AI prompts, matching and checks."""
    if not marks:
        return str(text or "")
    text = _LINK.sub(lambda m: m.group(1), str(text or ""))
    text = re.sub(r"(?<!\\)\*\*|(?<!\\)\+\+|(?<!\\)\*", "", text)
    return _ESCAPED.sub(r"\1", text)


def escape_plain(text: str) -> str:
    """Turn plain text into marked text that shows exactly the same characters."""
    return re.sub(r"([\\*+\[\]])", r"\\\1", str(text or ""))
