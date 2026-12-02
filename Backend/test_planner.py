import pytest
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))
from unittest.mock import patch, MagicMock
from app.ai.planner import extract_travel_requirements

def test_extract_travel_requirements_success():
    with patch("app.ai.planner.ai_provider.generate_json") as mock_generate_json:
        mock_generate_json.return_value = '{"destination": "Paris", "group_size": "2 people", "budget": "luxury"}'

        result = extract_travel_requirements("I want to go to Paris with 2 people")

        assert result["destination"] == "Paris"
        assert result["group_size"] == 2
        assert result["raw_user_prompt"] == "I want to go to Paris with 2 people"
        assert mock_generate_json.call_count == 1

        call_args = mock_generate_json.call_args[1]
        assert call_args["task_type"] == "fast"
        assert len(call_args["messages"]) == 2

def test_extract_travel_requirements_no_group_size():
    with patch("app.ai.planner.ai_provider.generate_json") as mock_generate_json:
        mock_generate_json.return_value = '{"destination": "Tokyo"}'

        result = extract_travel_requirements("I want to go to Tokyo")

        assert result["destination"] == "Tokyo"
        assert result.get("group_size") is None
        assert result["raw_user_prompt"] == "I want to go to Tokyo"

def test_extract_travel_requirements_invalid_group_size():
    with patch("app.ai.planner.ai_provider.generate_json") as mock_generate_json:
        mock_generate_json.return_value = '{"destination": "Rome", "group_size": "many"}'

        result = extract_travel_requirements("I want to go to Rome with my family")

        assert result["destination"] == "Rome"
        assert result["group_size"] == 1  # Fallback to 1 if no digits are found

def test_extract_travel_requirements_exception_on_group_size():
    with patch("app.ai.planner.ai_provider.generate_json") as mock_generate_json:
        mock_generate_json.return_value = '{"destination": "Rome", "group_size": {"nested": "dict"}}'

        result = extract_travel_requirements("I want to go to Rome with my family")

        assert result["destination"] == "Rome"
        assert result["group_size"] == 1  # Fallback to 1 if exception in regex parsing
