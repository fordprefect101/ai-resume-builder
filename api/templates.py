"""Resume templates the person can pick. The layouts live in web/src/templates/templates.ts.

This list must match that file (evals/run_evals.py checks it). A template only changes
how the resume is laid out, so the server only needs to know which ids are allowed.
"""

TEMPLATE_IDS = (
    "classic", "modern", "us-one-page", "student", "uk-cv", "europass", "career-changer",
    "software", "sales", "finance", "marketing", "consulting", "healthcare", "teaching", "data",
    "india-private", "india-govt", "academic", "legal", "hospitality", "creative",
)
DEFAULT_TEMPLATE_ID = "classic"
