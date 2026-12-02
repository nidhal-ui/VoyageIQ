# app/ai/planner.py

import json
import os
from ai.provider import ai_provider
from ai.prompts import (
    TRAVEL_REQUIREMENT_SYSTEM_PROMPT,
    TRAVEL_REQUIREMENT_SCHEMA,
    USER_PROMPT_TEMPLATE,
)




def extract_travel_requirements(user_prompt: str, current_destination: str = None) -> dict:
    prompt_with_context = (
        f"Current Destination: {current_destination}\nUser Message: {user_prompt}"
        if current_destination
        else user_prompt
    )
    messages = [
        {"role": "system", "content": TRAVEL_REQUIREMENT_SYSTEM_PROMPT + "\n\n" + TRAVEL_REQUIREMENT_SCHEMA},
        {"role": "user", "content": USER_PROMPT_TEMPLATE.format(user_prompt=prompt_with_context)}
    ]
    output_text = ai_provider.generate_json(
        messages=messages,
        task_type="fast"
    )

    data = json.loads(output_text)
    
    # Ensure group_size is always an integer
    import re
    day_match = re.match(r'^\s*(\d{1,2})\s*(?:days?|d)?\s*$', user_prompt, re.IGNORECASE)
    if day_match and data.get("duration_days") is None:
        val = int(day_match.group(1))
        if 1 <= val <= 90:
            data["duration_days"] = val

    if "group_size" in data and data["group_size"] is not None:
        try:
            match = re.search(r'\d+', str(data["group_size"]))
            data["group_size"] = int(match.group()) if match else 1
        except Exception:
            data["group_size"] = 1
            
    # Ensure the raw user prompt is explicitly preserved
    data["raw_user_prompt"] = user_prompt

    # Lock existing destination unless user explicitly asks to switch/change destinations
    from ai.nlp_utils import contains_any_term as _contains_any_term
    explicit_switch = _contains_any_term(
        user_prompt,
        ("instead", "switch to", "change destination", "rather go to", "new trip to", "actually let's go to", "actually go to")
    )
    if current_destination and not explicit_switch:
        data["destination"] = current_destination
        data["is_destination_typo"] = False
        data["did_you_mean"] = None
        data["destination_suggestions"] = []
        return data

    # Destination resolution, spellchecking and suggestion generation (only when an actual destination was extracted)
    try:
        from services.destination_resolver import resolve_destination
        candidate_dest = (data.get("destination") or "").strip()
        if candidate_dest:
            resolved = resolve_destination(candidate_dest)
            if resolved.get("canonical"):
                data["destination"] = resolved["canonical"]
            if resolved.get("is_typo"):
                data["did_you_mean"] = resolved.get("did_you_mean")
                data["is_destination_typo"] = True
            else:
                data["is_destination_typo"] = False
                data["did_you_mean"] = None
            data["destination_suggestions"] = resolved.get("suggestions", [])
        else:
            data["is_destination_typo"] = False
            data["did_you_mean"] = None
            data["destination_suggestions"] = []
    except Exception as e:
        data["is_destination_typo"] = False
        data["did_you_mean"] = None
        data["destination_suggestions"] = []
    
    return data