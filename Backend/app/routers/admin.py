"""
routers/admin.py — Isolated Platform Administration API for VoyageIQ.

Completely separated from Traveler and Curator/Organizer accounts:
- Authentication uses ``POST /admin/login`` against ``ADMIN_USERNAME`` and
  ``ADMIN_PASSWORD`` configured in ``.env`` (no database account lookup).
- All admin endpoints require a dedicated ``scope == "admin"`` JWT via
  ``get_admin_user``.
"""

import hmac
import os
from collections import defaultdict
from datetime import date, datetime
from typing import Optional

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, EmailStr, model_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

import models
from auth import create_admin_token, hash_password
from deps import get_admin_user, get_db

router = APIRouter(prefix="/admin", tags=["admin"])


class AdminLoginRequest(BaseModel):
    username: str
    password: str


class RoleUpdateRequest(BaseModel):
    role: str  # traveler | organizer


class AdminUserUpdateRequest(BaseModel):
    name: Optional[str] = None
    email: Optional[EmailStr] = None
    role: Optional[str] = None
    new_password: Optional[str] = None


class TripStatusUpdateRequest(BaseModel):
    status: str  # draft | planned | in_review | confirmed | completed | cancelled


class AdminTripUpdateRequest(BaseModel):
    destination: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    budget: Optional[int] = None
    status: Optional[str] = None
    is_public: Optional[bool] = None

    @model_validator(mode="after")
    def validate_dates(self):
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("End date cannot be earlier than start date.")
        return self


class AdminReviewUpdateRequest(BaseModel):
    rating: Optional[int] = None
    review_text: Optional[str] = None


def _load_admin_credentials() -> tuple[str, str]:
    """Read ADMIN_USERNAME and ADMIN_PASSWORD from environment (loading .env if needed)."""
    backend_env = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), ".env")
    root_env = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(__file__)))), ".env")
    load_dotenv(dotenv_path=backend_env, override=False)
    load_dotenv(dotenv_path=root_env, override=False)
    return (os.getenv("ADMIN_USERNAME") or "").strip(), (os.getenv("ADMIN_PASSWORD") or "").strip()


@router.post("/login", summary="Authenticate into the isolated Admin portal")
def admin_login(payload: AdminLoginRequest):
    expected_user, expected_pass = _load_admin_credentials()
    if not expected_user or not expected_pass:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Admin credentials are not configured. Set ADMIN_USERNAME and ADMIN_PASSWORD in your .env file.",
        )

    user_ok = hmac.compare_digest(payload.username.strip(), expected_user)
    pass_ok = hmac.compare_digest(payload.password, expected_pass)
    if not (user_ok and pass_ok):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin username or password.",
        )

    return {
        "access_token": create_admin_token(expected_user),
        "token_type": "bearer",
        "username": expected_user,
    }


@router.get("/overview", summary="Admin dashboard KPIs and chart aggregations")
def get_admin_overview(
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    total_users = db.query(func.count(models.Agent.id)).scalar() or 0
    total_clients = db.query(func.count(models.Client.id)).scalar() or 0
    total_trips = db.query(func.count(models.Trip.id)).scalar() or 0
    total_reviews = db.query(func.count(models.Review.id)).scalar() or 0
    public_trips = (
        db.query(func.count(models.Trip.id))
        .filter(models.Trip.is_public == True)
        .scalar()
        or 0
    )
    total_budget = db.query(func.coalesce(func.sum(models.Trip.budget), 0)).scalar() or 0
    avg_rating_raw = db.query(func.avg(models.Review.rating)).scalar()
    avg_rating = round(float(avg_rating_raw), 2) if avg_rating_raw is not None else 0.0

    # Trips by status breakdown
    status_rows = (
        db.query(models.Trip.status, func.count(models.Trip.id))
        .group_by(models.Trip.status)
        .all()
    )
    trips_by_status = [
        {"status": (s or "unknown"), "count": int(c)} for s, c in status_rows
    ]

    # Monthly trend (last 6 months) for trips & users
    now = datetime.utcnow()
    month_keys = []
    for i in range(5, -1, -1):
        year = now.year
        month = now.month - i
        while month <= 0:
            month += 12
            year -= 1
        month_keys.append(f"{year:04d}-{month:02d}")

    trip_counts_by_month = defaultdict(int)
    user_counts_by_month = defaultdict(int)

    for (start_dt,) in db.query(models.Trip.start_date).all():
        if start_dt:
            key = start_dt.strftime("%Y-%m")
            if key in month_keys:
                trip_counts_by_month[key] += 1

    for (created_at,) in db.query(models.Agent.created_at).all():
        if created_at:
            key = created_at.strftime("%Y-%m")
            if key in month_keys:
                user_counts_by_month[key] += 1

    monthly_activity = [
        {
            "month": datetime.strptime(mk, "%Y-%m").strftime("%b %Y"),
            "trips": trip_counts_by_month[mk],
            "users": user_counts_by_month[mk],
        }
        for mk in month_keys
    ]

    # Top destinations by trip count
    top_dest_rows = (
        db.query(
            models.Trip.destination,
            func.count(models.Trip.id).label("trip_count"),
            func.coalesce(func.avg(models.Trip.budget), 0).label("avg_budget"),
        )
        .group_by(models.Trip.destination)
        .order_by(func.count(models.Trip.id).desc())
        .limit(6)
        .all()
    )
    top_destinations = [
        {
            "destination": row.destination,
            "trips": int(row.trip_count),
            "avg_budget": int(round(float(row.avg_budget or 0))),
        }
        for row in top_dest_rows
    ]

    # Rating distribution (1..5 stars)
    rating_rows = (
        db.query(models.Review.rating, func.count(models.Review.id))
        .group_by(models.Review.rating)
        .all()
    )
    rating_map = {int(r): int(c) for r, c in rating_rows if r is not None}
    rating_distribution = [
        {"stars": star, "count": rating_map.get(star, 0)}
        for star in range(5, 0, -1)
    ]

    return {
        "kpis": {
            "total_users": total_users,
            "total_clients": total_clients,
            "total_trips": total_trips,
            "public_trips": public_trips,
            "total_reviews": total_reviews,
            "total_budget_volume": int(total_budget),
            "average_rating": avg_rating,
        },
        "trips_by_status": trips_by_status,
        "monthly_activity": monthly_activity,
        "top_destinations": top_destinations,
        "rating_distribution": rating_distribution,
    }


@router.get("/users", summary="List all registered accounts (Travelers / Curators)")
def list_users(
    q: Optional[str] = Query(None),
    role: Optional[str] = Query(None),
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    query = db.query(models.Agent)
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            (models.Agent.name.ilike(like)) | (models.Agent.email.ilike(like))
        )
    if role and role.strip():
        query = query.filter(models.Agent.role == role.strip())

    users = query.order_by(models.Agent.created_at.desc()).all()
    trip_counts = dict(
        db.query(models.Trip.agent_id, func.count(models.Trip.id))
        .group_by(models.Trip.agent_id)
        .all()
    )
    return [
        {
            "id": u.id,
            "name": u.name,
            "email": u.email,
            "role": "organizer" if getattr(u, "role", "traveler") == "organizer" else "traveler",
            "trip_count": int(trip_counts.get(u.id, 0)),
            "created_at": u.created_at.isoformat() if u.created_at else None,
        }
        for u in users
    ]


@router.get("/users/{user_id}", summary="Get complete details for a single user account")
def get_user_detail(
    user_id: int,
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    user = db.query(models.Agent).filter(models.Agent.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="Account not found")

    prefs = user.preferences
    trips = (
        db.query(models.Trip)
        .filter(models.Trip.agent_id == user.id)
        .order_by(models.Trip.id.desc())
        .all()
    )
    saved = (
        db.query(models.SavedTour)
        .filter(models.SavedTour.user_id == user.id)
        .order_by(models.SavedTour.created_at.desc())
        .all()
    )

    trip_ids = [t.id for t in trips]
    client_rows = (
        db.query(models.Client)
        .filter(
            (models.Client.agent_id == user.id) | (models.Client.email == user.email)
        )
        .all()
    )
    client_ids = [c.id for c in client_rows]

    reviews_q = db.query(models.Review)
    if trip_ids and client_ids:
        reviews = (
            reviews_q.filter(
                (models.Review.trip_id.in_(trip_ids)) | (models.Review.client_id.in_(client_ids))
            )
            .order_by(models.Review.created_at.desc())
            .all()
        )
    elif trip_ids:
        reviews = (
            reviews_q.filter(models.Review.trip_id.in_(trip_ids))
            .order_by(models.Review.created_at.desc())
            .all()
        )
    elif client_ids:
        reviews = (
            reviews_q.filter(models.Review.client_id.in_(client_ids))
            .order_by(models.Review.created_at.desc())
            .all()
        )
    else:
        reviews = []

    return {
        "id": user.id,
        "name": user.name,
        "email": user.email,
        "role": "organizer" if getattr(user, "role", "traveler") == "organizer" else "traveler",
        "agency_name": user.agency.name if user.agency else None,
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "preferences": {
            "budget": prefs.budget,
            "travel_style": prefs.travel_style,
            "preferred_activities": prefs.preferred_activities,
            "preferred_destination_types": prefs.preferred_destination_types,
            "home_location": getattr(prefs, "home_location", None),
            "home_currency": getattr(prefs, "home_currency", None),
        } if prefs else None,
        "trips": [
            {
                "id": t.id,
                "destination": t.destination,
                "start_date": t.start_date.isoformat() if t.start_date else None,
                "end_date": t.end_date.isoformat() if t.end_date else None,
                "budget": t.budget,
                "status": t.status,
                "is_public": bool(t.is_public),
                "days_count": len(t.itineraries or []),
            }
            for t in trips
        ],
        "saved_tours": [
            {
                "id": s.id,
                "tour_id": s.tour_id,
                "name": s.name,
                "location": s.location,
                "category": s.category,
                "price": s.price,
            }
            for s in saved
        ],
        "reviews": [
            {
                "id": r.id,
                "destination": r.destination,
                "rating": r.rating,
                "comment": r.review_text,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in reviews
        ],
    }


@router.patch("/users/{user_id}", summary="Update full account details (name, email, role, password)")
def update_user_details(
    user_id: int,
    payload: AdminUserUpdateRequest,
    db: Session = Depends(get_db),
    _admin: str = Depends(get_admin_user),
):
    target = db.query(models.Agent).filter(models.Agent.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Account not found")

    if payload.name is not None:
        cleaned_name = payload.name.strip()
        if not cleaned_name:
            raise HTTPException(status_code=400, detail="Name cannot be empty")
        target.name = cleaned_name

    if payload.email is not None:
        cleaned_email = payload.email.strip().lower()
        existing = (
            db.query(models.Agent)
            .filter(func.lower(models.Agent.email) == cleaned_email, models.Agent.id != user_id)
            .first()
        )
        if existing:
            raise HTTPException(status_code=400, detail="Another account already uses that email.")
        target.email = cleaned_email

    if payload.role is not None:
        new_role = payload.role.strip().lower()
        if new_role not in {"traveler", "organizer"}:
            raise HTTPException(status_code=400, detail="Invalid role. Allowed: traveler, organizer")
        target.role = new_role

    if payload.new_password is not None and payload.new_password.strip():
        if len(payload.new_password.strip()) < 4:
            raise HTTPException(status_code=400, detail="New password must be at least 4 characters.")
        target.password_hash = hash_password(payload.new_password.strip())

    db.commit()
    db.refresh(target)
    return {
        "id": target.id,
        "name": target.name,
        "email": target.email,
        "role": "organizer" if getattr(target, "role", "traveler") == "organizer" else "traveler",
    }


@router.patch("/users/{user_id}/role", summary="Update a user's account type (traveler/organizer)")
def update_user_role(
    user_id: int,
    payload: RoleUpdateRequest,
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    allowed_roles = {"traveler", "organizer"}
    new_role = payload.role.strip().lower()
    if new_role not in allowed_roles:
        raise HTTPException(status_code=400, detail="Invalid role. Allowed: traveler, organizer")

    target = db.query(models.Agent).filter(models.Agent.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    target.role = new_role
    db.commit()
    db.refresh(target)
    return {"id": target.id, "name": target.name, "email": target.email, "role": target.role}


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a user")
def delete_user(
    user_id: int,
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    target = db.query(models.Agent).filter(models.Agent.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")
    db.delete(target)
    db.commit()


@router.get("/trips", summary="List all trips across the platform")
def list_all_trips(
    q: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    query = db.query(models.Trip)
    if q and q.strip():
        query = query.filter(models.Trip.destination.ilike(f"%{q.strip()}%"))
    if status_filter and status_filter.strip():
        query = query.filter(models.Trip.status == status_filter.strip())

    trips = query.order_by(models.Trip.id.desc()).limit(200).all()
    return [
        {
            "id": t.id,
            "destination": t.destination,
            "traveler_name": (t.client.name if t.client else None) or (t.agent.name if t.agent else "Unknown"),
            "traveler_email": (t.agent.email if t.agent else ""),
            "start_date": t.start_date.isoformat() if t.start_date else None,
            "end_date": t.end_date.isoformat() if t.end_date else None,
            "budget": t.budget,
            "status": t.status,
            "is_public": bool(t.is_public),
            "days_count": len(t.itineraries or []),
        }
        for t in trips
    ]


@router.get("/trips/{trip_id}", summary="Get full details and itinerary days for a trip")
def get_trip_detail(
    trip_id: int,
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    t = db.query(models.Trip).filter(models.Trip.id == trip_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Trip not found")
    sorted_days = sorted(t.itineraries or [], key=lambda d: d.day_number)
    return {
        "id": t.id,
        "destination": t.destination,
        "traveler_name": (t.client.name if t.client else None) or (t.agent.name if t.agent else "Unknown"),
        "traveler_email": (t.agent.email if t.agent else ""),
        "start_date": t.start_date.isoformat() if t.start_date else None,
        "end_date": t.end_date.isoformat() if t.end_date else None,
        "budget": t.budget,
        "status": t.status,
        "is_public": bool(t.is_public),
        "itineraries": [
            {
                "id": d.id,
                "day_number": d.day_number,
                "title": d.title,
                "description": d.description,
            }
            for d in sorted_days
        ],
    }


@router.patch("/trips/{trip_id}", summary="Edit trip destination, dates, budget, status, or visibility")
def update_trip_details(
    trip_id: int,
    payload: AdminTripUpdateRequest,
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    trip = db.query(models.Trip).filter(models.Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")

    if payload.destination is not None and payload.destination.strip():
        trip.destination = payload.destination.strip()
    if payload.start_date is not None:
        trip.start_date = payload.start_date
    if payload.end_date is not None:
        trip.end_date = payload.end_date
    if trip.start_date and trip.end_date and trip.end_date < trip.start_date:
        raise HTTPException(status_code=400, detail="End date cannot be earlier than start date.")
    if payload.budget is not None:
        if payload.budget < 0:
            raise HTTPException(status_code=400, detail="Budget cannot be negative.")
        trip.budget = payload.budget
    if payload.status is not None:
        allowed = {"draft", "planned", "in_review", "confirmed", "completed", "cancelled"}
        new_status = payload.status.strip().lower()
        if new_status not in allowed:
            raise HTTPException(status_code=400, detail=f"Invalid status. Allowed: {', '.join(sorted(allowed))}")
        trip.status = new_status
    if payload.is_public is not None:
        trip.is_public = payload.is_public

    db.commit()
    db.refresh(trip)
    return {
        "id": trip.id,
        "destination": trip.destination,
        "start_date": trip.start_date.isoformat() if trip.start_date else None,
        "end_date": trip.end_date.isoformat() if trip.end_date else None,
        "budget": trip.budget,
        "status": trip.status,
        "is_public": bool(trip.is_public),
    }


@router.patch("/trips/{trip_id}/status", summary="Update trip status")
def update_trip_status(
    trip_id: int,
    payload: TripStatusUpdateRequest,
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    allowed = {"draft", "planned", "in_review", "confirmed", "completed", "cancelled"}
    new_status = payload.status.strip().lower()
    if new_status not in allowed:
        raise HTTPException(status_code=400, detail=f"Invalid status. Allowed: {', '.join(sorted(allowed))}")

    trip = db.query(models.Trip).filter(models.Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    trip.status = new_status
    db.commit()
    db.refresh(trip)
    return {"id": trip.id, "status": trip.status}


@router.delete("/trips/{trip_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete any trip")
def admin_delete_trip(
    trip_id: int,
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    trip = db.query(models.Trip).filter(models.Trip.id == trip_id).first()
    if not trip:
        raise HTTPException(status_code=404, detail="Trip not found")
    db.delete(trip)
    db.commit()


@router.get("/reviews", summary="List all traveler reviews with optional place/rating filters")
def list_all_reviews(
    destination: Optional[str] = Query(None, description="Filter reviews by destination/place"),
    rating: Optional[int] = Query(None, ge=1, le=5, description="Filter by star rating"),
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    query = db.query(models.Review)
    if destination and destination.strip():
        query = query.filter(models.Review.destination.ilike(f"%{destination.strip()}%"))
    if rating is not None:
        query = query.filter(models.Review.rating == rating)

    reviews = query.order_by(models.Review.created_at.desc()).limit(200).all()
    return [
        {
            "id": r.id,
            "trip_id": r.trip_id,
            "destination": r.destination or (r.trip.destination if r.trip else "Unknown"),
            "reviewer_name": r.client.name if r.client else "Traveler",
            "rating": r.rating,
            "comment": r.review_text,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in reviews
    ]


@router.patch("/reviews/{review_id}", summary="Edit a traveler review's rating or text")
def admin_update_review(
    review_id: int,
    payload: AdminReviewUpdateRequest,
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    rev = db.query(models.Review).filter(models.Review.id == review_id).first()
    if not rev:
        raise HTTPException(status_code=404, detail="Review not found")

    if payload.rating is not None:
        if payload.rating < 1 or payload.rating > 5:
            raise HTTPException(status_code=400, detail="Rating must be between 1 and 5.")
        rev.rating = payload.rating
    if payload.review_text is not None:
        rev.review_text = payload.review_text.strip()

    db.commit()
    db.refresh(rev)
    return {
        "id": rev.id,
        "destination": rev.destination,
        "rating": rev.rating,
        "comment": rev.review_text,
    }


@router.delete("/reviews/{review_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Delete a review")
def admin_delete_review(
    review_id: int,
    _admin: str = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    rev = db.query(models.Review).filter(models.Review.id == review_id).first()
    if not rev:
        raise HTTPException(status_code=404, detail="Review not found")
    db.delete(rev)
    db.commit()
