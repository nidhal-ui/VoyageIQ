import pytest
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))
from rag.chunker import split_large_text, chunk_destination_document, DocumentChunk
from rag.document_builder import DestinationDocument
from unittest.mock import MagicMock

def test_split_large_text_empty():
    assert split_large_text("") == []

def test_split_large_text_oversized():
    # MAX_CHUNK_SIZE is 4000, CHUNK_OVERLAP is 400
    text = "A" * 4200
    chunks = split_large_text(text)
    assert len(chunks) == 2
    assert len(chunks[0]) == 4000
    assert len(chunks[1]) == 600 # 4200 - 4000 + 400 (overlap)

def test_chunker_with_weather():
    doc = DestinationDocument(
        metadata={}, overview="", history="", attractions=[], restaurants=[],
        hotels=[], transport={}, traveler_insights=[], travel_tips=[],
        sources_used=[], destination="Paris"
    )
    doc.weather = [
        {
            "forecast_date": "2026-10-01",
            "condition": "Sunny",
            "temperature_c": "25",
            "precipitation_prob": "10%",
            "wind_kmph": "5",
            "source": "mock",
            "fetched_at": "2026-10-01T12:00:00Z",
            "expires_at": "invalid-date" # Test exception fallback
        }
    ]
    chunks = chunk_destination_document(doc)
    weather_chunk = next((c for c in chunks if c.section == "weather_2026-10-01"), None)
    assert weather_chunk is not None
    assert "Precipitation: 10%" in weather_chunk.content
    assert "Wind Speed: 5 km/h" in weather_chunk.content
    assert weather_chunk.fetched_at > 0
    assert weather_chunk.expires_at == 0.0

def test_chunker_places_attributes():
    doc = DestinationDocument(
        metadata={}, overview="", history="", attractions=[], restaurants=[],
        hotels=[], transport={}, traveler_insights=[], travel_tips=[],
        sources_used=[], destination="Paris"
    )
    doc.restaurants = [
        {
            "name": "Cafe",
            "price_level": "moderate",
            "rating": 4.5
        }
    ]
    chunks = chunk_destination_document(doc)
    rest_chunk = next(c for c in chunks if c.section == "restaurants")
    assert "Price Level: moderate" in rest_chunk.content
    assert "Rating: 4.5" in rest_chunk.content
