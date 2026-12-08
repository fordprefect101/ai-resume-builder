"""The MCP server: the person's own AI (Claude Code, Cursor...) reads, edits and checks
their resumes. Mounted at /mcp inside the API (main.py), so every tool goes through the
same code and the same save door as the website: same versions, same Undo, same rules.

The server never calls an AI. The person's AI does the writing; this checks it.

Who is calling comes only from the key in the Authorization header (mcp_keys.py), set
by KeyGate for the request. Tools never take a user, session or resume record id from
the caller beyond choosing among that person's own resumes.

Logs (ai_traces, request_type "mcp") hold the tool name, time taken, ok or not and the
resume id: never resume text.
"""

from __future__ import annotations

import contextvars
import json
import time
from collections import deque
from typing import Any, Callable

import anyio
import psycopg
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations

import mcp_keys
import page_edits
import resumes
from auth import _db
from claims import is_on_resume, is_point, points_for_item, section_has_points
from payload_normalize import normalize_payload
from templates import DATA as TEMPLATE_DATA, GALLERY_LOOK_IDS, TEMPLATE_IDS
from traces import log_trace
from undo import pop_undo, push_redo
from writing import rules
from writing.writer import allowed_terms

current_user: contextvars.ContextVar[dict | None] = contextvars.ContextVar("mcp_user", default=None)

# Set by main.py: the one save door (main._save_payload).
_save: Callable[..., tuple] | None = None

RATE_PER_MINUTE = 120
FEEDBACK_MAX = 2000
SITE = "https://resume.ranaparth.in"

INSTRUCTIONS = f"""Resume Builder keeps one career profile per person (every job, project,
education entry, skill and point they have) and several resumes made from it. One
resume is their Main resume; others are usually made for a job.

- Start with list_resumes and get_resume. Every entry and point has an id; use ids in edits.
- Entry details (company, dates, degree) are shared: fixing one fixes it on every resume.
- Rewording a point on Main changes it everywhere it is shown; rewording it on another
  resume keeps the new wording on that resume only.
- Never invent numbers, tools, employers or claims of leading or owning something. Only
  use what the person has told you or what is already in their profile.
- After editing, run check_resume and fix what it reports before saying you are done.
- Every change can be undone with undo, and the person sees each change on {SITE}.
"""

EDIT_HELP = """A list of edits, applied together as one Undo step. Each edit is an object with "type":
- {"type":"set_points","section":"experience","itemId":"...","texts":["point 1","point 2"]} replaces the shown points of an entry (projectId for a project inside a job). Points left out are dropped from this resume.
- {"type":"remove_point","pointId":"..."} / {"type":"restore_point","pointId":"..."} takes a point off this resume or puts a kept one back.
- {"type":"delete_point","pointId":"..."} deletes a point for good (on Main; elsewhere it only takes it off).
- {"type":"set_field","section":"...","itemId":"...","field":"title","value":"..."} changes one detail (title, company, location, startDate, endDate, institution, degree, name, issuer, date, description...).
- {"type":"set_list","section":"...","itemId":"...","field":"technologies","values":["..."]}
- {"type":"add_item","section":"experience","fields":{"title":"...","company":"..."}} adds an entry (then set_points with the new id from the result).
- {"type":"remove_item"|"restore_item"|"delete_item"|"duplicate_item","section":"...","itemId":"..."}
- {"type":"reorder_items","section":"...","itemIds":[...]} / {"type":"reorder_sections","order":[...]} / {"type":"set_block_order","order":["summary","skills",...]}
- {"type":"set_summary","text":"..."}
- {"type":"set_skills","skills":["..."]} / {"type":"set_skill_groups","groups":[{"name":"Languages","skills":["..."]}]}
- {"type":"set_block_hidden","block":"skills","hidden":true} / {"type":"set_block_title","block":"projects","title":"..."} / {"type":"set_section_title","section":"...","title":"..."}
- {"type":"add_section","title":"..."} / {"type":"delete_section","section":"..."}
- {"type":"set_project_field","section":"experience","itemId":"...","projectId":"...","field":"name"|"technologies","value":...}
- {"type":"set_basics","fields":{"fullName":"...","location":"..."},"links":[...]}
- {"type":"set_design","design":{"fontSize":10.5,"margin":40,"paper":"a4"}}
Formatting in text: **bold**, *italic*."""

# The website's actions and the tool that does each (evals check this stays complete).
WEBSITE_ACTIONS = {
    **{kind: "edit_resume" for kind in page_edits.EDIT_KINDS},
    "open_resume": "manage_resume",
    "new_resume": "create_resume",
    "rename_resume": "manage_resume",
    "set_main_resume": "manage_resume",
    "set_template": "set_look",
    "set_look": "set_look",
    "undo": "undo",
    "redo": "undo",
}
# Website actions deliberately left out of the MCP for now.
NOT_IN_MCP = {"delete_resume": "no delete tool in the first version"}

server = MCPServer("Resume Builder", instructions=INSTRUCTIONS, website_url=SITE)


# ---------------------------------------------------------------------------
# Plumbing


class _Busy(Exception):
    pass


def _user() -> dict:
    user = current_user.get()
    if not user:
        raise ToolError("Not signed in. Add your key from the website's Tailor tab.")
    return user


def _row(cur, user_id: str, lock: bool) -> tuple:
    cur.execute(
        "SELECT session_id, payload, version FROM resume_snapshots WHERE user_id = %s"
        + (" FOR UPDATE" if lock else ""),
        (user_id,),
    )
    row = cur.fetchone()
    if not row:
        raise ToolError(f"You have no resume yet. Make your first one on {SITE} (upload your PDF), then try again.")
    return row


def _record(user: dict, session_id: str | None, tool: str, started: float, ok: bool, resume_id: str | None, error: str | None) -> None:
    try:
        with psycopg.connect(_db()) as conn:
            with conn.cursor() as cur:
                log_trace(cur, session_id or f"user:{user['id']}", "mcp", None, {
                    "tool": tool, "ms": int((time.monotonic() - started) * 1000), "ok": ok,
                    "resumeId": resume_id, "keyId": user.get("keyId"), "error": error,
                })
            conn.commit()
    except Exception:  # a log must never break a tool call
        pass


def _run(tool: str, fn: Callable[[Any, dict, tuple], Any], *, write: bool, resume_id: str | None = None) -> Any:
    """Run fn(cur, user, row) in one transaction for the calling person, and log it."""
    user = _user()
    started = time.monotonic()
    session_id = None
    try:
        with psycopg.connect(_db()) as conn:
            with conn.cursor() as cur:
                row = _row(cur, user["id"], lock=write)
                session_id = row[0]
                out = fn(cur, user, row)
            conn.commit()
        _record(user, session_id, tool, started, True, resume_id, None)
        return out
    except ToolError as err:
        _record(user, session_id, tool, started, False, resume_id, str(err)[:120])
        raise
    except (page_edits.EditError, resumes.ResumeError, KeyError, ValueError) as err:
        _record(user, session_id, tool, started, False, resume_id, type(err).__name__)
        raise ToolError(str(err).strip("'\"")) from err
    except Exception as err:
        detail = getattr(err, "detail", None)
        _record(user, session_id, tool, started, False, resume_id, type(err).__name__)
        if detail:
            raise ToolError(str(detail)) from err
        raise


def _view(payload: dict, resume_id: str | None) -> dict:
    """That resume as if open, without opening it (nothing is saved)."""
    payload = normalize_payload(payload)
    if not resume_id or resume_id == payload["activeResumeId"]:
        return payload
    if resume_id not in payload["resumes"]:
        raise ToolError(f"No resume with id {resume_id}. Use list_resumes.")
    return normalize_payload(resumes.switch(payload, resume_id))


def _open(cur, row: tuple, resume_id: str | None) -> tuple[dict, int]:
    """Open the resume to change it (as the website does), saving the switch if needed."""
    assert _save is not None
    payload = normalize_payload(row[1])
    version = row[2]
    if resume_id and resume_id != payload["activeResumeId"]:
        if resume_id not in payload["resumes"]:
            raise ToolError(f"No resume with id {resume_id}. Use list_resumes.")
        saved = _save(cur, row[0], payload, resumes.switch(payload, resume_id),
                      operations=[{"type": "RESUMES", "action": "open", "resumeId": resume_id, "via": "mcp"}],
                      summary="Opened another resume", undoable=False)
        payload, version = saved[1], saved[2]
    return payload, version


def _fields(item: dict) -> dict:
    skip = {"id", "bullets", "story", "writing", "projects", "status"}
    return {k: v for k, v in item.items() if k not in skip and v not in (None, "", [], {})
            and isinstance(v, (str, int, float, list))}


def _points(payload: dict, section: str, item_id: str, project_id: str | None = None) -> list[dict]:
    return [
        {"id": p["id"], "text": p.get("content", ""), "shown": is_on_resume(p)}
        for p in points_for_item(payload, section, item_id, project_id)
    ]


def _describe(payload: dict) -> dict:
    resume = payload.get("resume") or {}
    inventory = payload.get("inventory") or {}
    basics = inventory.get("basics") or {}
    included = resume.get("includedIds") or {}
    hidden = set(resume.get("hiddenBlocks") or [])
    sections = []
    for key in resume.get("sectionOrder") or []:
        bag = (inventory.get("sections") or {}).get(key) or {}
        entries = []
        for item in bag.get("items") or []:
            if not isinstance(item, dict) or not item.get("id"):
                continue
            entry = {"id": item["id"], "shown": item["id"] in (included.get(key) or []), **_fields(item)}
            if section_has_points(key):
                entry["points"] = _points(payload, key, item["id"])
                projects = [
                    {"id": pr["id"], "name": pr.get("name", ""), "points": _points(payload, key, item["id"], pr["id"])}
                    for pr in item.get("projects") or [] if isinstance(pr, dict) and pr.get("id")
                ]
                if projects:
                    entry["projects"] = projects
            entries.append(entry)
        sections.append({"key": key, "title": (resume.get("blockTitles") or {}).get(key) or bag.get("title") or key,
                         "shown": key not in hidden, "entries": entries})
    listing = {r["id"]: r for r in resumes.listing(payload)}
    rid = payload["activeResumeId"]
    return {
        "resumeId": rid,
        "name": listing[rid]["name"],
        "isMain": listing[rid]["isMain"],
        "forJob": listing[rid]["forJob"],
        "format": payload.get("templateId"),
        "formatChosenAutomatically": payload.get("templateChoice") == "auto",
        "look": (resume.get("design") or {}).get("look"),
        "basics": {k: basics.get(k) for k in ("fullName", "email", "phone", "location") if basics.get(k)}
        | ({"links": [l.get("url") if isinstance(l, dict) else l for l in basics.get("links") or []]} if basics.get("links") else {}),
        "headline": resume.get("title") if resume.get("title") not in (None, "", "General Resume") else None,
        "summary": resume.get("summary") or "",
        "skills": {"shown": "skills" not in hidden, "list": inventory.get("skills") or [],
                   "groups": payload.get("skillGroups") or inventory.get("skillGroups") or []},
        "sections": sections,
    }


def _problems(payload: dict) -> list[dict]:
    """What to fix on the open resume: rule checks only, no AI."""
    out: list[dict] = []
    inventory = payload.get("inventory") or {}
    basics = inventory.get("basics") or {}
    resume = payload.get("resume") or {}
    included = resume.get("includedIds") or {}
    facts = [f for f in payload.get("facts") or [] if isinstance(f, dict)]
    for field, label in (("email", "an email"), ("phone", "a phone number")):
        if not basics.get(field):
            out.append({"where": "contact", "code": f"no_{field}", "message": f"The resume has no {label}."})
    if not (resume.get("summary") or "").strip() and "summary" not in (resume.get("hiddenBlocks") or []):
        out.append({"where": "summary", "code": "no_summary", "message": "The summary is empty: write 2-3 lines or hide it."})
    if not inventory.get("skills"):
        out.append({"where": "skills", "code": "no_skills", "message": "No skills listed."})
    for key in resume.get("sectionOrder") or []:
        if not section_has_points(key):
            continue
        for item in ((inventory.get("sections") or {}).get(key) or {}).get("items") or []:
            if not isinstance(item, dict) or item.get("id") not in (included.get(key) or []):
                continue
            where = f"{key}/{item['id']}"
            shown = [p for p in points_for_item(payload, key, item["id"]) if is_on_resume(p)]
            if not shown and not item.get("projects"):
                out.append({"where": where, "code": "no_points", "message": "This entry has no points."})
            if len(shown) > 6:
                out.append({"where": where, "code": "too_many_points", "message": f"{len(shown)} points; 3-5 read best."})
            for p in shown:
                cited = bool(p.get("supportedBy"))
                for issue in rules.check_point(p, facts, allowed_terms(item)):
                    code = issue.get("code")
                    if code in rules.STYLE_CODES or (cited and code in rules.INVENTION_CODES):
                        out.append({"where": where, "pointId": p["id"], "code": code, "message": issue.get("message")})
                if p.get("status") == "needs_review":
                    for issue in p.get("issues") or []:
                        out.append({"where": where, "pointId": p["id"], "code": issue.get("code", "needs_review"),
                                    "message": issue.get("message", "Check this point.")})
    return out


def _sync(fn: Callable[[], Any]) -> Any:
    return anyio.to_thread.run_sync(fn)


READ = ToolAnnotations(read_only_hint=True, open_world_hint=False)
WRITE = ToolAnnotations(read_only_hint=False, destructive_hint=False, open_world_hint=False)


# ---------------------------------------------------------------------------
# Tools


@server.tool(annotations=READ)
async def list_resumes() -> dict:
    """The person's resumes: id, name, which is Main, which is open on the website, and
    which were made for a job. All share one career profile."""
    def go():
        return _run("list_resumes", lambda cur, user, row: {
            "resumes": resumes.listing(normalize_payload(row[1])), "version": row[2]}, write=False)
    return await _sync(go)


@server.tool(annotations=READ)
async def get_resume(resume_id: str | None = None) -> dict:
    """One resume in full, as structured data: contact details, summary, skills, and every
    entry in the profile with its id, its details, whether it is shown on this resume, and
    its points (id, text, shown). Entries and points with shown=false are kept in the
    profile and can be put back. Leave resume_id empty for the resume that is open."""
    def go():
        return _run("get_resume", lambda cur, user, row: {**_describe(_view(row[1], resume_id)), "version": row[2]},
                    write=False, resume_id=resume_id)
    return await _sync(go)


@server.tool(annotations=READ)
async def check_resume(resume_id: str | None = None) -> dict:
    """Problems to fix on a resume, from fixed rules (no AI): missing contact details or
    summary, entries without points, points that are too long or too short, start weakly
    or say "I", and AI-written points that claim a number, tool or leadership their facts
    don't support. Run it after editing and fix what it lists before saying you are done.
    The website also shows a strength score and the page count."""
    def go():
        def fn(cur, user, row):
            view = _view(row[1], resume_id)
            problems = _problems(view)
            return {"resumeId": view["activeResumeId"], "problems": problems, "count": len(problems)}
        return _run("check_resume", fn, write=False, resume_id=resume_id)
    return await _sync(go)


@server.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=True, open_world_hint=False), description=(
    "Change a resume. Edits apply to resume_id (empty = the open one; another id opens it "
    "on the website too). All edits in one call are one Undo step.\n\n" + EDIT_HELP))
async def edit_resume(edits: list[dict], resume_id: str | None = None) -> dict:
    def go():
        def fn(cur, user, row):
            if not isinstance(edits, list) or not edits or len(edits) > 50:
                raise ToolError("edits must be a list of 1 to 50 edits.")
            previous, _ = _open(cur, row, resume_id)
            new_payload, created = page_edits.apply_edits(previous, edits)
            saved = _save(cur, row[0], previous, new_payload,
                          operations=[{"type": "PAGE_EDITS", "count": len(edits), "via": "mcp"}],
                          summary=page_edits.describe(edits))
            return {"ok": True, "resumeId": saved[1]["activeResumeId"], "version": saved[2],
                    "created": created, "changed": page_edits.describe(edits),
                    "next": "Run check_resume, and get_resume to see the result."}
        return _run("edit_resume", fn, write=True, resume_id=resume_id)
    return await _sync(go)


@server.tool(annotations=WRITE)
async def create_resume(name: str, copy_of: str | None = None) -> dict:
    """Make a new resume (for a job, a field, a country...) as a copy of another resume's
    choices (copy_of; empty = the open one), and open it. It shares the profile: then
    choose what it shows and reword points for it with edit_resume. Main never changes."""
    def go():
        def fn(cur, user, row):
            previous, _ = _open(cur, row, copy_of)
            new_payload, rid = resumes.create(previous, name)
            saved = _save(cur, row[0], previous, new_payload,
                          operations=[{"type": "RESUMES", "action": "new", "resumeId": rid, "via": "mcp"}],
                          summary="New resume")
            return {"ok": True, "resumeId": rid, "version": saved[2]}
        return _run("create_resume", fn, write=True, resume_id=copy_of)
    return await _sync(go)


@server.tool(annotations=WRITE)
async def manage_resume(action: str, resume_id: str, name: str | None = None) -> dict:
    """action "open" (show it on the website), "rename" (needs name) or "set_main" (make it
    the person's Main resume). Resumes are not deleted from here; that is on the website."""
    def go():
        def fn(cur, user, row):
            previous = normalize_payload(row[1])
            if action == "open":
                payload, version = _open(cur, row, resume_id)
                return {"ok": True, "resumeId": payload["activeResumeId"], "version": version}
            if action == "rename":
                new_payload, summary = resumes.rename(previous, resume_id, name), "Resume renamed"
            elif action == "set_main":
                new_payload, summary = resumes.set_main(previous, resume_id), "Main resume changed"
            else:
                raise ToolError('action must be "open", "rename" or "set_main".')
            saved = _save(cur, row[0], previous, new_payload,
                          operations=[{"type": "RESUMES", "action": action, "resumeId": resume_id, "via": "mcp"}],
                          summary=summary)
            return {"ok": True, "resumeId": resume_id, "version": saved[2]}
        return _run("manage_resume", fn, write=True, resume_id=resume_id)
    return await _sync(go)


_LOOKS = ", ".join(f"{l['id']} ({'ATS-safe' if l.get('atsSafe') else 'not ATS-safe'})"
                   for l in TEMPLATE_DATA["looks"] if l["id"] in GALLERY_LOOK_IDS)


@server.tool(annotations=WRITE, description=(
    "Change how a resume looks; never its content. format = the rules a market expects "
    '("auto" lets the app choose from the resume; or one of: ' + ", ".join(TEMPLATE_IDS) + "). "
    "look = the visual style, one of: " + _LOOKS + ". Prefer ATS-safe looks for online "
    "applications. Picking a look resets other design settings except paper size."))
async def set_look(look: str | None = None, format: str | None = None, resume_id: str | None = None) -> dict:
    def go():
        def fn(cur, user, row):
            if not look and not format:
                raise ToolError("Give a look, a format, or both.")
            if look and look not in GALLERY_LOOK_IDS:
                raise ToolError(f"Unknown look {look!r}.")
            if format and format != "auto" and format not in TEMPLATE_IDS:
                raise ToolError(f"Unknown format {format!r}.")
            previous, _ = _open(cur, row, resume_id)
            new_payload = previous
            if format:
                new_payload = ({**new_payload, "templateChoice": "auto"} if format == "auto"
                               else {**new_payload, "templateId": format, "templateChoice": "manual"})
            if look:
                paper = (new_payload.get("resume") or {}).get("design", {}).get("paper")
                design = {"look": look, **({"paper": paper} if paper else {})}
                new_payload, _ = page_edits.apply_edits(new_payload, [{"type": "set_design", "design": design, "replace": True}])
            saved = _save(cur, row[0], previous, new_payload,
                          operations=[{"type": "TOOL", "tool": "set_look", "look": look, "format": format, "via": "mcp"}],
                          summary="Look changed")
            return {"ok": True, "resumeId": saved[1]["activeResumeId"], "format": saved[1].get("templateId"),
                    "look": (saved[1]["resume"].get("design") or {}).get("look"), "version": saved[2]}
        return _run("set_look", fn, write=True, resume_id=resume_id)
    return await _sync(go)


@server.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=False, open_world_hint=False))
async def undo(redo: bool = False) -> dict:
    """Undo the last change (website or AI, same history), or redo what was just undone."""
    from undo import pop_redo

    def go():
        def fn(cur, user, row):
            current = normalize_payload(row[1])
            if redo:
                following = pop_redo(cur, row[0])
                if following is None:
                    raise ToolError("Nothing to redo.")
                saved = _save(cur, row[0], current, following, operations=[{"type": "REDO", "via": "mcp"}],
                              summary="Redid last change", keep_redo=True, follow=False)
            else:
                previous = pop_undo(cur, row[0])
                if previous is None:
                    raise ToolError("Nothing to undo.")
                push_redo(cur, row[0], current)
                saved = _save(cur, row[0], None, previous, operations=[{"type": "UNDO", "via": "mcp"}],
                              summary="Undid last change", undoable=False)
            return {"ok": True, "resumeId": saved[1]["activeResumeId"], "version": saved[2]}
        return _run("redo" if redo else "undo", fn, write=True)
    return await _sync(go)


@server.tool(annotations=ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=False, open_world_hint=True))
async def send_feedback(message: str) -> dict:
    """Send the Resume Builder team a note: something that went wrong or is missing. Say
    what you tried; don't include the person's contact details."""
    def go():
        def fn(cur, user, row):
            text = " ".join(str(message or "").split())[:FEEDBACK_MAX]
            if not text:
                raise ToolError("The message is empty.")
            log_trace(cur, row[0], "mcp_feedback", text, {"keyId": user.get("keyId")})
            return {"ok": True}
        return _run("send_feedback", fn, write=False)
    return await _sync(go)


# ---------------------------------------------------------------------------
# HTTP: the key check in front of the MCP app


def _deny(status: int, message: str) -> list:
    body = json.dumps({"error": message}).encode()
    headers = [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]
    if status == 401:
        headers.append((b"www-authenticate", b'Bearer realm="resume-builder"'))
    return [{"type": "http.response.start", "status": status, "headers": headers},
            {"type": "http.response.body", "body": body}]


class KeyGate:
    """Lets a request through only with a valid personal key, and tells the tools who it is."""

    def __init__(self, app, lookup: Callable[[str], dict | None] = mcp_keys.user_for_key):
        self.app = app
        self.lookup = lookup
        self.calls: dict[str, deque] = {}

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = dict(scope.get("headers") or [])
        auth = headers.get(b"authorization", b"").decode("latin-1")
        raw = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
        user = await anyio.to_thread.run_sync(self.lookup, raw) if raw else None
        if not user:
            for message in _deny(401, f"Add a valid key: make one on {SITE} (Tailor tab)."):
                await send(message)
            return
        now = time.monotonic()
        window = self.calls.setdefault(user["keyId"], deque())
        while window and now - window[0] > 60:
            window.popleft()
        if len(window) >= RATE_PER_MINUTE:
            for message in _deny(429, "Too many calls; wait a minute."):
                await send(message)
            return
        window.append(now)
        token = current_user.set(user)
        try:
            await self.app(scope, receive, send)
        finally:
            current_user.reset(token)


def http_app():
    """The ASGI app to mount (stateless: every request stands alone, so the key is
    checked on every request)."""
    return KeyGate(server.streamable_http_app(stateless_http=True, json_response=True, streamable_http_path="/"))


class McpPathFix:
    """/mcp and /mcp/ are the same address (clients differ; a redirect would lose a POST
    behind the proxy)."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope.get("path") == "/mcp":
            scope = {**scope, "path": "/mcp/", "raw_path": b"/mcp/"}
        await self.app(scope, receive, send)
