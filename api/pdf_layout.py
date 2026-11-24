"""Read a resume PDF by its layout, with no AI: lines, bold text, indents, bullets and links."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from io import BytesIO

import pdfplumber

_MONTH = r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?"
_DATE_RANGE = re.compile(
    rf"(?P<start>(?:{_MONTH}\s+)?\d{{4}})\s*(?:–|—|-|to)\s*"
    rf"(?P<end>(?:{_MONTH}\s+)?\d{{4}}|Present|Current|Now)\s*$",
    re.IGNORECASE,
)
_DATE_ONE = re.compile(rf"(?P<start>(?:{_MONTH}\s+)?\d{{4}})\s*$", re.IGNORECASE)
_BULLET_MARKS = {"•", "●", "▪", "◦", "‣", "·", "-", "–", "*"}
_LINK_WORDS = {"github", "link", "live", "demo", "code", "website"}
MAIN_SECTIONS = ("experience", "projects", "education")


@dataclass
class Word:
    text: str
    x0: float
    x1: float
    bold: bool
    size: float


@dataclass
class Row:
    words: list[Word]
    marked: bool = False
    links: list[str] = field(default_factory=list)

    @property
    def text(self) -> str:
        return " ".join(word.text for word in self.words)

    @property
    def x(self) -> float:
        return self.words[0].x0

    @property
    def size(self) -> float:
        return max(word.size for word in self.words)

    @property
    def bold(self) -> bool:
        return all(word.bold for word in self.words)


def _is_bold(fontname: str) -> bool:
    name = (fontname or "").lower()
    return any(mark in name for mark in ("bold", "black", "heavy"))


def read_rows(file_bytes: bytes) -> list[Row]:
    rows: list[Row] = []
    with pdfplumber.open(BytesIO(file_bytes)) as pdf:
        for page in pdf.pages:
            words = page.extract_words(
                extra_attrs=["fontname", "size"], x_tolerance=1.5, y_tolerance=2
            )
            marks = [
                s
                for s in [*page.curves, *page.rects]
                if s["x1"] - s["x0"] <= 8 and s["bottom"] - s["top"] <= 8
            ]
            clusters: list[list[dict]] = []
            for word in sorted(words, key=lambda w: (w["top"], w["x0"])):
                if clusters and abs(word["top"] - clusters[-1][0]["top"]) <= 3:
                    clusters[-1].append(word)
                else:
                    clusters.append([word])
            for cluster in clusters:
                cluster.sort(key=lambda w: w["x0"])
                top = min(w["top"] for w in cluster)
                bottom = max(w["bottom"] for w in cluster)
                first_x = cluster[0]["x0"]
                marked = any(
                    m["x1"] <= first_x + 1 and m["bottom"] >= top and m["top"] <= bottom
                    for m in marks
                )
                if len(cluster) > 1 and cluster[0]["text"] in _BULLET_MARKS:
                    cluster = cluster[1:]
                    marked = True
                links = [
                    str(link["uri"])
                    for link in page.hyperlinks
                    if link.get("uri") and link["bottom"] >= top and link["top"] <= bottom
                ]
                rows.append(
                    Row(
                        [
                            Word(w["text"], w["x0"], w["x1"], _is_bold(w["fontname"]), w["size"])
                            for w in cluster
                        ],
                        marked,
                        links,
                    )
                )
    return rows


def has_two_columns(rows: list[Row]) -> bool:
    """Side-by-side columns mix up reading order, so those resumes go to the AI import."""
    split = 0
    for row in rows:
        for left, right in zip(row.words, row.words[1:]):
            if right.x0 - left.x1 > 30 and row.words[-1].x1 - right.x0 > 150:
                split += 1
                break
    return bool(rows) and split / len(rows) > 0.3


def split_by_headings(rows: list[Row], headings: dict[str, str]) -> dict[str, list[Row]] | None:
    parts: dict[str, list[Row]] = {"header": []}
    current = "header"
    for row in rows:
        label = re.sub(r"\s+", " ", row.text).strip(" :").lower()
        if label in headings and (row.bold or row.text.isupper()):
            current = headings[label]
            parts.setdefault(current, [])
        else:
            parts[current].append(row)
    if sum(section in parts for section in MAIN_SECTIONS) < 2:
        return None
    return parts


def _split_entry_line(row: Row) -> tuple[str, str, str, str]:
    """(bold lead, the rest, start date, end date)."""
    full = row.text
    match = _DATE_RANGE.search(full) or _DATE_ONE.search(full)
    start = match.group("start") if match else ""
    end = match.groupdict().get("end") or "" if match else ""
    body = full[: match.start()].rstrip(" ,|–-") if match else full
    lead_words = []
    for word in row.words:
        if not word.bold:
            break
        lead_words.append(word.text)
    lead = " ".join(lead_words)
    if lead and body.startswith(lead):
        rest = body[len(lead) :]
    elif lead:  # the date was bold too
        lead, rest = body, ""
    else:
        pieces = re.split(r"\s+(?:\||–|—|@)\s+", body, maxsplit=1)
        lead, rest = pieces[0], pieces[1] if len(pieces) > 1 else ""
    return lead.strip(" ,|–-"), rest.strip(" ,|–-"), start, end


def _join_wrapped(text: str, line: str) -> str:
    return f"{text}{line}" if text.endswith("-") else f"{text} {line}"


def _group_entries(rows: list[Row]) -> list[dict]:
    base = min(row.x for row in rows)
    any_marks = any(row.marked for row in rows)
    entries: list[dict] = []
    for row in rows:
        is_point = row.marked or row.x > base + 4
        if not is_point:
            starts_bold = row.words[0].bold
            if starts_bold or not entries or entries[-1]["points"]:
                entries.append({"row": row, "subtitles": [], "points": []})
            else:
                entries[-1]["subtitles"].append(row.text)
            continue
        if not entries:
            return []
        points = entries[-1]["points"]
        previous = points[-1] if points else ""
        new_point = row.marked if any_marks else (
            not previous or previous.endswith((".", "!", "?")) or row.text[:1].isupper()
        )
        if new_point:
            points.append(row.text)
        else:
            points[-1] = _join_wrapped(previous, row.text)
    return entries


def _technologies(text: str, has_link: bool) -> list[str]:
    words = text.split()
    if words and (has_link or words[-1].lower() in _LINK_WORDS) and words[-1].lower() in _LINK_WORDS:
        words = words[:-1]
    return [t.strip() for t in re.split(r",|\s\+\s|\|", " ".join(words)) if t.strip()]


def parse_entries(section: str, rows: list[Row]) -> list[dict]:
    """Entries for one section. Empty when the layout is not clear enough to trust."""
    if not rows:
        return []
    if section == "achievements":
        return [{"title": row.text} for row in rows]
    entries = _group_entries(rows)
    items: list[dict] = []
    for entry in entries:
        lead, rest, start, end = _split_entry_line(entry["row"])
        if not lead:
            return []
        subtitles = entry["subtitles"]
        if section == "experience":
            title = rest or (subtitles[0] if subtitles else "")
            extra = subtitles[1:] if not rest else subtitles
            items.append(
                {
                    "company": lead,
                    "title": title,
                    "startDate": start,
                    "endDate": end,
                    "bullets": [*extra, *entry["points"]],
                }
            )
        elif section == "projects":
            links = [u for u in entry["row"].links if not u.lower().startswith("mailto:")]
            items.append(
                {
                    "name": lead,
                    "technologies": _technologies(rest, bool(links)),
                    "url": links[0] if links else "",
                    "description": " ".join(subtitles),
                    "bullets": entry["points"],
                }
            )
        else:  # education
            institution, _, location = lead.partition(", ")
            degree = subtitles[0] if subtitles else rest
            details = [*subtitles[1:], *entry["points"]]
            if subtitles and rest:
                details.insert(0, rest)
            items.append(
                {
                    "institution": institution,
                    "location": location,
                    "degree": degree,
                    "startDate": start,
                    "endDate": end,
                    "details": details,
                }
            )
    return items
