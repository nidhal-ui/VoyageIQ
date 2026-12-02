"""
routers/reviews.py — Review CRUD and community sharing routes for the VoyageIQ API.

Routes
------
POST   /reviews              — Create a new review.
GET    /reviews              — List community reviews for a destination or user's own reviews.
GET    /reviews/mine         — Return reviews written by the authenticated user.
PUT    /reviews/{review_id}  — Update a review (owner only).
DELETE /reviews/{review_id}  — Delete a review (owner only).
"""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

import crud
import models
import schemas
from deps import get_current_user, get_optional_current_user, get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/reviews", tags=["reviews"])


def _safe_author_name(client: Optional[models.Client], is_mine: bool) -> str:
    if not client or not client.name:
        return "You" if is_mine else "Traveler"
    if is_mine:
        return client.name
    raw = client.name.strip()
    if raw.lower().startswith("the "):
        return raw[4:].strip() or raw
    parts = raw.split()
    if len(parts) >= 2:
        return f"{parts[0]} {parts[-1][0]}."
    return parts[0]


def _serialize_review(
    review: models.Review,
    db: Session,
    current_user: Optional[models.Agent],
    user_client_id: Optional[int] = None,
) -> schemas.ReviewOut:
    client = review.client
    is_mine = False
    if current_user:
        is_mine = (
            (user_client_id is not None and review.client_id == user_client_id)
            or (client is not None and client.email == current_user.email)
        )
    return schemas.ReviewOut(
        id=review.id,
        client_id=review.client_id,
        trip_id=review.trip_id,
        destination=review.destination,
        rating=review.rating,
        review_text=review.review_text,
        created_at=review.created_at,
        author_name=_safe_author_name(client, is_mine),
        is_mine=is_mine,
    )


def _resolve_user_client_id(db: Session, current_user: Optional[models.Agent]) -> Optional[int]:
    if not current_user or not getattr(current_user, "email", None):
        return None
    cl = db.query(models.Client).filter(models.Client.email == current_user.email).first()
    return cl.id if cl else None


@router.post(
    "",
    response_model=schemas.ReviewOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new review",
)
def create_review(
    data: schemas.ReviewCreate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.ReviewOut:
    """Create a new review owned by the authenticated user."""
    review = crud.create_review(db, current_user.id, data)
    user_client_id = _resolve_user_client_id(db, current_user)
    return _serialize_review(review, db, current_user, user_client_id)


@router.get(
    "/mine",
    response_model=list[schemas.ReviewOut],
    summary="List the authenticated user's own reviews",
)
def list_my_reviews(
    destination: Optional[str] = Query(None, description="Optional destination name filter"),
    trip_id: Optional[int] = Query(None, description="Optional trip ID filter"),
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[schemas.ReviewOut]:
    """Return reviews created by the authenticated user, optionally filtered by destination or trip."""
    reviews = crud.get_reviews(db, current_user.id)
    user_client_id = _resolve_user_client_id(db, current_user)

    if destination and destination.strip():
        target = destination.strip().lower()
        reviews = [
            r for r in reviews
            if r.destination and (
                r.destination.strip().lower() == target
                or target in r.destination.strip().lower()
                or r.destination.strip().lower() in target
            )
        ]

    if trip_id is not None:
        reviews = [r for r in reviews if r.trip_id == trip_id]

    return [_serialize_review(r, db, current_user, user_client_id) for r in reviews]


@router.get(
    "",
    response_model=list[schemas.ReviewOut],
    summary="List community reviews for a destination or user reviews",
)
def list_reviews(
    destination: Optional[str] = None,
    current_user: Optional[models.Agent] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
) -> list[schemas.ReviewOut]:
    """
    If ``destination`` is supplied, return all community reviews matching that destination.
    Otherwise require authentication and return the user's own reviews.
    """
    user_client_id = _resolve_user_client_id(db, current_user)

    if destination and destination.strip():
        dest_clean = destination.strip()
        reviews = db.query(models.Review).filter(
            models.Review.destination.ilike(f"%{dest_clean}%")
        ).order_by(models.Review.created_at.desc()).all()
        return [_serialize_review(r, db, current_user, user_client_id) for r in reviews]

    if not current_user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Not authenticated")

    reviews = crud.get_reviews(db, current_user.id)
    logger.info("Listed %d reviews for user_id=%d", len(reviews), current_user.id)
    return [_serialize_review(r, db, current_user, user_client_id) for r in reviews]


@router.get(
    "/analytics",
    response_model=schemas.ReviewAnalyticsOut,
    summary="Get Travel Concierge review analytics & quality metrics",
)
def get_review_analytics(
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.ReviewAnalyticsOut:
    """Computes quality analytics for the Travel Concierge Quality Hub."""
    user_reviews = crud.get_reviews(db, current_user.id)
    if not user_reviews:
        user_reviews = db.query(models.Review).order_by(models.Review.created_at.desc()).limit(50).all()

    if not user_reviews:
        return schemas.ReviewAnalyticsOut(
            average_rating=5.0,
            total_reviews=0,
            ratings_breakdown={"5": 0, "4": 0, "3": 0, "2": 0, "1": 0},
            vibe_distribution={},
            recent_reviews=[],
        )

    ratings = [r.rating for r in user_reviews if r.rating is not None]
    avg_rating = round(sum(ratings) / len(ratings), 1) if ratings else 5.0

    breakdown = {"5": 0, "4": 0, "3": 0, "2": 0, "1": 0}
    for r in ratings:
        k = str(r)
        if k in breakdown:
            breakdown[k] += 1

    vibe_keywords = [
        "Quiet & Relaxing",
        "Relaxing & Peaceful",
        "Active & Outdoors",
        "High-Energy Adventure",
        "Culture & History",
        "Deep Cultural Immersion",
        "Food & Local Life",
        "Scenic & Natural",
        "Slow Travel",
    ]
    vibes_count = {}
    for r in user_reviews:
        text = r.review_text or ""
        for v in vibe_keywords:
            if v.lower() in text.lower():
                vibes_count[v] = vibes_count.get(v, 0) + 1

    user_client_id = _resolve_user_client_id(db, current_user)
    return schemas.ReviewAnalyticsOut(
        average_rating=avg_rating,
        total_reviews=len(user_reviews),
        ratings_breakdown=breakdown,
        vibe_distribution=vibes_count,
        recent_reviews=[_serialize_review(r, db, current_user, user_client_id) for r in user_reviews[:10]],
    )


@router.put(
    "/{review_id}",
    response_model=schemas.ReviewOut,
    summary="Update a review",
)
def update_review(
    review_id: int,
    data: schemas.ReviewUpdate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.ReviewOut:
    """Update a review owned by the authenticated user."""
    review = crud.get_review(db, review_id, current_user.id)
    updated = crud.update_review(db, review, data)
    user_client_id = _resolve_user_client_id(db, current_user)
    return _serialize_review(updated, db, current_user, user_client_id)


@router.delete(
    "/{review_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a review",
)
def delete_review(
    review_id: int,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Delete a review owned by the authenticated user."""
    review = crud.get_review(db, review_id, current_user.id)
    crud.delete_review(db, review)
