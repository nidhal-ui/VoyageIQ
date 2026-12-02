import sys
import os
import json
import pytest

# Ensure app is in path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

# load_dotenv to get the real GOOGLE_PLACES_API_KEY from .env
from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"), override=True)

from fastapi.testclient import TestClient
from main import app
from deps import get_current_user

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

@pytest.mark.skip(reason="Live test requires valid GOOGLE_PLACES_API_KEY")
def test_successful_retrieval_live(client):
    response = client.get("/places/search?query=restaurants+in+Paris", headers=headers)
    assert response.status_code == 200

    response_json = response.json()
    places = response_json.get('places', [])
    assert len(places) > 0
