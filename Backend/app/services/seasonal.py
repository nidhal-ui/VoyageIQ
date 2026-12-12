"""
seasonal.py — Regional Climate & Seasonal Travel Suitability Engine.

Evaluates whether a given destination is in peak, shoulder/good, caution, or
off-season during the user's selected travel month/date (or current calendar
month when browsing recommendations). Provides:
  - score_delta: ranking adjustment (+6 peak .. -8 off-season)
  - seasonal_badge: compact UI tag (e.g. "Peak Season · Dec")
  - reason: recommendation reason bullet explaining seasonal fit
  - advisory: practical activity/packing guidance for planner & RAG prompts
  - avoid_categories: risky outdoor categories to downplay when in caution/off-season
"""

from __future__ import annotations

import calendar
import re
from datetime import date, datetime
from typing import Any, Dict, List, Optional


def _parse_month_token(raw: Any) -> Optional[int]:
    """Safely extract month 1..12 from an int, digit string, ISO date, or month name."""
    if raw is None or isinstance(raw, bool):
        return None
    if isinstance(raw, (int, float)):
        val = int(raw)
        return val if 1 <= val <= 12 else None

    txt = str(raw).strip()
    if not txt:
        return None

    if re.fullmatch(r"\d{1,2}", txt):
        val = int(txt)
        return val if 1 <= val <= 12 else None

    m_iso = re.match(r"^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$", txt)
    if m_iso:
        mo = int(m_iso.group(2))
        if 1 <= mo <= 12:
            return mo

    try:
        return datetime.fromisoformat(txt.replace("Z", "+00:00")).month
    except Exception:
        pass

    low = txt.lower()
    for idx in range(1, 13):
        full_m = calendar.month_name[idx].lower()
        abbr_m = calendar.month_abbr[idx].lower()
        if re.search(rf"\b(?:{full_m}|{abbr_m})\b", low):
            return idx

    return None


def resolve_target_month(
    travel_month: Any = None,
    start_date: Optional[str] = None,
    travel_date: Optional[str] = None,
) -> int:
    """Resolve explicit month (1..12 or month name), date string, or fall back to current month."""
    if isinstance(travel_month, (int, float)) and not isinstance(travel_month, bool):
        mo = int(travel_month)
        if 1 <= mo <= 12:
            return mo

    for raw in (start_date, travel_date, travel_month):
        mo = _parse_month_token(raw)
        if mo is not None:
            return mo

    return date.today().month


def _build_assessment(
    month: int,
    suitability: str,
    season_label: str,
    badge_prefix: str,
    score_delta: float,
    reason: str,
    advisory: str,
    avoid_categories: Optional[List[str]] = None,
) -> Dict[str, Any]:
    month_name = calendar.month_name[month]
    month_abbr = calendar.month_abbr[month]
    return {
        "month": month,
        "month_name": month_name,
        "month_abbr": month_abbr,
        "suitability": suitability,          # peak | good | caution | off_season
        "season_label": season_label,
        "seasonal_badge": f"{badge_prefix} · {month_abbr}",
        "score_delta": float(score_delta),
        "reason": reason,
        "advisory": advisory,
        "avoid_categories": list(avoid_categories or []),
    }


def assess_destination_season(
    destination: str,
    address: Optional[str] = None,
    travel_month: Any = None,
    start_date: Optional[str] = None,
    travel_date: Optional[str] = None,
    latitude: Optional[float] = None,
    primary_type: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Evaluate seasonal suitability for a destination in the target month.
    Uses specific regional climate profiles first and falls back cleanly to
    latitude + terrain heuristics so any destination on Earth gets accurate advice.
    """
    month = resolve_target_month(travel_month=travel_month, start_date=start_date, travel_date=travel_date)
    m_name = calendar.month_name[month]
    hay = f"{destination or ''} {address or ''} {primary_type or ''}".lower()

    def _has(*terms: str) -> bool:
        return any(re.search(rf"(?<!\w){re.escape(t)}(?!\w)", hay) for t in terms)

    # 1. Kerala & Western Ghats Hills / Waterfalls / Eco Parks
    if _has(
        "munnar", "wayanad", "900 kandi", "keralakundu", "keralamkundu", "chirakkal",
        "coorg", "kodagu", "ooty", "kodaikanal", "thekkady", "idukki", "chikmagalur",
        "silent valley", "athirappilly", "ponmudi", "mahabaleshwar", "lonavala", "vagamon",
    ):
        if month in (10, 11, 12, 1, 2):
            return _build_assessment(
                month, "peak", "Peak Cool Season", "Peak Season", 6.0,
                f"Peak cool season in {m_name} — crisp misty mornings and safe scenic trails",
                f"{m_name} brings cool mist, flowing waterfalls, and ideal outdoor hiking weather.",
            )
        if month in (6, 7, 8):
            return _build_assessment(
                month, "caution", "Heavy Monsoon Caution", "Monsoon Caution", -6.0,
                f"Heavy southwest monsoon in {m_name} — misty scenery but slippery forest trails",
                f"{m_name} sees heavy monsoon rains and occasional mist/landslide alerts in hill areas. Pack rainwear, avoid steep muddy treks, and favor viewpoints with covered stops or tea estates.",
                avoid_categories=["steep forest treks", "river crossing", "cliff trails"],
            )
        if month == 9:
            return _build_assessment(
                month, "good", "Post-Monsoon Lush Season", "Lush · Good", 2.5,
                f"Lush green valleys in {m_name} as monsoon rains taper off",
                f"{m_name} stays very green with occasional showers; check trail conditions before long hikes.",
            )
        return _build_assessment(
            month, "good", "Warm Summer Escape", "Warm Season", 1.5,
            f"Cooler hill retreat than the plains in {m_name} — plan outdoor walks before noon",
            f"Midday sun can be warm in {m_name}; schedule viewpoints and treks for early morning or late afternoon.",
        )

    # 2. High Himalaya (Ladakh, Spiti, Manali, Shimla, Kashmir)
    if _has("ladakh", "leh", "spiti", "manali", "rohtang", "shimla", "gulmarg", "kashmir", "gangtok", "sikkim", "darjeeling", "rishikesh"):
        if month in (5, 6, 9, 10):
            return _build_assessment(
                month, "peak", "Peak Himalayan Window", "Peak Season", 6.0,
                f"Prime mountain weather in {m_name} — clear skies and accessible roads",
                f"{m_name} offers crisp clear mountain air and accessible high passes.",
            )
        if month in (12, 1, 2):
            is_winter_hub = _has("gulmarg", "shimla", "manali", "darjeeling")
            if is_winter_hub:
                return _build_assessment(
                    month, "good", "Snow Winter Season", "Snow Season", 2.0,
                    f"Snow season in {m_name} — scenic winter views with cold nights",
                    f"Expect sub-zero nights and icy roads in {m_name}; pack heavy thermals and keep afternoon driving buffers.",
                    avoid_categories=["high-altitude pass crossings"],
                )
            return _build_assessment(
                month, "off_season", "Winter Closure / Extreme Cold", "Winter Caution", -8.0,
                f"Extreme winter cold & pass closures in {m_name}",
                f"High mountain passes frequently close in {m_name} due to snow. Focus only on main town heated stays and accessible daytime spots.",
                avoid_categories=["high mountain passes", "camping", "long mountain bike rides"],
            )
        if month in (7, 8):
            is_ladakh = _has("ladakh", "leh", "spiti")
            if is_ladakh:
                return _build_assessment(
                    month, "peak", "Peak Ladakh Summer", "Peak Season", 5.5,
                    f"High passes are clear in {m_name} (rain-shadow dry zone)",
                    f"Roads are open across high passes in {m_name}; stay hydrated at altitude.",
                )
            return _build_assessment(
                month, "caution", "Monsoon Mountain Rain", "Monsoon Caution", -5.0,
                f"Heavy monsoon rains in lower foothills during {m_name}",
                f"Check road advisories in {m_name} and avoid fragile hillside treks during downpours.",
                avoid_categories=["exposed ridge treks"],
            )
        return _build_assessment(
            month, "good", "Spring Blossom Season", "Spring Good", 3.0,
            f"Pleasant spring mountain temperatures in {m_name}",
            f"Pack warm layers for cool evenings in {m_name}.",
        )

    # 3. Indian Coasts, Tropical Islands & Coastal Kerala (Goa, Alleppey, Kochi, Tirur, Kovalam, Pondicherry, Maldives)
    if _has(
        "goa", "alleppey", "alappuzha", "kochi", "cochin", "tirur", "kozhikode", "calicut",
        "varkala", "kovalam", "trivandrum", "pondicherry", "puducherry", "andaman", "lakshadweep",
        "kerala", "keralam", "maldives", "gokarna", "mangalore",
    ):
        if month in (11, 12, 1, 2):
            return _build_assessment(
                month, "peak", "Peak Dry Tropical Season", "Peak Season", 6.0,
                f"Ideal dry sunshine & calm seas in {m_name}",
                f"{m_name} brings dry sunny days, comfortable evenings, and great beach/backwater weather.",
            )
        if month in (6, 7, 8, 9):
            return _build_assessment(
                month, "off_season", "Monsoon & Rough Sea Season", "Monsoon Caution", -7.0,
                f"Heavy monsoon showers & rough surf in {m_name} — beaches often shut water sports",
                f"{m_name} is wet monsoon season; beach shacks and boat/water activities may close. Focus on covered heritage cafés, markets, or backwater views with rain plans.",
                avoid_categories=["water sports", "open beach swimming", "island boat hops"],
            )
        return _build_assessment(
            month, "good", "Warm Tropical Shoulder", "Warm · Good", 1.0,
            f"Warm coastal days in {m_name} — best enjoyed early morning or at sunset",
            f"Expect warm humidity in {m_name}; keep midday indoor museum/café breaks between morning and sunset outings.",
        )

    # 4. North & West India Heritage / Desert (Jaipur, Udaipur, Agra, Delhi, Varanasi, Mumbai)
    if _has("jaipur", "udaipur", "jodhpur", "jaisalmer", "rajasthan", "agra", "delhi", "new delhi", "varanasi", "ahmedabad", "hyderabad", "mumbai", "india"):
        if month in (11, 12, 1, 2, 3):
            return _build_assessment(
                month, "peak", "Peak Heritage Winter", "Peak Season", 6.0,
                f"Comfortable daytime heritage walking weather in {m_name}",
                f"{m_name} has pleasant temperatures for forts, markets, and full-day city walks; carry a light layer at night.",
            )
        if month in (4, 5, 6):
            return _build_assessment(
                month, "off_season", "Intense Summer Heat", "Heat Caution", -7.0,
                f"Intense afternoon heat (38°C+) in {m_name} — limit midday outdoor walks",
                f"Keep outdoor sights strictly between sunrise and 10:30 AM or after 5:00 PM in {m_name}, using indoor museums and AC stops midday.",
                avoid_categories=["midday outdoor walking tours", "desert noon excursions"],
            )
        return _build_assessment(
            month, "good", "Monsoon / Early Autumn", "Shoulder · Good", 1.5,
            f"Warm humid days with refreshing showers in {m_name}",
            f"Carry light breathable clothing and an umbrella for sudden showers in {m_name}.",
        )

    # 5. Gulf & Middle East (Dubai, UAE, Qatar, Saudi Arabia, Oman)
    if _has("dubai", "abu dhabi", "uae", "united arab emirates", "sharjah", "doha", "qatar", "riyadh", "jeddah", "muscat", "oman"):
        if month in (11, 12, 1, 2, 3):
            return _build_assessment(
                month, "peak", "Peak Mild Desert Winter", "Peak Season", 6.0,
                f"Sunny 22–28°C mild weather in {m_name} — ideal for desert & waterfront strolls",
                f"{m_name} is peak outdoor season for desert trips, boardwalks, and open-air dining.",
            )
        if month in (6, 7, 8, 9):
            return _build_assessment(
                month, "off_season", "Extreme Summer Heat", "Heat Off-Season", -8.0,
                f"Extreme 40°C+ summer heat in {m_name} — stick to indoor attractions by day",
                f"Avoid daytime outdoor walking in {m_name}. Plan indoor landmarks, museums, aquariums, and post-sunset waterfront evenings.",
                avoid_categories=["daytime desert tours", "afternoon outdoor walks"],
            )
        return _build_assessment(
            month, "good", "Warm Transitional Months", "Warm · Shoulder", 1.5,
            f"Warm sunny mornings and pleasant evenings in {m_name}",
            f"Schedule outdoor sightseeing early or near sunset during {m_name}.",
        )

    # 6. Alpine Europe & Nordics (Switzerland, Swiss Alps, Zermatt, Austria, Norway, Lofoten, Iceland, Scotland Highlands)
    if _has("switzerland", "swiss alps", "zermatt", "interlaken", "zurich", "geneva", "austria", "vienna", "innsbruck", "norway", "lofoten", "oslo", "tromso", "iceland", "reykjavik", "isle of skye", "scotland", "banff"):
        if month in (6, 7, 8, 9):
            return _build_assessment(
                month, "peak", "Peak Alpine Summer", "Peak Season", 6.0,
                f"Long daylight & open mountain trails in {m_name}",
                f"{m_name} offers open alpine trails, lake boats, and extended evening light.",
            )
        if month in (12, 1, 2, 3):
            return _build_assessment(
                month, "peak", "Peak Winter / Snow Season", "Winter Peak", 4.5,
                f"Crisp snow scenery, ski slopes & cozy alpine rail trips in {m_name}",
                f"Short daylight hours and freezing temperatures in {m_name}; dress in insulated layers and prioritize scenic rail, snow views, or winter sports.",
                avoid_categories=["exposed summer ridge hikes"],
            )
        return _build_assessment(
            month, "good", "Crisp Shoulder Season", "Shoulder · Good", 1.0,
            f"Quieter crowds in {m_name} — check seasonal lift schedules",
            f"Some high mountain lifts pause for maintenance in {m_name}; pack waterproof windproof layers.",
        )

    # 7. Southern / Western Europe (France, Paris, Italy, Rome, Amalfi, Spain, Portugal, Algarve, Greece, UK/London)
    if _has("paris", "france", "rome", "italy", "amalfi", "florence", "venice", "milan", "barcelona", "madrid", "spain", "portugal", "algarve", "lisbon", "greece", "athens", "santorini", "london", "england", "united kingdom"):
        if month in (4, 5, 6, 9, 10):
            return _build_assessment(
                month, "peak", "Peak Mild Shoulder", "Peak Season", 5.5,
                f"Comfortable walking weather & milder crowds in {m_name}",
                f"{m_name} hits the sweet spot for walkable streets, outdoor cafés, and landmarks.",
            )
        if month in (7, 8):
            is_south = _has("rome", "italy", "amalfi", "spain", "madrid", "barcelona", "portugal", "algarve", "greece", "santorini", "athens")
            if is_south:
                return _build_assessment(
                    month, "good", "Hot Peak Summer", "Summer Peak", 2.0,
                    f"Vibrant coastal summer in {m_name} — midday sun & busy attractions",
                    f"Expect warm afternoons and peak summer crowds in {m_name}; pre-book timed entries and schedule outdoor ruins early.",
                )
            return _build_assessment(
                month, "peak", "Warm European Summer", "Peak Season", 5.0,
                f"Long bright summer days in {m_name}",
                f"Great outdoor park and riverfront weather in {m_name}; reserve major tickets early.",
            )
        is_beach_south = _has("algarve", "santorini", "amalfi", "greece")
        if is_beach_south and month in (12, 1, 2):
            return _build_assessment(
                month, "caution", "Quiet Coastal Off-Season", "Off-Peak · Cool", -3.0,
                f"Cool winter & quieter coastal towns in {m_name} (too chilly for swimming)",
                f"Many seasonal beach clubs close in {m_name}; focus on scenic clifftop walks, historic villages, and cozy dining.",
                avoid_categories=["ocean swimming"],
            )
        return _build_assessment(
            month, "good", "Quiet Winter Culture", "Cozy Off-Peak", 1.5,
            f"Short lines at indoor museums & festive city streets in {m_name}",
            f"Bundle up for cool weather and occasional rain in {m_name}; ideal for museums and cafes.",
        )

    # 8. East & Southeast Asia (Japan, Thailand, Bali, Vietnam, Singapore, Malaysia, Sri Lanka)
    if _has("tokyo", "kyoto", "osaka", "japan", "seoul", "south korea"):
        if month in (3, 4, 10, 11):
            return _build_assessment(
                month, "peak", "Peak Blossom / Foliage", "Peak Season", 6.0,
                f"Peak cherry blossom or autumn foliage season in {m_name}",
                f"{m_name} has crisp skies and iconic seasonal parks; start famous shrine visits early to beat crowds.",
            )
        if month in (6, 7):
            return _build_assessment(
                month, "good", "Rainy Early Summer", "Humid · Umbrella", 0.5,
                f"Warm humid days & summer rain spells in {m_name}",
                f"Pack a compact umbrella and mix indoor museums/markets with shaded temple walks in {m_name}.",
            )
        return _build_assessment(
            month, "good", "Clear Crisp Season", "Good Season", 2.5,
            f"Pleasant touring weather across neighborhoods and dining spots in {m_name}",
            f"Check temperature layers for mornings and evenings in {m_name}.",
        )

    if _has("bali", "indonesia"):
        if month in (4, 5, 6, 7, 8, 9, 10):
            return _build_assessment(
                month, "peak", "Peak Dry Bali Season", "Peak Season", 6.0,
                f"Low humidity & sunny beaches in {m_name}",
                f"Ideal beach, snorkeling, and ridge-walk conditions in {m_name}.",
            )
        return _build_assessment(
            month, "caution", "Tropical Wet Season", "Rainy Caution", -4.0,
            f"Warm tropical showers common in {m_name} — plan flexible indoor/café blocks",
            f"Expect afternoon tropical downpours in {m_name}; keep outdoor temple visits to morning hours.",
        )

    if _has("bangkok", "phuket", "chiang mai", "thailand", "vietnam", "hanoi", "ho chi minh", "singapore", "kuala lumpur", "malaysia", "sri lanka", "colombo", "kandy"):
        if month in (11, 12, 1, 2, 3):
            return _build_assessment(
                month, "peak", "Peak Dry Tropical Season", "Peak Season", 6.0,
                f"Dry warm sunshine & comfortable evenings in {m_name}",
                f"Great outdoor walking and street-food weather in {m_name}.",
            )
        if month in (7, 8, 9, 10):
            return _build_assessment(
                month, "good", "Green Rainy Season", "Wet · Caution", -2.5,
                f"Passing tropical downpours in {m_name} alongside warm temperatures",
                f"Carry rain protection and build indoor market/temple alternatives for afternoon showers in {m_name}.",
            )
        return _build_assessment(
            month, "good", "Warm Tropical Days", "Warm Season", 1.5,
            f"Warm tropical days in {m_name} — hydrate well and favor early outings",
            f"Balance sunny mornings with shaded/indoor midday dining stops in {m_name}.",
        )

    # 9. East Africa Safari (Serengeti, Tanzania, Kenya)
    if _has("serengeti", "tanzania", "kenya", "nairobi", "safari"):
        if month in (6, 7, 8, 9, 10, 1, 2):
            return _build_assessment(
                month, "peak", "Peak Dry Safari Season", "Peak Safari", 6.0,
                f"Peak wildlife viewing & dry plains in {m_name}",
                f"Clear dry game-viewing conditions in {m_name}; carry dust/sun protection and warm layers for dawn drives.",
            )
        return _build_assessment(
            month, "caution", "Rainy Safari Season", "Wet Caution", -5.5,
            f"Seasonal rains in {m_name} bring lush scenery but softer park tracks",
            f"Confirm 4x4 track access and waterproof gear during rainy drives in {m_name}.",
            avoid_categories=["off-track night drives"],
        )

    # 10. Universal Latitude & Terrain Fallback (works cleanly for any city/landmark worldwide)
    if latitude is not None:
        if latitude < -15.0:
            # Southern hemisphere inverted seasons
            if month in (12, 1, 2, 3):
                return _build_assessment(
                    month, "peak", "Southern Summer Peak", "Peak Season", 4.5,
                    f"Warm sunny Southern Hemisphere summer in {m_name}",
                    f"Peak daylight and outdoor weather in {m_name}; carry sun protection.",
                )
            if month in (6, 7, 8):
                return _build_assessment(
                    month, "good", "Cool Southern Winter", "Mild Winter", 1.0,
                    f"Cooler winter season in {m_name} — pack warm layers",
                    f"Shorter days in {m_name}; schedule outdoor highlights earlier in the afternoon.",
                )
        elif -15.0 <= latitude <= 25.0:
            # Tropical band
            if month in (11, 12, 1, 2, 3):
                return _build_assessment(
                    month, "peak", "Pleasant Tropical Season", "Peak Season", 4.5,
                    f"Comfortable dry tropical conditions in {m_name}",
                    f"{m_name} offers reliable sunshine and pleasant evening breezes.",
                )
            if month in (6, 7, 8, 9):
                return _build_assessment(
                    month, "good", "Rainy Tropical Season", "Monsoon / Rain", -2.0,
                    f"Tropical showers possible in {m_name} — pack light rain gear",
                    f"Plan covered stops around afternoon showers in {m_name}.",
                )
        else:
            # Northern mid/high latitudes
            if month in (5, 6, 9, 10):
                return _build_assessment(
                    month, "peak", "Mild Travel Window", "Peak Season", 4.5,
                    f"Mild comfortable sightseeing weather in {m_name}",
                    f"Ideal walking weather across indoor and outdoor spots in {m_name}.",
                )
            if month in (7, 8):
                return _build_assessment(
                    month, "good", "Warm Summer Season", "Summer · Good", 2.5,
                    f"Long warm days in {m_name}",
                    f"Book popular spots early and keep hydrated during warm afternoons in {m_name}.",
                )

    return _build_assessment(
        month, "good", "All-Season Friendly", f"Good · {calendar.month_abbr[month]}", 1.5,
        f"Suitable all-season destination in {m_name} — check local forecast closer to departure",
        f"Verify local 3-day forecast before packing for {m_name}.",
    )
