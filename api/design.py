"""
Per-resume design settings (resume.design), chosen in the Design tab.

Every value is optional; a missing value means the look's value. `look` names one of
the looks in templates.json (none: the format's own). Every look knob can also be set
here on its own, which is how a person's changes sit on top of a look. Unknown keys
and out-of-range values are dropped or clamped, so a stored design is always safe
to render.
"""

from __future__ import annotations

import re

from templates import KNOBS, LOOK_IDS

LAYOUTS = ("classic", "clean", "compact")
FONTS = tuple(KNOBS["font"])
PAPERS = ("a4", "letter")
ALIGNS = ("center", "left")  # the person's own "name and contact" alignment
_RANGES = {
    "fontSize": (9.0, 12.0),  # points
    "lineHeight": (1.1, 1.6),
    "sectionGap": (2.0, 28.0),  # px between sections
    "margin": (24.0, 80.0),  # px page margin (96 px = 1 inch)
}
_CHOICES = {
    "layout": LAYOUTS,
    "paper": PAPERS,
    "look": LOOK_IDS,
    "headerAlign": ALIGNS,
    **{key: tuple(values) for key, values in KNOBS.items()},
}
_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")

# Readability floor for "Fit to one page": text never goes below this size.
MIN_FONT_SIZE = 9.0


def normalize_design(raw) -> dict:
    if not isinstance(raw, dict):
        return {}
    clean: dict = {}
    for key, (low, high) in _RANGES.items():
        value = raw.get(key)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            clean[key] = round(min(high, max(low, float(value))), 2)
    for key, allowed in _CHOICES.items():
        if raw.get(key) in allowed:
            clean[key] = raw[key]
    if isinstance(raw.get("accent"), str) and _HEX.match(raw["accent"]):
        clean["accent"] = raw["accent"].lower()
    # Auto spacing on/off. The website works the spacing out live and never saves it.
    if isinstance(raw.get("autoFit"), bool):
        clean["autoFit"] = raw["autoFit"]
    return clean
