"""
VoyageIQ - Semantic Document Chunker

This module converts a temporary DestinationDocument into semantic chunks for
the RAG pipeline. It first chunks by logical sections and then splits oversized
sections into smaller overlapping chunks to improve embedding quality and retrieval.
"""

import logging
from typing import List

logger = logging.getLogger(__name__)

from pydantic import BaseModel

from rag.document_builder import DestinationDocument

# ---------------- Chunk Configuration ---------------- #

MAX_CHUNK_SIZE = 4000        # Maximum characters in one chunk
CHUNK_OVERLAP = 400         # Characters repeated between consecutive chunks


# ---------------- Chunk Model ---------------- #

class DocumentChunk(BaseModel):
    """Represents one semantic chunk used for embeddings and retrieval."""

    chunk_id: str
    section: str
    title: str
    content: str

    # Provenance fields
    source_type: str = "unknown"
    source_id: str = "unknown"
    destination: str = "unknown"
    entity_type: str = "unknown"
    fetched_at: float = 0.0
    expires_at: float = 0.0
    freshness: str = "unknown"


# ---------------- Helper Functions ---------------- #

def split_large_text(text: str) -> List[str]:
    """
    Split a long text into overlapping chunks, preferring paragraph, line,
    sentence, or word boundaries so text is never sliced mid-word.
    """

    if not text:
        return []

    if len(text) <= MAX_CHUNK_SIZE:
        return [text]

    chunks = []
    start = 0

    while start < len(text):
        end = min(len(text), start + MAX_CHUNK_SIZE)
        if end < len(text):
            # Prefer clean semantic boundaries in the second half of the window
            min_split = start + (MAX_CHUNK_SIZE // 2)
            split_pos = -1
            for sep in ("\n\n", "\n", ". ", " "):
                pos = text.rfind(sep, min_split, end)
                if pos != -1:
                    split_pos = pos + len(sep)
                    break
            if split_pos != -1:
                end = split_pos

        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)

        if end >= len(text):
            break

        next_start = max(start + 1, end - CHUNK_OVERLAP)
        # Align overlap start to a word boundary if possible
        if next_start > 0 and next_start < len(text) and not text[next_start - 1].isspace():
            space_pos = text.find(" ", next_start, end)
            if space_pos != -1:
                next_start = space_pos + 1
        start = next_start

    return chunks


def create_text_chunks(
    destination: str,
    section: str,
    title: str,
    text: str,
    provenance: dict = None,
) -> List[DocumentChunk]:
    """
    Convert a text section into one or more semantic chunks.
    Large sections are automatically split using overlap.
    """

    chunks: List[DocumentChunk] = []

    for index, chunk_text in enumerate(split_large_text(text), start=1):
        chunk_id = (
            f"{destination.lower()}_{section}_{index}"
            if index > 1
            else f"{destination.lower()}_{section}"
        )

        chunk_title = (
            f"{title} (Part {index})"
            if index > 1
            else title
        )

        prov = provenance or {}
        fetched_at_val = prov.get("fetched_at", 0.0)
        if hasattr(fetched_at_val, "timestamp"):
            fetched_at_val = fetched_at_val.timestamp()

        expires_at_val = prov.get("expires_at", 0.0)
        if hasattr(expires_at_val, "timestamp"):
            expires_at_val = expires_at_val.timestamp()

        import time as _time
        if fetched_at_val == 0.0 or expires_at_val == 0.0:
            freshness_val = "unknown"
        elif _time.time() > expires_at_val:
            freshness_val = "stale"
        else:
            freshness_val = "fresh"

        chunks.append(
            DocumentChunk(
                chunk_id=chunk_id,
                section=section,
                title=chunk_title,
                content=chunk_text,
                source_type=prov.get("source_type", "unknown"),
                source_id=prov.get("source_id", "unknown"),
                destination=prov.get("destination", "unknown"),
                entity_type=prov.get("entity_type", "unknown"),
                fetched_at=fetched_at_val,
                expires_at=expires_at_val,
                freshness=freshness_val,
            )
        )

    return chunks


def format_place(place: dict, place_type: str) -> str:
    """
    Convert an attraction / restaurant / hotel dictionary into readable text.
    """

    fields = [
        f"Name: {place.get('name', '')}",
        f"Type: {place_type}",
        f"Description: {place.get('description', '')}",
    ]

    rating = place.get('rating')
    if rating is not None:
        fields.append(f"Rating: {rating}")

    rating_count = place.get('user_rating_count')
    if rating_count is not None:
        fields.append(f"User Ratings: {rating_count}")

    price = place.get('price_level')
    if price is not None:
        fields.append(f"Price Level: {price}")

    address = place.get('address')
    if address:
        fields.append(f"Address: {address}")

    return "\n".join(field for field in fields if field.split(": ")[1])


# ---------------- Main Chunking Function ---------------- #

def chunk_destination_document(
    document: DestinationDocument,
) -> List[DocumentChunk]:
    """
    Perform hierarchical semantic chunking.

    Steps:
    1. Chunk document by semantic section.
    2. Split oversized text sections with overlap.
    3. Create one chunk per attraction, restaurant, and hotel.
    """

    chunks: List[DocumentChunk] = []

    # ---------- Overview ----------
    chunks.extend(
        create_text_chunks(
            document.destination,
            "overview",
            f"{document.destination} Overview",
            document.overview,
            document.overview_provenance
        )
    )

    # ---------- History ----------
    chunks.extend(
        create_text_chunks(
            document.destination,
            "history",
            f"{document.destination} History",
            document.history,
            document.history_provenance
        )
    )

    # ---------- Weather ----------
    if document.weather:
        for w in document.weather:
            date_str = w.get("forecast_date", "current")

            weather_lines = [
                f"Destination: {document.destination}",
                f"Weather, Climate and Forecast for {document.destination} ({date_str}):",
                f"Current Condition: {w.get('condition')}",
                f"Temperature: {w.get('temperature_c')}°C",
            ]
            if w.get('precipitation_prob'):
                weather_lines.append(f"Precipitation: {w.get('precipitation_prob')}")
            if w.get('wind_kmph'):
                weather_lines.append(f"Wind Speed: {w.get('wind_kmph')} km/h")
            weather_lines.append(f"Travel Weather Tip: Real-time meteorological conditions for travel planning and outdoor sightseeing in {document.destination}.")

            weather_text = "\n".join(weather_lines)

            prov = {
                "source_type": w.get("source"),
                "source_id": f"weather_{document.destination}_{date_str}",
                "destination": document.destination,
                "entity_type": "weather",
                "fetched_at": w.get("fetched_at"),
                "expires_at": w.get("expires_at")
            }

            # Convert datetime strings to float timestamp if necessary
            import datetime
            if isinstance(prov["fetched_at"], str):
                try:
                    prov["fetched_at"] = datetime.datetime.fromisoformat(prov["fetched_at"].replace("Z", "+00:00")).timestamp()
                except:
                    prov["fetched_at"] = 0.0
            if isinstance(prov["expires_at"], str):
                try:
                    prov["expires_at"] = datetime.datetime.fromisoformat(prov["expires_at"].replace("Z", "+00:00")).timestamp()
                except:
                    prov["expires_at"] = 0.0

            chunks.extend(
                create_text_chunks(
                    document.destination,
                    f"weather_{date_str}",
                    f"{document.destination} Weather ({date_str})",
                    weather_text,
                    prov
                )
            )

    # ---------- Attractions ----------
    for attraction in document.attractions:
        chunks.extend(
            create_text_chunks(
                document.destination,
                "attractions",
                attraction.get("name", "Unknown Attraction"),
                format_place(attraction, "Attraction"),
                attraction.get("provenance", {})
            )
        )

    # ---------- Restaurants ----------
    for restaurant in document.restaurants:
        chunks.extend(
            create_text_chunks(
                document.destination,
                "restaurants",
                restaurant.get("name", "Unknown Restaurant"),
                format_place(restaurant, "Restaurant"),
                restaurant.get("provenance", {})
            )
        )

    # ---------- Hotels ----------
    for hotel in document.hotels:
        chunks.extend(
            create_text_chunks(
                document.destination,
                "hotels",
                hotel.get("name", "Unknown Hotel"),
                format_place(hotel, "Hotel"),
                hotel.get("provenance", {})
            )
        )

    # ---------- Transport ----------
    if document.transport:
        transport_text = "\n".join(
            f"{key.replace('_', ' ').title()}: {value}"
            for key, value in document.transport.items()
        )

        chunks.extend(
            create_text_chunks(
                document.destination,
                "transport",
                f"{document.destination} Transport",
                transport_text,
                # We can construct a basic provenance for transport
                {
                    "source_type": "Google Places API",
                    "source_id": f"transport_{document.destination}",
                    "destination": document.destination,
                    "entity_type": "transport",
                    "fetched_at": 0.0,
                    "expires_at": 0.0
                }
            )
        )

    # ---------- Traveler Insights ----------
    if document.traveler_insights:
        insights_text = "\n".join(
            f"- {insight}" for insight in document.traveler_insights
        )

        chunks.extend(
            create_text_chunks(
                document.destination,
                "traveler_insights",
                f"{document.destination} Traveler Insights",
                insights_text,
                document.traveler_insights_provenance
            )
        )

    # ---------- Travel Tips ----------
    if document.travel_tips:
        tips_text = "\n".join(
            f"- {tip}" for tip in document.travel_tips
        )

        chunks.extend(
            create_text_chunks(
                document.destination,
                "travel_tips",
                f"{document.destination} Travel Tips",
                tips_text,
                document.travel_tips_provenance
            )
        )

    logger.info(f"Number of chunks created: {len(chunks)}")
    return chunks
