import pytest
import os
import sys
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

from app.services.routes import RoutesService, RoutesConfigurationError, RoutesAPIError, RoutesRequestError
import httpx

@pytest.fixture
def mock_routes_service():
    with patch.dict(os.environ, {"GOOGLE_ROUTES_API_KEY": "test_key"}):
        yield RoutesService()

def test_routes_missing_key():
    with patch.dict(os.environ, {}, clear=True):
        service = RoutesService()
        with pytest.raises(RoutesConfigurationError):
            service.compute_route(origin_id="A", destination_id="B")

def test_routes_invalid_mode(mock_routes_service):
    with pytest.raises(RoutesRequestError):
        mock_routes_service.compute_route(origin_id="A", destination_id="B", travel_mode="FLY")

@patch("app.services.routes.httpx.Client.post")
def test_routes_success(mock_post, mock_routes_service):
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "routes": [{"distanceMeters": 1000, "duration": "600s"}]
    }
    mock_post.return_value = mock_response

    route = mock_routes_service.compute_route(origin_id="A", destination_id="B", travel_mode="DRIVE")

    assert route is not None
    assert route.distance_meters == 1000
    assert route.duration_seconds == 600
    assert route.travel_mode == "DRIVE"
    assert route.origin_id == "A"
    assert route.destination_id == "B"
    assert route.source == "google_routes"

@patch("app.services.routes.httpx.Client.post")
def test_routes_api_error(mock_post, mock_routes_service):
    mock_response = MagicMock()
    mock_response.status_code = 400
    mock_response.text = "Bad Request"
    mock_post.return_value = mock_response

    with pytest.raises(RoutesAPIError):
        mock_routes_service.compute_route(origin_id="A", destination_id="B")

@patch("app.services.routes.httpx.Client.post")
def test_routes_timeout(mock_post, mock_routes_service):
    mock_post.side_effect = httpx.TimeoutException("Timeout")

    with pytest.raises(RoutesAPIError):
        mock_routes_service.compute_route(origin_id="A", destination_id="B")

@patch("app.services.routes.httpx.Client.post")
def test_routes_missing_origin(mock_post, mock_routes_service):
    with pytest.raises(RoutesRequestError):
        mock_routes_service.compute_route(destination_id="B")

@patch("app.services.routes.httpx.Client.post")
def test_routes_duration_parsing(mock_post, mock_routes_service):
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "routes": [{"distanceMeters": 1000, "duration": "600.5s"}]
    }
    mock_post.return_value = mock_response

    route = mock_routes_service.compute_route(origin_id="A", destination_id="B", travel_mode="DRIVE")

    assert route.duration_seconds == 600

@patch("app.services.routes.httpx.Client.post")
def test_routes_warnings(mock_post, mock_routes_service):
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "routes": [{"distanceMeters": 1000, "duration": "600s"}]
    }
    mock_post.return_value = mock_response

    route = mock_routes_service.compute_route(origin_id="A", destination_id="B", travel_mode="WALK")

    assert len(route.warnings) > 0
    assert "WALK" in route.warnings[0]
