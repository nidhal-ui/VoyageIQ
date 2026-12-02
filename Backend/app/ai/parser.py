# app/ai/parser.py

import re
from typing import Any, Optional


def _parse_int(val: Any) -> Optional[int]:
    """Extract an integer from an int, float, or dirty string like '1,500 USD'."""
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return int(val)
    if isinstance(val, str):
        cleaned = val.replace(",", "")
        match = re.search(r'\d+', cleaned)
        if match:
            return int(match.group())
    return None


def _parse_float(val: Any) -> Optional[float]:
    """Extract a float from a float, int, or dirty string like '10.5%'."""
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return float(val)
    if isinstance(val, str):
        cleaned = val.replace(",", "")
        match = re.search(r'\d+(\.\d+)?', cleaned)
        if match:
            return float(match.group())
    return None


def normalize_travel_requirements(data: dict[str, Any]) -> dict[str, Any]:
    """Normalize planner output into VoyageIQ Schema V1.4."""

    # 1. Normalize list fields
    list_fields = [
        "interests",
        "food_preferences",
        "avoid_weather",
        "must_visit_places",
        "avoid_places",
        "must_do_activities",
        "special_requirements",
        "assumptions",
        "confidence_notes",
        "follow_up_questions",
        "destination_suggestions",
    ]

    for field in list_fields:
        value = data.get(field)
        if value is None:
            data[field] = []
        else:
            cleaned = sorted(set(item.strip() for item in value if item))
            data[field] = cleaned

    # 2. Normalize integer numeric fields
    int_fields = [
        "duration_days",
        "budget_amount",
        "client_budget",
        "group_size",
        "number_of_travelers",
    ]
    for field in int_fields:
        if field in data:
            raw_val = data.get(field)
            # Detect currency symbol or code if currency not yet set
            if isinstance(raw_val, str) and not data.get("budget_currency"):
                upper = raw_val.upper()
                if "USD" in upper or "$" in raw_val:
                    data["budget_currency"] = "USD"
                elif "EUR" in upper or "€" in raw_val:
                    data["budget_currency"] = "EUR"
                elif "GBP" in upper or "£" in raw_val:
                    data["budget_currency"] = "GBP"
                elif "INR" in upper or "₹" in raw_val:
                    data["budget_currency"] = "INR"

            parsed = _parse_int(raw_val)
            if field in ("group_size", "number_of_travelers") and parsed is None:
                parsed = 1
            data[field] = parsed

    # Keep client_budget and budget_amount in sync if one is provided
    if data.get("client_budget") and not data.get("budget_amount"):
        data["budget_amount"] = data["client_budget"]
    elif data.get("budget_amount") and not data.get("client_budget"):
        data["client_budget"] = data["budget_amount"]

    # 3. Normalize float fields
    if "target_margin" in data:
        data["target_margin"] = _parse_float(data.get("target_margin"))

    # 4. Normalize string fields
    string_fields = [
        "destination",
        "travel_month",
        "travel_season",
        "trip_type",
        "travel_style",
        "budget_currency",
        "budget_flexibility",
        "accommodation_type",
        "transport_preference",
        "pace",
        "calendar_system",
        "calendar_event",
        "weather_preference",
    ]

    for field in string_fields:
        if data.get(field):
            data[field] = str(data[field]).strip()

    return data
