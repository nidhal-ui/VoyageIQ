import pytest
import time
import os
from unittest.mock import patch

from app.rag.document_builder import build_destination_document
from app.rag.chunker import chunk_destination_document, DocumentChunk
from app.rag.retriever import retrieve_context
from app.rag.vector_store import VectorStore
from app.rag.generator import EmbeddedChunk

@pytest.fixture
def mock_places():
    return {
        "attractions": [
            {
                "name": "Mock Attraction",
                "provenance": {
                    "source_type": "Google Places API",
                    "source_id": "mock_id",
                    "destination": "MockCity",
                    "entity_type": "attraction",
                    "fetched_at": time.time(),
                    "expires_at": time.time() + 3600
                }
            }
        ],
        "restaurants": [],
        "hotels": [],
        "transport": {}
    }

@pytest.fixture
def mock_wiki():
    return {
        "overview": "Mock Overview",
        "overview_provenance": {
            "source_type": "Wikipedia",
            "source_id": "MockCity",
            "destination": "MockCity",
            "entity_type": "destination_overview",
            "fetched_at": time.time(),
            "expires_at": time.time() - 3600  # Stale
        },
        "history": "Mock History",
        "history_provenance": {}
    }

@pytest.mark.asyncio
async def test_provenance_survives_normalization_and_chunking(mock_places, mock_wiki):
    with patch("app.rag.document_builder.get_destination_places", return_value=mock_places), \
         patch("app.rag.document_builder.get_destination_wikipedia", return_value=mock_wiki), \
         patch("app.rag.document_builder.weather_service.get_weather", return_value=[]), \
         patch("app.rag.document_builder.get_destination_reviews", return_value={}):

        doc = await build_destination_document("MockCity", sequential=True)
        chunks = chunk_destination_document(doc)

        # Find the attraction chunk
        attraction_chunk = next(c for c in chunks if c.section == "attractions")
        assert attraction_chunk.source_type == "Google Places API"
        assert attraction_chunk.source_id == "mock_id"
        assert attraction_chunk.entity_type == "attraction"
        assert attraction_chunk.freshness == "fresh"
        assert attraction_chunk.fetched_at > 0

        # Find the overview chunk (which is explicitly set to stale in the fixture)
        overview_chunk = next(c for c in chunks if c.section == "overview")
        assert overview_chunk.source_type == "Wikipedia"
        assert overview_chunk.freshness == "stale"

        # Find the history chunk (which has no provenance in the fixture)
        history_chunk = next(c for c in chunks if c.section == "history")
        assert history_chunk.source_type == "unknown"
        assert history_chunk.freshness == "unknown"

def test_configurable_ttl(monkeypatch):
    monkeypatch.setenv("RAG_TTL_SECONDS", "10")
    # Verify that Wikipedia gets TTL from environment
    from app.services.wikipedia import get_destination_wikipedia
    import asyncio
    import httpx

    with patch("httpx.AsyncClient.get") as mock_get:
        mock_request = httpx.Request("GET", "https://en.wikipedia.org/api/rest_v1/page/summary/City")
        mock_response = httpx.Response(200, json={"extract": "extract"}, request=mock_request)
        mock_get.return_value = mock_response

        result = asyncio.run(get_destination_wikipedia("City"))
        prov = result["overview_provenance"]
        assert 9.0 < (prov["expires_at"] - prov["fetched_at"]) < 11.0

def test_retrieval_diagnostics(caplog):
    import logging
    caplog.set_level(logging.INFO)

    vector_store = VectorStore()

    c1 = {
        "chunk_id": "1", "section": "overview", "title": "T1", "content": "C1",
        "source_type": "Wikipedia", "source_id": "w1", "freshness": "stale"
    }
    c2 = {
        "chunk_id": "2", "section": "attractions", "title": "T2", "content": "C2",
        "source_type": "Google Places API", "source_id": "p1", "freshness": "fresh"
    }

    vector_store.add_documents([
        EmbeddedChunk(chunk=c1, embedding=[1.0, 0.0]),
        EmbeddedChunk(chunk=c2, embedding=[1.0, 0.0])
    ])

    with patch("app.rag.retriever.generate_embedding", return_value=[1.0, 0.0]):
        retrieve_context("query", vector_store, top_k=5)

    log_text = caplog.text
    assert "Retrieval Diagnostics:" in log_text
    assert "Total candidates=2" in log_text
    assert "Unique candidates=2" in log_text
    assert "Fresh=1" in log_text
    assert "Stale=1" in log_text
    assert "Wikipedia" in log_text
    assert "Google Places API" in log_text
