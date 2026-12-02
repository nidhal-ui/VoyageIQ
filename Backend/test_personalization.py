import os
import sys
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

from services.personalization import PersonalizationService
from models import AgentPreference, Client, Trip, Review
from unittest.mock import MagicMock

def test_personalization_service_build_context():
    service = PersonalizationService()

    # Mock DB
    mock_db = MagicMock()

    # 1. Mock Agent Preferences
    mock_pref = AgentPreference(agent_id=1, travel_style="luxury", preferred_activities="hiking")

    # 2. Mock Client
    mock_client = Client(id=10, agent_id=1)

    # 3. Mock Trips
    mock_trip = Trip(client_id=10, destination="Tokyo", status="finalized")

    # 4. Mock Reviews
    mock_review = Review(client_id=10, destination="Tokyo", rating=5)

    def query_side_effect(model):
        mock_query = MagicMock()
        if model == AgentPreference:
            mock_query.filter.return_value.first.return_value = mock_pref
        elif model == Client:
            mock_query.filter.return_value.first.return_value = mock_client
        elif model == Trip:
            mock_query.filter.return_value.all.return_value = [mock_trip]
        elif model == Review:
            mock_query.filter.return_value.all.return_value = [mock_review]
        return mock_query

    mock_db.query.side_effect = query_side_effect

    context = service.build_context(mock_db, agent_id=1, client_id=10)

    assert context.agent_id == 1
    assert context.client_id == 10
    assert "luxury" in context.context_str
    assert "hiking" in context.context_str
    assert "Tokyo" in context.context_str
    assert "Tokyo" in context.highly_rated_destinations
    assert "Tokyo" in context.past_destinations
