"""Section profiles: built-ins + default custom kind."""

SECTION_REGISTRY: dict[str, dict] = {
    "experience": {
        "kind": "experience",
        "title": "Experience",
        "idPrefix": "exp_",
        "requiredFields": ["company", "title"],
        "intakeFields": [
            "company",
            "title",
            "location",
            "startDate",
            "endDate",
            "bullets",
        ],
        "optionalFields": [
            "location",
            "startDate",
            "endDate",
            "bullets",
            "categories",
            "skills",
            "status",
        ],
        "labelFields": ["company", "title"],
        "enrich": True,
        "polishBullets": True,
        "holdsProjects": True,
        "allowAdd": True,
        "allowExclude": True,
    },
    "projects": {
        "kind": "project",
        "title": "Projects",
        "idPrefix": "proj_",
        "requiredFields": ["name"],
        "intakeFields": [
            "name",
            "description",
            "technologies",
            "bullets",
            "url",
        ],
        "optionalFields": [
            "description",
            "technologies",
            "bullets",
            "url",
            "startDate",
            "endDate",
            "categories",
            "skills",
            "status",
        ],
        "labelFields": ["name"],
        "enrich": True,
        "polishBullets": True,
        "allowAdd": True,
        "allowExclude": True,
    },
    "education": {
        "kind": "credential",
        "title": "Education",
        "idPrefix": "edu_",
        "requiredFields": ["institution", "degree"],
        "intakeFields": [
            "institution",
            "degree",
            "location",
            "startDate",
            "endDate",
        ],
        "optionalFields": ["location", "startDate", "endDate", "details", "score", "status"],
        "labelFields": ["degree", "institution"],
        "enrich": False,
        "polishBullets": False,
        "allowAdd": True,
        "allowExclude": True,
    },
    "achievements": {
        "kind": "achievement",
        "title": "Achievements",
        "idPrefix": "ach_",
        "requiredFields": ["title"],
        "intakeFields": ["title", "date", "description"],
        "optionalFields": ["date", "description", "status"],
        "labelFields": ["title"],
        "enrich": False,
        "polishBullets": False,
        "allowAdd": True,
        "allowExclude": True,
    },
    # Optional sections, common outside tech. The voice interview never insists on them.
    "certifications": {
        "kind": "certification",
        "title": "Certifications and licences",
        "idPrefix": "cert_",
        "requiredFields": ["title"],
        "intakeFields": ["title", "issuer", "date"],
        "optionalFields": ["issuer", "date", "expires", "credentialId", "url", "status"],
        "labelFields": ["title"],
        "enrich": False,
        "polishBullets": False,
        "allowAdd": True,
        "allowExclude": True,
    },
    "volunteering": {
        "kind": "volunteering",
        "title": "Volunteering",
        "idPrefix": "vol_",
        "requiredFields": ["organization", "role"],
        "intakeFields": ["organization", "role", "startDate", "endDate", "bullets"],
        "optionalFields": ["location", "startDate", "endDate", "bullets", "status"],
        "labelFields": ["organization", "role"],
        "enrich": False,
        "polishBullets": True,
        "allowAdd": True,
        "allowExclude": True,
    },
    "publications": {
        "kind": "publication",
        "title": "Publications",
        "idPrefix": "pub_",
        "requiredFields": ["title"],
        "intakeFields": ["title", "venue", "date"],
        "optionalFields": ["venue", "date", "authors", "url", "description", "status"],
        "labelFields": ["title"],
        "enrich": False,
        "polishBullets": False,
        "allowAdd": True,
        "allowExclude": True,
    },
    "languages": {
        "kind": "language",
        "title": "Languages",
        "idPrefix": "lang_",
        "requiredFields": ["title"],
        "intakeFields": ["title", "level", "abilities"],
        "optionalFields": ["level", "abilities", "status"],
        "labelFields": ["title"],
        "enrich": False,
        "polishBullets": False,
        "allowAdd": True,
        "allowExclude": True,
    },
}

CUSTOM_SECTION_DEFAULTS: dict = {
    "kind": "custom",
    "idPrefix": "item_",
    "requiredFields": ["title"],
    "intakeFields": ["title", "date", "description"],
    "optionalFields": ["date", "description", "status"],
    "labelFields": ["title"],
    "enrich": False,
    "polishBullets": False,
    "allowAdd": True,
    "allowExclude": True,
}

# The four the voice interview walks through; each must be filled or skipped on purpose.
CORE_SECTIONS = ["experience", "projects", "education", "achievements"]
# Every built-in section, in default resume order. Empty ones never show on the resume.
BUILTIN_SECTION_ORDER = [
    "experience", "projects", "education", "certifications",
    "achievements", "volunteering", "publications", "languages",
]


def get_section_profile(section: str) -> dict:
    if section in SECTION_REGISTRY:
        return dict(SECTION_REGISTRY[section])
    # Unknown key → custom defaults (section must already exist on payload for ops)
    profile = dict(CUSTOM_SECTION_DEFAULTS)
    profile["title"] = section.replace("_", " ").title()
    return profile


def empty_sections_bag() -> dict:
    return {
        key: {"title": meta["title"], "items": []}
        for key, meta in SECTION_REGISTRY.items()
    }


def empty_included_ids() -> dict:
    return {key: [] for key in SECTION_REGISTRY}


def format_unknown_section(section: str, known: dict | list | tuple) -> str:
    keys = list(known) if not isinstance(known, dict) else list(known)
    listed = ", ".join(keys) if keys else "(none)"
    return f"unknown section {section!r}. Use one of: {listed}"