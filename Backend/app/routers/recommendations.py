"""
routers/recommendations.py — Baseline recommendation routes for VoyageIQ.

Routes
------
GET  /recommendations — Generate ranked recommendations for the authenticated user.
"""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

import models
import schemas
from deps import get_current_user, get_optional_current_user, get_db
from services.places import (
    PlacesAPIError,
    PlacesConfigurationError,
    PlacesRequestError,
    PlacesService,
)
from services.recommendations import RecommendationService
from services.personalization import personalization_service
from routers.places import _get_places_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/recommendations", tags=["recommendations"])

def _get_recommendation_service() -> RecommendationService:
    """FastAPI dependency for RecommendationService."""
    return RecommendationService()


from services.collaborative_recommender import (
    compute_collaborative_signals,
    compute_voyageiq_review_signals,
    enrich_and_rank_places,
    get_destination_cover_image,
)

CURATED_DESTINATIONS = [
    {
        "id": "swiss_alps_zermatt",
        "name": "Switzerland",
        "address": "Jungfrau & Lake Brienz, Switzerland",
        "primary_type": "alpine_resort",
        "rating": 4.9,
        "user_rating_count": 4890,
        "editorial_summary": "World-class alpine peaks, pristine glacial lakes, luxury mountain chalets, and scenic hiking trails.",
        "cover_image": "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1200&auto=format&fit=crop"
    },
    {
        "id": "lofoten_norway",
        "name": "Lofoten Islands, Norway",
        "address": "Nordland, Norway",
        "primary_type": "arctic_fjord",
        "rating": 4.9,
        "user_rating_count": 3120,
        "editorial_summary": "Dramatic sea peaks, traditional red rorbuer fisherman cabins, midnight sun, and aurora borealis.",
        "cover_image": "https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?q=80&w=1200&auto=format&fit=crop"
    },
    {
        "id": "serengeti_safari",
        "name": "Serengeti National Park, Tanzania",
        "address": "Mara & Simiyu Regions, Tanzania",
        "primary_type": "wildlife_safari",
        "rating": 4.8,
        "user_rating_count": 2980,
        "editorial_summary": "Vast savannah plains, extraordinary wildlife migration, luxury tented camps under starry skies.",
        "cover_image": "https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=1200&auto=format&fit=crop"
    },
    {
        "id": "algarve_coastal",
        "name": "Algarve Coast, Portugal",
        "address": "Faro District, Portugal",
        "primary_type": "coastal_retreat",
        "rating": 4.7,
        "user_rating_count": 3110,
        "editorial_summary": "Dramatic limestone sea caves, golden cliffs, secluded ocean coves, and fresh Mediterranean cuisine.",
        "cover_image": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop"
    },
    {
        "id": "isle_of_skye",
        "name": "Isle of Skye, Scotland",
        "address": "Highlands, Scotland",
        "primary_type": "highland_scenic",
        "rating": 4.8,
        "user_rating_count": 2640,
        "editorial_summary": "Rugged landscapes, mystical fairy pools, dramatic sea cliffs, and historic castles.",
        "cover_image": "https://images.unsplash.com/photo-1506377247377-2a5b3b417ebb?q=80&w=1200&auto=format&fit=crop"
    },
    {
        "id": "munnar_hill_station",
        "name": "Munnar, Kerala",
        "address": "Idukki District, Kerala, India",
        "primary_type": "mountain_destination",
        "rating": 4.8,
        "user_rating_count": 3420,
        "editorial_summary": "Rolling tea plantations, misty valleys, emerald flora, and cool mountain breezes in the Western Ghats.",
        "cover_image": "https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1200&auto=format&fit=crop"
    },
    {
        "id": "kyoto_cultural",
        "name": "Kyoto Ancient Temples",
        "address": "Kansai Region, Japan",
        "primary_type": "cultural_heritage",
        "rating": 4.9,
        "user_rating_count": 5600,
        "editorial_summary": "Historic bamboo groves, serene zen gardens, traditional tea houses, and tranquil shrines.",
        "cover_image": "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1200&auto=format&fit=crop"
    },
    {
        "id": "amalfi_coast",
        "name": "Amalfi Coast, Italy",
        "address": "Campania, Italy",
        "primary_type": "cliffside_coastal",
        "rating": 4.9,
        "user_rating_count": 4120,
        "editorial_summary": "Terraced lemon groves, pastel villages perched on dramatic cliffs, and turquoise Tyrrhenian waters.",
        "cover_image": "https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1200&auto=format&fit=crop"
    },
    {
        "id": "banff_national_park",
        "name": "Banff & Lake Louise",
        "address": "Alberta, Canada",
        "primary_type": "glacial_mountain",
        "rating": 4.9,
        "user_rating_count": 6200,
        "editorial_summary": "Glacier-fed turquoise lakes, towering Canadian Rocky peaks, hot springs, and pristine pine forests.",
        "cover_image": "https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1200&auto=format&fit=crop"
    },
    {
        "id": "rome_historic",
        "name": "Rome Eternal City",
        "address": "Lazio, Italy",
        "primary_type": "historic_monument",
        "rating": 4.8,
        "user_rating_count": 8200,
        "editorial_summary": "Ancient architecture, cobblestone piazzas, world-renowned culinary art, and vibrant culture.",
        "cover_image": "https://images.unsplash.com/photo-1552832230-c0197dd311b5?q=80&w=1200&auto=format&fit=crop"
    }
]


@router.get(
    "",
    response_model=schemas.RecommendationResponse,
    status_code=status.HTTP_200_OK,
)
async def get_recommendations(
    query: Optional[str] = Query(None, description="Optional search query or specific destination name"),
    client_id: Optional[int] = Query(None, description="Optional client ID to personalize recommendations based on history"),
    travel_month: Optional[int] = Query(None, ge=1, le=12, description="Optional target month (1-12) for seasonal ranking"),
    travel_date: Optional[str] = Query(None, description="Optional target date or month name (e.g. '2026-07-15' or 'July')"),
    current_user: Optional[models.Agent] = Depends(get_optional_current_user),
    db: Session = Depends(get_db),
    places_service: Optional[PlacesService] = Depends(_get_places_service),
    rec_service: RecommendationService = Depends(_get_recommendation_service),
) -> schemas.RecommendationResponse:
    """
    Generate multi-source place and trip recommendations based on:
    1. Google Places API (Ratings, review counts, user reviews).
    2. Collaborative Filtering (Trips planned by other users with similar travel styles).
    3. VoyageIQ Community Reviews (Feedback from travelers who completed their trips).
    """
    user_id = current_user.id if current_user else 0
    logger.info("Multi-source recommendation request received for user_id=%d, query=%r", user_id, query)

    # 1. Retrieve user preferences or use intelligent default luxury profile
    preferences = None
    if current_user:
        preferences = db.query(models.AgentPreference).filter(
            models.AgentPreference.agent_id == current_user.id
        ).first()

    if not preferences:
        logger.info("Using default preferences profile for recommendations.")
        preferences = models.AgentPreference(
            agent_id=user_id,
            travel_style="Boutique & Comfort",
            preferred_destination_types="Mountains & Lakes, Coasts & Beaches",
            preferred_activities="Day hikes, Photography, Local food, Quiet towns",
            budget=2800,
        )

    # 2. Extract Collaborative Filtering & VoyageIQ Review Signals from the database
    collaborative_signals = compute_collaborative_signals(db, user_id, preferences)
    voyageiq_reviews = compute_voyageiq_review_signals(db)

    # 3. Formulate Search Query for Google Places using familiar destination & activity terms
    if query and query.strip():
        search_query = query.strip()
    else:
        parts = []
        if preferences.preferred_destination_types:
            parts.append(preferences.preferred_destination_types.replace(",", " "))
        if preferences.preferred_activities:
            first_acts = " ".join(a.strip() for a in preferences.preferred_activities.split(",")[:2] if a.strip())
            if first_acts:
                parts.append(first_acts)
        if not parts and preferences.travel_style:
            parts.append(preferences.travel_style)
        search_query = f"top travel destinations {' '.join(parts)}".strip() if parts else "top scenic travel destinations"

    # 4. Fetch candidates from Google Places API if available
    home_loc = getattr(preferences, "home_location", None) if preferences else None
    home_curr = getattr(preferences, "home_currency", None) if preferences else None

    candidates = []
    if places_service is not None:
        try:
            candidates = await places_service.search_text(
                query=search_query,
                max_results=12,
                language_code="en"
            )
        except Exception as exc:
            logger.warning("Places API search error (using curated multi-source fallback): %s", exc)

        # If user configured a home location and didn't force an explicit search query,
        # also fetch nearby / regional destinations from their home region cleanly
        if home_loc and not (query and query.strip()):
            try:
                from services.location_currency import extract_country_from_location
                region_hint = extract_country_from_location(home_loc) or home_loc
                regional_query = f"top scenic travel destinations in {region_hint}"
                regional_hits = await places_service.search_text(
                    query=regional_query,
                    max_results=6,
                    language_code="en",
                )
                seen_names = {c.name.strip().lower() for c in candidates if getattr(c, "name", None)}
                for rh in regional_hits:
                    if getattr(rh, "name", None) and rh.name.strip().lower() not in seen_names:
                        candidates.append(rh)
                        seen_names.add(rh.name.strip().lower())
            except Exception as exc:
                logger.warning("Home-location regional search skipped: %s", exc)

    # 5. Fallback or augment with curated destinations if external API returns few results
    if not candidates:
        logger.info("Using curated multi-source destinations tailored to preferences.")
        for item in CURATED_DESTINATIONS:
            candidates.append(schemas.CandidatePlace(
                id=item["id"],
                name=item["name"],
                address=item["address"],
                rating=item["rating"],
                primary_type=item["primary_type"],
                user_rating_count=item["user_rating_count"],
                editorial_summary=item["editorial_summary"],
                cover_image=item["cover_image"],
                reviews_sample=[]
            ))

    # 6. Score & Enrich with Google Places + Collaborative Filtering + VoyageIQ Reviews + Seasonal Factors
    import calendar as _calendar
    from services.seasonal import resolve_target_month
    eff_month = resolve_target_month(travel_month=travel_month, travel_date=travel_date)

    ranked_places = enrich_and_rank_places(
        candidates,
        preferences,
        collaborative_signals,
        voyageiq_reviews,
        home_location=home_loc,
        travel_month=eff_month,
    )

    # Fetch real Google Places photos in parallel for top recommendations
    try:
        import asyncio
        from services.places import fetch_google_place_photo

        async def _attach_photo(rp):
            if not getattr(rp, "cover_image", None) or "unsplash.com" in (rp.cover_image or ""):
                photo = await fetch_google_place_photo(f"{rp.name} {rp.address or ''}".strip())
                if photo:
                    rp.cover_image = photo

        await asyncio.gather(*[_attach_photo(rp) for rp in ranked_places[:10]], return_exceptions=True)
    except Exception as exc:
        logger.warning("Recommendation photo enrichment skipped: %s", exc)

    return schemas.RecommendationResponse(
        places=ranked_places,
        count=len(ranked_places),
        collaborative_insights={
            "similar_destinations_tracked": len(collaborative_signals),
            "user_travel_style": preferences.travel_style or "Exploration",
            "seasonal_month": _calendar.month_name[eff_month],
        },
        community_reviews_count=len(voyageiq_reviews),
        user_home_location=home_loc,
        user_home_currency=home_curr,
        target_month=eff_month,
        target_month_label=_calendar.month_name[eff_month],
    )
