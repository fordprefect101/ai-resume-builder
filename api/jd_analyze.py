"""Job description analysis and evidence-grounded variant generation."""

from __future__ import annotations

import json
import os
import uuid

from dotenv import load_dotenv

from claim_verify import verify_claim
from claims import add_claim
from echo_check import describe, echo_problems, supported_keywords
from facts import search_facts
from retrieval import retrieve_evidence

load_dotenv()

from byok import client, text_api_key as api_key
MODEL = os.getenv("OPENAI_CHAT_MODEL", os.getenv("OPENAI_ENRICH_MODEL", "gpt-4.1-mini"))


def read_posting(jd_text: str) -> dict:
    """Requirements, plus the posting's hard keywords and its own voice phrases (echo traps)."""
    if not api_key():
        raise RuntimeError("OPENAI_API_KEY is not set")

    response = client.chat.completions.create(
        model=MODEL,
        messages=[
            {
                "role": "system",
                "content": (
                    "Read the job posting. Return JSON: "
                    '{"requirements": [{"text": string, "category": string}], '
                    '"keywords": [string], "voicePhrases": [string]}. '
                    "keywords: hard keywords a recruiter would search for: tools, languages, "
                    "methods, certifications, the job title, named skills (e.g. Kubernetes, SQL, "
                    "RAG, stakeholder management). Short, exactly as written in the posting. "
                    "voicePhrases: the posting's own informal, idiomatic or company-specific "
                    "wording a candidate would not normally use about their own work (e.g. "
                    "'messy problems', 'ship quickly', 'create leverage'). Exactly as written."
                ),
            },
            {"role": "user", "content": jd_text[:12000]},
        ],
        response_format={"type": "json_object"},
    )
    data = json.loads(response.choices[0].message.content or "{}")
    reqs = data.get("requirements") or []

    def strings(key: str) -> list[str]:
        values = data.get(key) or []
        return [str(v).strip() for v in values if isinstance(v, str) and v.strip()][:40]

    return {
        "requirements": [r for r in reqs if isinstance(r, dict) and r.get("text")],
        "keywords": strings("keywords"),
        "voicePhrases": strings("voicePhrases"),
    }


def extract_requirements(jd_text: str) -> list[dict]:
    return read_posting(jd_text)["requirements"]


def assess_requirement(payload: dict, requirement: str) -> dict:
    evidence = retrieve_evidence(payload, requirement, limit=8)
    fact_hits = search_facts(payload, requirement, limit=8)
    fact_ids = [f.get("id") for f in fact_hits if f.get("id")]

    items = [e for e in evidence.get("evidence") or [] if e.get("kind") == "inventory_item"]
    req_lower = requirement.lower()

    # Direct: requirement term appears in evidence label/content
    direct = []
    partial = []
    for item in items:
        label = str(item.get("label") or "").lower()
        if any(token in label for token in req_lower.split() if len(token) > 3):
            direct.append(item)
        else:
            partial.append(item)

    if direct:
        level = "direct"
    elif partial or fact_ids:
        level = "partial"
    else:
        level = "none"

    return {
        "requirement": requirement,
        "level": level,
        "directEvidence": direct[:5],
        "partialEvidence": partial[:5],
        "factIds": fact_ids[:8],
    }


def analyze_job_description(payload: dict, jd_text: str) -> dict:
    posting = read_posting(jd_text)
    requirements = posting["requirements"]
    assessments = [assess_requirement(payload, r.get("text", "")) for r in requirements]
    facts_text = " ".join(str(f.get("content") or "") for f in payload.get("facts") or [])
    keywords = posting["keywords"]
    backed = supported_keywords(keywords, facts_text)
    return {
        "requirements": requirements,
        "assessments": assessments,
        "keywords": keywords,
        # Keywords the person's facts back up; the rest are gaps, never stuffed in.
        "supportedKeywords": backed,
        "keywordGaps": [k for k in keywords if k not in backed],
        "voicePhrases": posting["voicePhrases"],
    }


def generate_grounded_bullet(
    payload: dict,
    fact_ids: list[str],
    jd_context: str = "",
    analysis: dict | None = None,
    posting: str = "",
) -> dict:
    facts = [f for f in (payload.get("facts") or []) if f.get("id") in fact_ids]
    if not facts:
        facts = search_facts(payload, jd_context, limit=6)

    fact_contents = [str(f.get("content") or "") for f in facts if f.get("content")]
    if not fact_contents:
        return {"bullet": "", "status": "unsupported", "supportedBy": []}

    if not api_key():
        bullet = fact_contents[0]
        supported = [f.get("id") for f in facts if f.get("id")][:4]
        return {"bullet": bullet, "status": "supported", "supportedBy": supported}

    analysis = analysis or {}
    facts_text = " ".join(fact_contents)
    keywords = list(analysis.get("keywords") or [])
    voice = list(analysis.get("voicePhrases") or [])
    allowed = supported_keywords(keywords, facts_text)
    messages = [
        {
            "role": "system",
            "content": (
                "Write ONE resume bullet from ONLY the provided facts. "
                'Return JSON: {"bullet": string}. Do not invent metrics or tools. '
                "Answer the job in the person's own words: you may use the job's keywords "
                "listed in allowedKeywords, exactly as written, because the facts back them up. "
                "Never use any other job keyword, never copy phrases from the job context, and "
                "never use the phrases in avoidPhrases."
            ),
        },
        {
            "role": "user",
            "content": json.dumps(
                {
                    "facts": fact_contents,
                    "context": jd_context[:2000],
                    "allowedKeywords": allowed,
                    "avoidPhrases": voice,
                }
            ),
        },
    ]
    posting_text = posting or jd_context
    bullet = ""
    problems: dict = {"ok": True}
    # One rewrite at most: if the line still echoes the posting, it is flagged, not hidden.
    for _attempt in range(2):
        response = client.chat.completions.create(
            model=MODEL, messages=messages, response_format={"type": "json_object"}
        )
        data = json.loads(response.choices[0].message.content or "{}")
        bullet = str(data.get("bullet") or "").strip()
        problems = echo_problems(bullet, posting_text, facts_text, keywords, voice)
        if problems["ok"] or not bullet:
            break
        messages += [
            {"role": "assistant", "content": json.dumps({"bullet": bullet})},
            {"role": "user", "content": describe(problems)},
        ]
    supported = [f.get("id") for f in facts if f.get("id")][:6]
    verification = verify_claim(payload, bullet, supported)
    status = verification.get("status")
    if not problems["ok"] and status == "supported":
        status = "partial"
    return {
        "bullet": bullet,
        "status": status,
        "supportedBy": supported,
        "verification": {**verification, "echo": problems},
    }


def create_job_variant(
    payload: dict, jd_text: str, name: str | None = None, analysis: dict | None = None
) -> dict:
    # Reuse an analysis already made for this posting: reading it again is a second paid call.
    analysis = analysis or analyze_job_description(payload, jd_text)
    variant_id = f"variant_{uuid.uuid4().hex[:8]}"
    variant_name = name or "Job-specific resume"

    # Select items with direct/partial evidence
    included: dict[str, list[str]] = {
        "experience": [],
        "projects": [],
        "education": [],
        "achievements": [],
    }
    generated_claims: list[dict] = []

    for assessment in analysis.get("assessments") or []:
        if assessment.get("level") == "none":
            continue
        for ev in (assessment.get("directEvidence") or []) + (
            assessment.get("partialEvidence") or []
        ):
            section = ev.get("section")
            item_id = ev.get("itemId")
            if section and item_id and item_id not in (included.get(section) or []):
                included.setdefault(section, []).append(item_id)

    # Fallback: include all if nothing matched
    if not any(included.values()):
        resume = payload.get("resume") or {}
        included = dict(resume.get("includedIds") or {})

    # Generate summary from top facts
    top_facts = []
    for a in analysis.get("assessments") or []:
        top_facts.extend(a.get("factIds") or [])
    bullet_result = generate_grounded_bullet(
        payload, top_facts[:6], jd_context=jd_text[:1500], analysis=analysis, posting=jd_text
    )

    variants = dict(payload.get("variants") or {})
    variants[variant_id] = {
        "id": variant_id,
        "name": variant_name,
        "summary": bullet_result.get("bullet") or "",
        "includedIds": included,
        "sectionOrder": list((payload.get("resume") or {}).get("sectionOrder") or []),
        "jdAnalysis": analysis,
        "generatedClaims": [],
    }

    payload = {**payload, "variants": variants}
    if bullet_result.get("bullet"):
        payload = add_claim(
            payload,
            bullet_result["bullet"],
            bullet_result.get("supportedBy") or [],
            variant_id=variant_id,
            status=bullet_result.get("status") or "pending",
        )
        variants[variant_id]["generatedClaims"] = [
            (payload.get("claims") or [])[-1]["id"]
        ]
        payload["variants"] = variants

    return payload
