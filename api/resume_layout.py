"""
How the resume page is laid out, beyond what the template decides.

All of it is optional, so older resumes open unchanged:
  resume.blockOrder   the whole page order: section keys plus "summary" and "skills"
  resume.hiddenBlocks blocks hidden on this resume (their content stays saved)
  resume.blockTitles  headings the person typed; they win over the template's names
  inventory.skillGroups  [{id, name, skills}] when the person groups their skills

resume.sectionOrder stays the order of real sections, because the AI tools and
tailoring read it. blockOrder only adds where summary and skills sit. When a tool
changes sectionOrder, normalize_layout refills blockOrder's section slots in the
new order, so the two never disagree.

inventory.skills stays the flat list of every skill (AI tools, matching, tailoring
read it). With groups, it is the groups flattened; a skill added by a tool lands
in the first unnamed group, or the last group.
"""

from __future__ import annotations

import uuid

PSEUDO_BLOCKS = ("summary", "skills")
TITLE_CAP = 80
GROUP_NAME_CAP = 60
SKILL_CAP = 60
MAX_GROUPS = 12
MAX_SKILLS = 120


def _section_keys(payload: dict) -> list[str]:
    sections = (payload.get("inventory") or {}).get("sections") or {}
    return [k for k in sections if isinstance(k, str)]


def block_keys(payload: dict) -> set[str]:
    return set(_section_keys(payload)) | set(PSEUDO_BLOCKS)


def _clean_text(value, cap: int) -> str:
    return " ".join(str(value or "").split())[:cap]


# ── skills ───────────────────────────────────────────────────────────


def _clean_skill_list(values) -> list[str]:
    out: list[str] = []
    for value in values if isinstance(values, list) else []:
        text = _clean_text(value, SKILL_CAP)
        if text and text.lower() not in {s.lower() for s in out}:
            out.append(text)
    return out


def clean_skill_groups(groups) -> list[dict]:
    """Groups with a name (may be empty), unique ids and no skill listed twice."""
    seen_skills: set[str] = set()
    seen_ids: set[str] = set()
    out: list[dict] = []
    for raw in groups if isinstance(groups, list) else []:
        if not isinstance(raw, dict) or len(out) >= MAX_GROUPS:
            continue
        gid = raw.get("id") if isinstance(raw.get("id"), str) and raw.get("id") else ""
        if not gid or gid in seen_ids:
            gid = f"sg_{uuid.uuid4().hex[:8]}"
        seen_ids.add(gid)
        skills = []
        for skill in _clean_skill_list(raw.get("skills")):
            if skill.lower() not in seen_skills:
                seen_skills.add(skill.lower())
                skills.append(skill)
        out.append({"id": gid, "name": _clean_text(raw.get("name"), GROUP_NAME_CAP), "skills": skills})
    return out


def flatten_groups(groups: list[dict]) -> list[str]:
    return [s for g in groups for s in g["skills"]][:MAX_SKILLS]


def _reconcile_groups(groups: list[dict], flat: list[str]) -> list[dict]:
    """Make the groups hold exactly the flat list: drop removed skills, place new ones."""
    keep = {s.lower() for s in flat}
    groups = [{**g, "skills": [s for s in g["skills"] if s.lower() in keep]} for g in groups]
    placed = {s.lower() for g in groups for s in g["skills"]}
    new = [s for s in flat if s.lower() not in placed]
    if new and groups:
        target = next((g for g in groups if not g["name"]), groups[-1])
        target["skills"] = target["skills"] + new
    return groups


# ── normalizing ──────────────────────────────────────────────────────


def normalize_layout(payload: dict) -> dict:
    """Clean the optional layout fields; keep blockOrder in step with sectionOrder."""
    resume = dict(payload.get("resume") or {})
    inventory = dict(payload.get("inventory") or {})
    sections = _section_keys(payload)
    known = set(sections) | set(PSEUDO_BLOCKS)
    changed_resume = changed_inventory = False

    if "blockOrder" in resume:
        raw = resume.get("blockOrder")
        order: list[str] = []
        for key in raw if isinstance(raw, list) else []:
            if isinstance(key, str) and key in known and key not in order:
                order.append(key)
        section_order = [k for k in resume.get("sectionOrder") or [] if k in sections]
        section_order += [k for k in sections if k not in section_order]
        # Refill the section slots in sectionOrder's order (a tool may have reordered).
        slots = iter([k for k in section_order if k in order])
        order = [next(slots) if key in sections else key for key in order]
        for key in section_order:
            if key not in order:
                order.append(key)
        for index, key in enumerate(PSEUDO_BLOCKS):
            if key not in order:
                order.insert(min(index, len(order)), key)
        resume["blockOrder"] = order
        changed_resume = True

    if "hiddenBlocks" in resume:
        raw = resume.get("hiddenBlocks")
        resume["hiddenBlocks"] = [
            k for i, k in enumerate(raw if isinstance(raw, list) else [])
            if isinstance(k, str) and k in known and k not in raw[:i]
        ]
        changed_resume = True

    if "blockTitles" in resume:
        raw = resume.get("blockTitles")
        titles = {}
        for key, title in (raw.items() if isinstance(raw, dict) else []):
            text = _clean_text(title, TITLE_CAP)
            if key in known and text:
                titles[key] = text
        resume["blockTitles"] = titles
        changed_resume = True

    if "skillGroups" in inventory:
        groups = clean_skill_groups(inventory.get("skillGroups"))
        if groups:
            flat = _clean_skill_list(inventory.get("skills"))
            groups = _reconcile_groups(groups, flat)
            inventory["skillGroups"] = groups
            inventory["skills"] = flatten_groups(groups)
        else:
            inventory.pop("skillGroups", None)
        changed_inventory = True

    if not (changed_resume or changed_inventory):
        return payload
    return {**payload, "resume": resume, "inventory": inventory}


# ── page edits ───────────────────────────────────────────────────────


def set_block_order(payload: dict, order) -> dict:
    if not isinstance(order, list) or not order:
        raise ValueError("order must be a non-empty list")
    known = block_keys(payload)
    unknown = [k for k in order if k not in known]
    if unknown:
        raise KeyError(f"unknown block: {unknown[0]}")
    sections = set(_section_keys(payload))
    resume = dict(payload.get("resume") or {})
    resume["blockOrder"] = list(order)
    resume["sectionOrder"] = [k for k in dict.fromkeys(order) if k in sections]
    return normalize_layout({**payload, "resume": resume})


def set_block_hidden(payload: dict, block: str, hidden: bool) -> dict:
    if block not in block_keys(payload):
        raise KeyError(f"unknown block: {block}")
    resume = dict(payload.get("resume") or {})
    current = [k for k in resume.get("hiddenBlocks") or [] if k != block]
    resume["hiddenBlocks"] = current + [block] if hidden else current
    return {**payload, "resume": resume}


def set_block_title(payload: dict, block: str, title) -> dict:
    """A heading the person typed. Empty text goes back to the default name."""
    if block not in block_keys(payload):
        raise KeyError(f"unknown block: {block}")
    resume = dict(payload.get("resume") or {})
    titles = dict(resume.get("blockTitles") or {})
    text = _clean_text(title, TITLE_CAP)
    if text:
        titles[block] = text
    else:
        titles.pop(block, None)
    resume["blockTitles"] = titles
    return {**payload, "resume": resume}


def set_skill_groups(payload: dict, groups) -> dict:
    """Replace the skills with these groups. An empty list removes grouping (and skills)."""
    if not isinstance(groups, list):
        raise ValueError("groups must be a list")
    cleaned = clean_skill_groups(groups)
    inventory = dict(payload.get("inventory") or {})
    if cleaned and not (len(cleaned) == 1 and not cleaned[0]["name"]):
        inventory["skillGroups"] = cleaned
    else:
        # One unnamed group is just a plain list of skills.
        inventory.pop("skillGroups", None)
    inventory["skills"] = flatten_groups(cleaned)
    return {**payload, "inventory": inventory}
