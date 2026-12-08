"""Resume templates. A template is a format plus a look, both defined as data in
templates.json, which the website reads too (one file, so the two never drift).

- A format is what a market expects: which sections lead, where skills sit, what the
  summary is called. `templateId` on the payload is the format.
- A look is how the page appears: a set of knob values. It is stored as
  `resume.design.look` (design.py cleans it); with no look the format's own is used.

The server uses this to choose a format automatically (until the person picks one) and
to move resumes off retired templates, keeping their headings, order, colour, font and
look so the page reads the same.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

DATA = json.loads((Path(__file__).parent / "templates.json").read_text())

# format id -> (lead sections, skills position, summary label).
TEMPLATES: dict[str, tuple[tuple[str, ...], str, str]] = {
    f["id"]: (tuple(f["leadSections"]), f["skillsPosition"], f["summaryLabel"]) for f in DATA["formats"]
}
TEMPLATE_IDS = tuple(TEMPLATES)
DEFAULT_TEMPLATE_ID = "classic"
FORMAT_LOOK = {f["id"]: f["look"] for f in DATA["formats"]}
LOOK_IDS = tuple(look["id"] for look in DATA["looks"])
KNOBS: dict[str, list[str]] = DATA["knobs"]
BASE_LOOK: dict = DATA["base"]
STRUCTURAL_KNOBS: list[str] = DATA["structuralKnobs"]
GALLERY_LOOK_IDS = tuple(look["id"] for look in DATA["looks"] if look.get("gallery"))


def look_knobs(look_id: str) -> dict:
    """Every knob value of a look (base values filled in)."""
    look = next(item for item in DATA["looks"] if item["id"] == look_id)
    return {**BASE_LOOK, **{k: v for k, v in look.items() if k in BASE_LOOK}}


# Retired templates: where each now goes, and what it looked like, so nothing the person
# saw is lost. (new format, lead sections, skills position, summary label, headings,
# accent, font, look)
RETIRED: dict[str, tuple[str, tuple[str, ...], str, str, dict[str, str], str | None, str | None, str | None]] = {
    "modern": ("classic", (), "top", "Profile", {}, None, None, "modern"),
    "europass": ("uk-cv", ("experience", "education", "languages"), "bottom", "About me", {}, "#1e3a8a", None, None),
    "career-changer": ("classic", ("projects", "volunteering", "certifications"), "top", "Profile", {}, "#7c3aed", None, "modern"),
    "software": ("classic", ("experience", "projects"), "top", "Summary", {}, "#334155", None, None),
    "sales": ("classic", ("experience", "achievements"), "bottom", "Profile", {}, "#b45309", None, None),
    "finance": ("classic", ("experience", "certifications", "education"), "bottom", "Summary", {}, None, "georgia", None),
    "marketing": ("classic", ("experience", "projects"), "top", "Profile", {}, "#be185d", None, "modern"),
    "consulting": ("classic", ("experience", "education", "achievements"), "bottom", "Summary", {}, None, "georgia", None),
    "healthcare": ("classic", ("certifications", "experience", "education"), "bottom", "Profile", {}, "#0e7490", None, None),
    "teaching": ("classic", ("experience", "education", "certifications"), "bottom", "Teaching profile", {}, "#15803d", "georgia", None),
    "data": ("classic", ("experience", "projects", "certifications"), "top", "Summary", {}, "#4338ca", None, None),
    "india-private": ("classic", (), "top", "Summary", {"languages": "Languages known"}, "#9a3412", None, None),
    "legal": ("classic", ("experience", "education", "certifications", "publications"), "bottom", "Profile",
              {"certifications": "Bar admissions and licences"}, None, "georgia", None),
    "hospitality": ("classic", ("experience", "languages", "certifications"), "top", "About me", {}, "#c2410c", None, None),
    "creative": ("classic", ("experience", "projects"), "top", "Profile", {}, "#0f172a", None, "modern"),
}

# Where a location points to a market with its own expected format.
_UK_EU = re.compile(
    r"\b(uk|u\.k\.|united kingdom|england|scotland|wales|northern ireland|london|manchester|"
    r"birmingham|edinburgh|glasgow|leeds|bristol|ireland|dublin|germany|berlin|munich|france|"
    r"paris|netherlands|amsterdam|spain|madrid|barcelona|italy|milan|rome|portugal|lisbon|"
    r"belgium|brussels|sweden|stockholm|denmark|copenhagen|norway|oslo|finland|helsinki|"
    r"austria|vienna|switzerland|zurich|geneva|poland|warsaw|czech|prague|europe)\b",
    re.IGNORECASE,
)
_US = re.compile(
    r"\b(usa|united states|america|new york|nyc|san francisco|seattle|boston|"
    r"chicago|austin|los angeles|california|texas|denver|atlanta|miami)\b",
    re.IGNORECASE,
)
_US_STATE = re.compile(
    r"\b(?:U\.S\.A?\.?|US)\b|[A-Z][a-z]+,\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|"
    r"MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b"
)


def _shown_count(payload: dict, section: str) -> int:
    resume = payload.get("resume") or {}
    if section in (resume.get("hiddenBlocks") or []):
        return 0
    items = ((payload.get("inventory") or {}).get("sections") or {}).get(section, {}).get("items") or []
    shown = set((resume.get("includedIds") or {}).get(section) or [])
    return sum(1 for item in items if isinstance(item, dict) and item.get("id") in shown)


def choose_template(payload: dict) -> tuple[str, str]:
    """(template id, the reason in plain words). Rules only: what is on the resume, the
    field the person picked, and where they are."""
    if _shown_count(payload, "publications") >= 2:
        return "academic", "You list publications, so this academic CV puts education and research first."
    no_jobs = _shown_count(payload, "experience") == 0
    if payload.get("careerField") == "student" or (no_jobs and _shown_count(payload, "education") > 0):
        return "student", "You have no work experience on the page yet, so education and projects come first."
    location = str(((payload.get("inventory") or {}).get("basics") or {}).get("location") or "")
    if _UK_EU.search(location):
        return "uk-cv", "You are based in the UK or Europe, where a CV with a personal statement is expected."
    if _US.search(location) or _US_STATE.search(location):
        return "us-one-page", "You are based in the US, where a tight one-page resume is expected."
    return "classic", "A clean, safe layout that every employer and screening tool reads well."


def _page_blocks(section_order: list[str], lead: tuple[str, ...], skills: str) -> list[str]:
    head = [s for s in lead if s in section_order]
    ordered = head + [s for s in section_order if s not in head]
    return ["summary", "skills", *ordered] if skills == "top" else ["summary", *ordered, "skills"]


def _migrate(payload: dict, old: str) -> dict:
    new, lead, skills, summary_label, headings, accent, font, look = RETIRED[old]
    resume = dict(payload.get("resume") or {})
    titles = dict(resume.get("blockTitles") or {})
    new_lead, new_skills, new_summary = TEMPLATES[new]
    if summary_label != new_summary:
        titles.setdefault("summary", summary_label)
    for key, title in headings.items():
        titles.setdefault(key, title)
    if titles:
        resume["blockTitles"] = titles
    if not resume.get("blockOrder"):
        order = [s for s in resume.get("sectionOrder") or [] if isinstance(s, str)]
        before = _page_blocks(order, lead, skills)
        if before != _page_blocks(order, new_lead, new_skills):
            resume["blockOrder"] = before
    design = dict(resume.get("design") or {})
    if accent and not design.get("accent"):
        design["accent"] = accent
    if font and not design.get("font"):
        design["font"] = font
    if look and not design.get("look"):
        design["look"] = look
    if design:
        resume["design"] = design
    return {**payload, "templateId": new, "templateChoice": "manual", "resume": resume}


def normalize_template(payload: dict) -> dict:
    """Retired templates move to their nearest kept one; an automatic choice is kept up
    to date. A resume that already has a template (from before automatic choice
    existed) counts as the person's own pick, so its look never changes by itself."""
    template_id = payload.get("templateId")
    if template_id in RETIRED:
        payload = _migrate(payload, template_id)
        template_id = payload["templateId"]
    choice = payload.get("templateChoice")
    if choice not in ("auto", "manual"):
        choice = "manual" if template_id in TEMPLATES else "auto"
    if choice == "manual" and template_id in TEMPLATES:
        out = {k: v for k, v in payload.items() if k != "templateReason"}
        out["templateChoice"] = "manual"
        return out
    chosen, reason = choose_template(payload)
    return {**payload, "templateId": chosen, "templateChoice": "auto", "templateReason": reason}
