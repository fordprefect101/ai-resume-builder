"""Read a resume PDF by its layout, with no AI: lines, columns, bold text, indents and links."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from io import BytesIO

import pdfplumber

_MONTH = r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?"
_DATE = rf"(?:{_MONTH}\s+\d{{4}}|\d{{1,2}}/\d{{4}}|\d{{4}})"
_END = rf"(?:{_DATE}|Present|Current|Now|Till\s+date)"
_RANGE = rf"(?P<start>{_DATE})\s*(?:–|—|-|to)\s*(?P<end>{_END})"
_DATE_RANGE = re.compile(rf"{_RANGE}\s*$", re.IGNORECASE)
_DATE_ONE = re.compile(rf"(?P<start>{_DATE})\s*$", re.IGNORECASE)
_LEADING_DATE = re.compile(rf"^\s*{_RANGE}\s+", re.IGNORECASE)
_LEADING_ONE = re.compile(rf"^\s*(?P<start>{_DATE})\s+", re.IGNORECASE)
_ROLE = re.compile(
    r"\b(engineer|developer|manager|intern|analyst|designer|lead|scientist|consultant|"
    r"architect|sde|director|founder|head|associate|specialist|administrator|programmer|"
    r"researcher|officer|trainee|fellow|volunteer|coordinator|mentor|tutor|organi[sz]er|"
    r"president|secretary|treasurer|teacher|nurse|accountant|executive|representative)\b",
    re.IGNORECASE,
)
_DEGREE = re.compile(
    r"\b(bachelor|master|doctor|diploma|certificate|associate|ph\.?\s?d|mba|bba|bca|mca|"
    r"b\.?\s?(?:tech|e|sc|com|a|ed|pharm|arch|des)|m\.?\s?(?:tech|e|sc|com|a|ed|pharm|arch|des|s|d)|"
    r"hsc|ssc|class\s+(?:x|xii|10|12)|1[02]th|higher secondary|senior secondary|matriculation|"
    r"a[- ]levels?|gcse|high school diploma)\b",
    re.IGNORECASE,
)
_SCORE = re.compile(r"\b(cgpa|gpa|sgpa|cpi|percentage|marks)\b|\d\s?%", re.IGNORECASE)
_LIST_SPLIT = re.compile(r"\s*(?:,|·|•|\||\s\+\s|;)\s*")
_PLACE = re.compile(r"^[A-Z][\w .'-]*,\s*[A-Z][\w .'-]*$|^remote$", re.IGNORECASE)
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


def _cluster(words: list[dict]) -> list[list[dict]]:
    clusters: list[list[dict]] = []
    for word in sorted(words, key=lambda w: (w["top"], w["x0"])):
        if clusters and abs(word["top"] - clusters[-1][0]["top"]) <= 3:
            clusters[-1].append(word)
        else:
            clusters.append([word])
    for cluster in clusters:
        cluster.sort(key=lambda w: w["x0"])
    return clusters


def _crosses(cluster: list[dict], x: float) -> bool:
    before = [w for w in cluster if w["x1"] <= x - 3]
    after = [w for w in cluster if w["x0"] >= x + 3]
    if len(before) + len(after) < len(cluster):
        return True
    return bool(before and after and after[0]["x0"] - before[-1]["x1"] < 10)


def _find_gutter(clusters: list[list[dict]], width: float) -> tuple[float, int] | None:
    """(x of an empty strip running down the page between two columns, rows above it).

    A full-width band at the top (name, contact, a profile line) may cross the strip;
    the columns start below it.
    """
    if len(clusters) < 8:
        return None
    best: tuple[int, float, int] | None = None
    x = width * 0.25
    while x <= width * 0.75:
        band = 0
        while band < len(clusters) and _crosses(clusters[band], x):
            band += 1
        body = clusters[band:]
        if len(body) >= 8:
            total_words = sum(len(cluster) for cluster in body)
            crossing = sum(_crosses(cluster, x) for cluster in body)
            left = sum(1 for cluster in body for w in cluster if w["x1"] <= x - 3)
            left_rows = sum(any(w["x1"] <= x - 3 for w in cluster) for cluster in body)
            right_rows = sum(any(w["x0"] >= x + 3 for w in cluster) for cluster in body)
            if (
                crossing <= len(body) * 0.1
                and left_rows >= len(body) * 0.2
                and right_rows >= len(body) * 0.2
                and left >= total_words * 0.15
                and total_words - left >= total_words * 0.25
                and band <= len(clusters) * 0.35
                and (best is None or (crossing, band) < (best[0], best[2]))
            ):
                best = (crossing, x, band)
        x += 4
    return (best[1], best[2]) if best else None


def _date_column(clusters: list[list[dict]], gutter: float) -> bool:
    """Dates printed to the left of each entry (Europass, tables) are not a second column."""
    left = [
        " ".join(w["text"] for w in cluster if (w["x0"] + w["x1"]) / 2 < gutter)
        for cluster in clusters
    ]
    left = [text for text in left if text]
    dates = sum(bool(re.fullmatch(rf"\s*{_RANGE}\s*|\s*{_DATE}\s*", text, re.IGNORECASE)) for text in left)
    return bool(left) and dates / len(left) >= 0.6


def _page_clusters(words: list[dict], width: float) -> list[list[dict]]:
    """Rows in reading order. Side-by-side columns are read one after the other."""
    clusters = _cluster(words)
    found = _find_gutter(clusters, width)
    if found is None:
        return clusters
    gutter, band = found
    body = clusters[band:]
    if _date_column(body, gutter):
        return clusters
    body_words = [w for cluster in body for w in cluster]
    left = [w for w in body_words if (w["x0"] + w["x1"]) / 2 < gutter]
    right = [w for w in body_words if (w["x0"] + w["x1"]) / 2 >= gutter]
    if band:
        # Under a full-width header, read the main (wider) column first.
        first, second = (right, left) if gutter < width / 2 else (left, right)
    else:
        biggest = max(words, key=lambda w: w["size"])
        first, second = (left, right) if biggest in left else (right, left)
    return [*clusters[:band], *_cluster(first), *_cluster(second)]


def read_rows(file_bytes: bytes) -> list[Row]:
    rows: list[Row] = []
    with pdfplumber.open(BytesIO(file_bytes)) as pdf:
        for page in pdf.pages:
            words = page.extract_words(
                extra_attrs=["fontname", "size"], x_tolerance=1.5, y_tolerance=2
            )
            if not words:
                continue
            marks = [
                s
                for s in [*page.curves, *page.rects]
                if s["x1"] - s["x0"] <= 8 and s["bottom"] - s["top"] <= 8
            ]
            for cluster in _page_clusters(words, page.width):
                top = min(w["top"] for w in cluster)
                bottom = max(w["bottom"] for w in cluster)
                first_x = cluster[0]["x0"]
                marked = any(
                    first_x - 16 <= m["x0"] and m["x1"] <= first_x + 1
                    and m["bottom"] >= top and m["top"] <= bottom
                    for m in marks
                )
                if len(cluster) > 1 and cluster[0]["text"] in _BULLET_MARKS:
                    cluster = cluster[1:]
                    marked = True
                left, right = cluster[0]["x0"], cluster[-1]["x1"]
                links = [
                    str(link["uri"])
                    for link in page.hyperlinks
                    if link.get("uri")
                    and link["bottom"] >= top and link["top"] <= bottom
                    and link["x1"] >= left and link["x0"] <= right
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
    """Columns that could not be separated mix up reading order, so those go to the AI import."""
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

    def heading_of(*lines: Row) -> str | None:
        label = re.sub(r"\s+", " ", " ".join(r.text for r in lines)).strip(" :").lower()
        if label in headings and all(r.bold or r.text.isupper() for r in lines):
            return headings[label]
        return None

    skip = False
    for index, row in enumerate(rows):
        if skip:
            skip = False
            continue
        following = rows[index + 1] if index + 1 < len(rows) else None
        # A heading wrapped onto two lines in a narrow column: "CERTIFICATIONS AND" / "LICENCES"
        joined = heading_of(row, following) if following and not heading_of(row) else None
        section = heading_of(row) or joined
        if section:
            current = section
            parts.setdefault(current, [])
            skip = bool(joined)
        else:
            parts[current].append(row)
    if sum(section in parts for section in MAIN_SECTIONS) < 2:
        return None
    return parts


def _take_date(text: str) -> tuple[str, str, str]:
    """(text without its trailing date, start, end)."""
    match = _DATE_RANGE.search(text) or _DATE_ONE.search(text)
    if not match:
        return text.strip(), "", ""
    end = match.groupdict().get("end") or ""
    return text[: match.start()].rstrip(" ,|–—-"), match.group("start"), end


def _entry_words(row: Row) -> tuple[list[Word], str, str]:
    """The row's words without a date at its start (common in table layouts)."""
    match = _LEADING_DATE.match(row.text)
    if match:
        return row.words[len(match.group(0).split()) :], match.group("start"), match.group("end")
    one = _LEADING_ONE.match(row.text)
    taken = len(one.group(0).split()) if one else 0
    if one and taken < len(row.words) and row.words[taken].bold:
        # a single year before a bold title: "2023  AWS Certified Developer"
        return row.words[taken:], one.group("start"), ""
    return row.words, "", ""


def _split_entry_line(row: Row) -> tuple[str, str, str, str]:
    """(lead text, the rest, start date, end date)."""
    words, start, end = _entry_words(row)
    body, tail_start, tail_end = _take_date(" ".join(word.text for word in words))
    start, end = start or tail_start, end or tail_end
    if "|" in body:
        pieces = [piece.strip() for piece in body.split("|") if piece.strip()]
        return pieces[0] if pieces else "", " | ".join(pieces[1:]), start, end
    lead_words = []
    for word in words:
        if not word.bold:
            break
        lead_words.append(word.text)
    lead = " ".join(lead_words)
    if lead and len(lead) < len(body) and body.startswith(lead):
        rest = body[len(lead) :]
    elif lead:  # the whole line is bold
        lead, rest = body, ""
    else:
        pieces = re.split(r"\s+(?:–|—|@)\s+", body, maxsplit=1)
        lead, rest = pieces[0], pieces[1] if len(pieces) > 1 else ""
    return lead.strip(" ,|–—-"), rest.strip(" ,|–—-"), start, end


def _join_wrapped(text: str, line: str) -> str:
    return f"{text}{line}" if text.endswith("-") else f"{text} {line}"


def _group_entries(rows: list[Row]) -> list[dict]:
    base = min(row.x for row in rows)
    any_marks = any(row.marked for row in rows)
    entries: list[dict] = []
    for row in rows:
        if any_marks:
            # With real bullet marks, an unmarked indented line is a detail under the
            # entry's first line (Europass puts the company there), unless it carries
            # on a bullet that has already started.
            is_point = row.marked or (bool(entries) and bool(entries[-1]["points"]) and row.x > base + 4)
        else:
            is_point = row.x > base + 4
        if not is_point:
            words, _start, _end = _entry_words(row)
            starts_bold = bool(words) and words[0].bold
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
        if new_point or not points:
            points.append(row.text)
        else:
            points[-1] = _join_wrapped(previous, row.text)
    return entries


def _technologies(text: str) -> list[str]:
    words = text.split()
    if words and words[-1].lower() in _LINK_WORDS:
        words = words[:-1]
    return [t.strip() for t in _LIST_SPLIT.split(" ".join(words)) if t.strip()]


def _looks_like_list(text: str) -> bool:
    """`Go · Redis` or `Python, FastAPI` rather than a sentence."""
    pieces = [piece for piece in _LIST_SPLIT.split(text) if piece]
    return len(pieces) >= 2 and all(len(piece.split()) <= 4 for piece in pieces)


def _clean_subtitles(subtitles: list[str], start: str, end: str) -> tuple[list[str], str, str]:
    """Pull dates out of the lines under an entry's first line."""
    cleaned = []
    for line in subtitles:
        text, line_start, line_end = _take_date(line)
        if line_start and not start:
            start, end = line_start, line_end
        elif line_start:
            text = line  # a second date belongs to the text
        if text:
            cleaned.append(text)
    return cleaned, start, end


def _experience_item(entry: dict) -> dict:
    lead, rest, start, end = _split_entry_line(entry["row"])
    subtitles, start, end = _clean_subtitles(entry["subtitles"], start, end)
    location = ""
    lines = [rest, *subtitles] if rest else list(subtitles)
    kept = []
    for line in lines:
        if not location and _PLACE.match(line) and not _ROLE.search(line):
            location = line
        else:
            kept.append(line)
    other = kept[0] if kept else ""
    company, title = lead, other
    if _ROLE.search(lead) and other and not _ROLE.search(other):
        company, title = other, lead
    return {
        "company": company,
        "title": title,
        "location": location,
        "startDate": start,
        "endDate": end,
        "bullets": [*kept[1:], *entry["points"]],
    }


_STATUS_TAIL = re.compile(r"(?:^|\s|[·|,])\s*(ongoing|in progress|present|current)\s*$", re.IGNORECASE)


def status_tail(text: str) -> tuple[str, str]:
    """
    "React · Go · Ongoing" → ("React · Go", "Ongoing"): a project's status written at
    the end of its tools line is its end date, not a technology.
    """
    match = _STATUS_TAIL.search(text)
    if not match:
        return text, ""
    word = match.group(1)
    return text[: match.start()].rstrip(" ·|,"), word[0].upper() + word[1:].lower()


def _project_item(entry: dict) -> dict:
    lead, rest, start, end = _split_entry_line(entry["row"])
    links = [u for u in entry["row"].links if not u.lower().startswith("mailto:")]
    subtitles = list(entry["subtitles"])
    if not rest and subtitles and _looks_like_list(subtitles[0]):
        rest = subtitles.pop(0)  # tools on their own line under the name
    rest, status = status_tail(rest)
    if status and not end:
        end = status
    return {
        "name": lead,
        "technologies": _technologies(rest),
        "url": links[0] if links else "",
        "description": " ".join(subtitles),
        "startDate": start,
        "endDate": end,
        "bullets": entry["points"],
    }


def _education_item(entry: dict) -> dict:
    lead, rest, start, end = _split_entry_line(entry["row"])
    points = list(entry["points"])
    if not rest and not entry["subtitles"] and points and len(points[0].split()) <= 8 \
            and not points[0].rstrip().endswith("."):
        # the school indented under the degree, with no bullet marks to tell them apart
        entry = {**entry, "subtitles": [points.pop(0)], "points": points}
    subtitles, start, end = _clean_subtitles(entry["subtitles"], start, end)
    other = subtitles[0] if subtitles else rest
    score = ""
    if _DEGREE.search(lead) and other and not _DEGREE.search(other):
        # degree first, school under it: swap them
        lead, other = other, lead
        if subtitles:
            subtitles[0] = other
        else:
            rest = other
    # "School, City · CGPA 8.4": pull the marks out first, then split school from place
    pieces = [piece for piece in re.split(r"\s+·\s+|\s+\|\s+", lead) if piece]
    kept = []
    for piece in pieces:
        if not score and _SCORE.search(piece) and len(piece.split()) <= 6:
            score = piece.strip(" ,;")
        else:
            kept.append(piece)
    place = re.split(r"\s+·\s+|,\s+", " · ".join(kept), maxsplit=1)
    institution = place[0]
    location = place[1] if len(place) > 1 else ""
    degree = subtitles[0] if subtitles else rest
    details = [*subtitles[1:], *points]
    if subtitles and rest:
        details.insert(0, rest)
    for line in list(details):
        if not score and _SCORE.search(line) and len(line.split()) <= 6:
            score = line.strip(" ,;|")
            details.remove(line)
            break
    return {
        "institution": institution,
        "location": location,
        "degree": degree,
        "startDate": start,
        "endDate": end,
        "score": score,
        "details": details,
    }


def _split_outside_brackets(text: str) -> list[str]:
    pieces, depth, current = [], 0, ""
    for char in text:
        depth += char == "("
        depth -= char == ")"
        if char in ",·|" and depth <= 0:
            pieces.append(current)
            current = ""
        else:
            current += char
    return [*pieces, current]


def join_wrapped_lines(lines: list[str]) -> list[str]:
    """Undo wrapping in narrow columns: a line ending in a separator or inside brackets
    carries on in the next one ("Python · Redis ·" / "Docker")."""
    joined: list[str] = []
    for line in lines:
        line = line.strip()
        if joined and (
            joined[-1].endswith((",", "·", "|", ";", "•", "-", "("))
            or joined[-1].count("(") > joined[-1].count(")")
            or line.startswith("(")
        ):
            joined[-1] = f"{joined[-1]} {line}"
        else:
            joined.append(line)
    return joined


def _languages(rows: list[Row]) -> list[dict]:
    """`Hindi (Native), English (Fluent)` or one language per line, `Hindi – Native`."""
    items = []
    for text in join_wrapped_lines([row.text for row in rows]):
        for piece in _split_outside_brackets(text):
            piece = piece.strip(" •-")
            if not piece:
                continue
            match = re.match(r"^(.+?)\s*\((.+)\)$", piece) or re.match(r"^(.+?)\s*(?:–|—|-|:)\s*(.+)$", piece)
            name, level = (match.group(1), match.group(2)) if match else (piece, "")
            parts = [w.strip() for w in re.split(r"[;,/&]|\band\b", level) if w.strip()]
            abilities = [a for a in ("speak", "read", "write") if any(a in p.lower() for p in parts)]
            if abilities:
                level = " ".join(p for p in parts if not any(a in p.lower() for a in abilities))
            item = {"title": name.strip(), "level": level.strip()}
            if abilities:
                item["abilities"] = abilities
            items.append(item)
    return items


def _listed_item(section: str, entry: dict) -> dict:
    """One-line entries: a certification or a publication, with whatever follows it."""
    lead, rest, start, end = _split_entry_line(entry["row"])
    subtitles = list(entry["subtitles"])
    points = list(entry["points"])
    for line in list(subtitles):
        if not (start or end) and _DATE_ONE.fullmatch(line.strip()):
            start = line.strip()  # the year on a line of its own
            subtitles.remove(line)
    if not rest and subtitles:
        rest = subtitles.pop(0)  # issuer or venue on its own line under the title
    elif not rest and points and len(points[0].split()) <= 8:
        rest = points.pop(0)  # the same, indented
    extra = " ".join([*subtitles, *points])
    if section == "certifications":
        return {"title": lead, "issuer": rest, "date": end or start, "description": extra}
    return {"title": lead, "venue": rest, "date": end or start, "description": extra}


def parse_entries(section: str, rows: list[Row]) -> list[dict]:
    """Entries for one section. Empty when the layout is not clear enough to trust."""
    if not rows:
        return []
    if section == "achievements":
        return [{"title": row.text} for row in rows]
    if section == "languages":
        return _languages(rows)
    if section in ("certifications", "publications"):
        items = [_listed_item(section, entry) for entry in _group_entries(rows)]
        return items if all(entries_look_right(section, [item]) for item in items) else []
    if section == "volunteering":
        items = []
        for entry in _group_entries(rows):
            job = _experience_item(entry)
            items.append({
                "organization": job["company"], "role": job["title"], "location": job["location"],
                "startDate": job["startDate"], "endDate": job["endDate"], "bullets": job["bullets"],
            })
        return items if all(entries_look_right(section, [item]) for item in items) else []
    build = {
        "experience": _experience_item,
        "projects": _project_item,
        "education": _education_item,
    }[section]
    items = [build(entry) for entry in _group_entries(rows)]
    return items if all(entries_look_right(section, [item]) for item in items) else []


def entries_look_right(section: str, items: list[dict]) -> bool:
    """A wrong guess is worse than a slower answer, so unclear entries go to review."""
    for item in items:
        if section == "experience" and not (
            item.get("company") and item.get("title") and item.get("startDate")
        ):
            return False
        if section == "projects" and (not item.get("name") or "," in item["name"]):
            return False
        if section == "education" and not (item.get("institution") and item.get("degree")):
            return False
        if section == "volunteering" and not item.get("organization"):
            return False
        if section in ("certifications", "publications", "languages") and not item.get("title"):
            return False
    return True
