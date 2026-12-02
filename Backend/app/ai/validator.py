import json
import logging
import time
from typing import Dict, Any
from ai.provider import ai_provider
import schemas

logger = logging.getLogger(__name__)

def validate_travel_plan(plan: Dict[str, Any], requirements: Dict[str, Any], context: str) -> schemas.ValidationResult:
    logger.info("Validation started.")

    violations = []
    warnings = []
    checked_constraints = []

    itinerary = plan.get("itinerary", [])

    # 1. Deterministic checks
    checked_constraints.append("itinerary_completeness")
    if not itinerary:
        violations.append("Itinerary is empty.")

    req_duration = requirements.get("duration_days")
    if req_duration:
        checked_constraints.append("travel_duration")
        if len(itinerary) != req_duration:
            violations.append(f"Itinerary day count ({len(itinerary)}) does not match requested duration ({req_duration}).")

    for day in itinerary:
        if not day.get("activities"):
            violations.append(f"Day {day.get('day')} has no activities.")

        route_facts = day.get("route_facts", [])
        locations = day.get("locations", [])

        # Check for unavailable route facts for sequential locations
        if len(locations) > 1 and len(route_facts) < (len(locations) - 1):
            warnings.append(f"Route data unavailable for some travel segments in Day {day.get('day')}.")

        for route in route_facts:
            if not route:
                continue
            if route.get("distance_meters") is None:
                warnings.append(f"Day {day.get('day')} is missing route distance information.")
            if route.get("duration_seconds") and route["duration_seconds"] > 14400: # 4 hours
                warnings.append(f"Day {day.get('day')} includes a single travel segment exceeding 4 hours ({route['duration_seconds'] // 3600}h).")

        weather_fact = day.get("weather_fact")
        if weather_fact:
            if time.time() > weather_fact.get("expires_at", 0):
                warnings.append(f"Weather data for Day {day.get('day')} is stale.")
            # In orchestrator, we mapped it. If it was passed correctly, great.
        else:
            if requirements.get("weather_preference") or requirements.get("avoid_weather"):
                warnings.append(f"Day {day.get('day')} is missing weather data needed to satisfy weather preferences.")

    # 2. Semantic LLM checks
    semantic_reqs = {}
    for k in ["destination", "trip_type", "travel_style", "budget_amount", "budget_currency", "interests", "must_do_activities", "food_preferences", "group_size", "number_of_travelers"]:
        if requirements.get(k):
            semantic_reqs[k] = requirements[k]

    if requirements.get("age_group") == "family" or requirements.get("trip_type") == "family":
        semantic_reqs["family_friendly"] = True

    if semantic_reqs or context:
        checked_constraints.append("semantic_requirements_and_grounding")

        system_prompt = (
            "You are a strict Travel Plan Critic. Validate the generated travel plan against user requirements and retrieved context.\n"
            "Rules:\n"
            "1. Output valid JSON matching:\n"
            "   {\"violations\": [\"...\"], \"warnings\": [\"...\"]}\n"
            "2. 'violations': Things that clearly contradict explicit user requirements (e.g. wrong destination, wrong budget, wrong group size, missing requested activity).\n"
            "3. 'warnings': Claims or recommendations that cannot be confidently verified in the provided context (grounding failure), or minor preferences not fully met. Do NOT invent replacement facts.\n"
            "4. Check constraints: destination, trip type, family friendliness, travel style, requested activities, preferred place types, budget.\n"
            "5. Evaluate semantic weather constraints: if weather_fact shows clearly poor weather for a day, warn if it is an outdoor-heavy day. Do NOT invent weather facts; if missing, produce a warning but do not force a revision.\n"
            "6. If there are no violations or warnings, return empty lists."
        )

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Context:\n{context}\n\nRequirements:\n{json.dumps(semantic_reqs)}\n\nPlan to evaluate:\n{json.dumps(plan)}"}
        ]

        try:
            output_text = ai_provider.generate_json(messages=messages, task_type="evaluation")
            data = json.loads(output_text)

            if isinstance(data.get("violations"), list):
                violations.extend(data["violations"])
            if isinstance(data.get("warnings"), list):
                warnings.extend(data["warnings"])
        except Exception as e:
            logger.warning(f"Semantic validation could not be completed: {e}")
            warnings.append(f"Semantic validation skipped due to provider limit: {str(e)}")

    is_valid = len(violations) == 0

    logger.info(f"Validation finished. Constraints checked: {len(checked_constraints)}, Hard violations: {len(violations)}, Warnings: {len(warnings)}, is_valid: {is_valid}")

    return schemas.ValidationResult(
        is_valid=is_valid,
        violations=violations,
        warnings=warnings,
        checked_constraints=checked_constraints
    )
