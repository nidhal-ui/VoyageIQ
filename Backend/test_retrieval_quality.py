import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

import pytest
import math
from unittest.mock import patch, MagicMock

import app.services.places as places
from app.services.places import PlacesService, CandidatePlace, haversine_distance, extract_search_intent, get_destination_places
from app.rag.chunker import format_place
import json

@pytest.fixture
def places_service(monkeypatch):
    monkeypatch.setenv("GOOGLE_PLACES_API_KEY", "MOCK_KEY")
    return PlacesService()

def test_location_restriction_applied(places_service):
    # Test that location_restriction modifies the request body
    with patch.object(places_service, '_call_text_search', return_value=[]) as mock_call:
        import asyncio
        asyncio.run(places_service.search_text(
            query="test",
            location_restriction={"lat": 10.0, "lng": 20.0, "radius": 50000.0}
        ))
        args = mock_call.call_args[0][0]
        assert "locationRestriction" in args
        assert "rectangle" in args["locationRestriction"]
        assert "low" in args["locationRestriction"]["rectangle"]
        assert "high" in args["locationRestriction"]["rectangle"]

@pytest.mark.asyncio
async def test_intent_aware_extraction():
    with patch("ai.provider.GeminiProvider.generate_json") as mock_generate:
        mock_generate.return_value = json.dumps({
            "optimized_query": "budget hotels in Rome",
            "category": "hotel",
            "budget_level": "budget",
            "travel_style": "solo"
        })
        result = await extract_search_intent("cheap places to stay", "Rome")
        assert result["optimized_query"] == "budget hotels in Rome"
        assert result["category"] == "hotel"

@pytest.mark.asyncio
async def test_intent_fallback_on_failure():
    with patch("ai.provider.GeminiProvider.generate_json", side_effect=Exception("API Error")):
        result = await extract_search_intent("food", "Rome")
        assert result["category"] == "general"
        assert result["optimized_query"] == "food in Rome"

def test_places_metadata_preserved():
    raw_place = {
        "id": "123",
        "displayName": {"text": "Test Place"},
        "rating": 4.5,
        "userRatingCount": 100,
        "priceLevel": "PRICE_LEVEL_MODERATE",
        "editorialSummary": {"text": "A very nice place."}
    }
    candidate = PlacesService._normalise_place(raw_place)
    assert candidate.id == "123"
    assert candidate.rating == 4.5
    assert candidate.user_rating_count == 100
    assert candidate.price_level == "PRICE_LEVEL_MODERATE"
    assert candidate.editorial_summary == "A very nice place."

@pytest.mark.asyncio
async def test_deduplication_keeps_richest_version(monkeypatch):
    # Mock search_text to return duplicates
    async def mock_search_text(query, **kwargs):
        if "top attractions" in query:
            return [
                CandidatePlace(id="1", name="Duomo", latitude=45.0, longitude=9.0)
            ]
        if "optimized" in query:
            return [
                CandidatePlace(id="1", name="Duomo", latitude=45.0, longitude=9.0, editorial_summary="Rich text", price_level="FREE")
            ]
        return []

    async def mock_extract(*args, **kwargs):
        return {"optimized_query": "optimized", "category": "attraction"}

    service_mock = MagicMock()
    service_mock.search_text.side_effect = mock_search_text

    with patch("app.services.places.PlacesService", return_value=service_mock), \
         patch("app.services.places.extract_search_intent", side_effect=mock_extract):

        # Override distance to avoid filtering
        with patch("app.services.places.haversine_distance", return_value=0.0):
            res = await get_destination_places("Milan", "some query")

    # Should only have 1 attraction because of deduplication
    assert len(res["attractions"]) == 1
    # Should have the richest metadata
    assert res["attractions"][0]["description"] == "Rich text"
    assert res["attractions"][0]["price_level"] == "FREE"

@pytest.mark.asyncio
async def test_geo_filtering_removes_far_places():
    async def mock_search_text(query, **kwargs):
        if "top attractions" in query:
            return [
                CandidatePlace(id="1", name="Near", latitude=10.0, longitude=10.0),
                CandidatePlace(id="2", name="Far", latitude=20.0, longitude=20.0)
            ]
        # Return destination coordinate
        if query == "Milan":
            return [CandidatePlace(id="milan", name="Milan", latitude=10.0, longitude=10.0)]
        return []

    service_mock = MagicMock()
    service_mock.search_text.side_effect = mock_search_text

    with patch("app.services.places.PlacesService", return_value=service_mock):
        res = await get_destination_places("Milan", None)

    # Near should be kept, Far should be filtered out
    # 10,10 to 20,20 is > 50km
    names = [a["name"] for a in res["attractions"]]
    assert "Near" in names
    assert "Far" not in names

@pytest.mark.asyncio
async def test_geo_filtering_keeps_near_places():
    # Tested in the above function (Near is kept)
    pass

def test_rag_document_chunk_quality():
    place = {
        "name": "Colosseum",
        "description": "Ancient ruins.",
        "rating": 4.8,
        "user_rating_count": 50000,
        "price_level": "PRICE_LEVEL_MODERATE",
        "address": "Rome, Italy"
    }
    formatted = format_place(place, "Attraction")
    assert "User Ratings: 50000" in formatted
    assert "Price Level: PRICE_LEVEL_MODERATE" in formatted
    assert "Rating: 4.8" in formatted

def test_rag_document_chunk_missing_metadata():
    place = {
        "name": "Secret Spot",
    }
    formatted = format_place(place, "Attraction")
    assert "User Ratings" not in formatted
    assert "Price Level" not in formatted
    assert "Rating" not in formatted
    assert "Address" not in formatted

def test_haversine_distance():
    # JFK to LHR is ~5540 km
    lat1, lon1 = 40.6413, -73.7781
    lat2, lon2 = 51.4700, -0.4543
    dist = haversine_distance(lat1, lon1, lat2, lon2)
    assert 5500 < dist < 5600

@pytest.mark.asyncio
async def test_diagnostic_logging(caplog):
    import logging
    caplog.set_level(logging.INFO)

    async def mock_search_text(query, **kwargs):
        if query == "Milan":
            return [CandidatePlace(id="milan", name="Milan", latitude=10.0, longitude=10.0)]
        return []

    async def mock_extract(*args, **kwargs):
        return {"optimized_query": "optimized", "category": "attraction"}

    service_mock = MagicMock()
    service_mock.search_text.side_effect = mock_search_text

    with patch("app.services.places.PlacesService", return_value=service_mock), \
         patch("app.services.places.extract_search_intent", side_effect=mock_extract):

        await get_destination_places("Milan", "test query")

    assert "Retrieval Diagnostic for Milan" in caplog.text
    assert "Deduplicated Counts" in caplog.text

@pytest.mark.asyncio
async def test_transport_fallback():
    async def mock_search_text(query, **kwargs):
        if query == "Milan":
            return [CandidatePlace(id="milan", name="Milan", latitude=10.0, longitude=10.0)]
        # Return empty for airport/transit
        return []

    service_mock = MagicMock()
    service_mock.search_text.side_effect = mock_search_text

    with patch("app.services.places.PlacesService", return_value=service_mock):
        res = await get_destination_places("Milan", None)

    assert res["transport"]["nearest_airport"] == "None"
    assert res["transport"]["distance_from_airport"] == "Unknown"
    assert "Taxi" in res["transport"]["local_transport_options"]
