"""Personal details and the declaration, for government and biodata-style resumes.

They live at the top of the record (personalDetails, declaration), outside the
inventory, so they are never part of what is sent to an AI model. Every field is
optional; only templates that ask for them print them.
"""

from __future__ import annotations

FIELDS = {
    "dateOfBirth": 20,
    "fatherName": 80,
    "gender": 30,
    "maritalStatus": 30,
    "nationality": 40,
}
DEFAULT_DECLARATION = (
    "I hereby declare that the information given above is true to the best of my "
    "knowledge and belief."
)


def clean(details: dict, declaration: dict) -> tuple[dict, dict]:
    """Trimmed, length-capped copies. Unknown keys are dropped."""
    personal = {}
    for key, limit in FIELDS.items():
        value = str((details or {}).get(key) or "").strip()
        if len(value) > limit:
            raise ValueError(f"{key} is too long")
        if value:
            personal[key] = value
    text = str((declaration or {}).get("text") or "").strip() or DEFAULT_DECLARATION
    place = str((declaration or {}).get("place") or "").strip()
    if len(text) > 400 or len(place) > 60:
        raise ValueError("declaration is too long")
    return personal, {"include": bool((declaration or {}).get("include")), "text": text, "place": place}
