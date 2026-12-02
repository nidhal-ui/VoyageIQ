import pytest
import os
import sys
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

from app.ai.orchestrator import augment_plan_with_routes
from app.schemas import RouteData
from datetime import datetime, timezone

def test_augment_plan_with_routes():
    plan = {
        "itinerary": [
            {
                "day": 1,
                "locations": ["Louvre Museum", "Eiffel Tower"]
            }
        ]
    }

    mock_document = MagicMock()
    mock_document.attractions = [
        {"name": "Louvre Museum", "id": "place_1"},
        {"name": "Eiffel Tower", "id": "place_2"}
    ]
    mock_document.restaurants = []
    mock_document.hotels = []

    with patch("app.ai.orchestrator.routes_service.compute_route") as mock_compute:
        mock_route = RouteData(
            origin_id="place_1",
            destination_id="place_2",
            travel_mode="DRIVE",
            distance_meters=5000,
            duration_seconds=1800,
            fetched_at=datetime.now(timezone.utc)
        )
        mock_compute.return_value = mock_route

        augmented_plan = augment_plan_with_routes(plan, mock_document)

        day = augmented_plan["itinerary"][0]
        assert "route_facts" in day
        assert len(day["route_facts"]) == 1
        assert day["route_facts"][0]["distance_meters"] == 5000
        assert mock_compute.call_count == 1

def test_augment_plan_with_routes_caching():
    plan = {
        "itinerary": [
            {
                "day": 1,
                "locations": ["Louvre Museum", "Eiffel Tower", "Louvre Museum", "Eiffel Tower"]
            }
        ]
    }

    mock_document = MagicMock()
    mock_document.attractions = [
        {"name": "Louvre Museum", "id": "place_1"},
        {"name": "Eiffel Tower", "id": "place_2"}
    ]
    mock_document.restaurants = []
    mock_document.hotels = []

    with patch("app.ai.orchestrator.routes_service.compute_route") as mock_compute:
        mock_route = RouteData(
            origin_id="place_1",
            destination_id="place_2",
            travel_mode="DRIVE",
            distance_meters=5000,
            duration_seconds=1800,
            fetched_at=datetime.now(timezone.utc)
        )
        mock_compute.return_value = mock_route

        augmented_plan = augment_plan_with_routes(plan, mock_document)

        # It computes A->B, B->A, A->B.
        # A->B is cached, so it should be called only 2 times total (A->B, B->A)
        assert mock_compute.call_count == 2

def test_augment_plan_with_routes_caching_modes():
    plan = {
        "itinerary": [
            {
                "day": 1,
                "locations": ["Louvre Museum", "Eiffel Tower"],
                "travel_mode": "DRIVE"
            },
            {
                "day": 2,
                "locations": ["Louvre Museum", "Eiffel Tower"],
                "travel_mode": "WALK"
            },
            {
                "day": 3,
                "locations": ["Louvre Museum", "Eiffel Tower"],
                "travel_mode": "DRIVE"
            }
        ]
    }

    mock_document = MagicMock()
    mock_document.attractions = [
        {"name": "Louvre Museum", "id": "place_1"},
        {"name": "Eiffel Tower", "id": "place_2"}
    ]
    mock_document.restaurants = []
    mock_document.hotels = []

    with patch("app.ai.orchestrator.routes_service.compute_route") as mock_compute:
        mock_route = RouteData(
            origin_id="place_1",
            destination_id="place_2",
            travel_mode="DRIVE",
            distance_meters=5000,
            duration_seconds=1800,
            fetched_at=datetime.now(timezone.utc)
        )
        mock_compute.return_value = mock_route

        augmented_plan = augment_plan_with_routes(plan, mock_document)

        # Day 1: DRIVE (cache miss)
        # Day 2: WALK (cache miss)
        # Day 3: DRIVE (cache hit)
        assert mock_compute.call_count == 2

        # Ensure it was called with different modes
        args_list = mock_compute.call_args_list
        modes = [args.kwargs.get("travel_mode") for args in args_list]
        assert "DRIVE" in modes
        assert "WALK" in modes

def test_augment_plan_with_routes_missing_location():
    plan = {
        "itinerary": [
            {
                "day": 1,
                "locations": ["Unknown Place", "Eiffel Tower"]
            }
        ]
    }

    mock_document = MagicMock()
    mock_document.attractions = [
        {"name": "Eiffel Tower", "id": "place_2"}
    ]
    mock_document.restaurants = []
    mock_document.hotels = []

    with patch("app.ai.orchestrator.routes_service.compute_route") as mock_compute:
        augmented_plan = augment_plan_with_routes(plan, mock_document)
        assert mock_compute.call_count == 0
        assert len(augmented_plan["itinerary"][0].get("route_facts", [])) == 0
