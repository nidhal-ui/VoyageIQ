"""
crud.py — Database CRUD operations for the VoyageIQ API.

This module is a pure database layer: it contains only SQLAlchemy ORM
operations and raises ``HTTPException`` for resource-not-found and
authorization failures.  It has no knowledge of HTTP request/response
structures beyond those exceptions.

All write operations (create / update / delete) commit and refresh within
the function so that callers receive fully-hydrated ORM objects.
"""

import json
import logging
from datetime import datetime
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

import models
import schemas

logger = logging.getLogger(__name__)

TRIP_STATES = {
    "draft", "planned", "planning", "in_review", "proposal", "proposal_sent",
    "confirmed", "awaiting_changes", "finalized", "completed", "cancelled"
}

QUOTE_STATES = {"draft", "proposed", "accepted", "rejected", "expired"}

def validate_trip_transition(old_state: str, new_state: str):
    if new_state not in TRIP_STATES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Invalid trip status: {new_state}")
    if old_state:
        if old_state == "finalized" and new_state in {"draft", "planning"}:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Cannot transition from finalized to {new_state}")
        if old_state == "cancelled" and new_state in {"planning", "proposal"}:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Cannot transition from cancelled to {new_state}")

def validate_quote_transition(old_state: str, new_state: str):
    if new_state not in QUOTE_STATES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Invalid quote status: {new_state}")
    if old_state:
        if old_state == "rejected" and new_state == "accepted":
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cannot transition from rejected to accepted")
        if old_state == "accepted" and new_state == "draft":
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cannot transition from accepted to draft")
        if old_state == "expired" and new_state in {"draft", "proposed"}:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Cannot transition from expired to {new_state}")


# ---------------------------------------------------------------------------
# Internal helper
# ---------------------------------------------------------------------------

def _db_commit(db: Session, context: str) -> None:
    """
    Commit the current transaction and re-raise any SQLAlchemy errors as a
    generic 500 after rolling back and logging the technical detail.

    Parameters
    ----------
    db : Session
        The active database session.
    context : str
        A short description of the operation (used only in the log message).

    Raises
    ------
    HTTPException
        500 if the commit fails.
    """
    try:
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        logger.error("Database error during %s: %s", context, exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="A database error occurred. Please try again.",
        )


# ===========================================================================
# User
# ===========================================================================

def get_user(db: Session, user_id: int) -> models.Agent:
    """
    Retrieve a user by primary key.

    Parameters
    ----------
    db : Session
        Active database session.
    user_id : int
        The user's primary key.

    Returns
    -------
    models.Agent
        The found user object.

    Raises
    ------
    HTTPException
        404 if no user with ``user_id`` exists.
    """
    user = db.query(models.Agent).filter(models.Agent.id == user_id).first()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return user


def update_user(
    db: Session,
    user: models.Agent,
    data: schemas.UserUpdate,
    hash_fn,
) -> models.Agent:
    """
    Apply partial updates to a user's profile.

    Only fields explicitly supplied in ``data`` (i.e. not ``None``) are
    written.  Passwords are hashed via ``hash_fn`` before storage.

    Parameters
    ----------
    db : Session
        Active database session.
    user : models.Agent
        The ORM user object to update (already loaded).
    data : schemas.UserUpdate
        Partial update payload.
    hash_fn : callable
        Function that accepts a plain-text password and returns its hash
        (imported from ``auth`` by the caller to avoid circular imports).

    Returns
    -------
    models.Agent
        The updated and refreshed user object.
    """
    if data.name is not None:
        user.name = data.name
    if data.password is not None:
        user.password_hash = hash_fn(data.password)

    _db_commit(db, "update_user")
    db.refresh(user)
    logger.info("User profile updated: user_id=%d", user.id)
    return user


def get_user_by_email(db: Session, email: str) -> Optional[models.Agent]:
    """
    Retrieve a user by email address.
    """
    return db.query(models.Agent).filter(models.Agent.email == email).first()


def create_password_reset_token(
    db: Session, user_id: int, token: str, expires_at: datetime
) -> models.PasswordResetToken:
    """
    Create a new password reset token in the database.
    """
    reset_token = models.PasswordResetToken(
        agent_id=user_id,
        token=token,
        expires_at=expires_at,
    )
    db.add(reset_token)
    _db_commit(db, "create_password_reset_token")
    db.refresh(reset_token)
    logger.info("Password reset token created for user_id=%d", user_id)
    return reset_token


def get_password_reset_token(db: Session, token: str) -> Optional[models.PasswordResetToken]:
    """
    Retrieve a password reset token by its token string.
    """
    return db.query(models.PasswordResetToken).filter(models.PasswordResetToken.token == token).first()


def mark_token_used(db: Session, reset_token: models.PasswordResetToken) -> None:
    """
    Mark a password reset token as used.
    """
    reset_token.is_used = True
    _db_commit(db, "mark_token_used")
    db.refresh(reset_token)
    logger.info("Password reset token marked as used: token_id=%d", reset_token.id)


def update_user_password(db: Session, user: models.Agent, new_password: str, hash_fn) -> models.Agent:
    """
    Update a user's password directly (used for password reset flow).
    """
    user.password_hash = hash_fn(new_password)
    _db_commit(db, "update_user_password")
    db.refresh(user)
    logger.info("Password reset for user_id=%d", user.id)
    return user


def delete_user(db: Session, user: models.Agent) -> None:
    """
    Permanently delete a user account and cascade all associated data:
    saved wishlist tours, preferences, reset tokens, clients, trips, quotes, and reviews.
    """
    user_id = user.id
    user_email = user.email

    # 1. Delete saved tours / wishlist
    db.query(models.SavedTour).filter(models.SavedTour.user_id == user_id).delete(synchronize_session=False)

    # 2. Delete preferences
    db.query(models.AgentPreference).filter(models.AgentPreference.agent_id == user_id).delete(synchronize_session=False)

    # 3. Delete reset tokens
    db.query(models.PasswordResetToken).filter(models.PasswordResetToken.agent_id == user_id).delete(synchronize_session=False)

    # 4. Find client associated with this user's email and cascade
    client = db.query(models.Client).filter(models.Client.email == user_email).first()
    if client:
        db.delete(client)

    # 5. If agent has clients managed by them
    managed_clients = db.query(models.Client).filter(models.Client.agent_id == user_id).all()
    for mc in managed_clients:
        db.delete(mc)

    # 6. Delete trips managed by this user
    managed_trips = db.query(models.Trip).filter(models.Trip.agent_id == user_id).all()
    for mt in managed_trips:
        db.delete(mt)

    # 7. Delete quotes managed by this user
    db.query(models.Quote).filter(models.Quote.agent_id == user_id).delete(synchronize_session=False)

    # 8. Delete user record (PostgreSQL ON DELETE CASCADE also catches any remaining links)
    db.delete(user)
    _db_commit(db, "delete_user")
    logger.info("User deleted: user_id=%d email=%s", user_id, user_email)


# ===========================================================================
# UserPreference
# ===========================================================================

def get_preference(db: Session, user_id: int) -> Optional[models.AgentPreference]:
    """
    Return the preference record for the given user, or ``None`` if absent.

    Parameters
    ----------
    db : Session
        Active database session.
    user_id : int
        The owning user's primary key.

    Returns
    -------
    Optional[models.AgentPreference]
        The preference record, or ``None``.
    """
    return (
        db.query(models.AgentPreference)
        .filter(models.AgentPreference.agent_id == user_id)
        .first()
    )


def upsert_preference(
    db: Session,
    user_id: int,
    data: schemas.PreferenceCreate | schemas.PreferenceUpdate,
) -> models.AgentPreference:
    """
    Create or update the user's preference record (upsert).

    If a ``AgentPreference`` row already exists for ``user_id``, it is updated
    in-place.  Otherwise a new row is inserted.  Only non-``None`` fields in
    ``data`` are applied.

    Parameters
    ----------
    db : Session
        Active database session.
    user_id : int
        The owning user's primary key.
    data : PreferenceCreate | PreferenceUpdate
        The fields to write.

    Returns
    -------
    models.AgentPreference
        The created or updated preference record.
    """
    pref = get_preference(db, user_id)

    if pref is None:
        pref = models.AgentPreference(agent_id=user_id)
        db.add(pref)
        logger.info("Creating new preferences for user_id=%d", user_id)
    else:
        logger.info("Updating preferences for user_id=%d", user_id)

    update_data = data.model_dump(exclude_none=True)
    for field, value in update_data.items():
        if field in ("home_location", "home_currency"):
            continue
        setattr(pref, field, value)

    if "home_location" in data.model_fields_set:
        raw_loc = (data.home_location or "").strip() if data.home_location else ""
        if not raw_loc:
            pref.home_location = None
            pref.home_currency = None
        else:
            from services.location_currency import infer_currency_from_location
            canonical_loc, inferred_curr = infer_currency_from_location(raw_loc, resolve_with_places=True)
            pref.home_location = canonical_loc or raw_loc
            explicit_curr = data.home_currency.strip().upper() if data.home_currency else None
            # Let backend Places-resolved country currency override a generic USD fallback
            if inferred_curr and inferred_curr != "USD":
                pref.home_currency = inferred_curr
            else:
                pref.home_currency = explicit_curr or inferred_curr
    elif "home_currency" in data.model_fields_set:
        pref.home_currency = data.home_currency.strip().upper() if data.home_currency else None

    _db_commit(db, "upsert_preference")
    db.refresh(pref)
    return pref


# ===========================================================================
# Client
# ===========================================================================

def create_client(
    db: Session,
    agent: models.Agent,
    data: schemas.ClientCreate,
) -> models.Client:
    """Create a new client for the agent."""
    client = models.Client(
        agency_id=agent.agency_id,
        agent_id=agent.id,
        name=data.name,
        email=data.email,
        phone=data.phone,
    )
    db.add(client)
    _db_commit(db, "create_client")
    db.refresh(client)
    logger.info("Client created: client_id=%d agent_id=%d", client.id, agent.id)
    return client

def get_clients(db: Session, agent_id: int) -> list[models.Client]:
    """Return all clients belonging to the given agent."""
    return (
        db.query(models.Client)
        .filter(models.Client.agent_id == agent_id)
        .order_by(models.Client.id)
        .all()
    )

def get_client(db: Session, client_id: int, agent_id: int) -> models.Client:
    """Retrieve a single client, enforcing ownership."""
    client = (
        db.query(models.Client)
        .filter(models.Client.id == client_id, models.Client.agent_id == agent_id)
        .first()
    )
    if client is None:
        logger.warning(
            "Client not found or access denied: client_id=%d agent_id=%d", client_id, agent_id
        )
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
    return client

def update_client(
    db: Session,
    client: models.Client,
    data: schemas.ClientUpdate,
) -> models.Client:
    """Apply partial updates to a client."""
    update_data = data.model_dump(exclude_none=True)
    for field, value in update_data.items():
        setattr(client, field, value)

    _db_commit(db, "update_client")
    db.refresh(client)
    logger.info("Client updated: client_id=%d", client.id)
    return client

def delete_client(db: Session, client: models.Client) -> None:
    """Delete a client and all cascaded child records."""
    client_id = client.id
    db.delete(client)
    _db_commit(db, "delete_client")
    logger.info("Client deleted: client_id=%d", client_id)

# ===========================================================================
# Trip
# ===========================================================================

def create_trip(
    db: Session,
    user_id: int,
    data: schemas.TripCreate,
) -> models.Trip:
    """
    Create a new trip owned by the given user.

    Parameters
    ----------
    db : Session
        Active database session.
    user_id : int
        The authenticated user's primary key; assigned as the trip owner.
    data : schemas.TripCreate
        Trip creation payload.

    Returns
    -------
    models.Trip
        The newly created trip record.
    """
    client_id = data.client_id
    if client_id is not None:
        client = db.query(models.Client).filter(models.Client.id == client_id).first()
        if not client:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
        if client.agent_id != user_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Client does not belong to this agent")
    else:
        user = db.query(models.Agent).filter(models.Agent.id == user_id).first()
        if not user:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        client = db.query(models.Client).filter(models.Client.email == user.email).first()
        if not client:
            client = models.Client(
                agency_id=user.agency_id,
                agent_id=user.id,
                name=user.name,
                email=user.email,
            )
            db.add(client)
            _db_commit(db, "auto_create_traveler_client")
            db.refresh(client)
        client_id = client.id

    validate_trip_transition(None, data.status)

    trip = models.Trip(
        agent_id=user_id,
        client_id=client_id,
        destination=data.destination,
        start_date=data.start_date,
        end_date=data.end_date,
        budget=data.budget,
        status=data.status,
        is_public=data.is_public if data.is_public is not None else True,
        cover_image=data.cover_image,
        selected_stay=json.dumps(data.selected_stay) if data.selected_stay is not None else None,
        quote_details=json.dumps(data.quote_details) if data.quote_details is not None else None,
    )
    db.add(trip)
    _db_commit(db, "create_trip")
    db.refresh(trip)
    logger.info("Trip created: trip_id=%d user_id=%d", trip.id, user_id)
    return trip


def get_trips(
    db: Session,
    user_id: int,
    status: Optional[str] = None,
    queue: bool = False,
) -> list[models.Trip]:
    """
    Return all trips belonging to the given user or matching the curation queue.

    Parameters
    ----------
    db : Session
        Active database session.
    user_id : int
        The owning user's primary key.
    status : Optional[str]
        Optional status string to filter trips by (e.g., 'completed').
    queue : bool
        If True, return all trips pending concierge review across the platform.

    Returns
    -------
    list[models.Trip]
        All trips belonging to the user or matching the queue.
    """
    if queue or (status and status.lower() == "in_review"):
        return (
            db.query(models.Trip)
            .filter(models.Trip.status.ilike("in_review"))
            .order_by(models.Trip.id.desc())
            .all()
        )

    user = db.query(models.Agent).filter(models.Agent.id == user_id).first()
    user_email = getattr(user, "email", None)
    client = db.query(models.Client).filter(models.Client.email == user_email).first() if user_email else None
    client_id = getattr(client, "id", -1)

    query = db.query(models.Trip).filter(
        (models.Trip.agent_id == user_id) | (models.Trip.client_id == client_id)
    )
    if status:
        query = query.filter(models.Trip.status.ilike(status))

    return query.order_by(models.Trip.id.desc()).all()


def get_trip(db: Session, trip_id: int, user_id: int) -> models.Trip:
    """
    Retrieve a single trip, allowing access if owned by the user, belonging to the client,
    or currently in review queue for concierges.

    Parameters
    ----------
    db : Session
        Active database session.
    trip_id : int
        Primary key of the requested trip.
    user_id : int
        Primary key of the authenticated user.

    Returns
    -------
    models.Trip
        The requested trip.

    Raises
    ------
    HTTPException
        404 if the trip does not exist or is not accessible.
    """
    user = db.query(models.Agent).filter(models.Agent.id == user_id).first()
    user_email = getattr(user, "email", None)
    client = db.query(models.Client).filter(models.Client.email == user_email).first() if user_email else None
    client_id = getattr(client, "id", -1)

    trip = (
        db.query(models.Trip)
        .filter(
            models.Trip.id == trip_id,
            (models.Trip.agent_id == user_id)
            | (models.Trip.client_id == client_id)
            | (models.Trip.status.ilike("in_review"))
        )
        .first()
    )
    if trip is None:
        logger.warning(
            "Trip not found or access denied: trip_id=%d user_id=%d", trip_id, user_id
        )
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
    return trip



def update_trip(
    db: Session,
    trip: models.Trip,
    data: schemas.TripUpdate,
) -> models.Trip:
    """
    Apply partial updates to a trip.

    Parameters
    ----------
    db : Session
        Active database session.
    trip : models.Trip
        The ORM trip object to update (already loaded and ownership-verified).
    data : schemas.TripUpdate
        Partial update payload.

    Returns
    -------
    models.Trip
        The updated and refreshed trip.
    """
    update_data = data.model_dump(exclude_none=True)
    if "status" in update_data:
        validate_trip_transition(trip.status, update_data["status"])

    for field, value in update_data.items():
        if field in ("selected_stay", "quote_details") and isinstance(value, dict):
            setattr(trip, field, json.dumps(value))
        else:
            setattr(trip, field, value)

    if "selected_stay" in data.model_fields_set and data.selected_stay is None:
        trip.selected_stay = None

    if trip.start_date and trip.end_date and trip.end_date < trip.start_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="End date cannot be earlier than start date.",
        )

    _db_commit(db, "update_trip")
    db.refresh(trip)
    logger.info("Trip updated: trip_id=%d", trip.id)
    return trip


def delete_trip(db: Session, trip: models.Trip) -> None:
    """
    Delete a trip and all cascaded child records.

    SQLAlchemy cascade rules on ``Trip`` handle deletion of related
    ``Itinerary`` and ``Review`` rows automatically.

    Parameters
    ----------
    db : Session
        Active database session.
    trip : models.Trip
        The ORM trip object to delete (already loaded and ownership-verified).
    """
    trip_id = trip.id
    db.delete(trip)
    _db_commit(db, "delete_trip")
    logger.info("Trip deleted: trip_id=%d", trip_id)


# ===========================================================================
# Itinerary
# ===========================================================================

def create_itinerary(
    db: Session,
    trip_id: int,
    data: schemas.ItineraryCreate,
) -> models.Itinerary:
    """
    Create a new itinerary day for the specified trip.

    Ownership of the trip must be verified by the caller before invoking
    this function.

    Parameters
    ----------
    db : Session
        Active database session.
    trip_id : int
        Primary key of the parent trip.
    data : schemas.ItineraryCreate
        Itinerary creation payload.

    Returns
    -------
    models.Itinerary
        The newly created itinerary record.
    """
    itinerary = models.Itinerary(
        trip_id=trip_id,
        version_id=getattr(data, 'version_id', None),
        day_number=data.day_number,
        title=data.title,
        description=data.description,
    )
    db.add(itinerary)
    _db_commit(db, "create_itinerary")
    db.refresh(itinerary)
    logger.info(
        "Itinerary created: itinerary_id=%d trip_id=%d", itinerary.id, trip_id
    )
    return itinerary


def get_itineraries(db: Session, trip_id: int) -> list[models.Itinerary]:
    """
    Return all itinerary days for the specified trip, ordered by day number.

    Ownership of the trip must be verified by the caller before invoking
    this function.

    Parameters
    ----------
    db : Session
        Active database session.
    trip_id : int
        Primary key of the parent trip.

    Returns
    -------
    list[models.Itinerary]
        Ordered list of itinerary records.
    """
    return (
        db.query(models.Itinerary)
        .filter(models.Itinerary.trip_id == trip_id)
        .order_by(models.Itinerary.day_number)
        .all()
    )


def get_itinerary(
    db: Session,
    itinerary_id: int,
    trip_id: int,
) -> models.Itinerary:
    """
    Retrieve a single itinerary day, scoped to the given trip.

    Parameters
    ----------
    db : Session
        Active database session.
    itinerary_id : int
        Primary key of the requested itinerary record.
    trip_id : int
        Primary key of the parent trip (ownership already verified by caller).

    Returns
    -------
    models.Itinerary
        The requested itinerary record.

    Raises
    ------
    HTTPException
        404 if the record does not exist within the given trip.
    """
    itinerary = (
        db.query(models.Itinerary)
        .filter(
            models.Itinerary.id == itinerary_id,
            models.Itinerary.trip_id == trip_id,
        )
        .first()
    )
    if itinerary is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Itinerary not found"
        )
    return itinerary


def update_itinerary(
    db: Session,
    itinerary: models.Itinerary,
    data: schemas.ItineraryUpdate,
) -> models.Itinerary:
    """
    Apply partial updates to an itinerary day.

    Parameters
    ----------
    db : Session
        Active database session.
    itinerary : models.Itinerary
        The ORM itinerary object to update (already loaded).
    data : schemas.ItineraryUpdate
        Partial update payload.

    Returns
    -------
    models.Itinerary
        The updated and refreshed itinerary record.
    """
    update_data = data.model_dump(exclude_none=True)
    for field, value in update_data.items():
        setattr(itinerary, field, value)

    _db_commit(db, "update_itinerary")
    db.refresh(itinerary)
    logger.info("Itinerary updated: itinerary_id=%d", itinerary.id)
    return itinerary


def delete_itinerary(db: Session, itinerary: models.Itinerary) -> None:
    """
    Delete a single itinerary day.

    Parameters
    ----------
    db : Session
        Active database session.
    itinerary : models.Itinerary
        The ORM itinerary object to delete (already loaded).
    """
    itinerary_id = itinerary.id
    db.delete(itinerary)
    _db_commit(db, "delete_itinerary")
    logger.info("Itinerary deleted: itinerary_id=%d", itinerary_id)


def create_itinerary_version(
    db: Session,
    user_id: int,
    trip_id: int,
    data: schemas.ItineraryVersionCreate
) -> models.ItineraryVersion:
    # Set other versions for this trip to inactive if this one is active
    if data.is_active:
        db.query(models.ItineraryVersion).filter(models.ItineraryVersion.trip_id == trip_id).update({"is_active": False})

    # Check for duplicate version_number
    existing = db.query(models.ItineraryVersion).filter(
        models.ItineraryVersion.trip_id == trip_id,
        models.ItineraryVersion.version_number == data.version_number
    ).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Version number already exists")

    version = models.ItineraryVersion(
        trip_id=trip_id,
        version_number=data.version_number,
        is_active=data.is_active,
        created_by=user_id,
        revision_reason=data.revision_reason,
    )
    db.add(version)
    _db_commit(db, "create_itinerary_version")
    db.refresh(version)
    return version

def get_itinerary_versions(db: Session, trip_id: int) -> list[models.ItineraryVersion]:
    return (
        db.query(models.ItineraryVersion)
        .filter(models.ItineraryVersion.trip_id == trip_id)
        .order_by(models.ItineraryVersion.version_number)
        .all()
    )


# ===========================================================================
# Review
# ===========================================================================

def create_review(
    db: Session,
    user_id: int,
    data: schemas.ReviewCreate,
) -> models.Review:
    """
    Create a new review owned by the given user.

    Parameters
    ----------
    db : Session
        Active database session.
    user_id : int
        The authenticated user's primary key.
    data : schemas.ReviewCreate
        Review creation payload.

    Returns
    -------
    models.Review
        The newly created review record.
    """
    resolved_client_id = data.client_id
    user = db.query(models.Agent).filter(models.Agent.id == user_id).first()
    user_client = db.query(models.Client).filter(models.Client.email == user.email).first() if user else None

    if data.trip_id:
        trip = db.query(models.Trip).filter(models.Trip.id == data.trip_id).first()
        if not trip:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Trip not found")
        # Allowed if user is the managing concierge OR user is the traveler client
        is_managing_concierge = (trip.agent_id == user_id)
        is_traveler = (user_client and trip.client_id == user_client.id)
        if not (is_managing_concierge or is_traveler):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Trip does not belong to this user")
        if not resolved_client_id:
            resolved_client_id = trip.client_id
        elif trip.client_id != resolved_client_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Trip does not belong to this client")

    if not resolved_client_id:
        if user_client:
            resolved_client_id = user_client.id
        else:
            client = models.Client(
                agency_id=user.agency_id if user else 1,
                agent_id=user_id,
                name=user.name if user else "Traveler",
                email=user.email if user else f"traveler_{user_id}@voyageiq.com",
            )
            db.add(client)
            db.flush()
            resolved_client_id = client.id
    else:
        client = db.query(models.Client).filter(models.Client.id == resolved_client_id).first()
        if not client:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
        is_client_self = (user and client.email == user.email)
        is_client_agent = (client.agent_id == user_id)
        manages_trip = (data.trip_id and db.query(models.Trip).filter(models.Trip.id == data.trip_id, models.Trip.agent_id == user_id).first() is not None)
        if not (is_client_self or is_client_agent or manages_trip):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Client does not belong to this user")

    review = models.Review(
        client_id=resolved_client_id,
        trip_id=data.trip_id,
        destination=data.destination,
        rating=data.rating,
        review_text=data.review_text,
    )
    db.add(review)
    _db_commit(db, "create_review")
    db.refresh(review)
    logger.info("Review created: review_id=%d user_id=%d", review.id, user_id)
    return review


def get_reviews(db: Session, user_id: int) -> list[models.Review]:
    """
    Return all reviews associated with the user (as author or managing concierge).

    Parameters
    ----------
    db : Session
        Active database session.
    user_id : int
        The owning user's primary key.

    Returns
    -------
    list[models.Review]
        All reviews belonging to the user.
    """
    user = db.query(models.Agent).filter(models.Agent.id == user_id).first()
    user_client = db.query(models.Client).filter(models.Client.email == user.email).first() if user else None
    client_id = user_client.id if user_client else -1

    return (
        db.query(models.Review)
        .outerjoin(models.Client, models.Review.client_id == models.Client.id)
        .outerjoin(models.Trip, models.Review.trip_id == models.Trip.id)
        .filter(
            (models.Review.client_id == client_id)
            | (models.Client.agent_id == user_id)
            | (models.Trip.agent_id == user_id)
        )
        .order_by(models.Review.id.desc())
        .all()
    )


def get_review(db: Session, review_id: int, user_id: int) -> models.Review:
    """
    Retrieve a single review, enforcing ownership or concierge access.

    Parameters
    ----------
    db : Session
        Active database session.
    review_id : int
        Primary key of the requested review.
    user_id : int
        Primary key of the authenticated user.

    Returns
    -------
    models.Review
        The requested review.

    Raises
    ------
    HTTPException
        404 if the review does not exist or is not accessible.
    """
    user = db.query(models.Agent).filter(models.Agent.id == user_id).first()
    user_client = db.query(models.Client).filter(models.Client.email == user.email).first() if user else None
    client_id = user_client.id if user_client else -1

    review = (
        db.query(models.Review)
        .outerjoin(models.Client, models.Review.client_id == models.Client.id)
        .outerjoin(models.Trip, models.Review.trip_id == models.Trip.id)
        .filter(
            models.Review.id == review_id,
            (models.Review.client_id == client_id)
            | (models.Client.agent_id == user_id)
            | (models.Trip.agent_id == user_id)
        )
        .first()
    )
    if review is None:
        logger.warning(
            "Review not found or access denied: review_id=%d user_id=%d",
            review_id,
            user_id,
        )
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Review not found"
        )
    return review



def update_review(
    db: Session,
    review: models.Review,
    data: schemas.ReviewUpdate,
) -> models.Review:
    """
    Apply partial updates to a review.

    Parameters
    ----------
    db : Session
        Active database session.
    review : models.Review
        The ORM review object to update (already loaded and ownership-verified).
    data : schemas.ReviewUpdate
        Partial update payload.

    Returns
    -------
    models.Review
        The updated and refreshed review record.
    """
    update_data = data.model_dump(exclude_none=True)
    for field, value in update_data.items():
        setattr(review, field, value)

    _db_commit(db, "update_review")
    db.refresh(review)
    logger.info("Review updated: review_id=%d", review.id)
    return review


def delete_review(db: Session, review: models.Review) -> None:
    """
    Delete a single review.

    Parameters
    ----------
    db : Session
        Active database session.
    review : models.Review
        The ORM review object to delete (already loaded and ownership-verified).
    """
    review_id = review.id
    db.delete(review)
    _db_commit(db, "delete_review")
    logger.info("Review deleted: review_id=%d", review_id)


# ===========================================================================
# Quote
# ===========================================================================

def create_quote(
    db: Session,
    user_id: int,
    data: schemas.QuoteCreate,
) -> models.Quote:
    """
    Create a new quote owned by the given agent.

    Parameters
    ----------
    db : Session
        Active database session.
    user_id : int
        The authenticated agent's primary key.
    data : schemas.QuoteCreate
        Quote creation payload.

    Returns
    -------
    models.Quote
        The newly created quote record.
    """
    client = db.query(models.Client).filter(models.Client.id == data.client_id).first()
    if not client:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Client not found")
    if client.agent_id != user_id:
        # Allow if this agent is the assigned concierge managing the trip
        trip = db.query(models.Trip).filter(models.Trip.id == data.trip_id).first() if data.trip_id else None
        if not (trip and trip.agent_id == user_id):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Client does not belong to this agent")


    agent = db.query(models.Agent).filter(models.Agent.id == user_id).first()

    validate_quote_transition(None, data.status)

    quote = models.Quote(
        agency_id=agent.agency_id,
        agent_id=user_id,
        client_id=data.client_id,
        trip_id=data.trip_id,
        total_price=data.total_price,
        base_cost=data.base_cost,
        markup_percentage=data.markup_percentage,
        currency=data.currency,
        status=data.status,
        details=data.details,
    )
    db.add(quote)
    _db_commit(db, "create_quote")
    db.refresh(quote)
    logger.info("Quote created: quote_id=%d agent_id=%d", quote.id, user_id)
    return quote


def get_quotes(db: Session, user_id: int) -> list[models.Quote]:
    """Return all quotes belonging to the given agent."""
    return (
        db.query(models.Quote)
        .filter(models.Quote.agent_id == user_id)
        .order_by(models.Quote.id.desc())
        .all()
    )


def get_quote(db: Session, quote_id: int, user_id: int) -> models.Quote:
    """Retrieve a single quote, enforcing ownership."""
    quote = (
        db.query(models.Quote)
        .filter(models.Quote.id == quote_id, models.Quote.agent_id == user_id)
        .first()
    )
    if quote is None:
        logger.warning(
            "Quote not found or access denied: quote_id=%d user_id=%d", quote_id, user_id
        )
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quote not found")
    return quote


def update_quote(
    db: Session,
    quote: models.Quote,
    data: schemas.QuoteUpdate,
) -> models.Quote:
    """Apply partial updates to a quote."""
    update_data = data.model_dump(exclude_none=True)
    if "status" in update_data:
        validate_quote_transition(quote.status, update_data["status"])

    for field, value in update_data.items():
        setattr(quote, field, value)

    _db_commit(db, "update_quote")
    db.refresh(quote)
    logger.info("Quote updated: quote_id=%d", quote.id)
    return quote


def delete_quote(db: Session, quote: models.Quote) -> None:
    """Delete a single quote."""
    quote_id = quote.id
    db.delete(quote)
    _db_commit(db, "delete_quote")
    logger.info("Quote deleted: quote_id=%d", quote_id)


# ---------------------------------------------------------------------------
# Saved / Wishlist Tours
# ---------------------------------------------------------------------------

def get_user_saved_tours(db: Session, user_id: int) -> list[models.SavedTour]:
    """Retrieve all saved wishlist tours for a specific user."""
    return (
        db.query(models.SavedTour)
        .filter(models.SavedTour.user_id == user_id)
        .order_by(models.SavedTour.created_at.desc())
        .all()
    )


def add_user_saved_tour(db: Session, user_id: int, data: schemas.SavedTourCreate) -> models.SavedTour:
    """Save/bookmark a tour for a user."""
    existing = (
        db.query(models.SavedTour)
        .filter(models.SavedTour.user_id == user_id, models.SavedTour.tour_id == data.tour_id)
        .first()
    )
    if existing:
        for k, v in data.model_dump(exclude_unset=True).items():
            setattr(existing, k, v)
        _db_commit(db, "update_saved_tour")
        db.refresh(existing)
        return existing

    record = models.SavedTour(user_id=user_id, **data.model_dump())
    db.add(record)
    _db_commit(db, "add_saved_tour")
    db.refresh(record)
    logger.info("Saved tour added for user_id=%d: tour_id=%s", user_id, data.tour_id)
    return record


def remove_user_saved_tour(db: Session, user_id: int, tour_id: str) -> bool:
    """Remove a saved tour from a user's wishlist."""
    record = (
        db.query(models.SavedTour)
        .filter(models.SavedTour.user_id == user_id, models.SavedTour.tour_id == tour_id)
        .first()
    )
    if not record:
        return False
    db.delete(record)
    _db_commit(db, "remove_saved_tour")
    logger.info("Saved tour removed for user_id=%d: tour_id=%s", user_id, tour_id)
    return True


def toggle_user_saved_tour(db: Session, user_id: int, data: schemas.SavedTourCreate) -> tuple[bool, list[models.SavedTour]]:
    """Toggle saved status of a tour for a user."""
    existing = (
        db.query(models.SavedTour)
        .filter(models.SavedTour.user_id == user_id, models.SavedTour.tour_id == data.tour_id)
        .first()
    )
    if existing:
        db.delete(existing)
        _db_commit(db, "toggle_remove_saved_tour")
        saved = False
    else:
        record = models.SavedTour(user_id=user_id, **data.model_dump())
        db.add(record)
        _db_commit(db, "toggle_add_saved_tour")
        saved = True

    updated_list = get_user_saved_tours(db, user_id)
    return saved, updated_list

