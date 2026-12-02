import pytest
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))
import os
from unittest.mock import patch, MagicMock
from app.services.routes import RoutesService, RoutesRequestError, RoutesAPIError
import httpx

@pytest.fixture
def mock_routes_service():
    with patch.dict(os.environ, {"GOOGLE_ROUTES_API_KEY": "test_key"}):
        yield RoutesService()

@patch("app.services.routes.httpx.Client.post")
def test_routes_origin_destination_locations(mock_post, mock_routes_service):
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "routes": [{"distanceMeters": 1000, "duration": "600s"}]
    }
    mock_post.return_value = mock_response

    route = mock_routes_service.compute_route(
        origin_location=[10.0, 20.0],
        destination_location=[11.0, 21.0],
        travel_mode="DRIVE"
    )

    assert route is not None
    assert route.origin_location == [10.0, 20.0]
    assert route.destination_location == [11.0, 21.0]

@patch("app.services.routes.httpx.Client.post")
def test_routes_missing_destination(mock_post, mock_routes_service):
    with pytest.raises(RoutesRequestError, match="Destination is missing"):
        mock_routes_service.compute_route(origin_id="A")

@patch("app.services.routes.httpx.Client.post")
def test_routes_request_error(mock_post, mock_routes_service):
    mock_post.side_effect = httpx.RequestError("Network Error")

    with pytest.raises(RoutesAPIError, match="Network error"):
        mock_routes_service.compute_route(origin_id="A", destination_id="B")

@patch("app.services.routes.httpx.Client.post")
def test_routes_no_route_found(mock_post, mock_routes_service):
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {"routes": []} # No routes
    mock_post.return_value = mock_response

    route = mock_routes_service.compute_route(origin_id="A", destination_id="B")
    assert route is None

@patch("app.services.routes.httpx.Client.post")
def test_routes_duration_parsing_error(mock_post, mock_routes_service):
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "routes": [{"distanceMeters": 1000, "duration": "invalid_s"}]
    }
    mock_post.return_value = mock_response

    route = mock_routes_service.compute_route(origin_id="A", destination_id="B")
    assert route.duration_seconds is None
