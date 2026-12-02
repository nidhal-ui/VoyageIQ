"""
routers/itineraries.py — Itinerary CRUD routes for the VoyageIQ API.

All routes are nested under a trip; the caller must own the parent trip.

Routes
------
POST   /trips/{trip_id}/itineraries                      — Add an itinerary day.
GET    /trips/{trip_id}/itineraries                      — List all days.
PUT    /trips/{trip_id}/itineraries/{itinerary_id}       — Update a day.
DELETE /trips/{trip_id}/itineraries/{itinerary_id}       — Delete a day.
"""

import logging

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

import crud
import models
import schemas
from deps import get_current_user, get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/trips/{trip_id}/itineraries", tags=["itineraries"])


@router.post(
    "",
    response_model=schemas.ItineraryOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add an itinerary day to a trip",
)
def create_itinerary(
    trip_id: int,
    data: schemas.ItineraryCreate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.ItineraryOut:
    """
    Add a new itinerary day to the specified trip.

    Trip ownership is verified before the itinerary is created.

    Parameters
    ----------
    trip_id : int
        Primary key of the parent trip.
    data : schemas.ItineraryCreate
        Itinerary creation payload.
    current_user : models.Agent
        Injected authenticated user.
    db : Session
        Injected database session.

    Returns
    -------
    schemas.ItineraryOut
        The newly created itinerary record.

    Raises
    ------
    HTTPException
        404 if the parent trip does not exist or belongs to another user.
    """
    # Verify trip ownership first
    crud.get_trip(db, trip_id, current_user.id)
    return crud.create_itinerary(db, trip_id, data)


@router.get(
    "",
    response_model=list[schemas.ItineraryOut],
    summary="List all itinerary days for a trip",
)
def list_itineraries(
    trip_id: int,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[schemas.ItineraryOut]:
    """
    Return all itinerary days for the specified trip, ordered by day number.

    Trip ownership is verified before the list is returned.

    Parameters
    ----------
    trip_id : int
        Primary key of the parent trip.
    current_user : models.Agent
        Injected authenticated user.
    db : Session
        Injected database session.

    Returns
    -------
    list[schemas.ItineraryOut]
        Ordered list of itinerary days.

    Raises
    ------
    HTTPException
        404 if the parent trip does not exist or belongs to another user.
    """
    # Verify trip ownership first
    crud.get_trip(db, trip_id, current_user.id)
    days = crud.get_itineraries(db, trip_id)
    logger.info(
        "Listed %d itinerary days for trip_id=%d user_id=%d",
        len(days), trip_id, current_user.id,
    )
    return days


@router.put(
    "/{itinerary_id}",
    response_model=schemas.ItineraryOut,
    summary="Update an itinerary day",
)
def update_itinerary(
    trip_id: int,
    itinerary_id: int,
    data: schemas.ItineraryUpdate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.ItineraryOut:
    """
    Partially update an itinerary day.

    Trip ownership is verified before the update is applied.

    Parameters
    ----------
    trip_id : int
        Primary key of the parent trip.
    itinerary_id : int
        Primary key of the itinerary day to update.
    data : schemas.ItineraryUpdate
        Partial update payload.
    current_user : models.Agent
        Injected authenticated user.
    db : Session
        Injected database session.

    Returns
    -------
    schemas.ItineraryOut
        The updated itinerary record.

    Raises
    ------
    HTTPException
        404 if the trip or itinerary does not exist or belongs to another user.
    """
    crud.get_trip(db, trip_id, current_user.id)
    itinerary = crud.get_itinerary(db, itinerary_id, trip_id)
    return crud.update_itinerary(db, itinerary, data)


@router.delete(
    "/{itinerary_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an itinerary day",
)
def delete_itinerary(
    trip_id: int,
    itinerary_id: int,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """
    Delete an itinerary day from the specified trip.

    Trip ownership is verified before deletion.

    Parameters
    ----------
    trip_id : int
        Primary key of the parent trip.
    itinerary_id : int
        Primary key of the itinerary day to delete.
    current_user : models.Agent
        Injected authenticated user.
    db : Session
        Injected database session.

    Raises
    ------
    HTTPException
        404 if the trip or itinerary does not exist or belongs to another user.
    """
    crud.get_trip(db, trip_id, current_user.id)
    itinerary = crud.get_itinerary(db, itinerary_id, trip_id)
    crud.delete_itinerary(db, itinerary)
