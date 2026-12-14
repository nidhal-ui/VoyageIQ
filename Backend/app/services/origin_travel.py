"""
origin_travel.py — Hometown-to-Destination Distance & Travel Mode Intelligence.

Uses live Google Places coordinates together with Google Routes API
(and Haversine air-distance fallback for overseas/no-road pairs) to compute
real travel distance, driving time, distance band, and suitable transport modes.
"""

from __future__ import annotations

import logging
import math
import time
from typing import Any, Dict, List, Optional

from services.destination_resolver import get_place_location
from services.routes import routes_service

logger = logging.getLogger(__name__)

_ORIGIN_CACHE: Dict[str, tuple[float, Dict[str, Any]]] = {}
_ORIGIN_CACHE_TTL_SEC = 600


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.asin(min(1.0, math.sqrt(a))), 1)


def _format_duration_hours(seconds: int) -> str:
    mins = max(1, int(round(seconds / 60)))
    hrs, rem = divmod(mins, 60)
    if hrs <= 0:
        return f"{rem} min"
    if rem == 0:
        return f"{hrs} hr"
    return f"{hrs} hr {rem} min"


def classify_origin_distance(
    origin: str,
    destination: str,
    distance_km: float,
    drive_seconds: Optional[int],
    is_road_reachable: bool,
    source: str,
) -> Dict[str, Any]:
    """Build distance-aware transport recommendations and summary text."""
    origin_short = (origin or "").split(",")[0].strip() or origin
    dest_short = (destination or "").split(",")[0].strip() or destination
    dur_text = _format_duration_hours(drive_seconds) if drive_seconds else None

    if not is_road_reachable or distance_km > 1800:
        band = "international_or_air"
        modes: List[str] = [
            "Flight + Public Transit",
            "Flight + Private Cab / Car Rental",
            "Flight + Shared Rides",
        ]
        if is_road_reachable and dur_text:
            summary = (
                f"From **{origin_short}** to **{dest_short}** is roughly **{round(distance_km):,} km** "
                f"(~{dur_text} drive — flying is fastest)."
            )
        else:
            summary = (
                f"From **{origin_short}** to **{dest_short}** is roughly **{round(distance_km):,} km** "
                f"(air travel recommended)."
            )
    elif distance_km <= 35:
        band = "local"
        modes = [
            "Own Car / Self-Drive",
            "Bike / Scooter",
            "Private Cab / Auto",
            "Local Bus / Metro",
        ]
        drive_bit = f" (~{dur_text})" if dur_text else ""
        summary = f"**{dest_short}** is just **{distance_km} km**{drive_bit} from **{origin_short}**."
    elif distance_km <= 450:
        band = "regional_road"
        modes = [
            "Own Car / Self-Drive",
            "Bike / Motorcycle",
            "Bus / Train + Local Rides",
            "Private Cab / Chauffeur",
        ]
        drive_bit = f" (~{dur_text} by road)" if dur_text else ""
        summary = f"From **{origin_short}** to **{dest_short}** is about **{round(distance_km):,} km**{drive_bit}."
    else:
        band = "long_domestic"
        modes = [
            "Flight + Local Cab",
            "Train / Sleeper Bus + Local Transit",
            "Long Road Trip (Car / Bike)",
            "Flight + Public Transit",
        ]
        drive_bit = f" (~{dur_text} drive)" if dur_text else ""
        summary = f"From **{origin_short}** to **{dest_short}** is about **{round(distance_km):,} km**{drive_bit}."

    return {
        "origin": origin,
        "origin_short": origin_short,
        "destination": destination,
        "destination_short": dest_short,
        "distance_km": round(float(distance_km), 1),
        "drive_hours": round(drive_seconds / 3600.0, 1) if drive_seconds else None,
        "drive_duration_text": dur_text,
        "is_road_reachable": bool(is_road_reachable),
        "distance_band": band,
        "recommended_modes": modes,
        "summary_line": summary,
        "source": source,
    }


def compute_origin_travel(
    home_location: Optional[str],
    destination: Optional[str],
    dest_coords: Optional[Dict[str, Any]] = None,
) -> Optional[Dict[str, Any]]:
    """
    Compute live distance, travel duration, and distance-tailored transport options
    from the user's hometown to their destination using Google Routes API with Haversine fallback.
    """
    if not home_location or not destination:
        return None
    h_clean = str(home_location).strip()
    d_clean = str(destination).strip()
    if not h_clean or not d_clean:
        return None

    cache_key = f"{h_clean.lower()}=>{d_clean.lower()}"
    cached = _ORIGIN_CACHE.get(cache_key)
    if cached and (time.time() - cached[0]) < _ORIGIN_CACHE_TTL_SEC:
        return dict(cached[1])

    o_coords = get_place_location(h_clean)
    if not o_coords:
        return None

    d_lat = None
    d_lng = None
    if isinstance(dest_coords, dict):
        d_lat = dest_coords.get("lat") if dest_coords.get("lat") is not None else dest_coords.get("latitude")
        d_lng = dest_coords.get("lng") if dest_coords.get("lng") is not None else dest_coords.get("longitude")
    if d_lat is None or d_lng is None:
        resolved_d = get_place_location(d_clean)
        if not resolved_d:
            return None
        d_lat, d_lng = resolved_d["lat"], resolved_d["lng"]

    o_lat, o_lng = o_coords["lat"], o_coords["lng"]
    air_km = _haversine_km(o_lat, o_lng, float(d_lat), float(d_lng))

    distance_km = air_km
    drive_seconds: Optional[int] = None
    is_road_reachable = air_km <= 2200
    source = "air_haversine"

    # Query Google Routes API when endpoints could reasonably share a land/ferry network
    if air_km <= 3500:
        try:
            route = routes_service.compute_route(
                origin_location=[o_lat, o_lng],
                destination_location=[float(d_lat), float(d_lng)],
                travel_mode="DRIVE",
                routing_preference="TRAFFIC_AWARE",
            )
            if route and route.distance_meters is not None:
                distance_km = round(route.distance_meters / 1000.0, 1)
                drive_seconds = route.duration_seconds
                is_road_reachable = True
                source = "google_routes"
            else:
                # No drivable route across oceans/islands
                is_road_reachable = False
                source = "air_haversine"
        except Exception as exc:
            logger.debug("Origin route lookup fell back to Haversine for %s -> %s: %s", h_clean, d_clean, exc)
            if air_km <= 2200:
                distance_km = round(air_km * 1.28, 1)
                drive_seconds = int(round((distance_km / 48.0) * 3600))
                is_road_reachable = True
                source = "estimated_gps"

    result = classify_origin_distance(
        origin=h_clean,
        destination=d_clean,
        distance_km=distance_km,
        drive_seconds=drive_seconds,
        is_road_reachable=is_road_reachable,
        source=source,
    )
    _ORIGIN_CACHE[cache_key] = (time.time(), result)
    return dict(result)
