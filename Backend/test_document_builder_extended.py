import pytest
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))
from unittest.mock import patch, MagicMock
from rag.document_builder import build_destination_document, _document_cache
import time
import asyncio

@pytest.fixture(autouse=True)
def clear_cache():
    _document_cache.clear()

@pytest.mark.asyncio
async def test_build_destination_document_cache():
    # Insert fake doc into cache
    doc = MagicMock()
    _document_cache["paris:"] = {"timestamp": time.time(), "document": doc}

    result = await build_destination_document("Paris")
    assert result == doc

@pytest.mark.asyncio
@patch("rag.document_builder.get_destination_places")
@patch("rag.document_builder.get_destination_wikipedia")
@patch("rag.document_builder.weather_service.get_weather")
@patch("rag.document_builder.get_destination_reviews")
async def test_build_destination_document_concurrent(mock_rev, mock_wea, mock_wiki, mock_places):
    mock_places.return_value = {"attractions": []}
    mock_wiki.return_value = {"overview": "wiki"}
    mock_weather = MagicMock()
    mock_weather.model_dump.return_value = {"condition": "Sunny"}
    mock_wea.return_value = [mock_weather]
    mock_rev.return_value = {"reviews": []}

    doc = await build_destination_document("Paris", sequential=False)

    assert doc.destination == "Paris"
    assert "Wikipedia" in doc.sources_used
    assert "wttr.in API" in doc.sources_used
    assert "Google Places API" in doc.sources_used
    assert "VoyageIQ Reviews" in doc.sources_used

    mock_places.assert_called_once()
    mock_wiki.assert_called_once()
    mock_wea.assert_called_once()
    mock_rev.assert_called_once()

@pytest.mark.asyncio
@patch("rag.document_builder.get_destination_places")
@patch("rag.document_builder.get_destination_wikipedia")
@patch("rag.document_builder.weather_service.get_weather")
@patch("rag.document_builder.get_destination_reviews")
async def test_build_destination_document_exceptions_sequential(mock_rev, mock_wea, mock_wiki, mock_places):
    mock_places.side_effect = Exception("Places Error")
    mock_wiki.side_effect = Exception("Wiki Error")
    mock_wea.side_effect = Exception("Weather Error")
    mock_rev.side_effect = Exception("Reviews Error")

    doc = await build_destination_document("Paris", sequential=True)

    assert doc.destination == "Paris"
    assert len(doc.sources_used) == 0

@pytest.mark.asyncio
@patch("rag.document_builder.get_destination_places")
@patch("rag.document_builder.get_destination_wikipedia")
@patch("rag.document_builder.weather_service.get_weather")
@patch("rag.document_builder.get_destination_reviews")
async def test_build_destination_document_exceptions_concurrent(mock_rev, mock_wea, mock_wiki, mock_places):
    mock_places.side_effect = Exception("Places Error")
    mock_wiki.side_effect = Exception("Wiki Error")
    mock_wea.side_effect = Exception("Weather Error")
    mock_rev.side_effect = Exception("Reviews Error")

    doc = await build_destination_document("Paris", sequential=False)

    assert doc.destination == "Paris"
    assert len(doc.sources_used) == 0
