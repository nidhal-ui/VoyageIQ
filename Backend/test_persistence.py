import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

import pytest
from unittest.mock import patch, MagicMock
from app.ai.orchestrator import plan_trip
from app.schemas import ValidationResult
from fastapi import HTTPException

@pytest.fixture
def mock_db():
    return MagicMock()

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
@patch("app.ai.orchestrator.crud.get_itinerary_versions")
@patch("app.ai.orchestrator.crud.create_itinerary_version")
@patch("app.ai.orchestrator.crud.create_itinerary")
async def test_initial_plan_persisted(
    mock_create_itinerary, mock_create_version, mock_get_versions,
    mock_normalize, mock_extract, mock_quote, mock_retrieve,
    mock_vs, mock_embed, mock_chunk, mock_build, mock_generate, mock_validate, mock_db
):
    mock_extract.return_value = {}
    mock_normalize.return_value = {"destination": "Paris", "duration_days": 1}
    mock_generate.return_value = {"itinerary": [{"day": 1, "activities": ["Test"]}], "recommendations": []}
    mock_validate.return_value = ValidationResult(is_valid=True, violations=[], warnings=[], checked_constraints=[])
    mock_quote.return_value = {}

    mock_get_versions.return_value = []

    mock_v_record = MagicMock()
    mock_v_record.id = 1
    mock_create_version.return_value = mock_v_record

    result = await plan_trip("I want to go to Paris", db=mock_db, user_id=1, trip_id=10)

    # Assert initial version is created and active
    assert mock_create_version.call_count == 1
    args, kwargs = mock_create_version.call_args
    assert args[3].version_number == 1
    assert args[3].is_active == True
    assert args[3].revision_reason == "Initial generated plan"

    # Assert itinerary day is created
    assert mock_create_itinerary.call_count == 1

    assert result["final_version_number"] == 1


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
@patch("app.ai.orchestrator.crud.get_itinerary_versions")
@patch("app.ai.orchestrator.crud.create_itinerary_version")
@patch("app.ai.orchestrator.crud.create_itinerary")
async def test_revision_persisted(
    mock_create_itinerary, mock_create_version, mock_get_versions,
    mock_normalize, mock_extract, mock_quote, mock_retrieve,
    mock_vs, mock_embed, mock_chunk, mock_build, mock_generate, mock_validate, mock_db
):
    mock_extract.return_value = {}
    mock_normalize.return_value = {"destination": "Paris", "duration_days": 1}
    mock_generate.return_value = {"itinerary": [{"day": 1, "activities": ["Test"]}], "recommendations": []}

    mock_validate.side_effect = [
        ValidationResult(is_valid=False, violations=["Bad dest"], warnings=[], checked_constraints=[]),
        ValidationResult(is_valid=True, violations=[], warnings=[], checked_constraints=[])
    ]
    mock_quote.return_value = {}

    # First get returns empty, second get returns the mocked version 1
    mock_v_record = MagicMock()
    mock_v_record.version_number = 1
    mock_get_versions.side_effect = [[], [mock_v_record]]

    result = await plan_trip("I want to go to Paris", db=mock_db, user_id=1, trip_id=10)

    assert mock_create_version.call_count == 2

    first_call_args = mock_create_version.call_args_list[0][0]
    assert first_call_args[3].version_number == 1
    assert first_call_args[3].is_active == False
    assert first_call_args[3].revision_reason == "Validation failed: Bad dest"

    second_call_args = mock_create_version.call_args_list[1][0]
    assert second_call_args[3].version_number == 2
    assert second_call_args[3].is_active == True
    assert second_call_args[3].revision_reason == "Revised generated plan"

    assert result["original_versions"][0]["version_number"] == 1
    assert result["final_version_number"] == 2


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
@patch("app.ai.orchestrator.crud.get_itinerary_versions")
@patch("app.ai.orchestrator.crud.create_itinerary_version")
async def test_persistence_failure_handled(
    mock_create_version, mock_get_versions,
    mock_normalize, mock_extract, mock_quote, mock_retrieve,
    mock_vs, mock_embed, mock_chunk, mock_build, mock_generate, mock_validate, mock_db
):
    mock_extract.return_value = {}
    mock_normalize.return_value = {"destination": "Paris"}
    mock_generate.return_value = {"itinerary": [], "recommendations": []}
    mock_validate.return_value = ValidationResult(is_valid=True, violations=[], warnings=[], checked_constraints=[])

    mock_get_versions.return_value = []

    mock_create_version.side_effect = HTTPException(status_code=500, detail="DB Error")

    with pytest.raises(HTTPException) as exc:
        await plan_trip("I want to go to Paris", db=mock_db, user_id=1, trip_id=10)

    assert exc.value.status_code == 500
