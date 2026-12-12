# app/ai/planner.py

import json
import os
from ai.provider import ai_provider
from ai.prompts import (
    TRAVEL_REQUIREMENT_SYSTEM_PROMPT,
    TRAVEL_REQUIREMENT_SCHEMA,
    USER_PROMPT_TEMPLATE,
)




def extract_travel_requirements(user_prompt: str, current_destination: str = None, reference_today=None) -> dict:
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

    # Validate explicit or LLM-extracted travel start_date
    from ai.date_utils import extract_date_from_text, parse_and_validate_travel_date
    prompt_date, prompt_date_err = extract_date_from_text(user_prompt, reference_today=reference_today)
    if prompt_date_err:
        data["start_date"] = None
        data["date_error"] = prompt_date_err
    elif prompt_date:
        data["start_date"] = prompt_date
        data["date_error"] = None
    elif data.get("start_date"):
        parsed_llm_date, llm_date_err = parse_and_validate_travel_date(
            str(data["start_date"]),
            reference_today=reference_today,
        )
        if llm_date_err:
            data["start_date"] = None
            data["date_error"] = llm_date_err
        else:
            data["start_date"] = parsed_llm_date
            data["date_error"] = None
    else:
        data["date_error"] = None

    # Lock existing destination unless user explicitly asks to switch/change destinations
    from ai.nlp_utils import detect_destination_change_intent
    explicit_switch, switch_target = detect_destination_change_intent(user_prompt)
    if current_destination and not explicit_switch:
        data["destination"] = current_destination
        data["is_destination_typo"] = False
        data["did_you_mean"] = None
        data["destination_suggestions"] = []
        return data
    if explicit_switch and switch_target:
        llm_dest = (data.get("destination") or "").strip()
        if not llm_dest or llm_dest.lower() == (current_destination or "").strip().lower():
            data["destination"] = switch_target

    # Destination resolution, spellchecking and suggestion generation (only when an actual destination was extracted)
    try:
        from services.destination_resolver import resolve_destination
        candidate_dest = (data.get("destination") or "").strip()
        if candidate_dest:
            data["raw_destination"] = candidate_dest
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