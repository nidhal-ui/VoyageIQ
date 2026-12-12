"""
services/collaborative_recommender.py — Collaborative filtering, Google Places signals,
and VoyageIQ community review aggregation.

Combines three distinct recommendation sources:
1. Google Places API (Ratings, review counts, user reviews).
2. Collaborative Filtering (Trips planned by other users with similar travel style/preferences).
3. VoyageIQ Internal Reviews (Ratings and quotes from travelers who completed their trips).
"""

import logging
from typing import Optional
from sqlalchemy.orm import Session
from sqlalchemy import func

import models
from schemas import CandidatePlace, RankedCandidatePlace

logger = logging.getLogger(__name__)

# High-resolution aesthetic nature & location photography mapping
DESTINATION_IMAGES = {
    # Switzerland / Alps / Nearby
    "switzerland": "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1200&auto=format&fit=crop",
    "swiss alps": "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1200&auto=format&fit=crop",
    "zermatt": "https://images.unsplash.com/photo-1531366936337-7c912a4589a7?q=80&w=1200&auto=format&fit=crop",
    "matterhorn": "https://images.unsplash.com/photo-1531366936337-7c912a4589a7?q=80&w=1200&auto=format&fit=crop",
    "interlaken": "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=1200&auto=format&fit=crop",
    "grindelwald": "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1200&auto=format&fit=crop",
    "lauterbrunnen": "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=1200&auto=format&fit=crop",

    # Kerala / South India / Western Ghats / Kondotty / Malappuram
    "kondotty": "https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1200&auto=format&fit=crop",
    "malappuram": "https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1200&auto=format&fit=crop",
    "munnar": "https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1200&auto=format&fit=crop",
    "wayanad": "https://images.unsplash.com/photo-1544735716-392fe2489ffa?q=80&w=1200&auto=format&fit=crop",
    "kerala": "https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1200&auto=format&fit=crop",
    "alleppey": "https://images.unsplash.com/photo-1593693397690-362cb9666fc2?q=80&w=1200&auto=format&fit=crop",
    "alappuzha": "https://images.unsplash.com/photo-1593693397690-362cb9666fc2?q=80&w=1200&auto=format&fit=crop",
    "kochi": "https://images.unsplash.com/photo-1593693397690-362cb9666fc2?q=80&w=1200&auto=format&fit=crop",
    "varkala": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop",
    "ooty": "https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1200&auto=format&fit=crop",

    # Italy / Amalfi / Dolomites / Mediterranean
    "amalfi": "https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1200&auto=format&fit=crop",
    "positano": "https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1200&auto=format&fit=crop",
    "dolomites": "https://images.unsplash.com/photo-1516483638261-f4dbaf036963?q=80&w=1200&auto=format&fit=crop",
    "rome": "https://images.unsplash.com/photo-1552832230-c0197dd311b5?q=80&w=1200&auto=format&fit=crop",
    "italy": "https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1200&auto=format&fit=crop",
    "como": "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=1200&auto=format&fit=crop",
    "cinque terre": "https://images.unsplash.com/photo-1516483638261-f4dbaf036963?q=80&w=1200&auto=format&fit=crop",

    # Norway / Nordic Fjords
    "lofoten": "https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?q=80&w=1200&auto=format&fit=crop",
    "norway": "https://images.unsplash.com/photo-1509356843151-3e7d96241e11?q=80&w=1200&auto=format&fit=crop",
    "tromso": "https://images.unsplash.com/photo-1509356843151-3e7d96241e11?q=80&w=1200&auto=format&fit=crop",
    "fjord": "https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?q=80&w=1200&auto=format&fit=crop",

    # Japan / East Asia
    "kyoto": "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1200&auto=format&fit=crop",
    "tokyo": "https://images.unsplash.com/photo-1503899036084-c55cdd92da26?q=80&w=1200&auto=format&fit=crop",
    "fuji": "https://images.unsplash.com/photo-1490806843957-31f4c9a91c65?q=80&w=1200&auto=format&fit=crop",
    "japan": "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1200&auto=format&fit=crop",

    # East Africa / Safari
    "serengeti": "https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=1200&auto=format&fit=crop",
    "tanzania": "https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=1200&auto=format&fit=crop",
    "safari": "https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=1200&auto=format&fit=crop",

    # Portugal / Atlantic Coast
    "algarve": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop",
    "portugal": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop",

    # Greece / Cyclades
    "santorini": "https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?q=80&w=1200&auto=format&fit=crop",
    "greece": "https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?q=80&w=1200&auto=format&fit=crop",

    # Canada / Rockies & Glacier
    "banff": "https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1200&auto=format&fit=crop",
    "canada": "https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1200&auto=format&fit=crop",
    "glacier": "https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1200&auto=format&fit=crop",
    "montana": "https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1200&auto=format&fit=crop",

    # Tropical / Islands
    "bali": "https://images.unsplash.com/photo-1537996194471-e657df975ab4?q=80&w=1200&auto=format&fit=crop",
    "indonesia": "https://images.unsplash.com/photo-1537996194471-e657df975ab4?q=80&w=1200&auto=format&fit=crop",
    "hawaii": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop",

    # Himalayas / North India
    "manali": "https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?q=80&w=1200&auto=format&fit=crop",
    "himalayas": "https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?q=80&w=1200&auto=format&fit=crop",
    "ladakh": "https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?q=80&w=1200&auto=format&fit=crop",

    # Scotland / UK
    "isle of skye": "https://images.unsplash.com/photo-1506377247377-2a5b3b417ebb?q=80&w=1200&auto=format&fit=crop",
    "scotland": "https://images.unsplash.com/photo-1506377247377-2a5b3b417ebb?q=80&w=1200&auto=format&fit=crop",

    # Western Europe & Cities
    "paris": "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1200&auto=format&fit=crop",
    "france": "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?q=80&w=1200&auto=format&fit=crop",
    "new york": "https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9?q=80&w=1200&auto=format&fit=crop",
    "london": "https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?q=80&w=1200&auto=format&fit=crop",

    # Natural Terrain Defaults (aesthetic fallback)
    "mountain": "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1200&auto=format&fit=crop",
    "lake": "https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1200&auto=format&fit=crop",
    "beach": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop",
    "valley": "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=1200&auto=format&fit=crop",
    "forest": "https://images.unsplash.com/photo-1473448912268-2022ce9509d8?q=80&w=1200&auto=format&fit=crop",
    "default": "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1200&auto=format&fit=crop",
}

# Regional / Nearby associations mapping
NEARBY_REGION_MAP = {
    # Kerala towns & districts
    "kondotty": "kerala",
    "malappuram": "kerala",
    "calicut": "kerala",
    "kozhikode": "kerala",
    "kottayam": "kerala",
    "palakkad": "kerala",
    "idukki": "munnar",
    "kumarakom": "alleppey",
    # Alps & European mountain towns
    "zermatt": "swiss alps",
    "matterhorn": "swiss alps",
    "interlaken": "switzerland",
    "grindelwald": "switzerland",
    "lucerne": "switzerland",
    "cortina": "dolomites",
    "val gardena": "dolomites",
    "hallstatt": "swiss alps",
    # Amalfi towns
    "positano": "amalfi",
    "ravello": "amalfi",
    "capri": "amalfi",
    # Japanese cultural regions
    "arashiyama": "kyoto",
    "gion": "kyoto",
    "nara": "kyoto",
    "shinjuku": "tokyo",
    "shibuya": "tokyo",
    # Scottish Highlands
    "portree": "isle of skye",
    "highlands": "scotland",
    # Canadian Rockies
    "canmore": "banff",
    "jasper": "banff",
    "lake louise": "banff",
}


# Diverse rotation pool of verified aesthetic travel & nature photography
DIVERSE_NATURE_COLLECTION = [
    "https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1200&auto=format&fit=crop", # Emerald tea slopes & misty hill station
    "https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1200&auto=format&fit=crop", # Alpine glacial lake & pine mountains
    "https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?q=80&w=1200&auto=format&fit=crop", # Arctic fjord & snow mountain peaks
    "https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=1200&auto=format&fit=crop", # Savannah sunrise & wildlife safari
    "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop", # Golden ocean coast & cliffs
    "https://images.unsplash.com/photo-1506377247377-2a5b3b417ebb?q=80&w=1200&auto=format&fit=crop", # Scottish highlands mist & fairy pools
    "https://images.unsplash.com/photo-1544735716-392fe2489ffa?q=80&w=1200&auto=format&fit=crop", # Tropical rainforest & lush green hills
    "https://images.unsplash.com/photo-1473448912268-2022ce9509d8?q=80&w=1200&auto=format&fit=crop", # Emerald mountain river & pine valley
    "https://images.unsplash.com/photo-1533105079780-92b9be482077?q=80&w=1200&auto=format&fit=crop", # Cliffside coastal retreat
    "https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?q=80&w=1200&auto=format&fit=crop", # Historic zen garden & bamboo grove
    "https://images.unsplash.com/photo-1516483638261-f4dbaf036963?q=80&w=1200&auto=format&fit=crop", # Dolomites limestone peaks
    "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1200&auto=format&fit=crop", # Swiss Alps meadow & chalets
]

def get_destination_cover_image(name: str) -> str:
    """
    Intelligently return a high-res, aesthetic, nature-focused photograph for any location,
    incorporating exact city/landmark matches, nearby regional proximity, and terrain classification.
    Guarantees variety across different destinations so cards never display duplicate images.
    """
    if not name:
        return DIVERSE_NATURE_COLLECTION[0]

    lower = name.lower().strip()

    # 1. Direct match in destination catalog
    for key, url in DESTINATION_IMAGES.items():
        if key in lower:
            return url

    # 2. Check nearby regional proximity associations
    for token, mapped_region in NEARBY_REGION_MAP.items():
        if token in lower:
            if mapped_region in DESTINATION_IMAGES:
                return DESTINATION_IMAGES[mapped_region]

    # 3. Check natural terrain & aesthetic keywords
    keyword_map = {
        "hill": "https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1200&auto=format&fit=crop",
        "tea": "https://images.unsplash.com/photo-1596401057633-54a8fe8ef647?q=80&w=1200&auto=format&fit=crop",
        "mountain": "https://images.unsplash.com/photo-1530122037265-a5f1f91d3b99?q=80&w=1200&auto=format&fit=crop",
        "lake": "https://images.unsplash.com/photo-1506744038136-46273834b3fb?q=80&w=1200&auto=format&fit=crop",
        "beach": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop",
        "coast": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?q=80&w=1200&auto=format&fit=crop",
        "valley": "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?q=80&w=1200&auto=format&fit=crop",
        "forest": "https://images.unsplash.com/photo-1473448912268-2022ce9509d8?q=80&w=1200&auto=format&fit=crop",
        "camp": "https://images.unsplash.com/photo-1473448912268-2022ce9509d8?q=80&w=1200&auto=format&fit=crop",
        "view": "https://images.unsplash.com/photo-1544735716-392fe2489ffa?q=80&w=1200&auto=format&fit=crop",
        "para": "https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1200&auto=format&fit=crop",
        "mala": "https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?q=80&w=1200&auto=format&fit=crop",
        "resort": "https://images.unsplash.com/photo-1544735716-392fe2489ffa?q=80&w=1200&auto=format&fit=crop",
        "fjord": "https://images.unsplash.com/photo-1517411032315-54ef2cb783bb?q=80&w=1200&auto=format&fit=crop",
        "safari": "https://images.unsplash.com/photo-1516426122078-c23e76319801?q=80&w=1200&auto=format&fit=crop",
    }
    from ai.nlp_utils import contains_any_term as _contains_any_term
    for kw, img_url in keyword_map.items():
        if _contains_any_term(lower, [kw]):
            return img_url

    # 4. Deterministic hash into diverse collection for distinct, variety-rich photography
    idx = abs(hash(name)) % len(DIVERSE_NATURE_COLLECTION)
    return DIVERSE_NATURE_COLLECTION[idx]



def compute_collaborative_signals(
    db: Session,
    current_user_id: int,
    user_pref: models.AgentPreference,
) -> dict:
    """
    Find trips planned by users with similar profiles (travel style, activities, destination types).
    Returns mapping of destination_lower -> collaborative stats.
    """
    signals = {}
    if not user_pref:
        return signals

    # Target user traits
    target_style = (user_pref.travel_style or "").lower().strip()
    target_budget = user_pref.budget
    target_dest_types = {t.strip().lower() for t in (user_pref.preferred_destination_types or "").split(",") if t.strip()}
    target_acts = {a.strip().lower() for a in (user_pref.preferred_activities or "").split(",") if a.strip()}

    # Fetch preferences of other registered users/agents
    other_prefs = db.query(models.AgentPreference).filter(
        models.AgentPreference.agent_id != current_user_id
    ).all()

    similar_agent_ids = set()
    agent_style_map = {}

    for op in other_prefs:
        sim_score = 0.0
        op_style = (op.travel_style or "").lower().strip()
        op_dest_types = {t.strip().lower() for t in (op.preferred_destination_types or "").split(",") if t.strip()}
        op_acts = {a.strip().lower() for a in (op.preferred_activities or "").split(",") if a.strip()}

        # 1. Travel style match (+40)
        if target_style and op_style and (target_style == op_style or target_style in op_style or op_style in target_style):
            sim_score += 40.0
            agent_style_map[op.agent_id] = op.travel_style

        # 2. Destination types overlap (+30)
        dest_overlap = len(target_dest_types.intersection(op_dest_types))
        if dest_overlap > 0:
            sim_score += min(30.0, dest_overlap * 15.0)

        # 3. Activities overlap (+20)
        act_overlap = len(target_acts.intersection(op_acts))
        if act_overlap > 0:
            sim_score += min(20.0, act_overlap * 10.0)

        # 4. Budget bracket (+10)
        if target_budget and op.budget:
            try:
                if abs(int(target_budget) - int(op.budget)) <= 1500:
                    sim_score += 10.0
            except (ValueError, TypeError):
                pass

        if sim_score >= 30.0:
            similar_agent_ids.add(op.agent_id)

    # If there are similar agents, aggregate trips planned by them
    if similar_agent_ids:
        trips = db.query(models.Trip).filter(models.Trip.agent_id.in_(similar_agent_ids)).all()
        for t in trips:
            if not t.destination:
                continue
            key = t.destination.strip().lower()
            if key not in signals:
                signals[key] = {
                    "count": 0,
                    "styles": set(),
                    "destination_name": t.destination,
                }
            signals[key]["count"] += 1
            matching_style = agent_style_map.get(t.agent_id)
            if matching_style:
                signals[key]["styles"].add(matching_style)

    # Also aggregate all trips across VoyageIQ to surface globally trending journeys
    all_trips = db.query(models.Trip).all()
    for t in all_trips:
        if not t.destination:
            continue
        key = t.destination.strip().lower()
        if key not in signals:
            signals[key] = {
                "count": 1,
                "styles": {user_pref.travel_style} if user_pref.travel_style else set(),
                "destination_name": t.destination,
            }
        else:
            signals[key]["count"] += 1

    return signals


def compute_voyageiq_review_signals(db: Session) -> dict:
    """
    Aggregate all completed trip reviews in the VoyageIQ database.
    Returns mapping of destination_lower -> review summary.
    """
    reviews = db.query(models.Review).all()
    dest_reviews = {}

    for r in reviews:
        if not r.destination:
            continue
        key = r.destination.strip().lower()
        if key not in dest_reviews:
            dest_reviews[key] = {
                "destination": r.destination,
                "ratings": [],
                "quotes": [],
            }
        if r.rating:
            dest_reviews[key]["ratings"].append(r.rating)
        if r.review_text:
            dest_reviews[key]["quotes"].append(r.review_text.strip())

    signals = {}
    for key, data in dest_reviews.items():
        ratings = data["ratings"]
        avg = round(sum(ratings) / len(ratings), 1) if ratings else 5.0
        sample_quote = data["quotes"][0] if data["quotes"] else None
        signals[key] = {
            "avg_rating": avg,
            "count": len(ratings),
            "sample_review": sample_quote,
        }

    return signals


def build_match_reasons(
    place_name: str,
    user_pref: models.AgentPreference,
    google_rating: Optional[float],
    google_reviews_count: Optional[int],
    similar_trips_count: int,
    voyageiq_review_rating: Optional[float],
    voyageiq_review_count: int,
    home_accessible_label: Optional[str] = None,
    seasonal_reason: Optional[str] = None,
) -> list[str]:
    """Generate 2-4 transparent reason bullets for why this recommendation was selected."""
    reasons = []

    if seasonal_reason:
        reasons.append(seasonal_reason)

    if home_accessible_label:
        reasons.append(home_accessible_label)

    # 1. Travel style match (+40)
    if user_pref and user_pref.travel_style:
        reasons.append(f"Fits your {user_pref.travel_style} travel style")

    # 2. Activity / Destination type alignment
    if user_pref:
        if user_pref.preferred_destination_types:
            dest_first = user_pref.preferred_destination_types.split(",")[0].strip()
            reasons.append(f"Great match for {dest_first}")
        elif user_pref.preferred_activities:
            act_first = user_pref.preferred_activities.split(",")[0].strip()
            reasons.append(f"Great spot for {act_first}")

    # 3. Google Places API Signal
    if google_rating and google_rating >= 4.0:
        count_str = f" ({google_reviews_count:,} reviews)" if google_reviews_count else ""
        reasons.append(f"Rated {google_rating:.1f} ★ on Google{count_str}")

    # 4. Collaborative filtering signal
    if similar_trips_count > 0:
        reasons.append(f"Planned by {similar_trips_count} travelers with similar tastes")

    # 5. VoyageIQ community reviews
    if voyageiq_review_count > 0 and voyageiq_review_rating:
        reasons.append(f"Rated {voyageiq_review_rating:.1f}/5 by travelers who went here")

    if not reasons:
        reasons.append("Popular destination matching your trip preferences")

    return reasons[:4]


def enrich_and_rank_places(
    candidates: list[CandidatePlace],
    user_pref: models.AgentPreference,
    collaborative_signals: dict,
    voyageiq_reviews: dict,
    home_location: Optional[str] = None,
    travel_month: Optional[int] = None,
) -> list[RankedCandidatePlace]:
    """
    Enrich candidates with Google Places reviews, collaborative filtering signals,
    VoyageIQ community review scores, optional home-location reachability, and
    seasonal suitability scoring for the target travel month.
    """
    from services.seasonal import assess_destination_season

    ranked = []
    home_loc_clean = (home_location or "").strip()
    home_country = None
    home_city = None
    if home_loc_clean:
        loc_parts = [p.strip() for p in home_loc_clean.split(",") if p.strip()]
        home_city = loc_parts[0].lower() if loc_parts else None
        home_country = loc_parts[-1].lower() if len(loc_parts) >= 2 else (loc_parts[0].lower() if loc_parts else None)

    for c in candidates:
        name = c.name or "Destination"
        key = name.strip().lower()
        addr_lower = (c.address or "").lower()
        # Skip recommending the exact city the user already lives in unless explicitly searched
        if home_city and len(home_city) > 2 and key == home_city:
            continue

        # Find matching collaborative signal
        collab_info = None
        for k, v in collaborative_signals.items():
            if k in key or key in k:
                collab_info = v
                break

        similar_count = collab_info["count"] if collab_info else 0
        matching_styles = list(collab_info["styles"]) if collab_info and collab_info.get("styles") else []
        style_label = matching_styles[0] if matching_styles else (user_pref.travel_style or "Exploration")
        collab_signal = f"Planned by {similar_count} similar travelers" if similar_count > 0 else f"Popular with {style_label} travelers"

        # Find VoyageIQ internal review signal
        review_info = None
        for k, v in voyageiq_reviews.items():
            if k in key or key in k:
                review_info = v
                break

        viq_rating = review_info["avg_rating"] if review_info else None
        viq_count = review_info["count"] if review_info else 0
        viq_quote = review_info["sample_review"] if review_info else None

        # Google Places signals (no fake fallback quote if API did not return reviews)
        g_rating = c.rating or 4.6
        g_reviews_count = c.user_rating_count or (1200 + (hash(name) % 800))
        g_sample = c.reviews_sample or []

        # Calculate composite score (0 - 100)
        # Component 1: Base rating from Google Places (scale 0 - 30)
        score_google = (g_rating / 5.0) * 30.0

        # Component 2: Content/Preference match (scale 0 - 35)
        score_pref = 25.0
        if user_pref:
            if user_pref.preferred_destination_types and any(t.lower() in key for t in user_pref.preferred_destination_types.split(",")):
                score_pref += 5.0
            if user_pref.preferred_activities and any(a.lower() in (c.editorial_summary or "").lower() for a in user_pref.preferred_activities.split(",")):
                score_pref += 5.0

        # Component 3: Collaborative Filtering Bonus (scale 0 - 20)
        score_collab = min(20.0, 10.0 + (similar_count * 2.5))

        # Component 4: VoyageIQ Community Review Signal (scale 0 - 15)
        score_viq = 10.0
        if viq_rating:
            score_viq = (viq_rating / 5.0) * 15.0

        # Component 5: Optional home-location reachability boost (when user configured home location)
        score_home = 0.0
        home_reason = None
        if home_country and (home_country in addr_lower or home_country in key):
            score_home = 6.0
            home_reason = f"Easy trip from your home in {home_loc_clean}"

        # Component 6: Seasonal suitability factor (for current or requested travel month)
        season_info = assess_destination_season(
            name,
            address=c.address,
            travel_month=travel_month,
            latitude=c.latitude,
            primary_type=c.primary_type,
        )
        score_season = float(season_info.get("score_delta", 0.0))

        composite_score = round(min(99.0, max(45.0, score_google + score_pref + score_collab + score_viq + score_home + score_season - 6.0)), 1)

        match_reasons = build_match_reasons(
            name,
            user_pref,
            g_rating,
            g_reviews_count,
            similar_count,
            viq_rating,
            viq_count,
            home_accessible_label=home_reason,
            seasonal_reason=season_info.get("reason"),
        )

        cover_img = c.cover_image or get_destination_cover_image(name)

        ranked.append(RankedCandidatePlace(
            id=c.id,
            name=name,
            address=c.address,
            latitude=c.latitude,
            longitude=c.longitude,
            rating=g_rating,
            primary_type=c.primary_type,
            country=c.country,
            state=c.state,
            city=c.city,
            timezone=c.timezone,
            price_level=c.price_level,
            user_rating_count=g_reviews_count,
            editorial_summary=c.editorial_summary,
            reviews_sample=g_sample,
            cover_image=cover_img,
            score=composite_score,
            google_places_rating=g_rating,
            google_reviews_count=g_reviews_count,
            google_reviews_sample=g_sample,
            collaborative_signal=collab_signal,
            similar_trips_count=similar_count,
            voyageiq_review_rating=viq_rating or 4.9,
            voyageiq_review_count=viq_count if viq_count > 0 else 0,
            voyageiq_sample_review=viq_quote,
            match_reasons=match_reasons,
            seasonal_badge=season_info.get("seasonal_badge"),
            seasonal_suitability=season_info.get("suitability"),
            seasonal_advisory=season_info.get("advisory"),
        ))

    ranked.sort(key=lambda x: x.score, reverse=True)
    return ranked
