import contextvars
import json
import os
import re
import uuid
from concurrent.futures import ThreadPoolExecutor, wait
from io import BytesIO

from dotenv import load_dotenv
from pypdf import PdfReader

from pdf_layout import has_two_columns, join_wrapped_lines, parse_entries, read_rows, split_by_headings
from section_registry import BUILTIN_SECTION_ORDER, CORE_SECTIONS, SECTION_REGISTRY

load_dotenv()

from byok import client, text_api_key as api_key
MODEL = os.getenv("OPENAI_CHAT_MODEL", os.getenv("OPENAI_ENRICH_MODEL", "gpt-4.1-mini"))

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
MIN_EXTRACTED_CHARS = 40
MAX_RESUME_SOURCE_CHARS = 100_000


class PdfImportError(Exception):
    def __init__(self, detail: str, status_code: int = 400):
        self.detail = detail
        self.status_code = status_code
        super().__init__(detail)


def extract_text_from_pdf(file_bytes: bytes) -> str:
    if len(file_bytes) > MAX_UPLOAD_BYTES:
        raise PdfImportError("file_too_large")

    try:
        reader = PdfReader(BytesIO(file_bytes))
    except Exception as err:
        raise PdfImportError(f"invalid_pdf: {err}") from err

    parts = [(page.extract_text() or "") for page in reader.pages]
    text = "\n".join(parts).strip()

    if len(text) < MIN_EXTRACTED_CHARS:
        raise PdfImportError(
            "insufficient_text — scanned/image PDFs are not supported yet"
        )

    if len(text) > MAX_RESUME_SOURCE_CHARS:
        text = text[:MAX_RESUME_SOURCE_CHARS]

    return text


def _slug_id(prefix: str, label: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", (label or "").lower()).strip("_")
    slug = (slug[:24] or uuid.uuid4().hex[:8])
    return f"{prefix}_{slug}"


def _ensure_item_ids(items: list, prefix: str, name_keys: tuple[str, ...]) -> list:
    seen: set[str] = set()
    out = []
    for raw in items or []:
        if not isinstance(raw, dict):
            continue
        item = dict(raw)
        label = next((str(item.get(k) or "") for k in name_keys if item.get(k)), "")
        item_id = str(item.get("id") or _slug_id(prefix, label))
        base = item_id
        n = 2
        while item_id in seen:
            item_id = f"{base}_{n}"
            n += 1
        seen.add(item_id)
        item["id"] = item_id
        item.setdefault("status", "active")
        if prefix == "proj":
            item.setdefault("categories", [])
            item.setdefault("skills", [])
            item.setdefault("technologies", [])
            item.setdefault("bullets", [])
            item.setdefault("url", "")
            item.setdefault("description", "")
        if prefix == "exp":
            item.setdefault("categories", [])
            item.setdefault("skills", [])
            item.setdefault("bullets", [])
            item.setdefault("location", "")
            item.setdefault("startDate", "")
            item.setdefault("endDate", "")
        if prefix == "edu":
            item.setdefault("details", [])
            item.setdefault("location", "")
            item.setdefault("startDate", "")
            item.setdefault("endDate", "")
        if prefix == "ach":
            item.setdefault("date", "")
            item.setdefault("description", "")
        out.append(item)
    return out


# section -> (id prefix, fields that name an entry), for every built-in section.
_ID_RULES = {
    section: (meta["idPrefix"].rstrip("_"), tuple(meta["labelFields"]))
    for section, meta in SECTION_REGISTRY.items()
}
_ID_RULES["education"] = ("edu", ("institution", "degree"))  # keeps ids made before


_SPACE_BEFORE = re.compile(r"[ \t]+([,.;:!?%)\]}])")
_SPACE_AFTER_OPEN = re.compile(r"([(\[{])[ \t]+")


def tidy_text(text: str) -> str:
    """
    Undo gaps the PDF reader adds where bold or a link ends: "200 ms , and" →
    "200 ms, and", "by 40% ." → "by 40%.", "( RRF )" → "(RRF)".
    """
    text = re.sub(r"[ \t]{2,}", " ", text)
    return _SPACE_AFTER_OPEN.sub(r"\1", _SPACE_BEFORE.sub(r"\1", text)).strip()


def _tidy(value):
    if isinstance(value, str):
        return tidy_text(value)
    if isinstance(value, list):
        return [_tidy(v) for v in value]
    if isinstance(value, dict):
        return {k: (v if k in ("id", "url") else _tidy(v)) for k, v in value.items()}
    return value


def normalize_imported_payload(data: dict) -> dict:
    inventory_in = data.get("inventory") if isinstance(data.get("inventory"), dict) else data
    if not isinstance(inventory_in, dict):
        inventory_in = {}

    basics = inventory_in.get("basics") or data.get("basics") or {}
    if not isinstance(basics, dict):
        basics = {}

    sections_in = inventory_in.get("sections")
    if not isinstance(sections_in, dict):
        sections_in = {}

    def section_items(section: str) -> list:
        bag = sections_in.get(section)
        if isinstance(bag, dict) and isinstance(bag.get("items"), list):
            return bag["items"]
        items = inventory_in.get(section) or data.get(section) or []
        return items if isinstance(items, list) else []

    item_map = {
        section: _ensure_item_ids(_tidy(section_items(section)), *_ID_RULES[section])
        for section in BUILTIN_SECTION_ORDER
    }

    skills = inventory_in.get("skills") or data.get("skills") or []
    if not isinstance(skills, list):
        skills = []

    sections = {
        section: {
            "title": (
                (sections_in.get(section) or {}).get("title")
                if isinstance(sections_in.get(section), dict)
                else None
            )
            or SECTION_REGISTRY[section]["title"],
            "items": item_map[section],
        }
        for section in BUILTIN_SECTION_ORDER
    }

    inventory = {
        "basics": {
            "fullName": basics.get("fullName") or basics.get("name") or "",
            "email": basics.get("email") or "",
            "phone": basics.get("phone") or "",
            "location": basics.get("location") or "",
            "links": basics.get("links") if isinstance(basics.get("links"), list) else [],
        },
        "skills": [str(s) for s in skills],
        "sections": sections,
    }

    resume_in = data.get("resume") if isinstance(data.get("resume"), dict) else {}
    summary = _tidy(resume_in.get("summary") or data.get("summary") or "")
    requested_order = resume_in.get("sectionOrder")
    if not isinstance(requested_order, list):
        requested_order = []
    section_order: list[str] = []
    for section in requested_order:
        if section in BUILTIN_SECTION_ORDER and section not in section_order:
            section_order.append(section)
    section_order.extend(
        section for section in BUILTIN_SECTION_ORDER if section not in section_order
    )

    return {
        "schemaVersion": 3,
        "intake": {
            "status": "complete",
            "basicsVerified": False,
            "basicsConfirmed": False,
            "skillsConfirmed": True,
            "confirmedSkippedSections": [
                section
                for section in CORE_SECTIONS
                if not item_map[section]
            ],
            "source": "pdf",
        },
        "inventory": inventory,
        "resume": {
            "title": resume_in.get("title") or "",
            "summary": summary if isinstance(summary, str) else "",
            "includedIds": {
                section: [item["id"] for item in items]
                for section, items in item_map.items()
            },
            "sectionOrder": section_order,
        },
    }


def structure_resume_text(text: str) -> dict:
    if not api_key():
        raise PdfImportError("OPENAI_API_KEY is not set", status_code=500)

    response = client.chat.completions.create(
        model=MODEL,
        messages=[
            {
                "role": "system",
                "content": (
                    "Extract a structured resume from the user's text. "
                    "Return ONLY valid JSON for schemaVersion 3. The exact top-level "
                    "shape is {schemaVersion: 3, inventory, resume}. inventory contains "
                    "basics {fullName, email, phone, location, links[]}, skills[], and "
                    "sections. sections contains experience, projects, education, and "
                    "achievements; each is {title, items[]}. resume contains title, "
                    "summary, includedIds (a map with those four section keys), and "
                    "sectionOrder. Experience items use company, title, location, "
                    "startDate, endDate, bullets[], categories[], skills[], status. "
                    "Project items use name, description, technologies[], bullets[], "
                    "url, categories[], skills[], status. Education items use institution, "
                    "degree, location, startDate, endDate, details[], status; do not put "
                    "research or awards into education. Achievement items use title, date, "
                    "description, status. Give every item a stable string id. Include all "
                    "extracted item ids in the matching includedIds list. Do not invent "
                    "facts. Use empty arrays or strings when the source omits a field."
                ),
            },
            {"role": "user", "content": text},
        ],
        response_format={"type": "json_object"},
    )

    raw = response.choices[0].message.content or "{}"
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise PdfImportError("model_json_invalid", status_code=500)
    return normalize_imported_payload(data)


# --- Import in parts: split by heading, read simple parts with rules, send the rest to AI at once.

NEEDS_REVIEW = "Needs review"
SECTION_DEADLINE_SECONDS = 75
SECTION_CALL_SECONDS = 35
# Nobody waits on the background pass, so it can outlast a free model's queue.
BACKGROUND_DEADLINE_SECONDS = 270
BACKGROUND_CALL_SECONDS = 120
MIN_CAPTURED = 0.9
INSTANT_MIN_CAPTURED = 0.95

_HEADINGS = {
    "research interests": "summary", "teaching profile": "summary", "personal statement": "summary",
    "research and teaching experience": "experience", "research experience": "experience",
    "academic positions": "experience", "academic appointments": "experience",
    "awards and grants": "achievements", "grants and awards": "achievements", "grants": "achievements",
    "awards": "achievements", "fellowships": "achievements",
    "bar admissions and licences": "certifications", "bar admissions and licenses": "certifications",
    "bar admissions": "certifications", "admissions": "certifications",
    # Read but not imported: these belong in the personal details form, never in a section.
    "personal details": "personal", "personal information": "personal",
    "personal profile": "personal", "personal data": "personal", "declaration": "declaration",
    "clinical experience": "experience", "teaching experience": "experience",
    "sales experience": "experience", "internship experience": "experience",
    "employment history": "experience", "work experience & internships": "experience",
    "awards & recognition": "achievements", "key achievements": "achievements",
    "honours & awards": "achievements", "honors & awards": "achievements",
    "licenses": "certifications", "licences": "certifications",
    "licenses & certifications": "certifications", "licences & certifications": "certifications",
    "certifications & licenses": "certifications", "certifications & licences": "certifications",
    "certifications and licenses": "certifications", "certifications and licences": "certifications",
    "professional certifications": "certifications", "training & certifications": "certifications",
    "volunteering": "volunteering", "volunteer experience": "volunteering",
    "volunteer work": "volunteering", "community service": "volunteering",
    "community involvement": "volunteering", "social work": "volunteering",
    "research & publications": "publications", "papers": "publications",
    "languages": "languages", "language skills": "languages", "languages known": "languages",
    "language proficiency": "languages",
    "career overview": "summary", "career summary": "summary", "career objective": "summary",
    "career history": "experience", "professional background": "experience",
    "relevant experience": "experience", "industry experience": "experience",
    "side projects": "projects", "notable projects": "projects", "open source": "projects",
    "academics": "education", "qualifications": "education", "education & training": "education",
    "technical proficiencies": "skills", "technologies": "skills", "tech stack": "skills",
    "skills & technologies": "skills", "core competencies": "skills",
    "summary": "summary", "profile": "summary", "objective": "summary", "about": "summary",
    "about me": "summary", "professional summary": "summary",
    "experience": "experience", "work experience": "experience", "work history": "experience",
    "professional experience": "experience", "employment": "experience",
    "employment history": "experience", "internships": "experience",
    "projects": "projects", "project": "projects", "personal projects": "projects",
    "key projects": "projects", "academic projects": "projects", "selected projects": "projects",
    "education": "education", "academic background": "education",
    "skills": "skills", "technical skills": "skills", "core skills": "skills",
    "key skills": "skills", "skills & tools": "skills", "skills and tools": "skills",
    "achievements": "achievements", "awards": "achievements", "honors": "achievements",
    "honours": "achievements", "certifications": "certifications", "certification": "certifications",
    "publications": "publications", "awards & achievements": "achievements",
    "achievements & awards": "achievements", "leadership": "achievements",
    "extracurriculars": "achievements", "extracurricular activities": "achievements",
}
_SECTION_FIELDS = {
    "certifications": "title, issuer, date",
    "volunteering": "organization, role, location, startDate, endDate, bullets[]",
    "publications": "title, venue, authors, date, url",
    "languages": "title, level",
    "experience": "company, title, location, startDate, endDate, bullets[]",
    "projects": "name, description, technologies[], bullets[], url",
    "education": "institution, degree, location, startDate, endDate, details[]",
    "achievements": "title, date, description",
}
_HEADER_FIELDS = {
    "certifications": "title, issuer, date",
    "volunteering": "organization, role, location, startDate, endDate",
    "publications": "title, venue, authors, date, url",
    "languages": "title, level",
    "experience": "company, title, location, startDate, endDate",
    "projects": "name, description, technologies[], url",
    "education": "institution, degree, location, startDate, endDate",
    "achievements": "title, date",
}
_LIST_FIELD = {
    "certifications": "description",
    "volunteering": "bullets",
    "publications": "description",
    "languages": "description",
    "experience": "bullets",
    "projects": "bullets",
    "education": "details",
    "achievements": "description",
}
_REVIEW_FIELD = {
    "certifications": ("title", None),
    "volunteering": ("organization", "bullets"),
    "publications": ("title", None),
    "languages": ("title", None),
    "experience": ("company", "bullets"),
    "projects": ("name", "bullets"),
    "education": ("institution", "details"),
    "achievements": ("title", None),
}
_WORD = re.compile(r"[a-z0-9+#]{3,}")
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_PHONE = re.compile(r"\+?\d[\d\s().-]{7,}\d")
_LINK = re.compile(r"(?:https?://)?(?:www\.)?[\w-]+(?:\.[\w-]+)+/[^\s|,•]+", re.IGNORECASE)


def split_resume_sections(text: str) -> dict[str, str] | None:
    """Split by headings, with no AI. None when the layout has no clear main sections."""
    parts: dict[str, list[str]] = {"header": []}
    current = "header"
    for line in text.splitlines():
        label = line.strip().rstrip(":").strip().lower()
        if label in _HEADINGS:
            current = _HEADINGS[label]
            parts.setdefault(current, [])
        else:
            parts[current].append(line)
    if sum(key in parts for key in ("experience", "projects", "education")) < 2:
        return None
    return {key: "\n".join(lines).strip() for key, lines in parts.items()}


def _parse_basics(header: str) -> dict:
    email = _EMAIL.search(header)
    without_email = _EMAIL.sub(" ", header)
    links = []
    for match in _LINK.findall(without_email):
        url = match if match.lower().startswith("http") else f"https://{match}"
        lowered = url.lower()
        label = "LinkedIn" if "linkedin." in lowered else "GitHub" if "github." in lowered else "Portfolio"
        links.append({"label": label, "url": url})
    phone = _PHONE.search(_LINK.sub(" ", without_email))
    name_lines = []
    for line in header.splitlines():
        if not line.strip():
            continue
        if _EMAIL.search(line) or _PHONE.search(line) or "|" in line or "/" in line:
            break
        name_lines.append(line.strip())
    location = ""
    for token in re.split(r"[|•\n]", _LINK.sub(" ", without_email)):
        token = token.strip()
        if "," in token and not re.search(r"\d", token):
            location = token
            break
    return {
        "fullName": " ".join(name_lines[:4]),
        "email": email.group(0) if email else "",
        "phone": phone.group(0).strip() if phone else "",
        "location": location,
        "links": links,
    }


def _split_commas(text: str) -> list[str]:
    values, depth, current = [], 0, ""
    for char in text:
        depth += char == "("
        depth -= char == ")"
        if char in ",·|•;" and depth <= 0:
            values.append(current)
            current = ""
        else:
            current += char
    values.append(current)
    return [value.strip(" .;•") for value in values if value.strip(" .;•")]


def _parse_skills(section: str) -> list[str]:
    """`Category: a, b, c` lines. PDF line wraps can leave label fragments, which are skipped."""
    skills: list[str] = []
    for line in join_wrapped_lines(section.splitlines()):
        line = line.strip()
        if ":" in line:
            values = _split_commas(line.split(":", 1)[1])
        elif "," in line or "·" in line or "|" in line or "•" in line:
            values = _split_commas(line)
        else:
            continue
        if skills and skills[-1].endswith("-") and values:
            skills[-1] += values.pop(0)
        skills.extend(values)
    return list(dict.fromkeys(skills))


def _words(text: str) -> set[str]:
    return set(_WORD.findall(text.lower()))


def _strings(value) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return " ".join(_strings(v) for v in value)
    if isinstance(value, dict):
        return " ".join(_strings(v) for k, v in value.items() if k not in {"id", "status"})
    return ""


def _captured(source: str, items: list) -> float:
    wanted = _words(source)
    return len(wanted & _words(_strings(items))) / len(wanted) if wanted else 1.0


def _rebuild_lists(section: str, items: list, lines: list[str]) -> list:
    """Turn the model's line numbers back into the person's exact words."""
    field = _LIST_FIELD[section]
    firsts = sorted(
        item["firstLine"] for item in items if isinstance(item.get("firstLine"), int)
    )
    rebuilt = []
    for raw in items:
        item = dict(raw)
        first = item.pop("firstLine", None)
        starts = item.pop("bulletStarts", None)
        if isinstance(first, int) and isinstance(starts, list):
            stop = next((f for f in firsts if f > first), len(lines) + 1)
            marks = sorted({n for n in starts if isinstance(n, int) and first <= n < stop})
            chunks = [
                " ".join(
                    line.strip() for line in lines[n - 1 : (marks[i + 1] if i + 1 < len(marks) else stop) - 1]
                ).lstrip("•*-–· ").strip()
                for i, n in enumerate(marks)
            ]
            if chunks:
                item[field] = " ".join(chunks) if field == "description" else chunks
        rebuilt.append(item)
    return rebuilt


def _ask_section(section: str, source: str, call_seconds: int = SECTION_CALL_SECONDS) -> list:
    lines = [line for line in source.splitlines() if line.strip()]
    numbered = "\n".join(f"{n}: {line.strip()}" for n, line in enumerate(lines, 1))
    response = client.chat.completions.create(
        model=MODEL,
        messages=[
            {
                "role": "system",
                "content": (
                    f"Find the entries in this numbered {section} section of a resume. Return "
                    f'ONLY valid JSON: {{"items": [...]}}, one object per entry, with the fields '
                    f"{_HEADER_FIELDS[section]}, firstLine (the line number where the entry "
                    "starts) and bulletStarts (the line number where each bullet or detail "
                    "starts; a bullet can wrap onto following lines). Do NOT copy bullet text, "
                    "only give its line numbers. Copy the other fields exactly. Do not invent "
                    "anything. Use an empty string or empty list when a field is missing."
                ),
            },
            {"role": "user", "content": numbered},
        ],
        response_format={"type": "json_object"},
        temperature=0,
        timeout=call_seconds,
    )
    data = json.loads(response.choices[0].message.content or "{}")
    items = data.get("items") if isinstance(data, dict) else None
    if not isinstance(items, list):
        return []
    return _rebuild_lists(section, [item for item in items if isinstance(item, dict)], lines)


def _review_item(section: str, lines: list[str]) -> dict:
    """Text the AI missed is kept here, so an import never silently loses anything."""
    name_field, list_field = _REVIEW_FIELD[section]
    item: dict = {name_field: NEEDS_REVIEW}
    if list_field:
        item[list_field] = lines
    else:
        item["description"] = " ".join(lines)
    return item


def _missing_lines(source: str, items: list) -> list[str]:
    found = _words(_strings(items))
    missing = []
    for line in source.splitlines():
        words = _words(line)
        if words and len(words & found) / len(words) < 0.5:
            missing.append(line.strip())
    return missing


def _read_section(section: str, source: str, call_seconds: int = SECTION_CALL_SECONDS) -> list:
    best: list = []
    for _attempt in range(2):
        try:
            items = _ask_section(section, source, call_seconds)
        except Exception:
            continue
        if _captured(source, items) >= _captured(source, best):
            best = items
        if _captured(source, best) >= MIN_CAPTURED:
            return best
    missing = _missing_lines(source, best)
    return [*best, _review_item(section, missing)] if missing else best


def _read_sections(
    jobs: dict[str, str],
    deadline: int = SECTION_DEADLINE_SECONDS,
    call_seconds: int = SECTION_CALL_SECONDS,
) -> dict[str, list]:
    """Read all sections at once. A section past the deadline keeps its original text."""
    pool = ThreadPoolExecutor(max_workers=max(len(jobs), 1))
    futures = {
        pool.submit(contextvars.copy_context().run, _read_section, section, source, call_seconds): section
        for section, source in jobs.items()
    }
    done, _late = wait(futures, timeout=deadline)
    pool.shutdown(wait=False, cancel_futures=True)
    results: dict[str, list] = {}
    for section, source in jobs.items():
        future = next(f for f, name in futures.items() if name == section)
        if future in done and future.exception() is None:
            results[section] = future.result()
        else:
            lines = [line.strip() for line in source.splitlines() if line.strip()]
            results[section] = [_review_item(section, lines)]
    return results


def structure_resume_in_parts(text: str) -> dict | None:
    """The fast import. None when the resume has no clear sections to split on."""
    parts = split_resume_sections(text)
    if parts is None:
        return None
    if not api_key():
        raise PdfImportError("OPENAI_API_KEY is not set", status_code=500)
    jobs = {s: parts[s] for s in _SECTION_FIELDS if parts.get(s, "").strip()}
    results = _read_sections(jobs)
    if not any(item for items in results.values() for item in items):
        return None
    summary = " ".join(parts.get("summary", "").split())
    return normalize_imported_payload(
        {
            "inventory": {
                "basics": _parse_basics(parts.get("header", "")),
                "skills": _parse_skills(parts.get("skills", "")),
                "sections": {s: {"items": results.get(s, [])} for s in _SECTION_FIELDS},
            },
            "resume": {"summary": summary},
        }
    )


def sections_needing_review(payload: dict) -> list[str]:
    sections = (payload.get("inventory") or {}).get("sections") or {}
    return [
        section
        for section, (name_field, _list_field) in _REVIEW_FIELD.items()
        if any(
            item.get(name_field) == NEEDS_REVIEW
            for item in (sections.get(section) or {}).get("items") or []
        )
    ]


def structure_resume_instantly(file_bytes: bytes) -> dict | None:
    """Sort the resume by its layout, with no AI. None when the layout is not one we can read.

    A section the rules are unsure of keeps its text as a "Needs review" entry for the
    background AI pass, so the person never waits and nothing is lost.
    """
    try:
        rows = read_rows(file_bytes)
        if has_two_columns(rows):
            return None
        parts = split_by_headings(rows, _HEADINGS)
    except Exception:
        return None
    if parts is None:
        return None

    sections: dict[str, dict] = {}
    for section in _SECTION_FIELDS:
        section_rows = parts.get(section) or []
        if not section_rows:
            sections[section] = {"items": []}
            continue
        source = "\n".join(row.text for row in section_rows)
        items = parse_entries(section, section_rows)
        if not items or _captured(source, items) < INSTANT_MIN_CAPTURED:
            items = [_review_item(section, [row.text for row in section_rows])]
        sections[section] = {"items": items}

    header = parts.get("header") or []
    basics = _parse_basics("\n".join(row.text for row in header))
    labels = {link["label"] for link in basics["links"]}
    for row in header:
        for url in row.links:
            lowered = url.lower()
            if lowered.startswith(("mailto:", "tel:")):
                continue
            label = "LinkedIn" if "linkedin." in lowered else "GitHub" if "github." in lowered else "Portfolio"
            if label not in labels:  # the same profile is often both printed and linked
                labels.add(label)
                basics["links"].append({"label": label, "url": url})
    skills_text = "\n".join(row.text for row in parts.get("skills") or [])
    summary = " ".join(row.text for row in parts.get("summary") or [])
    return normalize_imported_payload(
        {
            "inventory": {
                "basics": basics,
                "skills": _parse_skills(skills_text),
                "sections": sections,
            },
            "resume": {"summary": summary},
        }
    )


def read_review_sections(payload: dict) -> dict:
    """Background: ask the AI to sort only the sections the rules were unsure of."""
    sections = (payload.get("inventory") or {}).get("sections") or {}
    jobs: dict[str, str] = {}
    held: dict[str, dict] = {}
    for section, (name_field, list_field) in _REVIEW_FIELD.items():
        for item in (sections.get(section) or {}).get("items") or []:
            if item.get(name_field) != NEEDS_REVIEW:
                continue
            lines = item.get(list_field) if list_field else [item.get("description") or ""]
            source = "\n".join(line for line in lines or [] if line)
            if source:
                jobs[section] = source
                held[section] = {"id": item["id"], "source": source}
            break
    if not jobs:
        return {}
    results: dict = {}
    for section, items in _read_sections(jobs, BACKGROUND_DEADLINE_SECONDS, BACKGROUND_CALL_SECONDS).items():
        sorted_items = [i for i in items if i.get(_REVIEW_FIELD[section][0]) != NEEDS_REVIEW]
        if sorted_items:
            results[section] = {**held[section], "items": items}
    return results


def merge_review_sections(latest: dict, results: dict) -> dict:
    """Swap each "Needs review" entry for the sorted entries, if nobody has changed it."""
    from claims import section_has_points, set_item_points
    from facts import sync_facts_from_item

    prefixes = _ID_RULES
    out = json.loads(json.dumps(latest))
    for section, result in results.items():
        name_field, list_field = _REVIEW_FIELD[section]
        bag = out["inventory"]["sections"][section]
        old = next((i for i in bag["items"] if i.get("id") == result["id"]), None)
        if old is None or old.get(name_field) != NEEDS_REVIEW:
            continue
        lines = old.get(list_field) if list_field else [old.get("description") or ""]
        if "\n".join(line for line in lines or [] if line) != result["source"]:
            continue  # the person edited it while the AI was reading

        prefix, name_keys = prefixes[section]
        position = bag["items"].index(old)
        others = [i for i in bag["items"] if i is not old]
        combined = _ensure_item_ids(
            [*others[:position], *result["items"], *others[position:]], prefix, name_keys
        )
        kept = {i["id"] for i in others}
        new_items = [i for i in combined if i["id"] not in kept]
        new_ids = [i["id"] for i in new_items]

        if section_has_points(section):
            out = set_item_points(out, section, old["id"], [])
        out["facts"] = [
            fact
            for fact in out.get("facts") or []
            if not (fact.get("section") == section and fact.get("itemId") == old["id"])
        ]
        wanted_points = {i["id"]: list(i.get("bullets") or []) for i in new_items}
        out["inventory"]["sections"][section]["items"] = combined
        included = out["resume"].setdefault("includedIds", {}).setdefault(section, [])
        if old["id"] in included:
            at = included.index(old["id"])
            included[at : at + 1] = new_ids
        else:
            included.extend(new_ids)
        for item_id in new_ids:
            if section_has_points(section):
                out = set_item_points(out, section, item_id, wanted_points[item_id])
            item = next(
                i for i in out["inventory"]["sections"][section]["items"] if i["id"] == item_id
            )
            out = sync_facts_from_item(out, section, item)
    return out


def import_pdf_bytes(file_bytes: bytes) -> dict:
    text = extract_text_from_pdf(file_bytes)
    return (
        structure_resume_instantly(file_bytes)
        or structure_resume_in_parts(text)
        or structure_resume_text(text)
    )