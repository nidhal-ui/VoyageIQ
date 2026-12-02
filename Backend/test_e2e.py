import os
import sys
import pytest
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

from fastapi.testclient import TestClient
from main import app
from database import Base, SessionLocal
import models

def override_get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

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
    def override_db():
        try:
            yield test_db
        finally:
            pass
    from deps import get_db
    app.dependency_overrides[get_db] = override_db

    with TestClient(app) as c:
        yield c

def test_full_e2e_workflow(client):
    # 1. Register
    reg = client.post("/register", json={
        "name": "E2E Agent",
        "email": "e2e@voyageiq.com",
        "password": "pass"
    })
    assert reg.status_code == 201

    # 2. Login
    login = client.post("/login", json={"email": "e2e@voyageiq.com", "password": "pass"})
    assert login.status_code == 200
    token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 3. JWT validation
    me = client.get("/users/me", headers=headers)
    assert me.status_code == 200

    # 4. Preferences
    pref = client.put("/users/me/preferences", json={
        "budget": 3000,
        "travel_style": "luxury",
        "preferred_activities": "spa, dining"
    }, headers=headers)
    assert pref.status_code == 200

    # 5. Client
    c_resp = client.post("/clients", json={
        "name": "E2E Client",
        "email": "e2eclient@example.com"
    }, headers=headers)
    assert c_resp.status_code == 201
    client_id = c_resp.json()["id"]

    # 6. Trip
    t_resp = client.post("/trips", json={
        "client_id": client_id,
        "destination": "Milan",
        "status": "draft"
    }, headers=headers)
    assert t_resp.status_code == 201
    trip_id = t_resp.json()["id"]

    # 7. AI Planner
    with patch("routers.ai.plan_trip", side_effect=Exception("Mocked AI in E2E")):
        from ai.provider import AIProviderError
        with patch("routers.ai.plan_trip", side_effect=AIProviderError("Mocked AI failure in E2E")):
            ai_resp = client.post("/ai/plan-trip", json={
                "prompt": "Luxury trip to Milan",
                "client_id": client_id
            }, headers=headers)
            # Fails gracefully due to mock
            assert ai_resp.status_code == 502

    # 8. Itinerary
    i_resp = client.post(f"/trips/{trip_id}/itineraries", json={
        "day_number": 1,
        "title": "Milan Arrival"
    }, headers=headers)
    assert i_resp.status_code == 201

    # 9. History/completion
    t_update = client.put(f"/trips/{trip_id}", json={"status": "finalized"}, headers=headers)
    assert t_update.status_code == 200

    # 10. Review
    r_resp = client.post("/reviews", json={
        "client_id": client_id,
        "trip_id": trip_id,
        "destination": "Milan",
        "rating": 5
    }, headers=headers)
    assert r_resp.status_code == 201

    # 11. Review retrieval
    r_get = client.get("/reviews", headers=headers)
    assert r_get.status_code == 200
    assert len(r_get.json()) == 1

    # 12. Personalization / 13. Recommendation
    # Here we mock out the places service which requires an external API call
    from schemas import CandidatePlace, RecommendationResponse
    from services.places import PlacesService

    with patch.object(PlacesService, 'search_text') as mock_search:
        mock_search.return_value = [
            CandidatePlace(id="m1", name="Milan Spa", rating=4.8, primary_type="spa"),
            CandidatePlace(id="m2", name="Generic Place", rating=3.0, primary_type="store")
        ]

        # Test Recommendations with client_id injected
        rec_resp = client.get(f"/recommendations?client_id={client_id}", headers=headers)
        # Even with mocked candidates, if PlacesService fails it would be 503.
        # We need to mock _get_places_service

def test_recommendation_with_mock(client):
    login = client.post("/login", json={"email": "e2e@voyageiq.com", "password": "pass"})
    token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    c_resp = client.get("/clients", headers=headers)
    client_id = c_resp.json()[0]["id"]

    with patch("services.places.PlacesService.search_text") as mock_search:
        from schemas import CandidatePlace
        mock_search.return_value = [
            CandidatePlace(id="m1", name="Milan Spa", rating=4.8, primary_type="spa"),
            CandidatePlace(id="m2", name="Generic Place", rating=3.0, primary_type="store")
        ]

        # This will use the DB preferences and the client's history (Milan Trip -> finalized, rated 5)
        # We expect "Milan Spa" to score highly because it matches "spa" preference and "Milan" history.
        rec_resp = client.get(f"/recommendations?client_id={client_id}", headers=headers)
        assert rec_resp.status_code == 200
        places = rec_resp.json()["places"]
        assert len(places) > 0
        assert places[0]["name"] == "Milan Spa"
