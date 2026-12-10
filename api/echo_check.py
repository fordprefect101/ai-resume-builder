"""Echo traps: tailored text must answer a job posting in the person's own words.

Two ways a tailored line can go wrong:
- It lifts the posting's wording. A recruiter who spots their own sentence (or their own
  informal phrase, like "messy problems") reads the line as generated from the posting.
- It claims a posting keyword (a tool, method or title) the person's facts never mention.
  That is an invented skill, the one thing this product must not do.

Plain code, no AI: shared word runs against the posting, and keyword checks against the
facts. Words the person's facts already contain are always fine.
"""

from __future__ import annotations

import re

MIN_RUN = 4  # shared runs of this many words or more count as lifted

_WORD = re.compile(r"[a-z0-9][a-z0-9+#./-]*[a-z0-9+#]|[a-z0-9]")


def _words(text: str) -> list[str]:
    return _WORD.findall(str(text or "").lower())


def _runs(words: list[str], n: int) -> set[tuple[str, ...]]:
    return {tuple(words[i : i + n]) for i in range(len(words) - n + 1)}


def _has_phrase(text_words: list[str], phrase: str) -> bool:
    target = _words(phrase)
    if not target:
        return False
    n = len(target)
    return any(text_words[i : i + n] == target for i in range(len(text_words) - n + 1))


def lifted_phrases(text: str, posting: str, facts_text: str, min_run: int = MIN_RUN) -> list[str]:
    """Runs of `min_run`+ words shared with the posting that the facts don't contain."""
    words = _words(text)
    posting_runs = _runs(_words(posting), min_run)
    fact_runs = _runs(_words(facts_text), min_run)
    flagged = [
        i
        for i in range(len(words) - min_run + 1)
        if (run := tuple(words[i : i + min_run])) in posting_runs and run not in fact_runs
    ]
    # Join overlapping runs into whole phrases.
    phrases: list[str] = []
    start = end = None
    for i in flagged:
        if start is not None and i <= end:
            end = i + min_run
            continue
        if start is not None:
            phrases.append(" ".join(words[start:end]))
        start, end = i, i + min_run
    if start is not None:
        phrases.append(" ".join(words[start:end]))
    return phrases


def echo_problems(
    text: str,
    posting: str,
    facts_text: str,
    keywords: list[str] | None = None,
    voice_phrases: list[str] | None = None,
) -> dict:
    """What a tailored line gets wrong. `ok` is True when there is nothing to fix."""
    words = _words(text)
    fact_words = _words(facts_text)
    voice = [
        p
        for p in voice_phrases or []
        if _has_phrase(words, p) and not _has_phrase(fact_words, p)
    ]
    unsupported = [
        k
        for k in keywords or []
        if _has_phrase(words, k) and not _has_phrase(fact_words, k)
    ]
    lifted = lifted_phrases(text, posting, facts_text)
    return {
        "ok": not (voice or unsupported or lifted),
        "lifted": lifted,
        "voice": voice,
        "unsupportedKeywords": unsupported,
    }


def supported_keywords(keywords: list[str], facts_text: str) -> list[str]:
    """Posting keywords the person's facts back up: the only ones a tailored line may use."""
    fact_words = _words(facts_text)
    return [k for k in keywords if _has_phrase(fact_words, k)]


def describe(problems: dict) -> str:
    """The problems as one plain instruction, for a rewrite."""
    parts = []
    if problems.get("lifted"):
        parts.append("these phrases are copied from the job posting: " + "; ".join(problems["lifted"]))
    if problems.get("voice"):
        parts.append("these are the posting's own informal words: " + "; ".join(problems["voice"]))
    if problems.get("unsupportedKeywords"):
        parts.append(
            "the facts never mention: " + ", ".join(problems["unsupportedKeywords"]) + " (remove them)"
        )
    return "Rewrite it. " + ". ".join(parts) + "." if parts else ""
