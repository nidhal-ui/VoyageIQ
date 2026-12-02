import os
import sys
import pytest
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

from fastapi.testclient import TestClient
from main import app
from database import Base, engine, SessionLocal
from auth import verify_password
import models

# Use a test database or just rely on the existing sqlite test pattern if one exists.
# For simplicity, we will use in-memory SQLite for tests to avoid damaging user data.
# The `TestClient` is sufficient if we override `get_db`.

def override_get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# We will override the db in tests as needed.

@pytest.fixture(scope="module")
def test_db():
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSessionLocal()
    yield db
    db.close()

@pytest.fixture(scope="module")
def client(test_db):
    app.dependency_overrides.clear()
    def override_db():
        try:
            yield test_db
        finally:
            pass
    from deps import get_db
    app.dependency_overrides[get_db] = override_db

    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()

def test_flow_a_auth(client):
    # Register
    reg_response = client.post("/register", json={
        "name": "Test Agent",
        "email": "test@voyageiq.com",
        "password": "securepassword123"
    })
    assert reg_response.status_code == 201

    # Login
    login_response = client.post("/login", json={
        "email": "test@voyageiq.com",
        "password": "securepassword123"
    })
    assert login_response.status_code == 200
    token = login_response.json()["access_token"]

    # Protected Endpoint
    me_response = client.get("/users/me", headers={"Authorization": f"Bearer {token}"})
    assert me_response.status_code == 200
    assert me_response.json()["email"] == "test@voyageiq.com"

def test_flow_b_client(client, test_db):
    # Need token
    login_response = client.post("/login", json={
        "email": "test@voyageiq.com",
        "password": "securepassword123"
    })
    token = login_response.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Create Client
    c_resp = client.post("/clients", json={
        "name": "Test Client",
        "email": "client@example.com",
        "phone": "1234567890"
    }, headers=headers)
    assert c_resp.status_code == 201
    client_id = c_resp.json()["id"]

    # Retrieve Client
    get_resp = client.get(f"/clients/{client_id}", headers=headers)
    assert get_resp.status_code == 200
    assert get_resp.json()["name"] == "Test Client"

def test_flow_c_trip_itinerary(client):
    login_response = client.post("/login", json={
        "email": "test@voyageiq.com",
        "password": "securepassword123"
    })
    token = login_response.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Get the client_id we created in Flow B
    c_resp = client.get("/clients", headers=headers)
    client_id = c_resp.json()[0]["id"]

    # Create Trip
    t_resp = client.post("/trips", json={
        "client_id": client_id,
        "destination": "Paris",
        "budget": 5000,
        "status": "draft"
    }, headers=headers)
    assert t_resp.status_code == 201
    trip_id = t_resp.json()["id"]

    # Create Itinerary
    i_resp = client.post(f"/trips/{trip_id}/itineraries", json={
        "day_number": 1,
        "title": "Arrival",
        "description": "Settle in at the hotel."
    }, headers=headers)
    assert i_resp.status_code == 201

def test_flow_d_history_review(client):
    login_response = client.post("/login", json={
        "email": "test@voyageiq.com",
        "password": "securepassword123"
    })
    token = login_response.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    c_resp = client.get("/clients", headers=headers)
    client_id = c_resp.json()[0]["id"]

    # Trip completion
    t_resp = client.post("/trips", json={
        "client_id": client_id,
        "destination": "Rome",
        "budget": 2000,
        "status": "finalized"
    }, headers=headers)
    trip_id = t_resp.json()["id"]

    # Check history endpoint
    h_resp = client.get("/trips?status=finalized", headers=headers)
    assert h_resp.status_code == 200
    assert len(h_resp.json()) == 1
    assert h_resp.json()[0]["destination"] == "Rome"

    # Review
    r_resp = client.post("/reviews", json={
        "client_id": client_id,
        "trip_id": trip_id,
        "destination": "Rome",
        "rating": 5,
        "review_text": "Amazing trip!"
    }, headers=headers)
    assert r_resp.status_code == 201

def test_flow_h_ai_failure(client):
    login_response = client.post("/login", json={
        "email": "test@voyageiq.com",
        "password": "securepassword123"
    })
    token = login_response.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Mock AI to throw AIProviderError
    with patch("routers.ai.plan_trip", side_effect=Exception("Mocked AI failure")):
        from ai.provider import AIProviderError
        with patch("routers.ai.plan_trip", side_effect=AIProviderError("Mocked AI provider error")):
            resp = client.post("/ai/plan-trip", json={
                "prompt": "I want to go to London",
            }, headers=headers)
            assert resp.status_code == 502
            assert "external AI service error" in resp.json()["detail"]
