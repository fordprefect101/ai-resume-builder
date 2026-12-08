"""Check the move to one profile + several resumes for every stored record. Run it on
the server before and after deploying, after a database backup.

    .venv/bin/python check_resumes_move.py

Records move on their own when they are next opened (and are saved through the one
save door then), so this script only reads: it proves the move loses nothing for
every record. Exit code 1 if any count or the main resume would differ. Prints
counts only, never content.
"""

from __future__ import annotations

import os

import psycopg
from dotenv import load_dotenv

from claims import is_on_resume, is_point
from payload_normalize import normalize_payload


def counts(p: dict) -> dict:
    sections = (p.get("inventory") or {}).get("sections") or {}
    claims = [c for c in p.get("claims") or [] if isinstance(c, dict)]
    variants = len(p.get("variants") or {})
    return {
        "entries": sum(len((b or {}).get("items") or []) for b in sections.values()),
        "points": sum(1 for c in claims if is_point(c)),
        "points_shown": sum(1 for c in claims if is_point(c) and is_on_resume(c)),
        "facts": len(p.get("facts") or []),
        "links": len(((p.get("inventory") or {}).get("basics") or {}).get("links") or []),
        "skills": len((p.get("inventory") or {}).get("skills") or []),
        "resumes": variants + len(p.get("resumes") or {}),
    }


def main_view(p: dict) -> dict:
    keep = ("resume", "templateId", "templateChoice", "templateReason", "inventory")
    return {k: p.get(k) for k in keep}


def main() -> int:
    load_dotenv(".env")
    url = os.getenv("DATABASE_URL")
    problems: list[str] = []
    moved: list[tuple[str, dict]] = []
    with psycopg.connect(url) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT session_id, payload FROM resume_snapshots ORDER BY session_id")
            rows = cur.fetchall()
            for session_id, raw in rows:
                # "Before": the record read without moving its tailored copies.
                ref = normalize_payload({**raw, "variants": {}})
                after = normalize_payload(raw)
                b = {**counts(ref), "resumes": len(raw.get("variants") or {}) + len(raw.get("resumes") or {})}
                a = counts(after)
                if b != a:
                    problems.append(f"{session_id}: counts differ {b} -> {a}")
                    continue
                if main_view(ref) != main_view(after):
                    problems.append(f"{session_id}: main resume would change")
                    continue
                if "activeResumeId" not in raw and after.get("activeResumeId") != after.get("mainResumeId"):
                    problems.append(f"{session_id}: main resume is not the open one")
                    continue
                moved.append((session_id, after))
            print(f"records: {len(rows)}, ok: {len(moved)}, problems: {len(problems)}")
            for line in problems:
                print("  -", line)
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
