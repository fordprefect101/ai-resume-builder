"""
Direct edits from the page editor: the person typing on their resume.

The editor sends a small batch of edits; apply_edits runs them in order on one
payload, and the caller saves the result once (one undo step, one history entry).

Master resume rule: everything the person adds stays in their master resume
(inventory). "Remove from this resume" only hides an entry or point on this
resume; "Delete for good" erases it. No AI runs here.
"""

from __future__ import annotations

from claims import delete_point, set_item_points, set_point_on_resume
from design import normalize_design
from formatting import clean_marks
from resume_ops import (
    _ensure_section,
    add_item,
    exclude_from_resume,
    include_on_resume,
    reorder_items,
    reorder_sections,
    require_basics_verified,
    set_skills_edit,
    update_item,
)

MAX_EDITS = 50
MAX_TEXT = 2000
# Fields the page editor may type into on an entry. Points have their own edit.
_TEXT_FIELDS_BLOCKED = {"id", "status", "bullets", "projects", "story", "writing"}


class EditError(ValueError):
    pass


def _text(value, field: str = "text") -> str:
    if not isinstance(value, str):
        raise EditError(f"{field} must be text")
    if len(value) > MAX_TEXT:
        raise EditError(f"{field} is too long")
    return value.strip()


def delete_item(payload: dict, section: str, item_id: str) -> dict:
    """
    Delete an entry for good: the entry, its points and facts, and its place on
    every view of the resume. History still holds older versions.
    """
    require_basics_verified(payload)
    inventory, sections, bag = _ensure_section(payload, section)
    items = [i for i in bag["items"] if not (isinstance(i, dict) and i.get("id") == item_id)]
    if len(items) == len(bag["items"]):
        raise KeyError(f"item not found in {section}: {item_id}")
    sections[section] = {**bag, "items": items}
    inventory["sections"] = sections

    def drop_id(view: dict) -> dict:
        included = dict(view.get("includedIds") or {})
        if isinstance(included.get(section), list):
            included[section] = [i for i in included[section] if i != item_id]
        return {**view, "includedIds": included}

    resume = drop_id(dict(payload.get("resume") or {}))
    variants = {
        vid: drop_id(v) if isinstance(v, dict) else v
        for vid, v in (payload.get("variants") or {}).items()
    }
    claims = [
        c
        for c in payload.get("claims") or []
        if not (c.get("section") == section and c.get("itemId") == item_id)
    ]
    facts = [
        f
        for f in payload.get("facts") or []
        if not (
            isinstance(f, dict)
            and (f.get("context") or {}).get("itemId") == item_id
            and (f.get("context") or {}).get("section", section) == section
        )
    ]
    return {
        **payload,
        "inventory": inventory,
        "resume": resume,
        "variants": variants,
        "claims": claims,
        "facts": facts,
    }


def set_section_title(payload: dict, section: str, title: str) -> dict:
    require_basics_verified(payload)
    inventory, sections, bag = _ensure_section(payload, section)
    title = _text(title, "title")
    if not title:
        raise EditError("a section needs a name")
    sections[section] = {**bag, "title": title[:80]}
    inventory["sections"] = sections
    return {**payload, "inventory": inventory}


def _apply_one(payload: dict, edit: dict, created: list) -> dict:
    kind = edit.get("type")
    section = edit.get("section")
    item_id = edit.get("itemId")

    if kind == "set_field":
        field = edit.get("field")
        if not isinstance(field, str) or field in _TEXT_FIELDS_BLOCKED:
            raise EditError(f"field cannot be edited here: {field}")
        return update_item(payload, section, item_id, {field: _text(edit.get("value"), field)})

    if kind == "set_points":
        texts = edit.get("texts")
        if not isinstance(texts, list) or len(texts) > 40:
            raise EditError("texts must be a list of up to 40 lines")
        cleaned = [clean_marks(_text(t, "line")) for t in texts]
        require_basics_verified(payload)
        return set_item_points(
            payload,
            section,
            item_id,
            [t for t in cleaned if t],
            origin="user",
            project_id=edit.get("projectId") or None,
            marks=True,
        )

    if kind in ("remove_point", "restore_point"):
        require_basics_verified(payload)
        return set_point_on_resume(payload, edit.get("pointId"), kind == "restore_point")

    if kind == "delete_point":
        require_basics_verified(payload)
        return delete_point(payload, edit.get("pointId"))

    if kind == "set_summary":
        resume = dict(payload.get("resume") or {})
        resume["summary"] = clean_marks(_text(edit.get("text"), "summary"))
        resume["summaryMarks"] = True
        return {**payload, "resume": resume}

    if kind == "add_item":
        fields = edit.get("fields") if isinstance(edit.get("fields"), dict) else {}
        payload, new_id = add_item(payload, section, fields)
        created.append({"section": section, "itemId": new_id})
        return payload

    if kind == "remove_item":
        return exclude_from_resume(payload, section, item_id)
    if kind == "restore_item":
        return include_on_resume(payload, section, item_id)
    if kind == "delete_item":
        return delete_item(payload, section, item_id)
    if kind == "reorder_items":
        return reorder_items(payload, section, edit.get("itemIds") or [])
    if kind == "reorder_sections":
        return reorder_sections(payload, edit.get("order") or [])
    if kind == "set_section_title":
        return set_section_title(payload, section, edit.get("title"))
    if kind == "set_skills":
        skills = edit.get("skills")
        if not isinstance(skills, list):
            raise EditError("skills must be a list")
        return set_skills_edit(payload, [_text(s, "skill") for s in skills])
    if kind == "set_design":
        resume = dict(payload.get("resume") or {})
        merged = {**(resume.get("design") or {}), **(edit.get("design") or {})}
        resume["design"] = normalize_design(merged)
        return {**payload, "resume": resume}

    raise EditError(f"unknown edit type: {kind}")


def apply_edits(payload: dict, edits) -> tuple[dict, list[dict]]:
    """Run a batch of page edits in order. Returns the new payload and created ids."""
    if not isinstance(edits, list) or not edits:
        raise EditError("send at least one edit")
    if len(edits) > MAX_EDITS:
        raise EditError(f"send at most {MAX_EDITS} edits at once")
    created: list[dict] = []
    for edit in edits:
        if not isinstance(edit, dict):
            raise EditError("each edit must be an object")
        payload = _apply_one(payload, edit, created)
    return payload, created


def describe(edits: list) -> str:
    """Short history label for a batch."""
    kinds = {e.get("type") for e in edits if isinstance(e, dict)}
    if kinds <= {"set_design"}:
        return "Design changed"
    if kinds & {"delete_item", "delete_point"}:
        return "Deleted for good"
    if kinds & {"remove_item", "remove_point"}:
        return "Removed from this resume"
    return "Edited on the page"
