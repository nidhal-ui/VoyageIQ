"""
destination_resolver.py — Live Google Places Destination Resolution & Confirmation.

Resolves user-typed destination names, partial names, and typos directly against
the live Google Places API (New) Text Search endpoint so any place on Earth can
be found and confirmed with the user ("Did you mean one of these?").
"""

import logging
import os
import re
import time
from typing import Any

import httpx

logger = logging.getLogger(__name__)

_PLACES_TEXT_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"
_PLACES_AUTOCOMPLETE_URL = "https://places.googleapis.com/v1/places:autocomplete"
_RESOLVE_CACHE: dict[str, tuple[float, dict[str, Any]]] = {}
_RESOLVE_CACHE_TTL_SEC = 600
_IGNORED_POI_TYPES = {
    "gas_station", "bus_station", "atm", "bank", "pharmacy", "hospital",
    "supermarket", "convenience_store", "car_repair", "car_wash", "laundry",
    "parking", "post_office", "police",
}
_IGNORED_POI_KEYWORDS = (
    "indian oil", "indianoil", "bharat petroleum", "hp petrol", "petrol pump",
    "oil pump", "fuel station", "ksrtc", "bus stand", "atm ",
)
_RESOLVE_FIELD_MASK = (
    "places.id,"
    "places.displayName,"
    "places.formattedAddress,"
    "places.shortFormattedAddress,"
    "places.addressComponents,"
    "places.types,"
    "places.location"
)
_COORDS_CACHE: dict[str, tuple[float, dict[str, float]]] = {}


def _clean_query(text: str) -> str:
    if not text:
        return ""
    cleaned = re.sub(r"[^\w\s,'-]", " ", text.strip().lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def _format_place_label(raw_place: dict) -> str:
    """Build a clean 'Place Name, Region/Country' label from a Google Places result."""
    display = (raw_place.get("displayName") or {}).get("text") or ""
    if not display:
        return raw_place.get("formattedAddress") or ""

    components = raw_place.get("addressComponents") or []
    admin_area = ""
    country = ""
    for comp in components:
        types = comp.get("types") or []
        long_text = comp.get("longText") or ""
        if "administrative_area_level_1" in types and not admin_area:
            admin_area = long_text
        elif "country" in types and not country:
            country = long_text

    parts = [display]
    if admin_area and admin_area.lower() not in display.lower():
        parts.append(admin_area)
    if country and country.lower() not in display.lower() and country.lower() not in admin_area.lower():
        parts.append(country)

    if len(parts) == 1 and raw_place.get("shortFormattedAddress"):
        return f"{display}, {raw_place['shortFormattedAddress']}" if display.lower() not in raw_place["shortFormattedAddress"].lower() else raw_place["shortFormattedAddress"]

    return ", ".join(parts)


def _autocomplete_google_places(query: str, max_results: int = 5) -> list[str]:
    """Query Google Places Autocomplete (New) for up to 5 real place suggestions."""
    api_key = os.getenv("GOOGLE_PLACES_API_KEY", "").strip()
    if not api_key:
        return []

    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": api_key,
    }
    body = {
        "input": query,
        "languageCode": "en",
    }

    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.post(_PLACES_AUTOCOMPLETE_URL, headers=headers, json=body)
            if resp.status_code != 200:
                logger.warning("Google Places autocomplete error %s: %s", resp.status_code, resp.text[:200])
                return []
            raw_suggestions = resp.json().get("suggestions") or []
            labels: list[str] = []
            for item in raw_suggestions:
                pred = item.get("placePrediction") or {}
                txt = (pred.get("text") or {}).get("text") or ""
                if txt:
                    labels.append(txt)
                if len(labels) >= max_results:
                    break
            return labels
    except Exception as exc:
        logger.warning("Google Places autocomplete exception: %s", exc)
        return []


def _search_google_places(query: str, max_results: int = 5) -> list[dict]:
    """Query Google Places Text Search synchronously for live destination matching."""
    api_key = os.getenv("GOOGLE_PLACES_API_KEY", "").strip()
    if not api_key:
        logger.warning("GOOGLE_PLACES_API_KEY not configured; cannot resolve destination live.")
        return []

    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": api_key,
        "X-Goog-FieldMask": _RESOLVE_FIELD_MASK,
    }
    body = {
        "textQuery": query,
        "maxResultCount": max_results,
        "languageCode": "en",
    }

    try:
        with httpx.Client(timeout=8.0) as client:
            resp = client.post(_PLACES_TEXT_SEARCH_URL, headers=headers, json=body)
            if resp.status_code != 200:
                logger.warning("Google Places resolve error %s: %s", resp.status_code, resp.text[:200])
                return []
            return resp.json().get("places") or []
    except Exception as exc:
        logger.warning("Google Places resolve exception: %s", exc)
        return []


def _is_non_destination_poi(raw_place: dict | None, label: str) -> bool:
    low = (label or "").lower()
    if any(k in low for k in _IGNORED_POI_KEYWORDS):
        return True
    if raw_place:
        place_types = set(raw_place.get("types") or [])
        if place_types & _IGNORED_POI_TYPES:
            return True
    return False


def resolve_destination(raw_text: str) -> dict[str, Any]:
    """
    Resolve a user's destination query against live Google Places API.
    Returns candidates so the UI can ask "Did you mean ...?" when partial,
    ambiguous, or misspelled.
    """
    cleaned = _clean_query(raw_text)
    # Never resolve empty strings or long conversational sentences
    if not cleaned or len(cleaned.split()) > 10:
        return {
            "canonical": None,
            "did_you_mean": None,
            "suggestions": [],
            "is_typo": False,
            "confidence": 0.0,
            "original_query": raw_text,
        }

    cached = _RESOLVE_CACHE.get(cleaned)
    if cached and (time.time() - cached[0]) < _RESOLVE_CACHE_TTL_SEC:
        return {**cached[1], "original_query": raw_text}

    raw_places = _search_google_places(raw_text.strip(), max_results=5)
    autocomplete_labels = _autocomplete_google_places(raw_text.strip(), max_results=5)

    if not autocomplete_labels and not raw_places:
        return {
            "canonical": None,
            "did_you_mean": None,
            "suggestions": [],
            "is_typo": False,
            "confidence": 0.0,
            "original_query": raw_text,
        }

    suggestions: list[str] = []
    seen_lower: set[str] = set()
    # Put TextSearch matches first (better for phonetic spacing/typos like "paal velicham" -> "Palvelicham")
    for p in raw_places:
        label = _format_place_label(p)
        if not label or _is_non_destination_poi(p, label):
            continue
        if label.lower() not in seen_lower:
            seen_lower.add(label.lower())
            suggestions.append(label)
        if len(suggestions) >= 5:
            break

    for lbl in autocomplete_labels:
        if len(suggestions) >= 5:
            break
        if not lbl or _is_non_destination_poi(None, lbl):
            continue
        if lbl.lower() not in seen_lower:
            seen_lower.add(lbl.lower())
            suggestions.append(lbl)

    if not suggestions:
        suggestions = [
            _format_place_label(p) for p in raw_places[:3] if _format_place_label(p)
        ] or autocomplete_labels[:3]

    top_label = suggestions[0]
    top_display = top_label.split(",")[0].strip().lower()

    # Always show Google Places options unless the user already picked/typed
    # the exact full canonical match (or there is only 1 exact match).
    already_full_match = (
        cleaned == top_label.lower()
        or (len(suggestions) == 1 and cleaned == top_display)
    )

    if already_full_match:
        result = {
            "canonical": top_label,
            "did_you_mean": None,
            "suggestions": suggestions,
            "is_typo": False,
            "confidence": 1.0,
            "original_query": raw_text,
        }
    else:
        result = {
            "canonical": top_label,
            "did_you_mean": top_label,
            "suggestions": suggestions,
            "is_typo": True,
            "confidence": 0.85,
            "original_query": raw_text,
        }

    _RESOLVE_CACHE[cleaned] = (time.time(), result)
    top_loc = (raw_places[0].get("location") or {}) if raw_places else {}
    if top_loc.get("latitude") is not None and top_loc.get("longitude") is not None:
        _COORDS_CACHE[cleaned] = (
            time.time(),
            {"lat": float(top_loc["latitude"]), "lng": float(top_loc["longitude"])},
        )
    return result


def get_place_location(query: str) -> dict[str, float] | None:
    """Resolve approximate lat/lng coordinates for a city/destination via Google Places."""
    cleaned = _clean_query(query)
    if not cleaned:
        return None
    cached = _COORDS_CACHE.get(cleaned)
    if cached and (time.time() - cached[0]) < _RESOLVE_CACHE_TTL_SEC:
        return dict(cached[1])
    raw_places = _search_google_places(query.strip(), max_results=1)
    if not raw_places:
        return None
    loc = raw_places[0].get("location") or {}
    if loc.get("latitude") is not None and loc.get("longitude") is not None:
        coords = {"lat": float(loc["latitude"]), "lng": float(loc["longitude"])}
        _COORDS_CACHE[cleaned] = (time.time(), coords)
        return dict(coords)
    return None


def suggest_destinations(query: str) -> list[str]:
    """Return quick Google Places destination suggestions for an input."""
    res = resolve_destination(query)
    return res.get("suggestions") or ([res["canonical"]] if res.get("canonical") else [])
