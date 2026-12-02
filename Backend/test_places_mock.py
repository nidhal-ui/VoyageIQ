import sys
import os
import pytest

# Ensure app is in path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))
os.environ["GOOGLE_PLACES_API_KEY"] = "MOCK_KEY"

from fastapi.testclient import TestClient
from main import app
from deps import get_current_user
from unittest.mock import patch, MagicMock

class MockUser:
    id = 1

@pytest.fixture
def client():
    app.dependency_overrides.clear()
    app.dependency_overrides[get_current_user] = lambda: MockUser()
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()

headers = {"Authorization": "Bearer fake"}

def test_successful_retrieval(client):
    with patch("httpx.AsyncClient.post") as mock_post:
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "places": [
                {
                    "id": "ChIJN1t_tDeuEmsRUsoyG83frY4",
                    "displayName": {"text": "Eiffel Tower"},
                    "formattedAddress": "Champ de Mars, 5 Avenue Anatole France, 75007 Paris, France",
                    "location": {"latitude": 48.8584, "longitude": 2.2945},
                    "rating": 4.6,
                    "primaryType": "tourist_attraction"
                }
            ]
        }
        mock_post.return_value = mock_response

        response = client.get("/places/search?query=Eiffel+Tower", headers=headers)
        assert response.status_code == 200

def test_no_results_query(client):
    with patch("httpx.AsyncClient.post") as mock_post:
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json.return_value = {} # Google Places API returns empty object for no results
        mock_post.return_value = mock_response

        response = client.get("/places/search?query=some_obscure_place_that_does_not_exist_12345", headers=headers)
        assert response.status_code == 200

def test_external_api_error(client):
    with patch("httpx.AsyncClient.post") as mock_post:
        mock_response = MagicMock()
        mock_response.status_code = 500
        mock_response.json.return_value = {"error": "Internal Server Error"}
        mock_post.return_value = mock_response

        response = client.get("/places/search?query=Eiffel+Tower", headers=headers)
        assert response.status_code == 502
