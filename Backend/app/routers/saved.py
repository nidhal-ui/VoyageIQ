"""
routers/saved.py — User wishlist & saved destinations routes for the VoyageIQ API.

Routes
------
GET    /saved           — Return all saved wishlist tours for the authenticated user.
POST   /saved           — Save or bookmark a tour in the user's wishlist.
DELETE /saved/{tour_id} — Remove a tour from the user's wishlist.
POST   /saved/toggle    — Toggle saved status of a tour (add if not saved, remove if saved).
"""

import logging
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

import crud
import models
import schemas
from deps import get_current_user, get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/saved", tags=["saved"])


@router.get(
    "",
    response_model=list[schemas.SavedTourOut],
    summary="Get authenticated user's saved wishlist tours",
)
def get_saved_tours(
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[schemas.SavedTourOut]:
    """
    Return all saved wishlist tours for the currently authenticated user from PostgreSQL.
    A brand new user will naturally have an empty list ([]).
    """
    logger.info("GET /saved requested for user_id=%d", current_user.id)
    return crud.get_user_saved_tours(db, current_user.id)


@router.post(
    "",
    response_model=schemas.SavedTourOut,
    status_code=status.HTTP_201_CREATED,
    summary="Save a tour to the authenticated user's wishlist",
)
def add_saved_tour(
    data: schemas.SavedTourCreate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.SavedTourOut:
    """
    Add or update a saved tour in the user's database-persisted wishlist.
    """
    logger.info("POST /saved user_id=%d tour_id=%s", current_user.id, data.tour_id)
    return crud.add_user_saved_tour(db, current_user.id, data)


@router.delete(
    "/{tour_id}",
    status_code=status.HTTP_200_OK,
    summary="Remove a tour from the authenticated user's wishlist",
)
def remove_saved_tour(
    tour_id: str,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Remove a tour from the user's wishlist in PostgreSQL.
    """
    logger.info("DELETE /saved/%s user_id=%d", tour_id, current_user.id)
    success = crud.remove_user_saved_tour(db, current_user.id, tour_id)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Tour '{tour_id}' not found in saved wishlist",
        )
    return {"message": "Tour removed from wishlist", "tour_id": tour_id}


@router.post(
    "/toggle",
    response_model=schemas.SavedTourToggleResponse,
    summary="Toggle a tour in the authenticated user's wishlist",
)
def toggle_saved_tour(
    data: schemas.SavedTourCreate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.SavedTourToggleResponse:
    """
    Toggle a tour's saved status in PostgreSQL and return whether it is now saved
    along with the refreshed list of all saved tours for this user.
    """
    logger.info("POST /saved/toggle user_id=%d tour_id=%s", current_user.id, data.tour_id)
    saved, updated_list = crud.toggle_user_saved_tour(db, current_user.id, data)
    return schemas.SavedTourToggleResponse(
        saved=saved,
        tour_id=data.tour_id,
        count=len(updated_list),
        tours=updated_list,
    )
