import os
import json
from ai.provider import ai_provider
from typing import List, Dict, Any

def generate_travel_plan(requirements: dict, context: str) -> Dict[str, Any]:
    """
    Generate both recommendations and a day-by-day itinerary tailored to
    location, real weather/atmosphere, budget, group size, and time window.
    """
    duration = requirements.get("duration_days") or 3
    time_window = requirements.get("time_window") or "09:00 AM - 08:00 PM"
    budget_amt = requirements.get("budget_amount")
    budget_curr = requirements.get("budget_currency") or "USD"
    group_size = requirements.get("group_size") or 1
    travel_style = requirements.get("travel_style") or "Balanced"
    seasonal_advisory = requirements.get("seasonal_advisory") or ""
    travel_season = requirements.get("travel_season") or ""
    prev_violations = requirements.get("previous_violations") or []

    budget_instruction = (
        f"Total budget is {budget_amt} {budget_curr} for {group_size} traveler(s). "
        "Keep every activity, transport choice, and food stop realistic for this exact budget "
        "(e.g., if budget per person is tight, pick free viewpoints, public walks, local tea stalls, and affordable eateries—never expensive boat charters or fancy cafés)."
        if budget_amt
        else f"Plan realistic, well-valued local spots for {group_size} traveler(s)."
    )

    season_instruction = (
        f"4b. SEASONAL FIT ({travel_season}): {seasonal_advisory}\n"
        if seasonal_advisory
        else ""
    )
    correction_instruction = (
        "\nCRITICAL REVISIONS REQUIRED (FIX ALL):\n- " + "\n- ".join(str(v) for v in prev_violations) + "\n"
        if prev_violations
        else ""
    )

    system_prompt = (
        f"You are VoyageIQ's Practical Travel Planner. "
        f"Based strictly on the verified Google Places, weather, seasonal guidance, and local context provided, "
        f"create a realistic {duration}-day itinerary.\n\n"
        "IMPORTANT RULES:\n"
        "1. USE REAL LOCAL PLACES ONLY: Pick actual places, attractions, nearby restaurants, route stops, and break/tea spots from the context. NEVER invent fake place names or generic clichés like 'Old Town Heritage', 'Sunset Harbour Stroll', or 'Cobblestone Alleyways' if they are not actually at this destination.\n"
        f"2. RESPECT TIME WINDOW ({time_window}): Format each activity starting with a clear timestamp (e.g. '09:30 AM - ...') strictly inside {time_window}. Leave comfortable travel & rest gaps between stops.\n"
        "3. MATCH ATMOSPHERE & WEATHER: Use the live weather and seasonal context (e.g. heat, monsoon showers, cold winter, clear skies) to schedule outdoor walks at ideal hours and sheltered/indoor stops when weather demands.\n"
        f"4. BUDGET REALISM: {budget_instruction}\n"
        f"{season_instruction}"
        f"5. TRAVEL STYLE ({travel_style}): Match the pace and vibe to the user's style and include nearby food & break stops naturally.\n"
        "6. HUMANIZED TONE: Write like a helpful friend sharing practical tips (1-2 crisp sentences per activity). Avoid AI buzzwords ('bespoke', 'atelier', 'tapestry', 'nestled', 'harmonious', 'culinary delights', 'immersive').\n"
        f"{correction_instruction}"
        "7. Output MUST be valid JSON matching this schema exactly:\n"
        "{\n"
        "  \"recommendations\": [\"Place 1 — why it fits\", \"Place 2 — why it fits\"],\n"
        "  \"itinerary\": [\n"
        "    {\n"
        "      \"day\": 1,\n"
        "      \"title\": \"Natural Day Title (based on actual area)\",\n"
        "      \"activities\": [\"09:30 AM - Visit Real Place A...\", \"01:00 PM - Lunch at Nearby Spot B...\"],\n"
        "      \"locations\": [\"Real Place A\", \"Nearby Spot B\"]\n"
        "    }\n"
        "  ]\n"
        "}\n"
    )

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"Context:\n{context}\n\nRequirements:\n{json.dumps(requirements, default=str)}"}
    ]

    output_text = ai_provider.generate_json(
        messages=messages,
        task_type="heavy"
    )

    try:
        data = json.loads(output_text)
    except Exception:
        data = {}

    return {
        "recommendations": data.get("recommendations", []),
        "itinerary": data.get("itinerary", [])
    }
