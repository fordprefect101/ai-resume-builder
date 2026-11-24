import json
import os
from dotenv import load_dotenv

from chat_tools import execute_tool, tools_for_payload
from context_selector import select_resume_context
from mutation_pipeline import run_mutation
from resume_ops import intake_context, is_intake_in_progress

load_dotenv()

from byok import client, text_api_key as api_key
MODEL = os.getenv("OPENAI_CHAT_MODEL", os.getenv("OPENAI_ENRICH_MODEL", "gpt-4.1-mini"))

SYSTEM_PROMPT = """You are a resume editing assistant.
The application owns resume truth. You only change state by calling tools.
Prefer soft exclude over deleting.
Use section + itemId from the catalog when possible.
If the user names a job, project, school, or achievement, match it to an id.
Use only candidates in the supplied context slice. If it is ambiguous, ask a
clarifying question instead of guessing. Use search_resume_context if you need
different or broader candidates.
To reorder sections, call reorder_sections with the full sectionOrder.
To reorder items inside a section, call reorder_items with the full itemIds list.
Never edit personal details (name, email, phone, location, profile links).
The user maintains those in the form. The user may write in Hindi, Hinglish or
English; reply in their language, but anything you save to the resume is in English. After tools run, briefly confirm what
changed in plain language.
"""

INTAKE_PROMPT = """You are conducting a structured resume intake.
The application owns resume truth. Only mutate state through the listed tools.
Use the persisted INTAKE CONTEXT together with what the user says now.
Ask exactly one question at a time. Never silently leave a field blank: ask the
user to explicitly confirm each blank, then list it in confirmedEmptyFields.
Do not collect or change personal basics (name, email, phone, location, links).
Those are already confirmed in the app. Start with skills. Adapt skills questions
to the user's background. Then address experience, projects, education, and
achievements. For every item, keep collecting its fields until the user confirms
it is complete; call add_item once with all fields and confirmed blanks. A distinct
piece of work done inside a job is saved with add_project using that job's itemId.
If a whole section is skipped, confirm that explicitly. Call complete_intake only after
skills and all sections have been addressed. Do not invent facts.
"""


def _chat_tools(payload: dict) -> list[dict]:
    return [
        {
            "type": "function",
            "function": {
                "name": tool["name"],
                "description": tool["description"],
                "parameters": tool["parameters"],
            },
        }
        for tool in tools_for_payload(payload)
    ]


def run_chat(payload: dict, message: str) -> dict:
    if not api_key():
        raise RuntimeError("OPENAI_API_KEY is not set")

    intake_mode = is_intake_in_progress(payload)

    # V2: edit mode uses structured operation pipeline
    if not intake_mode:
        result, trace = run_mutation(payload, message)
        return {
            "assistantMessage": result.clarification
            or (
                "Applied changes:\n" + "\n".join(f"• {d}" for d in result.diff)
                if result.diff
                else "Done."
            ),
            "toolsCalled": [{"name": "mutate", "result": {"applied": result.applied}}],
            "payload": result.payload,
            "contextUsed": trace.get("interpret", {}).get("context"),
            "diff": result.diff,
            "clarification": result.clarification,
        }

    context = intake_context(payload)
    messages = [
        {"role": "system", "content": INTAKE_PROMPT if intake_mode else SYSTEM_PROMPT},
        {
            "role": "user",
            "content": (
                "Current bounded context (JSON):\n"
                f"{json.dumps(context)}\n\n"
                f"User request:\n{message}"
            ),
        },
    ]

    tools_called: list[dict] = []
    current = payload

    for _ in range(4):  # max tool rounds
        response = client.chat.completions.create(
            model=MODEL,
            messages=messages,
            tools=_chat_tools(current),
            tool_choice="auto",
        )
        choice = response.choices[0].message
        messages.append(choice)

        if not choice.tool_calls:
            return {
                "assistantMessage": choice.content or "",
                "toolsCalled": tools_called,
                "payload": current,
                "contextUsed": context,
            }

        for call in choice.tool_calls:
            name = call.function.name
            args = json.loads(call.function.arguments or "{}")
            current, summary = execute_tool(current, name, args, typed_words=message)
            tools_called.append({"name": name, "arguments": args, "result": summary})
            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": call.id,
                    "content": json.dumps(summary),
                }
            )

    return {
        "assistantMessage": "Stopped after max tool rounds.",
        "toolsCalled": tools_called,
        "payload": current,
        "contextUsed": context,
    }