import pytest
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

from app.ai.orchestrator import augment_plan_with_weather
from unittest.mock import MagicMock

def test_augment_plan_with_weather_dates():
    plan = {
        "itinerary": [
            {"day": 1, "title": "Arrival"},
            {"day": 2, "title": "Sightseeing"},
            {"day": 3, "title": "Departure"}
        ]
    }

    requirements = {"start_date": "2026-10-02"}

    document = MagicMock()
    document.weather = [
        {"forecast_date": "current", "condition": "Sunny", "temperature_c": "25"},
        {"forecast_date": "2026-10-02", "condition": "Partly cloudy", "temperature_c": "28"},
        {"forecast_date": "2026-10-03", "condition": "Rainy", "temperature_c": "22"},
        {"forecast_date": "2026-10-04", "condition": "Clear", "temperature_c": "20"}
    ]

    augmented_plan = augment_plan_with_weather(plan, document, requirements)

    itinerary = augmented_plan["itinerary"]
    assert itinerary[0]["weather_fact"]["condition"] == "Partly cloudy"
    assert itinerary[1]["weather_fact"]["condition"] == "Rainy"
    assert itinerary[2]["weather_fact"]["condition"] == "Clear"

def test_augment_plan_with_weather_no_start_date():
    plan = {
        "itinerary": [
            {"day": 1, "title": "Arrival"}
        ]
    }

    requirements = {} # No start date

    document = MagicMock()
    document.weather = [
        {"forecast_date": "current", "condition": "Sunny", "temperature_c": "25"},
        {"forecast_date": "2026-10-02", "condition": "Partly cloudy", "temperature_c": "28"}
    ]

    augmented_plan = augment_plan_with_weather(plan, document, requirements)

    itinerary = augmented_plan["itinerary"]
    assert itinerary[0]["weather_fact"] is None
