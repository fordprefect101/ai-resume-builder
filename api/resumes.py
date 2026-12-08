"""Several resumes made from one career profile.

The stored record holds one profile (inventory, facts, points) and several resumes.
The resume that is open sits where the single resume always sat (`resume`, the
template fields, and each point's onResume flag and order), so every route that
edits "the resume" edits the open one without knowing about the others. The other
resumes are kept in `resumes` as their choices:

    resumes[id] = {
        "resume": {...},            # title, summary, includedIds, order, design...
        "templateId", "templateChoice", "templateReason",
        "points": {pointId: order}, # shared points shown on it, in order
        "own": [point, ...],        # wordings that belong to this resume only
    }

`mainResumeId` names the person's everyday resume; `activeResumeId` the open one.

Rules (docs/PROFILE_PLAN.md):
- Entry details and facts are shared, so a fixed date is fixed everywhere.
- Rewording a point on Main changes the shared wording, and other resumes that
  showed the old wording show the new one. Rewording on any other resume makes a
  wording of its own; the shared one stays for the others.
- Points and entries added on a resume are saved to the profile and shown on that
  resume only. Deleting on a resume other than Main only takes it off that resume.
"""

from __future__ import annotations

import copy
import uuid

from claims import is_on_resume, is_point, rebuild_bullets, with_point_defaults

MAIN_ID = "main"
MAX_RESUMES = 20
MAX_NAME = 80
# `resume.name` labels a resume in the list; `resume.title` is the headline printed
# under the person's name, so a resume's name never reaches the page.
DEFAULT_NAME = "General Resume"
TEMPLATE_KEYS = ("templateId", "templateChoice", "templateReason")


class ResumeError(ValueError):
    pass


def _level(claim: dict) -> tuple:
    return (claim.get("section"), claim.get("itemId"), claim.get("projectId") or None)


def _clean_name(name) -> str:
    name = " ".join(str(name or "").split())[:MAX_NAME]
    if not name:
        raise ResumeError("Give the resume a name.")
    return name


def _owned(claim: dict, active: str) -> bool:
    return is_point(claim) and claim.get("resumeId") == active


def ensure_resumes(payload: dict) -> dict:
    """Fill the fields on older records and keep the stored resumes consistent.
    Old tailored copies (`variants`) become resumes. Safe to run repeatedly."""
    p = dict(payload)
    active = str(p.get("activeResumeId") or p.get("mainResumeId") or MAIN_ID)
    resumes: dict[str, dict] = {}
    for rid, away in (p.get("resumes") or {}).items():
        if rid == active or not isinstance(away, dict) or not isinstance(away.get("resume"), dict):
            continue
        resumes[str(rid)] = away
    main = str(p.get("mainResumeId") or active)
    if main != active and main not in resumes:
        main = active

    claims = []
    for c in p.get("claims") or []:
        if isinstance(c, dict) and is_point(c) and c.get("resumeId") and c.get("resumeId") != active:
            c = {k: v for k, v in c.items() if k != "resumeId"}
        claims.append(c)
    p["claims"] = claims

    # Old tailored copies: start from the open resume's choices, as tailoring did.
    variants = p.get("variants") or {}
    if isinstance(variants, dict) and variants:
        for vid, v in variants.items():
            if not isinstance(v, dict) or vid in resumes or vid == active:
                continue
            away = capture(p, active)
            away["own"] = []
            resume = away["resume"]
            resume["name"] = str(v.get("name") or "Tailored resume")[:MAX_NAME]
            if v.get("summary"):
                resume["summary"] = v["summary"]
            if isinstance(v.get("includedIds"), dict):
                # Tailoring only picked jobs, projects, education and achievements;
                # every other section keeps what the open resume shows.
                resume["includedIds"] = {
                    **(resume.get("includedIds") or {}),
                    **copy.deepcopy(v["includedIds"]),
                }
            if isinstance(v.get("sectionOrder"), list):
                resume["sectionOrder"] = list(v["sectionOrder"])
            if v.get("jdAnalysis"):
                resume["targetJob"] = {"analysis": v["jdAnalysis"]}
            resumes[str(vid)] = away
        p["variants"] = {}

    # A resume may name a shared point that is not there right now (an edit is being
    # followed up); opening the resume simply skips it.
    for rid, away in resumes.items():
        points = away.get("points") if isinstance(away.get("points"), dict) else {}
        own = [
            with_point_defaults({**c, "resumeId": rid})
            for c in away.get("own") or []
            if isinstance(c, dict) and is_point(c)
        ]
        resumes[rid] = {
            **away,
            "points": {str(k): int(v) for k, v in points.items() if isinstance(v, (int, float))},
            "own": own,
        }

    p["resumes"] = resumes
    p["mainResumeId"] = main
    p["activeResumeId"] = active
    return p


def capture(payload: dict, active: str) -> dict:
    """The open resume's choices, in the stored form."""
    claims = payload.get("claims") or []
    return {
        "resume": copy.deepcopy(payload.get("resume") or {}),
        **{k: payload[k] for k in TEMPLATE_KEYS if payload.get(k) is not None},
        "points": {
            c["id"]: int(c.get("order", 0))
            for c in claims
            if is_point(c) and not _owned(c, active) and is_on_resume(c)
        },
        "own": [copy.deepcopy(c) for c in claims if _owned(c, active)],
    }


def switch(payload: dict, target: str) -> dict:
    """Open another resume: the open one is put away, the target takes its place."""
    p = ensure_resumes(payload)
    active = p["activeResumeId"]
    if target == active:
        return p
    if target not in p["resumes"]:
        raise ResumeError("That resume does not exist.")
    tgt = p["resumes"][target]
    away = capture(p, active)

    shared = [c for c in p.get("claims") or [] if not _owned(c, active)]
    by_level: dict[tuple, list[dict]] = {}
    others: list[dict] = []
    for c in shared:
        if not is_point(c):
            others.append(c)
            continue
        if c["id"] in tgt["points"]:
            c = {**{k: v for k, v in c.items() if k != "onResume"}, "order": tgt["points"][c["id"]]}
        else:
            c = {**c, "onResume": False, "order": 100000 + int(c.get("order", 0))}
        by_level.setdefault(_level(c), []).append(c)
    for c in tgt["own"]:
        c = {**c, "resumeId": target}
        by_level.setdefault(_level(c), []).append(c)
    points: list[dict] = []
    for group in by_level.values():
        group.sort(key=lambda c: (not is_on_resume(c), c.get("order", 0)))
        points.extend({**c, "order": n} for n, c in enumerate(group))

    out = {k: v for k, v in p.items() if k not in TEMPLATE_KEYS}
    out.update({k: tgt[k] for k in TEMPLATE_KEYS if tgt.get(k) is not None})
    out["resume"] = copy.deepcopy(tgt["resume"])
    out["claims"] = others + points
    out["resumes"] = {**{k: v for k, v in p["resumes"].items() if k != target}, active: away}
    out["activeResumeId"] = target
    return rebuild_bullets(out)


def create(payload: dict, name, *, open_it: bool = True) -> tuple[dict, str]:
    """A new resume starting as a copy of the open one's choices."""
    p = ensure_resumes(payload)
    if len(p["resumes"]) + 1 >= MAX_RESUMES:
        raise ResumeError(f"You can keep up to {MAX_RESUMES} resumes. Delete one first.")
    rid = f"r_{uuid.uuid4().hex[:8]}"
    away = capture(p, p["activeResumeId"])
    away["own"] = [{**c, "resumeId": rid} for c in away["own"]]
    away["resume"]["name"] = _clean_name(name)
    away["resume"].pop("targetJob", None)
    p["resumes"] = {**p["resumes"], rid: away}
    return (switch(p, rid) if open_it else p), rid


def rename(payload: dict, rid: str, name) -> dict:
    p = ensure_resumes(payload)
    name = _clean_name(name)
    if rid == p["activeResumeId"]:
        return {**p, "resume": {**(p.get("resume") or {}), "name": name}}
    if rid not in p["resumes"]:
        raise ResumeError("That resume does not exist.")
    away = p["resumes"][rid]
    return {**p, "resumes": {**p["resumes"], rid: {**away, "resume": {**away["resume"], "name": name}}}}


def set_main(payload: dict, rid: str) -> dict:
    p = ensure_resumes(payload)
    if rid != p["activeResumeId"] and rid not in p["resumes"]:
        raise ResumeError("That resume does not exist.")
    return {**p, "mainResumeId": rid}


def delete(payload: dict, rid: str) -> dict:
    p = ensure_resumes(payload)
    if rid == p["mainResumeId"]:
        raise ResumeError("Your main resume can't be deleted. Make another one main first.")
    if rid == p["activeResumeId"]:
        p = switch(p, p["mainResumeId"])
    if rid not in p["resumes"]:
        raise ResumeError("That resume does not exist.")
    return {**p, "resumes": {k: v for k, v in p["resumes"].items() if k != rid}}


def listing(payload: dict) -> list[dict]:
    """Every resume, Main first: id, name, which is main and which is open."""
    p = ensure_resumes(payload)
    rows = [(p["activeResumeId"], p.get("resume") or {})] + [
        (rid, away["resume"]) for rid, away in p["resumes"].items()
    ]
    out = [
        {
            "id": rid,
            "name": resume.get("name") or DEFAULT_NAME,
            "isMain": rid == p["mainResumeId"],
            "isOpen": rid == p["activeResumeId"],
            "forJob": bool(resume.get("targetJob")),
        }
        for rid, resume in rows
    ]
    return sorted(out, key=lambda r: not r["isMain"])


def follow_edit(previous: dict, new: dict) -> dict:
    """Apply the rules after an edit to the open resume (see the module notes).
    `previous` and `new` are the record before and after the edit."""
    prev = ensure_resumes(previous)
    new = ensure_resumes(new)
    if prev["activeResumeId"] != new["activeResumeId"]:
        return new
    active = new["activeResumeId"]
    on_main = active == new["mainResumeId"]

    prev_pts = {c["id"]: c for c in prev.get("claims") or [] if is_point(c)}
    new_pts = {c["id"]: c for c in new.get("claims") or [] if is_point(c)}
    removed: dict[tuple, list[dict]] = {}
    added: dict[tuple, list[dict]] = {}
    for pid, c in prev_pts.items():
        if pid not in new_pts:
            removed.setdefault(_level(c), []).append(c)
    for pid, c in new_pts.items():
        if pid not in prev_pts:
            added.setdefault(_level(c), []).append(c)
    if not removed and not added and (on_main or _same_inventory(prev, new)):
        return new

    pairs: list[tuple[dict, dict]] = []
    lone_removed: list[dict] = []
    for level, olds in removed.items():
        olds.sort(key=lambda c: c.get("order", 0))
        news = sorted(added.get(level, []), key=lambda c: c.get("order", 0))
        pairs.extend(zip(olds, news))
        lone_removed.extend(olds[len(news):])

    if on_main:
        # Shared wording changed: other resumes follow it.
        renamed = {old["id"]: nw["id"] for old, nw in pairs}
        gone = {c["id"] for c in lone_removed}
        resumes = {}
        for rid, away in new["resumes"].items():
            points = {}
            for pid, order in away["points"].items():
                if pid in gone:
                    continue
                points[renamed.get(pid, pid)] = order
            resumes[rid] = {**away, "points": points}
        return {**new, "resumes": resumes}

    # On another resume: its rewordings are its own; shared points and entries stay.
    own_ids = {nw["id"] for _, nw in pairs}
    keep = [old for old, _ in pairs] + lone_removed
    restore = [
        {**c, "onResume": False, "order": 100000 + int(c.get("order", 0))}
        for c in keep
        if not _owned(c, active)
    ]
    claims = []
    for c in new.get("claims") or []:
        if is_point(c) and c["id"] in own_ids:
            c = {**c, "resumeId": active}
        claims.append(c)
    out = {**new, "claims": claims + restore, "inventory": _keep_entries(prev, new)}
    return rebuild_bullets(out)


def _same_inventory(prev: dict, new: dict) -> bool:
    return _entry_ids(prev) <= _entry_ids(new)


def _entry_ids(p: dict) -> set:
    out = set()
    for section, bag in ((p.get("inventory") or {}).get("sections") or {}).items():
        out.add((section, None))
        for item in (bag or {}).get("items") or []:
            if isinstance(item, dict):
                out.add((section, item.get("id")))
    return out


def _keep_entries(prev: dict, new: dict) -> dict:
    """Entries or sections deleted while a resume other than Main is open stay in
    the profile (only taken off that resume)."""
    inv = dict(new.get("inventory") or {})
    sections = dict(inv.get("sections") or {})
    for section, bag in ((prev.get("inventory") or {}).get("sections") or {}).items():
        if section not in sections:
            sections[section] = bag
            continue
        have = {i.get("id") for i in sections[section].get("items") or [] if isinstance(i, dict)}
        lost = [i for i in bag.get("items") or [] if isinstance(i, dict) and i.get("id") not in have]
        if lost:
            sections[section] = {**sections[section], "items": list(sections[section].get("items") or []) + lost}
    inv["sections"] = sections
    return inv
