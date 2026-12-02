"""
VoyageIQ - Destination Document Builder

This module builds a temporary destination knowledge document for the RAG pipeline.
The document is generated dynamically from multiple services (Places, Wikipedia,
Weather, VoyageIQ Reviews) and is later used for chunking and embeddings.
"""

import logging
import asyncio
import time
from typing import Any, Dict, List

logger = logging.getLogger(__name__)

from pydantic import BaseModel

from services.places import get_destination_places
from services.wikipedia import get_destination_wikipedia
from services.weather import weather_service
from services.review_summary import get_destination_reviews


class DestinationDocument(BaseModel):
    """Canonical knowledge document used by VoyageIQ's RAG pipeline."""

    destination: str

    # Basic destination metadata
    metadata: Dict[str, Any]

    # Knowledge sections
    overview: str
    overview_provenance: dict = {}
    history: str
    history_provenance: dict = {}
    weather: List[Dict[str, Any]] = []

    attractions: List[Dict[str, Any]]
    restaurants: List[Dict[str, Any]]
    food_spots: Dict[str, Any] = {}
    hotels: List[Dict[str, Any]]

    transport: Dict[str, Any]

    traveler_insights: List[str]
    traveler_insights_provenance: dict = {}
    travel_tips: List[str]
    travel_tips_provenance: dict = {}

    # Track which services contributed to this document
    sources_used: List[str]

# Simple in-memory cache for destination documents
_document_cache: Dict[str, Dict[str, Any]] = {}
CACHE_TTL = 3600  # 1 hour

async def build_destination_document(destination: str, sequential: bool = False, query: str = None) -> DestinationDocument:
    """
    Build a temporary destination document for the RAG workflow.

    Workflow:
        1. Fetch live destination data from Google Places.
        2. Fetch destination overview and history from Wikipedia.
        3. Fetch current weather information.
        4. Fetch summarized VoyageIQ traveler reviews.
        5. Merge everything into a single DestinationDocument.

    Returns:
        DestinationDocument
    """

    destination_lower = destination.lower().strip()
    current_time = time.time()

    # Check cache (incorporating query in cache key)
    cache_key = f"{destination_lower}:{query or ''}"
    if cache_key in _document_cache:
        cached_entry = _document_cache[cache_key]
        if current_time - cached_entry["timestamp"] < CACHE_TTL:
            logger.info(f"Returning cached document for {destination}")
            return cached_entry["document"]

    logger.info(f"Building destination document for {destination}...")

    if sequential:
        results = []
        try:
            results.append(await get_destination_places(destination, query=query))
        except Exception as e:
            results.append(e)
        try:
            results.append(await get_destination_wikipedia(destination))
        except Exception as e:
            results.append(e)
        try:
            results.append(await weather_service.get_weather(destination))
        except Exception as e:
            results.append(e)
        try:
            results.append(await get_destination_reviews(destination))
        except Exception as e:
            results.append(e)
    else:
        # Fetch data from individual services concurrently
        places_task = asyncio.create_task(get_destination_places(destination, query=query))
        wiki_task = asyncio.create_task(get_destination_wikipedia(destination))
        weather_task = asyncio.create_task(weather_service.get_weather(destination))
        review_task = asyncio.create_task(get_destination_reviews(destination))

        results = await asyncio.gather(
            places_task, wiki_task, weather_task, review_task, return_exceptions=True
        )

    places_data = results[0] if not isinstance(results[0], Exception) and results[0] else {}
    wiki_data = results[1] if not isinstance(results[1], Exception) and results[1] else {}
    weather_data = results[2] if not isinstance(results[2], Exception) and results[2] else []
    review_data = results[3] if not isinstance(results[3], Exception) and results[3] else {}

    if isinstance(results[0], Exception):
        logger.error(f"Failed to fetch places: {results[0]}")
    if isinstance(results[1], Exception):
        logger.error(f"Failed to fetch Wikipedia: {results[1]}")
    if isinstance(results[2], Exception):
        logger.error(f"Failed to fetch weather: {results[2]}")
    if isinstance(results[3], Exception):
        logger.error(f"Failed to fetch reviews: {results[3]}")

    sources_used = []
    if places_data:
        sources_used.append("Google Places API")
    if wiki_data:
        sources_used.append("Wikipedia")
    if weather_data:
        sources_used.append("wttr.in API")
    if review_data:
        sources_used.append("VoyageIQ Reviews")

    # Assemble temporary knowledge document
    document = DestinationDocument(
        destination=destination,

        metadata={
            "country": places_data.get("country"),
            "state": places_data.get("state"),
            "city": places_data.get("city") or destination,
            "coordinates": places_data.get("coordinates"),
            "place_id": places_data.get("place_id"),
            "timezone": places_data.get("timezone"),
            "cover_image": places_data.get("cover_image"),
        },

        overview=wiki_data.get("overview") or "",
        overview_provenance=wiki_data.get("overview_provenance") or {},
        history=wiki_data.get("history") or "",
        history_provenance=wiki_data.get("history_provenance") or {},

        weather=[w.model_dump() for w in weather_data] if weather_data else [],

        attractions=places_data.get("attractions", []),
        restaurants=places_data.get("restaurants", []),
        food_spots=places_data.get("food_spots", {}),
        hotels=places_data.get("hotels", []),

        transport=places_data.get("transport", {}),

        traveler_insights=review_data.get("traveler_insights", []),
        traveler_insights_provenance=review_data.get("traveler_insights_provenance") or {},
        travel_tips=review_data.get("travel_tips", []),
        travel_tips_provenance=review_data.get("travel_tips_provenance") or {},

        sources_used=sources_used,
    )

    # Store in cache
    _document_cache[cache_key] = {
        "timestamp": current_time,
        "document": document
    }

    logger.info("Destination document built successfully.")
    return document
