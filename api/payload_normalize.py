"""Normalize older payloads to schemaVersion 5 (sections + includedIds maps, story + points)."""

import hashlib

from section_registry import (
    BUILTIN_SECTION_ORDER,
    SECTION_REGISTRY,
    empty_included_ids,
    empty_sections_bag,
)
from design import normalize_design
from resume_layout import normalize_layout
from templates import normalize_template
from claims import (
    clean_point_texts,
    is_point,
    rebuild_bullets,
    reconcile_points,
    section_has_points,
    section_holds_projects,
)
from facts import ensure_facts, with_fact_defaults
from resumes import ensure_resumes

SCHEMA_VERSION = 5


def normalize_payload(payload: dict) -> dict:
    if not isinstance(payload, dict):
        return _blank_v5()

    if payload.get("schemaVersion") in (3, 4, 5) and isinstance(
        (payload.get("inventory") or {}).get("sections"), dict
    ):
        out = _ensure_intake_flags(payload)
    else:
        out = _ensure_intake_flags(_v2_to_v4(payload))
    return ensure_resumes(
        normalize_layout(
            _clean_design(normalize_template(_to_v5(ensure_facts(_ensure_builtin_sections(out)))))
        )
    )


def _clean_design(payload: dict) -> dict:
    """resume.design is optional; when present only known, in-range values stay."""
    resume = payload.get("resume")
    if not isinstance(resume, dict) or "design" not in resume:
        return payload
    return {**payload, "resume": {**resume, "design": normalize_design(resume.get("design"))}}


def _ensure_builtin_sections(payload: dict) -> dict:
    """Older resumes get any built-in section added since, empty, at the end of the order."""
    inventory = dict(payload.get("inventory") or {})
    sections = dict(inventory.get("sections") or {})
    resume = dict(payload.get("resume") or {})
    included = dict(resume.get("includedIds") or {})
    order = list(resume.get("sectionOrder") or [])
    for key, meta in SECTION_REGISTRY.items():
        if not isinstance(sections.get(key), dict):
            sections[key] = {"title": meta["title"], "items": []}
        if not isinstance(included.get(key), list):
            included[key] = []
        if key not in order:
            order.append(key)
    inventory["sections"] = sections
    resume["includedIds"] = included
    resume["sectionOrder"] = order
    return {**payload, "inventory": inventory, "resume": resume}


def legacy_story(section: str, item_id: str, texts: list[str]) -> list[dict]:
    seen: dict[str, int] = {}
    story = []
    for text in texts:
        occurrence = seen.get(text, 0)
        seen[text] = occurrence + 1
        digest = hashlib.sha1(
            f"{section}|{item_id}|{occurrence}|{text}".encode()
        ).hexdigest()
        story.append(
            {
                "id": f"story_{digest[:10]}",
                "text": text,
                "source": "legacy",
                "at": None,
            }
        )
    return story


def blank_writing() -> dict:
    return {"status": "idle", "questions": [], "followUpsAsked": 0}


def _clean_projects(section: str, item_id: str, raw) -> list[dict]:
    """
    Projects inside a job, with a stable unique id each. Entries that are not
    objects are dropped; an object without an id gets one derived from its
    position and name, so the same record always normalizes to the same ids.
    """
    projects: list[dict] = []
    seen: set[str] = set()
    for index, project in enumerate(raw if isinstance(raw, list) else []):
        if not isinstance(project, dict):
            continue
        name = str(project.get("name") or "").strip()
        base = str(project.get("id") or "").strip()
        if not base:
            digest = hashlib.sha1(f"{section}|{item_id}|{index}|{name}".encode()).hexdigest()
            base = f"wp_{digest[:8]}"
        pid, n = base, 2
        while pid in seen:
            pid, n = f"{base}_{n}", n + 1
        seen.add(pid)
        technologies = project.get("technologies")
        projects.append(
            {
                **project,
                "id": pid,
                "name": name,
                "technologies": technologies if isinstance(technologies, list) else [],
                "status": project.get("status") or "active",
            }
        )
    return projects


def _to_v5(payload: dict) -> dict:
    """
    Give every point-bearing item a story, a writing marker, and point records
    (and the same for each project inside a job). Older records: points are built
    from bullets. v5 records: points are the source and bullets is rebuilt from
    them. Points naming a project that no longer exists move to the job level, so
    nothing is lost. Safe to run repeatedly.
    """
    upgrading = payload.get("schemaVersion") != SCHEMA_VERSION
    inventory = dict(payload.get("inventory") or {})
    sections = dict(inventory.get("sections") or {})
    claims = payload.get("claims") or []
    by_level: dict[tuple, list[dict]] = {}
    for claim in claims:
        if is_point(claim):
            key = (claim.get("section"), claim.get("itemId"), claim.get("projectId") or None)
            by_level.setdefault(key, []).append(claim)
    handled: set[tuple] = set()
    points: list[dict] = []

    def by_order(group: list[dict]) -> list[dict]:
        return sorted(group, key=lambda c: c.get("order", 0))

    for section, bag in sections.items():
        if not isinstance(bag, dict) or not section_has_points(section):
            continue
        holds_projects = section_holds_projects(section)
        items = []
        for item in bag.get("items") or []:
            if not isinstance(item, dict) or not item.get("id"):
                items.append(item)
                continue
            item_id = item["id"]
            handled.add((section, item_id))
            updated = dict(item)

            # Projects first, so we know which project ids are real.
            if holds_projects:
                projects = _clean_projects(section, item_id, item.get("projects"))
                valid = {pr["id"] for pr in projects}
                for pr in projects:
                    existing = by_order(by_level.get((section, item_id, pr["id"]), []))
                    if upgrading or not existing:
                        texts = clean_point_texts(pr.get("bullets"))
                    else:
                        texts = clean_point_texts([c.get("content") for c in existing])
                    points.extend(
                        reconcile_points(existing, section, item_id, texts, project_id=pr["id"])
                    )
                    if not isinstance(pr.get("story"), list):
                        pr["story"] = legacy_story(section, f"{item_id}/{pr['id']}", texts)
                    if not isinstance(pr.get("writing"), dict):
                        pr["writing"] = blank_writing()
                updated["projects"] = projects
            else:
                valid = set()

            # Job-level points, plus any whose project no longer exists.
            existing = by_order(by_level.get((section, item_id, None), []))
            orphans = [
                c
                for (sec, iid, pid), group in sorted(
                    by_level.items(), key=lambda kv: str(kv[0])
                )
                if sec == section and iid == item_id and pid is not None and pid not in valid
                for c in by_order(group)
            ]
            existing = existing + [{**c, "projectId": None} for c in orphans]
            if upgrading or not existing:
                texts = clean_point_texts(item.get("bullets"))
            else:
                texts = clean_point_texts([c.get("content") for c in existing])
            points.extend(reconcile_points(existing, section, item_id, texts))

            if not isinstance(updated.get("story"), list):
                updated["story"] = legacy_story(section, item_id, texts)
            if not isinstance(updated.get("writing"), dict):
                updated["writing"] = blank_writing()
            items.append(updated)
        sections[section] = {**bag, "items": items}

    inventory["sections"] = sections
    kept = [
        c
        for c in claims
        if not is_point(c) or (c.get("section"), c.get("itemId")) not in handled
    ]
    return rebuild_bullets(
        {
            **payload,
            "schemaVersion": SCHEMA_VERSION,
            "inventory": inventory,
            "facts": [
                with_fact_defaults(f) if isinstance(f, dict) else f
                for f in (payload.get("facts") or [])
            ],
            "claims": kept + points,
        }
    )


def _ensure_intake_flags(payload: dict) -> dict:
    intake = dict(payload.get("intake") or {})
    if "basicsVerified" not in intake:
        intake["basicsVerified"] = bool(intake.get("basicsConfirmed"))
    if "basicsConfirmed" not in intake:
        intake["basicsConfirmed"] = bool(intake.get("basicsVerified"))
    next_payload = dict(payload)
    next_payload["intake"] = intake
    return next_payload


def _blank_v5() -> dict:
    return _to_v5(ensure_facts(_blank_v3()))


def _blank_v3() -> dict:
    return {
        "schemaVersion": 3,
        "intake": {
            "status": "not_started",
            "basicsVerified": False,
            "basicsConfirmed": False,
        },
        "inventory": {
            "basics": {
                "fullName": "",
                "email": "",
                "phone": "",
                "location": "",
                "links": [],
            },
            "skills": [],
            "sections": empty_sections_bag(),
        },
        "resume": {
            "title": "General Resume",
            "summary": "",
            "includedIds": empty_included_ids(),
            "sectionOrder": list(BUILTIN_SECTION_ORDER),
        },
    }


def _v2_to_v3(payload: dict) -> dict:
    inv_in = payload.get("inventory") if isinstance(payload.get("inventory"), dict) else {}
    resume_in = payload.get("resume") if isinstance(payload.get("resume"), dict) else {}

    # Flat v1 fallback: lists at top level
    if not inv_in and any(k in payload for k in ("experience", "projects")):
        inv_in = payload

    sections = empty_sections_bag()
    for key in BUILTIN_SECTION_ORDER:
        items = inv_in.get(key) or []
        if not isinstance(items, list):
            items = []
        sections[key] = {
            "title": sections[key]["title"],
            "items": items,
        }

    basics = inv_in.get("basics") or payload.get("basics") or {}
    skills = inv_in.get("skills") or payload.get("skills") or []
    if not isinstance(skills, list):
        skills = []

    included = empty_included_ids()
    # v2 camelCase lists
    mapping = {
        "experience": "includedExperienceIds",
        "projects": "includedProjectIds",
        "education": "includedEducationIds",
        "achievements": "includedAchievementIds",
    }
    for section, old_key in mapping.items():
        ids = resume_in.get(old_key)
        if ids is None and isinstance(resume_in.get("includedIds"), dict):
            ids = resume_in["includedIds"].get(section)
        if ids is None:
            ids = [i.get("id") for i in sections[section]["items"] if i.get("id")]
        included[section] = [i for i in (ids or []) if i]

    order = resume_in.get("sectionOrder") or list(BUILTIN_SECTION_ORDER)
    order = [s for s in order if s in sections] or list(BUILTIN_SECTION_ORDER)

    return {
        "schemaVersion": 4,
        "intake": {
            "status": "not_started",
            "basicsVerified": False,
            "basicsConfirmed": False,
        },
        "inventory": {
            "basics": {
                "fullName": basics.get("fullName") or "",
                "email": basics.get("email") or "",
                "phone": basics.get("phone") or "",
                "location": basics.get("location") or "",
                "links": basics.get("links") or [],
            },
            "skills": skills,
            "sections": sections,
        },
        "resume": {
            "title": resume_in.get("title") or "General Resume",
            "summary": resume_in.get("summary") or "",
            "includedIds": included,
            "sectionOrder": order,
        },
        "facts": [],
        "claims": [],
        "variants": {},
    }


def _v2_to_v4(payload: dict) -> dict:
    v3 = _v2_to_v3(payload)
    v3["schemaVersion"] = 4
    v3["facts"] = []
    v3["claims"] = []
    v3["variants"] = {}
    return v3