import pytest
from unittest.mock import patch, MagicMock

import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

from app.services.review_summary import get_destination_reviews
from app.ai.provider import AIProviderError

@pytest.mark.asyncio
async def test_review_summary_no_reviews():
    """Test A: No reviews -> returns empty without calling LLM."""
    with patch("app.services.review_summary.SessionLocal") as MockSession, \
         patch("app.services.review_summary.ai_provider.generate_json") as mock_generate_json:

        mock_db = MagicMock()
        MockSession.return_value = mock_db
        # Return no reviews
        mock_db.query().filter().all.return_value = []

        result = await get_destination_reviews("TestCity")

        # Verify LLM was NOT called
        mock_generate_json.assert_not_called()
        # Verify it returns empty lists
        assert result["traveler_insights"] == []
        assert result["travel_tips"] == []

@pytest.mark.asyncio
async def test_review_summary_with_reviews():
    """Test B: Reviews available -> LLM is called and response is parsed."""
    with patch("app.services.review_summary.SessionLocal") as MockSession, \
         patch("app.services.review_summary.ai_provider.generate_json") as mock_generate_json:

        mock_db = MagicMock()
        MockSession.return_value = mock_db

        mock_review = MagicMock()
        mock_review.rating = 5
        mock_review.review_text = "Great place!"
        mock_db.query().filter().all.return_value = [mock_review]

        # Mock LLM response
        mock_generate_json.return_value = '{"traveler_insights": ["Insight 1"], "travel_tips": ["Tip 1"]}'

        result = await get_destination_reviews("TestCity")

        # Verify LLM WAS called
        mock_generate_json.assert_called_once()
        # Verify it returns parsed content
        assert result["traveler_insights"] == ["Insight 1"]
        assert result["travel_tips"] == ["Tip 1"]

@pytest.mark.asyncio
async def test_review_summary_llm_failure():
    """Test C: LLM fails (e.g. 429) -> returns empty list gracefully."""
    with patch("app.services.review_summary.SessionLocal") as MockSession, \
         patch("app.services.review_summary.ai_provider.generate_json") as mock_generate_json:

        mock_db = MagicMock()
        MockSession.return_value = mock_db

        mock_review = MagicMock()
        mock_review.rating = 5
        mock_review.review_text = "Great place!"
        mock_db.query().filter().all.return_value = [mock_review]

        # Mock LLM failure (e.g., 429 after retries)
        mock_generate_json.side_effect = AIProviderError("Exceeded max 429 retries")

        result = await get_destination_reviews("TestCity")

        # Verify LLM WAS called and failed
        mock_generate_json.assert_called_once()
        # Verify it still returns gracefully instead of raising
        assert result["traveler_insights"] == []
        assert result["travel_tips"] == []
