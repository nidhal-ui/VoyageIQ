import json
import pytest
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))
from unittest.mock import patch, MagicMock
from app.ai.validator import validate_travel_plan
from app.ai.orchestrator import plan_trip
from app.schemas import ValidationResult

def test_deterministic_checks():
    plan = {"itinerary": []}
    reqs = {"duration_days": 2}
    result = validate_travel_plan(plan, reqs, "Some context")
    assert not result.is_valid
    assert "Itinerary is empty." in result.violations
    assert any("does not match requested duration" in v for v in result.violations)

def test_empty_day_activity():
    plan = {"itinerary": [{"day": 1, "activities": []}, {"day": 2, "activities": ["Go somewhere"]}]}
    reqs = {"duration_days": 2}
    result = validate_travel_plan(plan, reqs, "Some context")
    assert not result.is_valid
    assert "Day 1 has no activities." in result.violations

@patch("app.ai.validator.ai_provider")
def test_valid_itinerary_passes(mock_ai):
    mock_ai.generate_json.return_value = '{"violations": [], "warnings": []}'
    plan = {"itinerary": [{"day": 1, "title": "Paris Highlights", "activities": ["Visit Eiffel Tower", "Walk along Seine River"]}]}
    reqs = {"duration_days": 1, "destination": "Paris"}
    result = validate_travel_plan(plan, reqs, "Eiffel tower is in Paris.")
    assert result.is_valid
    assert not result.violations
    assert not result.warnings

@patch("app.ai.validator.ai_provider")
def test_explicit_requirement_violation(mock_ai):
    mock_ai.generate_json.return_value = '{"violations": ["Destination is not Tokyo"], "warnings": []}'
    plan = {"itinerary": [{"day": 1, "activities": ["Visit Eiffel Tower"]}]}
    reqs = {"duration_days": 1, "destination": "Tokyo"}
    result = validate_travel_plan(plan, reqs, "Eiffel tower is in Paris.")
    assert not result.is_valid
    assert "Destination is not Tokyo" in result.violations

@patch("app.ai.validator.ai_provider")
def test_warning_is_distinguished(mock_ai):
    mock_ai.generate_json.return_value = '{"violations": [], "warnings": ["Restaurant prices missing in context"]}'
    plan = {"itinerary": [{"day": 1, "activities": ["Eat at expensive restaurant"]}]}
    reqs = {"duration_days": 1}
    result = validate_travel_plan(plan, reqs, "Context has some restaurant.")
    assert result.is_valid
    assert not result.violations
    assert "Restaurant prices missing in context" in result.warnings

@patch("app.ai.validator.ai_provider")
def test_malformed_llm_output_handled(mock_ai):
    mock_ai.generate_json.side_effect = Exception("API Error")
    plan = {"itinerary": [{"day": 1, "title": "Paris Day", "activities": ["Go out", "Explore Louvre"]}]}
    reqs = {"duration_days": 1, "destination": "Paris"}
    result = validate_travel_plan(plan, reqs, "Some context")
    assert result.is_valid
    assert any("Semantic critic check skipped" in w for w in result.warnings)

@pytest.mark.asyncio
@patch("app.ai.orchestrator.validate_travel_plan")
@patch("app.ai.orchestrator.generate_travel_plan")
@patch("app.ai.orchestrator.build_destination_document")
@patch("app.ai.orchestrator.chunk_destination_document")
@patch("app.ai.orchestrator.embed_document_chunks")
@patch("app.ai.orchestrator.VectorStore")
@patch("app.ai.orchestrator.retrieve_context")
@patch("app.ai.orchestrator.generate_quote")
@patch("app.ai.orchestrator.extract_travel_requirements")
@patch("app.ai.orchestrator.normalize_travel_requirements")
async def test_revision_attempt_bounded(
    mock_normalize, mock_extract, mock_quote, mock_retrieve,
    mock_vs, mock_embed, mock_chunk, mock_build, mock_generate, mock_validate
):
    mock_extract.return_value = {}
    mock_normalize.return_value = {"destination": "Paris", "duration_days": 1}
    mock_build.return_value = MagicMock(
        attractions=[], restaurants=[], hotels=[], food_spots={}, weather=[], metadata={}
    )

    mock_generate.return_value = {"itinerary": [{"day": 1, "activities": ["Test"]}], "recommendations": []}

    # Always fail validation
    mock_validate.return_value = ValidationResult(is_valid=False, violations=["Hard violation"], warnings=[], checked_constraints=[])

    mock_quote.return_value = {}

    result = await plan_trip("I want to go to Paris")

    assert result["validation"].is_valid == False
    assert result["revision_attempts"] == 3 # 0, 1, 2 = 3 times generate called, but attempts incremented to 3
    assert len(result["original_versions"]) == 3
    assert result["original_versions"][0]["revision_reason"] == "Validation failed: Hard violation"

@pytest.mark.asyncio
@patch("app.ai.orchestrator.validate_travel_plan")
@patch("app.ai.orchestrator.generate_travel_plan")
@patch("app.ai.orchestrator.build_destination_document")
@patch("app.ai.orchestrator.chunk_destination_document")
@patch("app.ai.orchestrator.embed_document_chunks")
@patch("app.ai.orchestrator.VectorStore")
@patch("app.ai.orchestrator.retrieve_context")
@patch("app.ai.orchestrator.generate_quote")
@patch("app.ai.orchestrator.extract_travel_requirements")
@patch("app.ai.orchestrator.normalize_travel_requirements")
async def test_successful_revision(
    mock_normalize, mock_extract, mock_quote, mock_retrieve,
    mock_vs, mock_embed, mock_chunk, mock_build, mock_generate, mock_validate
):
    mock_extract.return_value = {}
    mock_normalize.return_value = {"destination": "Paris", "duration_days": 1}
    mock_build.return_value = MagicMock(
        attractions=[], restaurants=[], hotels=[], food_spots={}, weather=[], metadata={}
    )

    mock_generate.return_value = {"itinerary": [{"day": 1, "activities": ["Test"]}], "recommendations": []}

    # Fail first, succeed second
    mock_validate.side_effect = [
        ValidationResult(is_valid=False, violations=["Hard violation"], warnings=[], checked_constraints=[]),
        ValidationResult(is_valid=True, violations=[], warnings=[], checked_constraints=[])
    ]

    mock_quote.return_value = {}

    result = await plan_trip("I want to go to Paris")

    assert result["validation"].is_valid == True
    assert result["revision_attempts"] == 1
    assert len(result["original_versions"]) == 1
