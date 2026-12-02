"""
destination_resolver.py — Live Google Places Destination Resolution & Confirmation.

Resolves user-typed destination names, partial names, and typos directly against
the live Google Places API (New) Text Search endpoint so any place on Earth can
be found and confirmed with the user ("Did you mean one of these?").
"""

import logging
import os
import re
from typing import Any

import httpx

logger = logging.getLogger(__name__)

_PLACES_TEXT_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"
_PLACES_AUTOCOMPLETE_URL = "https://places.googleapis.com/v1/places:autocomplete"
_RESOLVE_FIELD_MASK = (
    "places.id,"
    "places.displayName,"
    "places.formattedAddress,"
    "places.shortFormattedAddress,"
    "places.addressComponents,"
    "places.types"
)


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


def resolve_destination(raw_text: str) -> dict[str, Any]:
    """
    Resolve a user's destination query against live Google Places API.
    Returns candidates so the UI can ask "Did you mean ...?" when partial,
    ambiguous, or misspelled.
    """
    cleaned = _clean_query(raw_text)
    # Never resolve empty strings or long conversational sentences
    if not cleaned or len(cleaned.split()) > 5:
        return {
            "canonical": None,
            "did_you_mean": None,
            "suggestions": [],
            "is_typo": False,
            "confidence": 0.0,
            "original_query": raw_text,
        }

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
        if label and label.lower() not in seen_lower:
            seen_lower.add(label.lower())
            suggestions.append(label)
        if len(suggestions) >= 5:
            break

    for lbl in autocomplete_labels:
        if len(suggestions) >= 5:
            break
        if lbl and lbl.lower() not in seen_lower:
            seen_lower.add(lbl.lower())
            suggestions.append(lbl)

    top_label = suggestions[0]
    top_display = (
        ((raw_places[0].get("displayName") or {}).get("text") or "").strip().lower()
        if raw_places
        else top_label.split(",")[0].strip().lower()
    )

    # Prompt "Did you mean...?" whenever there are multiple options or input isn't an exact canonical match
    already_full_match = (
        cleaned == top_label.lower()
        or (len(suggestions) == 1 and cleaned == top_display)
    )

    if already_full_match:
        return {
            "canonical": top_label,
            "did_you_mean": None,
            "suggestions": suggestions,
            "is_typo": False,
            "confidence": 1.0,
            "original_query": raw_text,
        }

    return {
        "canonical": top_label,
        "did_you_mean": top_label,
        "suggestions": suggestions,
        "is_typo": True,
        "confidence": 0.85,
        "original_query": raw_text,
    }


def suggest_destinations(query: str) -> list[str]:
    """Return quick Google Places destination suggestions for an input."""
    res = resolve_destination(query)
    return res.get("suggestions") or ([res["canonical"]] if res.get("canonical") else [])
