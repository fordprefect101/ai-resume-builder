"""
Direct edits from the page editor: the person typing on their resume.

The editor sends a small batch of edits; apply_edits runs them in order on one
payload, and the caller saves the result once (one undo step, one history entry).

Master resume rule: everything the person adds stays in their master resume
(inventory). "Remove from this resume" only hides an entry or point on this
resume; "Delete for good" erases it. No AI runs here.
"""

from __future__ import annotations

import uuid

from claims import delete_point, points_for_item, set_item_points, set_point_on_resume
from design import normalize_design
from formatting import clean_marks
from resume_layout import (
    set_block_hidden,
    set_block_order,
    set_block_title,
    set_skill_groups,
)
from section_registry import SECTION_REGISTRY, get_section_profile
from work_projects import rename_project, set_project_technologies, _clean_technologies
from resume_ops import (
    BASIC_FIELDS,
    _ensure_section,
    add_item,
    is_basics_verified,
    update_basics,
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


def _clean_url(value) -> str:
    url = _text(value, "url")
    if url and not url.lower().startswith(("http://", "https://", "mailto:")):
        url = "https://" + url
    return url


def set_basics(payload: dict, fields, links=None) -> dict:
    """
    Name, contact details and links typed on the page. The resume stays confirmed;
    a field that is plainly broken (an email without @) is refused with a message.
    """
    current = ((payload.get("inventory") or {}).get("basics") or {})
    merged: dict = {f: current.get(f) or "" for f in BASIC_FIELDS}
    for key, value in (fields or {}).items() if isinstance(fields, dict) else []:
        if key not in BASIC_FIELDS:
            raise EditError(f"unknown contact field: {key}")
        merged[key] = _text(value, key)
    if links is not None:
        if not isinstance(links, list) or len(links) > 8:
            raise EditError("links must be a list of up to 8")
        cleaned = []
        for link in links:
            if not isinstance(link, dict):
                raise EditError("each link needs a label and an address")
            label = _text(link.get("label"), "label")[:40]
            url = _clean_url(link.get("url"))
            if label and url:
                cleaned.append({"label": label, "url": url})
        merged["links"] = cleaned
    else:
        merged["links"] = current.get("links") or []
    if not merged["fullName"]:
        raise EditError("your name can't be empty")
    return update_basics(payload, merged, verify=is_basics_verified(payload))


def add_section(payload: dict, title) -> tuple[dict, str]:
    """A section the person names (e.g. "Talks"). Entries: title, date, description."""
    require_basics_verified(payload)
    title = _text(title, "title")[:80]
    if not title:
        raise EditError("a section needs a name")
    inventory = dict(payload.get("inventory") or {})
    sections = dict(inventory.get("sections") or {})
    if any(str(bag.get("title", "")).lower() == title.lower() for bag in sections.values() if isinstance(bag, dict)):
        raise EditError(f"you already have a section called {title}")
    key = f"custom_{uuid.uuid4().hex[:6]}"
    sections[key] = {"title": title, "items": []}
    inventory["sections"] = sections
    resume = dict(payload.get("resume") or {})
    resume["includedIds"] = {**(resume.get("includedIds") or {}), key: []}
    resume["sectionOrder"] = list(resume.get("sectionOrder") or []) + [key]
    if isinstance(resume.get("blockOrder"), list):
        resume["blockOrder"] = resume["blockOrder"] + [key]
    return {**payload, "inventory": inventory, "resume": resume}, key


def delete_section(payload: dict, section: str) -> dict:
    """Delete a section the person made, with its entries. Built-in sections can only be hidden."""
    require_basics_verified(payload)
    if section in SECTION_REGISTRY:
        raise EditError("built-in sections can be hidden, not deleted")
    inventory, sections, _bag = _ensure_section(payload, section)
    sections.pop(section, None)
    inventory["sections"] = sections

    def drop(view: dict) -> dict:
        view = dict(view)
        view["includedIds"] = {k: v for k, v in (view.get("includedIds") or {}).items() if k != section}
        for key in ("sectionOrder", "blockOrder", "hiddenBlocks"):
            if isinstance(view.get(key), list):
                view[key] = [k for k in view[key] if k != section]
        if isinstance(view.get("blockTitles"), dict):
            view["blockTitles"] = {k: v for k, v in view["blockTitles"].items() if k != section}
        return view

    return {
        **payload,
        "inventory": inventory,
        "resume": drop(payload.get("resume") or {}),
        "variants": {k: drop(v) if isinstance(v, dict) else v for k, v in (payload.get("variants") or {}).items()},
        "claims": [c for c in payload.get("claims") or [] if c.get("section") != section],
        "facts": [
            f for f in payload.get("facts") or []
            if not (isinstance(f, dict) and (f.get("context") or {}).get("section") == section)
        ],
    }


def duplicate_item(payload: dict, section: str, item_id: str) -> tuple[dict, str]:
    """A copy of an entry right below it, with its shown bullets. Projects inside a job are not copied."""
    require_basics_verified(payload)
    inventory, sections, bag = _ensure_section(payload, section)
    items = list(bag["items"])
    at = next((i for i, it in enumerate(items) if isinstance(it, dict) and it.get("id") == item_id), None)
    if at is None:
        raise KeyError(f"item not found in {section}: {item_id}")
    prefix = get_section_profile(section).get("idPrefix") or "item_"
    new_id = f"{prefix}{uuid.uuid4().hex[:8]}"
    copy = {k: v for k, v in items[at].items() if k not in ("id", "story", "writing", "projects", "linkCheck")}
    copy["id"] = new_id
    if "projects" in items[at]:
        copy["projects"] = []
    items.insert(at + 1, copy)
    sections[section] = {**bag, "items": items}
    inventory["sections"] = sections
    resume = dict(payload.get("resume") or {})
    included = dict(resume.get("includedIds") or {})
    shown = list(included.get(section) or [])
    if item_id in shown:
        shown.insert(shown.index(item_id) + 1, new_id)
    else:
        shown.append(new_id)
    included[section] = shown
    resume["includedIds"] = included
    new_payload = {**payload, "inventory": inventory, "resume": resume}
    points = [p for p in points_for_item(payload, section, item_id) if p.get("onResume") is not False]
    if points:
        new_payload = set_item_points(
            new_payload,
            section,
            new_id,
            [p.get("content") or "" for p in points],
            origin="user",
            marks=any(p.get("marks") for p in points),
        )
    return new_payload, new_id


# Every edit type _apply_one knows (the MCP's edit_resume covers each; evals check it).
EDIT_KINDS = (
    "set_field",
    "set_points",
    "remove_point",
    "restore_point",
    "delete_point",
    "set_summary",
    "add_item",
    "remove_item",
    "restore_item",
    "delete_item",
    "reorder_items",
    "reorder_sections",
    "set_section_title",
    "set_skills",
    "set_block_order",
    "set_block_hidden",
    "set_block_title",
    "set_skill_groups",
    "set_basics",
    "set_list",
    "set_project_field",
    "add_section",
    "delete_section",
    "duplicate_item",
    "set_design",
)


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
    if kind == "set_block_order":
        require_basics_verified(payload)
        return set_block_order(payload, edit.get("order"))
    if kind == "set_block_hidden":
        require_basics_verified(payload)
        return set_block_hidden(payload, edit.get("block"), bool(edit.get("hidden")))
    if kind == "set_block_title":
        require_basics_verified(payload)
        return set_block_title(payload, edit.get("block"), _text(edit.get("title") or "", "title"))
    if kind == "set_skill_groups":
        require_basics_verified(payload)
        groups = edit.get("groups")
        if not isinstance(groups, list) or len(groups) > 12:
            raise EditError("groups must be a list of up to 12")
        return set_skill_groups(payload, groups)
    if kind == "set_basics":
        return set_basics(payload, edit.get("fields"), edit.get("links"))
    if kind == "set_list":
        field = edit.get("field")
        if field != "technologies":
            raise EditError(f"list cannot be edited here: {field}")
        values = edit.get("values")
        if not isinstance(values, list):
            raise EditError("values must be a list")
        return update_item(payload, section, item_id, {field: _clean_technologies(values)})
    if kind == "set_project_field":
        field = edit.get("field")
        project_id = edit.get("projectId")
        if field == "name":
            return rename_project(payload, section, item_id, project_id, _text(edit.get("value"), "name"))
        if field == "technologies":
            values = edit.get("value")
            if not isinstance(values, list):
                raise EditError("technologies must be a list")
            return set_project_technologies(payload, section, item_id, project_id, values)
        raise EditError(f"project field cannot be edited here: {field}")
    if kind == "add_section":
        payload, key = add_section(payload, edit.get("title"))
        created.append({"section": key})
        return payload
    if kind == "delete_section":
        return delete_section(payload, section)
    if kind == "duplicate_item":
        payload, new_id = duplicate_item(payload, section, item_id)
        created.append({"section": section, "itemId": new_id})
        return payload
    if kind == "set_design":
        resume = dict(payload.get("resume") or {})
        # replace: true = only the given settings stay (Reset, or clearing one setting).
        base = {} if edit.get("replace") else (resume.get("design") or {})
        merged = {**base, **(edit.get("design") or {})}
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
    if kinds & {"set_block_order", "reorder_items", "reorder_sections"}:
        return "Moved on the page"
    if kinds & {"set_block_hidden"}:
        return "Shown or hidden on this resume"
    if kinds & {"set_basics"}:
        return "Contact details updated"
    if kinds & {"add_section", "delete_section"}:
        return "Sections changed"
    return "Edited on the page"
