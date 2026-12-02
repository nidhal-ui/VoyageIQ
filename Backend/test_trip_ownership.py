import sys
import os
import pytest
from fastapi.testclient import TestClient
from unittest.mock import MagicMock

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

from main import app
from deps import get_current_user, get_db
import models

class MockUser:
    id = 1

def override_get_current_user():
    return MockUser()

@pytest.fixture
def client():
    app.dependency_overrides.clear()
    app.dependency_overrides[get_current_user] = override_get_current_user
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()

def test_create_trip_valid(client):
    mock_db = MagicMock()
    # Mock client query
    mock_client = models.Client(id=10, agent_id=1)
    mock_db.query.return_value.filter.return_value.first.return_value = mock_client

    # Mock adding trip
    mock_trip = models.Trip(id=100, client_id=10, agent_id=1, destination="Paris", status="draft")
    def mock_refresh(trip):
        trip.id = 100
        trip.client_id = 10
        trip.agent_id = 1
    mock_db.refresh.side_effect = mock_refresh

    app.dependency_overrides[get_db] = lambda: mock_db

    response = client.post("/trips", json={
        "client_id": 10,
        "destination": "Paris",
        "status": "draft"
    })

    assert response.status_code == 201
    assert response.json()["client_id"] == 10
    assert response.json()["agent_id"] == 1

def test_create_trip_invalid_client(client):
    mock_db = MagicMock()
    # Client doesn't exist
    mock_db.query.return_value.filter.return_value.first.return_value = None

    app.dependency_overrides[get_db] = lambda: mock_db

    response = client.post("/trips", json={
        "client_id": 999,
        "destination": "Paris",
        "status": "draft"
    })

    assert response.status_code == 404
    assert response.json()["detail"] == "Client not found"

def test_create_trip_client_wrong_agent(client):
    mock_db = MagicMock()
    # Client belongs to agent 2, not 1
    mock_client = models.Client(id=10, agent_id=2)
    mock_db.query.return_value.filter.return_value.first.return_value = mock_client

    app.dependency_overrides[get_db] = lambda: mock_db

    response = client.post("/trips", json={
        "client_id": 10,
        "destination": "Paris",
        "status": "draft"
    })

    assert response.status_code == 403
    assert response.json()["detail"] == "Client does not belong to this agent"

def test_get_trip_valid(client):
    mock_db = MagicMock()
    mock_trip = models.Trip(id=100, client_id=10, agent_id=1, destination="Paris", status="draft")
    mock_db.query.return_value.filter.return_value.first.return_value = mock_trip

    app.dependency_overrides[get_db] = lambda: mock_db

    response = client.get("/trips/100")

    assert response.status_code == 200
    assert response.json()["id"] == 100

def test_get_trip_unauthorized(client):
    mock_db = MagicMock()
    # Trip is not found (meaning it either doesn't exist or doesn't belong to the agent because crud.py checks both)
    mock_db.query.return_value.filter.return_value.first.return_value = None

    app.dependency_overrides[get_db] = lambda: mock_db

    response = client.get("/trips/100")

    assert response.status_code == 404
    assert response.json()["detail"] == "Trip not found"
