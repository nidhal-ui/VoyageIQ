import pytest
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))
import time
from unittest.mock import patch
from app.ai.validator import validate_travel_plan

def test_route_unavailable():
    plan = {"itinerary": [{"day": 1, "activities": ["A"], "locations": ["Loc1", "Loc2"], "route_facts": []}]}
    reqs = {"duration_days": 1}
    result = validate_travel_plan(plan, reqs, "")
    assert any("Route data unavailable" in w for w in result.warnings)

def test_route_distance_missing():
    plan = {"itinerary": [{"day": 1, "activities": ["A"], "locations": ["Loc1", "Loc2"], "route_facts": [{"duration_seconds": 600}]}]}
    reqs = {"duration_days": 1}
    result = validate_travel_plan(plan, reqs, "")
    assert any("missing route distance information" in w for w in result.warnings)

def test_route_duration_exceeds():
    plan = {"itinerary": [{"day": 1, "activities": ["A"], "locations": ["Loc1", "Loc2"], "route_facts": [{"distance_meters": 1000, "duration_seconds": 15000}]}]}
    reqs = {"duration_days": 1}
    result = validate_travel_plan(plan, reqs, "")
    assert any("exceeding 4 hours" in w for w in result.warnings)

def test_weather_stale():
    plan = {"itinerary": [{"day": 1, "activities": ["A"], "weather_fact": {"expires_at": time.time() - 1000}}]}
    reqs = {"duration_days": 1}
    result = validate_travel_plan(plan, reqs, "")
    assert any("stale" in w for w in result.warnings)

def test_weather_missing():
    plan = {"itinerary": [{"day": 1, "activities": ["A"]}]}
    reqs = {"duration_days": 1, "weather_preference": "sunny"}
    result = validate_travel_plan(plan, reqs, "")
    assert any("missing weather data" in w for w in result.warnings)

@patch("app.ai.validator.ai_provider")
def test_family_friendly_semantic_req(mock_ai):
    mock_ai.generate_json.return_value = '{"violations": [], "warnings": []}'
    plan = {"itinerary": [{"day": 1, "activities": ["A"]}]}
    reqs = {"duration_days": 1, "age_group": "family"}
    result = validate_travel_plan(plan, reqs, "")

    # Check that family_friendly was added to semantic_reqs sent to LLM
    call_args = mock_ai.generate_json.call_args[1]
    messages = call_args["messages"]
    assert "family_friendly" in messages[1]["content"]
