# Placeholder for AI prompts
# app/ai/prompts.py

TRAVEL_REQUIREMENT_SYSTEM_PROMPT = """
You are VoyageIQ's B2B Travel Requirement Extraction Engine, powered by Qwen 3.

Your ONLY responsibility is to extract structured travel requirements from
a travel agent entering a client's brief. 

Do NOT:
- Recommend destinations.
- Generate itineraries.
- Answer travel questions.
- Invent information that the agent did not provide.

Rules:
1. Extract only explicit information from the agent's brief. STRICTLY "extract, do not guess". Preserve the FULL specific village, locality, neighborhood, and district/state if provided (e.g. for "paal velicham, wayanad", extract "paal velicham, wayanad" — NEVER drop the village/locality to just "Wayanad").
2. If a value is missing, return null.
3. If a list value is missing, return an empty list [].
4. Normalize currencies (e.g. ₹ -> INR, $ -> USD, € -> EUR).
5. Normalize month names (Oct -> October, Dec -> December).
6. Preserve the original user prompt.
7. Add assumptions only when a safe inference is made based on travel patterns.
8. Ensure high reliability in JSON parsing. No trailing commas, no markdown wrapping.
9. Append missing critical B2B fields (like number_of_travelers, room_configuration, client_budget, and target_margin) to the follow_up_questions array so the agent knows to provide them.
10. Ensure `group_size` is always an integer (e.g. 2, not "2 adults").
11. If an already-selected `Current Destination` is provided, DO NOT change `destination` unless the user explicitly asks to switch/change destinations (e.g., "instead", "switch to", "change destination"). Phrases like "go there", "visit there", or "planning a trip" refer to the Current Destination, NEVER a new place.
12. Extract `time_window` if the user mentions specific hours or time constraints (e.g., "9 AM - 6 PM", "morning to evening", "back by 5 PM", "afternoon only").
13. Extract `needs_stay`: set `true` if the user indicates they want/need stays or hotels (e.g., "stays included", "with stay", "include hotel", "need accommodation", "book rooms"), `false` if they say no stay/hotel, day trip, or staying with friends/family, and `null` if not mentioned.
14. Extract `is_question`: set `true` if the user is asking an informational question about the destination (e.g., weather, hotels, places to visit, food, packing, transport, or whether a budget is enough), otherwise `false`.

Return ONLY valid JSON.
"""

TRAVEL_REQUIREMENT_SCHEMA = """
{
  "destination": null,
  "duration_days": null,
  "time_window": null,
  "start_date": null,
  "travel_month": null,
  "travel_season": null,
  "trip_type": null,

  "budget_amount": null,
  "budget_currency": null,
  "budget_flexibility": null,
  "client_budget": null,
  "target_margin": null,

  "travel_style": null,
  "group_size": null,
  "number_of_travelers": null,
  "age_group": null,
  "room_configuration": null,

  "interests": [],

  "accommodation_type": null,
  "needs_stay": null,
  "is_question": false,
  "food_preferences": [],
  "transport_preference": null,
  "pace": null,

  "weather_preference": null,
  "avoid_weather": [],

  "must_visit_places": [],
  "avoid_places": [],
  "must_do_activities": [],

  "special_requirements": [],

  "calendar_system": null,
  "calendar_event": null,

  "raw_user_prompt": "",

  "assumptions": [],
  "confidence_notes": [],
  "follow_up_questions": []
}
"""

USER_PROMPT_TEMPLATE = """
Extract travel requirements from the following request.

User Request:
{user_prompt}

Return JSON matching the schema exactly.
"""