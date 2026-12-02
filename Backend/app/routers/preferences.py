"""
routers/preferences.py — User travel preference routes for the VoyageIQ API.

Routes
------
GET  /users/me/preferences   — Return the authenticated user's preferences.
POST /users/me/preferences   — Create or upsert the user's preferences.
PUT  /users/me/preferences   — Update the user's existing preferences.
"""

import logging

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

import crud
import models
import schemas
from deps import get_current_user, get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/users/me/preferences", tags=["preferences"])


@router.get(
    "",
    response_model=schemas.PreferenceOut,
    summary="Get the authenticated user's travel preferences",
)
def get_preferences(
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.PreferenceOut:
    """
    Return the travel preferences for the authenticated user.

    Parameters
    ----------
    current_user : models.Agent
        Injected authenticated user.
    db : Session
        Injected database session.

    Returns
    -------
    schemas.PreferenceOut
        The user's preference record.

    Raises
    ------
    HTTPException
        404 if no preference record exists for this user yet.
    """
    pref = crud.get_preference(db, current_user.id)
    if pref is None:
        logger.info("No preferences found for user_id=%d", current_user.id)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No preferences found. Use POST to create them.",
        )
    logger.info("Preferences retrieved for user_id=%d", current_user.id)
    return pref


@router.post(
    "",
    response_model=schemas.PreferenceOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create or update the authenticated user's travel preferences",
)
def create_preferences(
    data: schemas.PreferenceCreate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.PreferenceOut:
    """
    Create the travel preferences for the authenticated user.

    If a preference record already exists, this endpoint behaves as an upsert
    and updates the existing record with the supplied values.

    Parameters
    ----------
    data : schemas.PreferenceCreate
        Preference payload.
    current_user : models.Agent
        Injected authenticated user.
    db : Session
        Injected database session.

    Returns
    -------
    schemas.PreferenceOut
        The created or updated preference record.
    """
    return crud.upsert_preference(db, current_user.id, data)


@router.put(
    "",
    response_model=schemas.PreferenceOut,
    summary="Update the authenticated user's travel preferences",
)
def update_preferences(
    data: schemas.PreferenceUpdate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.PreferenceOut:
    """
    Partially update the authenticated user's travel preferences.

    Only supplied (non-null) fields are written; existing values are preserved
    for omitted fields.  If no preference record exists yet, one is created.

    Parameters
    ----------
    data : schemas.PreferenceUpdate
        Partial update payload.
    current_user : models.Agent
        Injected authenticated user.
    db : Session
        Injected database session.

    Returns
    -------
    schemas.PreferenceOut
        The updated preference record.
    """
    return crud.upsert_preference(db, current_user.id, data)
