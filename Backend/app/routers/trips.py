"""
routers/trips.py — Trip CRUD routes for the VoyageIQ API.

Routes
------
POST   /trips              — Create a new trip for the authenticated user.
GET    /trips              — List all trips belonging to the authenticated user.
GET    /trips/{trip_id}    — Retrieve a single trip (owner only).
PUT    /trips/{trip_id}    — Update a trip (owner only).
DELETE /trips/{trip_id}    — Delete a trip and its children (owner only).
"""

import logging

from typing import Optional
from fastapi import APIRouter, Depends, status, Query
from sqlalchemy.orm import Session

import crud
import models
import schemas
from deps import get_current_user, get_optional_current_user, get_db
from services.places import fetch_google_place_photo

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/trips", tags=["trips"])


def _safe_traveler_name(trip: models.Trip) -> str:
    raw = None
    if trip.client and trip.client.name:
        raw = trip.client.name
    elif trip.agent and trip.agent.name:
        raw = trip.agent.name
    if not raw:
        return "Fellow Traveler"
    raw = raw.strip()
    if raw.lower().startswith("the "):
        return raw[4:].strip() or raw
    parts = raw.split()
    if len(parts) >= 2:
        return f"{parts[0]} {parts[-1][0]}."
    return parts[0]


@router.get(
    "/community",
    response_model=list[schemas.CommunityPlanOut],
    summary="List shared community trips & itineraries created by travelers",
)
def list_community_plans(
    destination: Optional[str] = Query(None, description="Filter shared plans by destination"),
    limit: int = Query(20, ge=1, le=50),
    current_user: Optional[models.Agent] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> list[schemas.CommunityPlanOut]:
    """
    Returns sanitized public trip plans & day-by-day itineraries shared by other users.
    Never exposes emails, phone numbers, or private account data.
    """
    q = db.query(models.Trip).filter(models.Trip.is_public == True)
    if destination and destination.strip():
        q = q.filter(models.Trip.destination.ilike(f"%{destination.strip()}%"))

    trips = q.order_by(models.Trip.id.desc()).limit(limit).all()

    user_client_id = None
    if current_user and getattr(current_user, "email", None):
        cl = db.query(models.Client).filter(models.Client.email == current_user.email).first()
        user_client_id = cl.id if cl else None

    result = []
    for t in trips:
        sorted_days = sorted(t.itineraries or [], key=lambda d: d.day_number)
        # Only surface community trips that have at least 1 itinerary day or were intentionally planned/confirmed
        if not sorted_days and t.status == "draft":
            continue
        is_mine = bool(
            current_user
            and (
                t.agent_id == current_user.id
                or (user_client_id is not None and t.client_id == user_client_id)
                or (t.client and t.client.email == current_user.email)
            )
        )
        duration_days = len(sorted_days)
        if duration_days == 0 and t.start_date and t.end_date:
            duration_days = max(1, (t.end_date - t.start_date).days)
        elif duration_days == 0:
            duration_days = 3

        plan_currency = "USD"
        if getattr(t, "quote_details", None):
            try:
                import json as _json
                qd = _json.loads(t.quote_details) if isinstance(t.quote_details, str) else t.quote_details
                if isinstance(qd, dict) and qd.get("currency"):
                    plan_currency = str(qd["currency"]).strip().upper()
            except Exception:
                pass
        elif getattr(t, "quotes", None):
            q0 = t.quotes[0]
            if getattr(q0, "currency", None):
                plan_currency = str(q0.currency).strip().upper()

        result.append(
            schemas.CommunityPlanOut(
                id=t.id,
                destination=t.destination,
                duration_days=duration_days,
                budget=t.budget,
                currency=plan_currency,
                status=t.status,
                traveler_name="You" if is_mine else _safe_traveler_name(t),
                is_mine=is_mine,
                days=[
                    schemas.CommunityItineraryDayOut(
                        day_number=d.day_number,
                        title=d.title,
                        description=d.description,
                    )
                    for d in sorted_days
                ],
            )
        )
    return result


async def _ensure_trip_cover_image(db: Session, trip: models.Trip) -> None:
    """Populate and persist a real Google Places cover photo if missing or placeholder."""
    if trip.cover_image and "unsplash.com" not in trip.cover_image.lower():
        return
    if not trip.destination:
        return
    photo = await fetch_google_place_photo(trip.destination)
    if photo:
        trip.cover_image = photo
        try:
            db.commit()
            db.refresh(trip)
        except Exception:
            db.rollback()


@router.post(
    "",
    response_model=schemas.TripOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new trip",
)
async def create_trip(
    data: schemas.TripCreate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.TripOut:
    """
    Create a new trip owned by the authenticated user.

    The ``user_id`` is taken from the JWT; the client cannot supply it.

    Parameters
    ----------
    data : schemas.TripCreate
        Trip creation payload.
    current_user : models.Agent
        Injected authenticated user.
    db : Session
        Injected database session.

    Returns
    -------
    schemas.TripOut
        The newly created trip.
    """
    if (not data.cover_image or "unsplash.com" in data.cover_image.lower()) and data.destination:
        photo = await fetch_google_place_photo(data.destination)
        if photo:
            data.cover_image = photo
    return crud.create_trip(db, current_user.id, data)


@router.get(
    "",
    response_model=list[schemas.TripOut],
    summary="List all trips for the authenticated user",
)
async def list_trips(
    status_filter: Optional[str] = Query(None, alias="status", description="Filter trips by status (e.g. planned, in_review, completed)"),
    queue: Optional[bool] = Query(False, description="If true, return incoming concierge curation queue"),
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[schemas.TripOut]:
    """
    Return all trips belonging to the authenticated user, or the concierge curation queue.
    """
    trips = crud.get_trips(db, current_user.id, status=status_filter, queue=queue)
    for trip in trips:
        await _ensure_trip_cover_image(db, trip)
    logger.info("Listed %d trips for user_id=%d (queue=%s)", len(trips), current_user.id, queue)
    return trips


@router.get(
    "/{trip_id}",
    response_model=schemas.TripOut,
    summary="Retrieve a single trip",
)
async def get_trip(
    trip_id: int,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.TripOut:
    """
    Retrieve a single trip, verifying ownership or concierge queue access.
    """
    trip = crud.get_trip(db, trip_id, current_user.id)
    await _ensure_trip_cover_image(db, trip)
    logger.info("Trip retrieved: trip_id=%d user_id=%d", trip_id, current_user.id)
    return trip


@router.put(
    "/{trip_id}",
    response_model=schemas.TripOut,
    summary="Update a trip",
)
def update_trip(
    trip_id: int,
    data: schemas.TripUpdate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.TripOut:
    """
    Partially update a trip.
    """
    trip = crud.get_trip(db, trip_id, current_user.id)
    return crud.update_trip(db, trip, data)


@router.post(
    "/{trip_id}/approve",
    response_model=schemas.TripOut,
    summary="Traveler approves a curated proposal",
)
def approve_proposal(
    trip_id: int,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.TripOut:
    """
    Traveler approves the concierge proposal, confirming the journey (status -> confirmed).
    """
    trip = crud.get_trip(db, trip_id, current_user.id)
    if trip.status not in ("proposal_sent", "proposal", "in_review"):
        logger.warning("Attempted to approve trip with status '%s'", trip.status)

    crud.validate_trip_transition(trip.status, "confirmed")
    trip.status = "confirmed"

    # Accept any associated pending quotes
    for quote in trip.quotes:
        if quote.status in ("draft", "proposed"):
            quote.status = "accepted"

    crud._db_commit(db, "approve_proposal")
    db.refresh(trip)
    logger.info("Trip proposal approved: trip_id=%d", trip.id)
    return trip


@router.post(
    "/{trip_id}/claim",
    response_model=schemas.TripOut,
    summary="Concierge claims a trip from the curation queue",
)
def claim_trip(
    trip_id: int,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.TripOut:
    """
    Assigns the authenticated Travel Concierge as the managing agent for the trip.
    """
    trip = crud.get_trip(db, trip_id, current_user.id)
    trip.agent_id = current_user.id
    crud._db_commit(db, "claim_trip")
    db.refresh(trip)
    logger.info("Trip claimed by concierge: trip_id=%d agent_id=%d", trip.id, current_user.id)
    return trip


@router.delete(
    "/{trip_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a trip",
)
def delete_trip(
    trip_id: int,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """
    Delete a trip owned by the authenticated user.
    """
    trip = crud.get_trip(db, trip_id, current_user.id)
    crud.delete_trip(db, trip)

