import pytest
from fastapi.testclient import TestClient
from main import app
from database import Base, engine, SessionLocal
from models import Agent, Agency, Client, Trip, ItineraryVersion, Quote

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from deps import get_db

client = TestClient(app)

@pytest.fixture(scope="module")
def db_session():
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool
    )
    Base.metadata.create_all(bind=test_engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    db = TestingSessionLocal()

    def override_get_db():
        try:
            yield db
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    yield db
    db.close()
    Base.metadata.drop_all(bind=test_engine)
    app.dependency_overrides.clear()

@pytest.fixture(scope="module")
def setup_users(db_session):
    agency = Agency(name="Test Agency")
    db_session.add(agency)
    db_session.commit()

    agent1 = Agent(name="Agent 1", email="agent1@test.com", password_hash="hash", agency_id=agency.id)
    agent2 = Agent(name="Agent 2", email="agent2@test.com", password_hash="hash", agency_id=agency.id)
    db_session.add(agent1)
    db_session.add(agent2)
    db_session.commit()

    client1 = Client(name="Client 1", email="client1@test.com", agent_id=agent1.id, agency_id=agency.id)
    db_session.add(client1)
    db_session.commit()

    return {"agent1": agent1, "agent2": agent2, "client1": client1}

def get_auth_headers(agent_id):
    from auth import create_access_token
    token = create_access_token(agent_id)
    return {"Authorization": f"Bearer {token}"}

def test_trip_lifecycle(db_session, setup_users):
    agent1 = setup_users["agent1"]
    client1 = setup_users["client1"]
    headers = get_auth_headers(agent1.id)

    # 1. Default status is draft
    response = client.post("/trips", json={
        "client_id": client1.id,
        "destination": "Paris"
    }, headers=headers)
    assert response.status_code == 201
    trip_id = response.json()["id"]
    assert response.json()["status"] == "draft"

    # 2. Valid status update
    response = client.put(f"/trips/{trip_id}", json={
        "status": "planning"
    }, headers=headers)
    assert response.status_code == 200
    assert response.json()["status"] == "planning"

    # 3. Invalid status rejection
    response = client.put(f"/trips/{trip_id}", json={
        "status": "invalid_status"
    }, headers=headers)
    assert response.status_code == 400

    # 4. Invalid lifecycle transition rejection
    # Go to finalized
    response = client.put(f"/trips/{trip_id}", json={
        "status": "finalized"
    }, headers=headers)
    assert response.status_code == 200

    # Try to go from finalized back to draft
    response = client.put(f"/trips/{trip_id}", json={
        "status": "draft"
    }, headers=headers)
    assert response.status_code == 400
    assert "Cannot transition from finalized to draft" in response.text

def test_trip_authorization(db_session, setup_users):
    agent1 = setup_users["agent1"]
    agent2 = setup_users["agent2"]
    client1 = setup_users["client1"]

    headers1 = get_auth_headers(agent1.id)
    headers2 = get_auth_headers(agent2.id)

    # Agent 1 creates trip for Client 1
    response = client.post("/trips", json={
        "client_id": client1.id,
        "destination": "London"
    }, headers=headers1)
    assert response.status_code == 201
    trip_id = response.json()["id"]

    # Agent 2 tries to access trip
    response = client.get(f"/trips/{trip_id}", headers=headers2)
    assert response.status_code == 404  # Unauthorized/NotFound

def test_itinerary_versioning(db_session, setup_users):
    agent1 = setup_users["agent1"]
    client1 = setup_users["client1"]

    trip = Trip(agent_id=agent1.id, client_id=client1.id, destination="Rome", status="draft")
    db_session.add(trip)
    db_session.commit()

    from crud import create_itinerary_version, get_itinerary_versions
    from schemas import ItineraryVersionCreate
    import pytest
    from fastapi import HTTPException

    # 1. First version creation
    v1_data = ItineraryVersionCreate(version_number=1, is_active=True, revision_reason="Initial draft")
    v1 = create_itinerary_version(db_session, agent1.id, trip.id, v1_data)
    assert v1.version_number == 1
    assert v1.is_active == True

    # 2. Second version increments correctly and becomes active
    v2_data = ItineraryVersionCreate(version_number=2, is_active=True, revision_reason="Client requested changes")
    v2 = create_itinerary_version(db_session, agent1.id, trip.id, v2_data)

    # 3. Previous versions remain accessible and only intended is active
    db_session.refresh(v1)
    assert v1.is_active == False
    assert v2.is_active == True
    assert v2.version_number == 2

    versions = get_itinerary_versions(db_session, trip.id)
    assert len(versions) == 2

    # 4. Duplicate version numbers cannot occur
    with pytest.raises(HTTPException):
        create_itinerary_version(db_session, agent1.id, trip.id, ItineraryVersionCreate(version_number=2))


def test_quote_lifecycle(db_session, setup_users):
    agent1 = setup_users["agent1"]
    client1 = setup_users["client1"]
    headers = get_auth_headers(agent1.id)

    # 1. Quote creation
    response = client.post("/quotes", json={
        "client_id": client1.id,
        "total_price": 1000.50,
        "currency": "EUR"
    }, headers=headers)
    assert response.status_code == 201
    quote_id = response.json()["id"]
    assert response.json()["status"] == "draft"
    assert response.json()["total_price"] == 1000.50
    assert response.json()["currency"] == "EUR"

    # 2. Quote state changes
    response = client.put(f"/quotes/{quote_id}", json={
        "status": "proposed"
    }, headers=headers)
    assert response.status_code == 200

    response = client.put(f"/quotes/{quote_id}", json={
        "status": "rejected"
    }, headers=headers)
    assert response.status_code == 200

    # 3. Invalid quote state rejection
    response = client.put(f"/quotes/{quote_id}", json={
        "status": "accepted"
    }, headers=headers)
    assert response.status_code == 400
    assert "Cannot transition from rejected to accepted" in response.text


def test_concierge_workflow_and_review_analytics(db_session, setup_users):
    agent1 = setup_users["agent1"] # Concierge
    agent2 = setup_users["agent2"] # Traveler
    traveler_headers = get_auth_headers(agent2.id)
    concierge_headers = get_auth_headers(agent1.id)

    # 1. Traveler creates trip without specifying client_id (self-planning)
    res = client.post("/trips", json={
        "destination": "Kyoto",
        "budget": 5000,
        "status": "in_review"
    }, headers=traveler_headers)
    assert res.status_code == 201
    trip = res.json()
    trip_id = trip["id"]
    assert trip["status"] == "in_review"
    assert trip["destination"] == "Kyoto"

    # 2. Concierge queries the curation queue
    res_queue = client.get("/trips?queue=true", headers=concierge_headers)
    assert res_queue.status_code == 200
    queue_trips = res_queue.json()
    assert any(t["id"] == trip_id for t in queue_trips)

    # 3. Concierge claims the trip
    res_claim = client.post(f"/trips/{trip_id}/claim", headers=concierge_headers)
    assert res_claim.status_code == 200
    assert res_claim.json()["agent_id"] == agent1.id

    # 4. Concierge attaches tiered quote & sends proposal
    res_quote = client.post("/quotes", json={
        "client_id": trip["client_id"],
        "trip_id": trip_id,
        "total_price": 4200.0,
        "status": "proposed",
        "details": '{"tier": "VIP Bespoke", "perks": ["Tea Ceremony", "Private Chauffeur"]}'
    }, headers=concierge_headers)
    assert res_quote.status_code == 201

    res_send = client.put(f"/trips/{trip_id}", json={
        "status": "proposal_sent"
    }, headers=concierge_headers)
    assert res_send.status_code == 200
    assert res_send.json()["status"] == "proposal_sent"

    # 5. Traveler approves proposal
    res_approve = client.post(f"/trips/{trip_id}/approve", headers=traveler_headers)
    assert res_approve.status_code == 200
    assert res_approve.json()["status"] == "confirmed"

    # 6. Traveler submits structured review
    res_rev = client.post("/reviews", json={
        "destination": "Kyoto",
        "rating": 5,
        "review_text": "Deep Cultural Immersion and Relaxing & Peaceful. Highlight: Private Tea Master.",
        "trip_id": trip_id,
        "client_id": trip["client_id"]
    }, headers=traveler_headers)
    assert res_rev.status_code == 201

    # 7. Concierge checks review analytics
    res_analytics = client.get("/reviews/analytics", headers=concierge_headers)
    assert res_analytics.status_code == 200
    analytics = res_analytics.json()
    assert analytics["total_reviews"] >= 1
    assert analytics["average_rating"] >= 4.0
    assert "Deep Cultural Immersion" in analytics["vibe_distribution"]

