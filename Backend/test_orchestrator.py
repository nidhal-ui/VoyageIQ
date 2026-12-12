import pytest
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))
from unittest.mock import MagicMock, patch
from app.ai.orchestrator import augment_plan_with_routes, augment_plan_with_weather, plan_trip

def test_augment_plan_with_routes_exception():
    document = MagicMock()
    document.attractions = [{"name": "A", "id": "1", "latitude": 0, "longitude": 0}]
    document.restaurants = [{"name": "B", "id": "2", "latitude": 0, "longitude": 0}]
    document.hotels = []

    plan = {
        "itinerary": [
            {
                "locations": ["A", "B"],
                "travel_mode": "DRIVE"
            }
        ]
    }

    with patch("app.ai.orchestrator.routes_service.compute_route") as mock_compute:
        mock_compute.side_effect = Exception("API error")
        result = augment_plan_with_routes(plan, document)
        assert result["itinerary"][0]["route_facts"] == []


def test_augment_plan_with_routes_403_gps_fallback():
    from app.services.routes import RoutesAPIError
    document = MagicMock()
    document.attractions = [
        {"name": "Fort Kochi", "latitude": 9.9658, "longitude": 76.2421},
        {"name": "Mattancherry Palace", "latitude": 9.9583, "longitude": 76.2593},
        {"name": "Marine Drive", "latitude": 9.9781, "longitude": 76.2764},
    ]
    document.restaurants = []
    document.hotels = []
    document.food_spots = {}

    plan = {
        "itinerary": [
            {
                "locations": ["Fort Kochi", "Mattancherry Palace", "Marine Drive"],
                "travel_mode": "DRIVE",
            }
        ]
    }
    with patch("app.ai.orchestrator.routes_service.compute_route") as mock_compute:
        mock_compute.side_effect = RoutesAPIError("Permission denied on the service.", status_code=403)
        result = augment_plan_with_routes(plan, document)
        facts = result["itinerary"][0]["route_facts"]
        assert len(facts) == 2
        assert facts[0]["source"] == "estimated_gps" and facts[1]["source"] == "estimated_gps"
        assert facts[0]["origin_location"] != facts[1]["origin_location"]
        assert facts[0]["distance_meters"] != facts[1]["distance_meters"]
        # Should stop hitting Routes API after the first 403
        assert mock_compute.call_count == 1

def test_augment_plan_with_weather_invalid_date():
    document = MagicMock()
    document.weather = [{"forecast_date": "2026-10-01", "temperature": 20}]
    plan = {"itinerary": [{"day": 1}]}
    requirements = {"start_date": "invalid-date"}

    result = augment_plan_with_weather(plan, document, requirements)
    assert result["itinerary"][0].get("weather_fact") is None

def test_augment_plan_with_weather_no_weather_facts():
    document = MagicMock()
    del document.weather
    plan = {"itinerary": [{"day": 1}]}
    result = augment_plan_with_weather(plan, document, {})
    assert result == plan

@pytest.mark.asyncio
async def test_plan_trip_no_destination():
    with patch("app.ai.orchestrator.extract_travel_requirements") as mock_extract:
        mock_extract.return_value = {}
        with patch("app.ai.orchestrator.normalize_travel_requirements") as mock_norm:
            mock_norm.return_value = {}

            result = await plan_trip("I want to travel somewhere")
            assert result["extracted_requirements"] == {}
            assert result["itinerary"] == []
            assert "Could not identify a destination" in result["travel_chat_context"]

@pytest.mark.asyncio
async def test_plan_trip_persistence_exceptions():
    with patch("app.ai.orchestrator.extract_travel_requirements") as m1, \
         patch("app.ai.orchestrator.normalize_travel_requirements") as m2, \
         patch("app.ai.orchestrator.build_destination_document") as m3, \
         patch("app.ai.orchestrator.chunk_destination_document") as m4, \
         patch("app.ai.orchestrator.embed_document_chunks") as m5, \
         patch("app.ai.orchestrator.retrieve_context") as m6, \
         patch("app.ai.orchestrator.generate_travel_plan") as m7, \
         patch("app.ai.orchestrator.validate_travel_plan") as m_val, \
         patch("app.ai.orchestrator.crud") as mock_crud:

        m2.return_value = {"destination": "Paris"}
        m3.return_value = MagicMock(
            attractions=[], restaurants=[], hotels=[], food_spots={}, weather=[], metadata={}
        )
        m7.return_value = {"itinerary": [{"day": 1}]}

        # Test final version persistence exception
        m_val.return_value.is_valid = True
        mock_crud.create_itinerary_version.side_effect = Exception("DB Error")

        with pytest.raises(Exception, match="DB Error"):
            await plan_trip("Test", db=MagicMock(), user_id=1, trip_id=1)

        # Test revision persistence exception
        m_val.return_value.is_valid = False
        m_val.return_value.violations = ["violation"]
        mock_crud.create_itinerary_version.side_effect = Exception("DB Error 2")

        with pytest.raises(Exception, match="DB Error 2"):
            await plan_trip("Test", db=MagicMock(), user_id=1, trip_id=1)
