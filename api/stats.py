"""Prints a short usage report from the events table.

    python stats.py            # last 30 days
    python stats.py --days 7

Reads DATABASE_URL (from api/.env when present). Prints counts only, never ids.
"""

from __future__ import annotations

import argparse
import os

import psycopg
from dotenv import load_dotenv

QUERIES = {
    "visitors": "SELECT count(DISTINCT visitor) FROM events WHERE name = 'visit' AND at > %(since)s",
    "started": "SELECT count(DISTINCT visitor) FROM events WHERE name = 'resume_started' AND at > %(since)s",
    "started_by_way": """
        SELECT coalesce(props->>'way', '?'), count(*) FROM events
        WHERE name = 'resume_started' AND at > %(since)s GROUP BY 1 ORDER BY 2 DESC""",
    # Per visitor: first visit to first resume, only for people who started one in the window.
    "minutes_to_start": """
        WITH firsts AS (
          SELECT visitor,
                 min(at) FILTER (WHERE name = 'visit') AS seen,
                 min(at) FILTER (WHERE name = 'resume_started') AS started
          FROM events GROUP BY visitor)
        SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM started - seen) / 60)
        FROM firsts WHERE started > %(since)s AND seen IS NOT NULL AND started >= seen""",
    "shown": "SELECT count(*) FROM events WHERE name = 'suggestion_shown' AND at > %(since)s",
    "kept": "SELECT count(*) FROM events WHERE name = 'suggestion_kept' AND at > %(since)s",
    "pdf": "SELECT count(*), count(DISTINCT visitor) FROM events WHERE name = 'pdf_download' AND at > %(since)s",
    # Of visitors whose first day is at least a day old, how many visited again the next day.
    "next_day": """
        WITH days AS (SELECT DISTINCT visitor, at::date AS day FROM events),
             firsts AS (SELECT visitor, min(day) AS first_day FROM days GROUP BY visitor)
        SELECT count(*),
               count(*) FILTER (WHERE EXISTS (
                 SELECT 1 FROM days d WHERE d.visitor = f.visitor AND d.day = f.first_day + 1))
        FROM firsts f
        WHERE f.first_day > %(since)s::date AND f.first_day < current_date""",
    # Portfolio (ranaparth.in).
    "pf_visitors": "SELECT count(DISTINCT visitor), count(*) FROM events WHERE name = 'pf_view' AND at > %(since)s",
    "pf_pages": """
        SELECT coalesce(props->>'page', '?'), count(*), count(DISTINCT visitor) FROM events
        WHERE name = 'pf_view' AND at > %(since)s GROUP BY 1 ORDER BY 2 DESC""",
    "pf_from": """
        SELECT coalesce(props->>'from', '?'), count(DISTINCT visitor) FROM events
        WHERE name = 'pf_view' AND at > %(since)s AND props->>'from' <> 'site' GROUP BY 1 ORDER BY 2 DESC""",
    "pf_clicks": """
        SELECT coalesce(props->>'target', '?'), count(*), count(DISTINCT visitor) FROM events
        WHERE name = 'pf_click' AND at > %(since)s GROUP BY 1 ORDER BY 2 DESC""",
}
LISTS = {"started_by_way", "pf_pages", "pf_from", "pf_clicks"}


def pct(part: float, whole: float) -> str:
    return f"{100 * part / whole:.0f}%" if whole else "n/a"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--days", type=int, default=30)
    args = parser.parse_args()
    load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))
    with psycopg.connect(os.getenv("DATABASE_URL") or "") as conn, conn.cursor() as cur:
        cur.execute("SELECT now() - make_interval(days => %s)", (args.days,))
        params = {"since": cur.fetchone()[0]}
        got = {}
        for key, sql in QUERIES.items():
            cur.execute(sql, params)
            got[key] = cur.fetchall() if key in LISTS else cur.fetchone()

    visitors = got["visitors"][0]
    started = got["started"][0]
    minutes = got["minutes_to_start"][0]
    shown, kept = got["shown"][0], got["kept"][0]
    pdfs, pdf_people = got["pdf"]
    cohort, returned = got["next_day"]
    ways = ", ".join(f"{way} {n}" for way, n in got["started_by_way"]) or "none"

    print(f"Last {args.days} days")
    print(f"  Visitors:               {visitors}")
    print(f"  Started a resume:       {started} ({pct(started, visitors)} of visitors) [{ways}]")
    print(f"  Typical time to start:  {'n/a' if minutes is None else f'{minutes:.1f} min'} (median)")
    print(f"  AI suggestions shown:   {shown}, kept {kept} ({pct(kept, shown)})")
    print(f"  PDF downloads:          {pdfs} by {pdf_people} people")
    print(f"  Came back next day:     {returned} of {cohort} ({pct(returned, cohort)})")

    pf_people, pf_views = got["pf_visitors"]
    print()
    print("Portfolio (ranaparth.in)")
    print(f"  Visitors:               {pf_people} ({pf_views} page views)")
    print("  Came from:              " + (", ".join(f"{k} {n}" for k, n in got["pf_from"]) or "none"))
    print("  Pages (views / people):")
    for page, views, people in got["pf_pages"]:
        print(f"    {page:<20} {views} / {people}")
    print("  Link clicks (clicks / people):")
    for target, clicks, people in got["pf_clicks"] or [("none", 0, 0)]:
        print(f"    {target:<20} {clicks} / {people}")


if __name__ == "__main__":
    main()
