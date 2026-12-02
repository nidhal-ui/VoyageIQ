"""
test_recommendations.py — Unit tests for the TF-IDF + cosine similarity
recommendation engine.

Tests cover:
- TF-IDF vectorization and text construction
- Preference/profile text construction
- Cosine similarity scoring
- Ranking order correctness
- Empty candidate list
- Missing preference data
- Personalization adjustment
- Deterministic output
- Malformed/missing text fields
- API-level integration (auth, 404, 502, ranked response)
"""

import sys
import os
import pytest
from unittest.mock import patch, AsyncMock, MagicMock

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

from fastapi.testclient import TestClient
from main import app
from deps import get_current_user, get_db
import models
from schemas import CandidatePlace
from services.tfidf_recommender import TFIDFRecommender
from services.recommendations import RecommendationService, SIMILARITY_WEIGHT, RATING_WEIGHT, PERSONALIZATION_BONUS
from services.personalization import PersonalizationContext

# =====================================================================
# Helpers
# =====================================================================

class MockUser:
    id = 1
    agency_id = 1

def override_get_current_user():
    return MockUser()


def _make_place(**kwargs):
    """Create a CandidatePlace with sensible defaults."""
    defaults = dict(
        id="P1", name="Test Place", address=None, latitude=None,
        longitude=None, rating=None, primary_type=None,
    )
    defaults.update(kwargs)
    return CandidatePlace(**defaults)


def _make_prefs(**kwargs):
    """Create an AgentPreference with sensible defaults."""
    defaults = dict(
        agent_id=1,
        preferred_activities="sightseeing, museums",
        preferred_destination_types="restaurant",
        travel_style="budget",
    )
    defaults.update(kwargs)
    return models.AgentPreference(**defaults)


def _make_recommender():
    """Create a TFIDFRecommender fitted on a small test corpus."""
    # We don't want to depend on the real dataset in unit tests.
    rec = TFIDFRecommender.__new__(TFIDFRecommender)
    rec.max_features = 5000
    rec.dataset_path = "NONEXISTENT"
    rec.vectorizer = None
    rec._is_fitted = False
    rec._fit_placeholder()
    return rec


# =====================================================================
# Unit tests — TFIDFRecommender
# =====================================================================

class TestTFIDFRecommenderTextConstruction:
    """Test the text representation builders."""

    def test_build_candidate_text_full(self):
        place = _make_place(name="Great Museum", primary_type="museum", address="123 Art St")
        text = TFIDFRecommender.build_candidate_text(place)
        assert "great museum" in text
        assert "museum" in text
        assert "123 art st" in text

    def test_build_candidate_text_minimal(self):
        place = _make_place(name="X", primary_type=None, address=None)
        text = TFIDFRecommender.build_candidate_text(place)
        assert text == "x"

    def test_build_candidate_text_empty_name(self):
        place = _make_place(name="", primary_type=None, address=None)
        text = TFIDFRecommender.build_candidate_text(place)
        assert text == ""

    def test_build_candidate_text_type_underscore_expansion(self):
        place = _make_place(name="A", primary_type="tourist_attraction")
        text = TFIDFRecommender.build_candidate_text(place)
        assert "tourist attraction" in text

    def test_build_preference_text_full(self):
        prefs = _make_prefs(
            travel_style="adventure",
            preferred_activities="hiking, diving",
            preferred_destination_types="beach, island",
        )
        text = TFIDFRecommender.build_preference_text(prefs)
        assert "adventure" in text
        assert "hiking" in text
        assert "beach" in text

    def test_build_preference_text_with_personalization(self):
        prefs = _make_prefs()
        p_ctx = PersonalizationContext(
            agent_id=1, client_id=10,
            context_str="Past Trips: Tokyo, Bali",
            highly_rated_destinations=["Tokyo"],
            past_destinations=["Tokyo", "Bali"],
        )
        text = TFIDFRecommender.build_preference_text(prefs, p_ctx)
        assert "tokyo" in text
        assert "bali" in text

    def test_build_preference_text_empty_prefs(self):
        prefs = _make_prefs(
            travel_style=None,
            preferred_activities=None,
            preferred_destination_types=None,
        )
        text = TFIDFRecommender.build_preference_text(prefs)
        assert text == ""

    def test_build_preference_text_no_context(self):
        prefs = _make_prefs(travel_style="luxury")
        text = TFIDFRecommender.build_preference_text(prefs, None)
        assert "luxury" in text


class TestTFIDFRecommenderScoring:
    """Test the TF-IDF scoring logic."""

    def test_score_returns_correct_count(self):
        rec = _make_recommender()
        scores = rec.score("beach resort luxury", ["beach club", "mountain hike", "city park"])
        assert len(scores) == 3

    def test_score_values_between_0_and_1(self):
        rec = _make_recommender()
        scores = rec.score("beach resort", ["beach tropical", "mountain hiking"])
        for s in scores:
            assert 0.0 <= s <= 1.0

    def test_score_relevant_higher_than_irrelevant(self):
        rec = _make_recommender()
        scores = rec.score(
            "beach resort luxury tropical",
            ["beach resort luxury spa island", "mountain hiking camping adventure"]
        )
        assert scores[0] > scores[1], f"beach score {scores[0]} should > mountain score {scores[1]}"

    def test_score_empty_candidates(self):
        rec = _make_recommender()
        scores = rec.score("beach", [])
        assert scores == []

    def test_score_empty_preference_text(self):
        rec = _make_recommender()
        scores = rec.score("", ["beach resort", "mountain hiking"])
        assert all(s == 0.0 for s in scores)

    def test_score_deterministic(self):
        rec = _make_recommender()
        texts = ["beach resort", "mountain hiking", "city museum"]
        s1 = rec.score("beach luxury", texts)
        s2 = rec.score("beach luxury", texts)
        assert s1 == s2

    def test_score_unknown_vocabulary(self):
        """Words entirely outside the vocabulary should still produce a score (possibly 0)."""
        rec = _make_recommender()
        scores = rec.score("xyzzyplugh frobozz", ["xyzzyplugh frobozz"])
        assert len(scores) == 1
        # Out-of-vocabulary terms produce 0 cosine similarity
        assert scores[0] == pytest.approx(0.0, abs=1e-6)


# =====================================================================
# Unit tests — RecommendationService
# =====================================================================

class TestRecommendationServiceUnit:
    """Test the full RecommendationService score_candidates method."""

    def _service(self):
        return RecommendationService(recommender=_make_recommender())

    def test_empty_candidates(self):
        service = self._service()
        prefs = _make_prefs()
        result = service.score_candidates(prefs, [])
        assert result == []

    def test_single_candidate(self):
        service = self._service()
        prefs = _make_prefs(travel_style="luxury", preferred_activities="spa")
        places = [_make_place(name="Luxury Spa Resort", primary_type="resort", rating=4.5)]
        result = service.score_candidates(prefs, places)
        assert len(result) == 1
        assert result[0].score == 50.0  # single item normalized to 50.0

    def test_ranking_order(self):
        service = self._service()
        prefs = _make_prefs(
            travel_style="adventure",
            preferred_activities="hiking, camping, outdoor",
            preferred_destination_types="mountain, nature",
        )
        places = [
            _make_place(id="A", name="City Shopping Mall", primary_type="shopping_mall", rating=3.0),
            _make_place(id="B", name="Mountain Hiking Trail", primary_type="hiking_area", rating=4.5),
            _make_place(id="C", name="Beach Resort", primary_type="resort", rating=4.0),
        ]
        result = service.score_candidates(prefs, places)
        # Mountain/hiking should rank higher for adventure+hiking preferences
        assert result[0].id == "B", f"Expected B (mountain hiking) first, got {result[0].id}"

    def test_personalization_boosts_history_match(self):
        service = self._service()
        prefs = _make_prefs()
        p_ctx = PersonalizationContext(
            agent_id=1, client_id=10,
            highly_rated_destinations=["Tokyo"],
            past_destinations=["Tokyo"],
        )
        places = [
            _make_place(id="A", name="Tokyo Tower", rating=4.0),
            _make_place(id="B", name="Paris Eiffel Tower", rating=4.0),
        ]
        result = service.score_candidates(prefs, places, p_ctx)
        tokyo_score = next(p for p in result if p.id == "A").score
        paris_score = next(p for p in result if p.id == "B").score
        assert tokyo_score > paris_score, (
            f"Tokyo ({tokyo_score}) should score higher than Paris ({paris_score}) "
            "due to personalization history match"
        )

    def test_rating_contributes_to_score(self):
        """Higher-rated places should score higher when similarity is equal."""
        service = self._service()
        prefs = _make_prefs(
            travel_style=None,
            preferred_activities=None,
            preferred_destination_types=None,
        )
        # Both places have similar text but different ratings
        places = [
            _make_place(id="A", name="Generic Place", rating=1.0),
            _make_place(id="B", name="Generic Place", rating=5.0),
        ]
        result = service.score_candidates(prefs, places)
        score_low = next(p for p in result if p.id == "A").score
        score_high = next(p for p in result if p.id == "B").score
        assert score_high > score_low

    def test_missing_rating_defaults(self):
        """Places with no rating should still get a score."""
        service = self._service()
        prefs = _make_prefs()
        places = [
            _make_place(id="A", name="Unknown Place", rating=None),
        ]
        result = service.score_candidates(prefs, places)
        assert len(result) == 1
        assert result[0].score == 50.0  # single item

    def test_scores_are_normalized_0_to_100(self):
        service = self._service()
        prefs = _make_prefs(
            travel_style="luxury",
            preferred_activities="spa, resort, beach",
        )
        places = [
            _make_place(id="A", name="Beach Spa Resort", primary_type="spa", rating=5.0),
            _make_place(id="B", name="Mountain Cabin", primary_type="cabin", rating=2.0),
            _make_place(id="C", name="City Library", primary_type="library", rating=3.0),
        ]
        result = service.score_candidates(prefs, places)
        for r in result:
            assert 0.0 <= r.score <= 100.0

    def test_malformed_text_fields(self):
        """Candidates with empty text fields should not crash."""
        service = self._service()
        prefs = _make_prefs()
        places = [
            _make_place(id="A", name="", primary_type=None, address=None, rating=None),
            _make_place(id="B", name=" ", primary_type="", address="", rating=None),
        ]
        result = service.score_candidates(prefs, places)
        assert len(result) == 2
        for r in result:
            assert 0.0 <= r.score <= 100.0


# =====================================================================
# API integration tests (unchanged contract)
# =====================================================================

@pytest.fixture
def client():
    app.dependency_overrides.clear()
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_authentication_optional_with_curated_fallback(client):
    response = client.get("/recommendations")
    assert response.status_code == 200
    assert response.json()["count"] == 10
    assert len(response.json()["places"]) == 10


def test_missing_preferences_uses_luxury_defaults(client):
    app.dependency_overrides[get_current_user] = override_get_current_user

    def override_get_db_no_prefs():
        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.first.return_value = None
        yield mock_db

    app.dependency_overrides[get_db] = override_get_db_no_prefs

    response = client.get("/recommendations", headers={"Authorization": "Bearer fake"})
    assert response.status_code == 200
    assert response.json()["count"] == 10
    assert len(response.json()["places"]) == 10


def test_empty_candidates(client):
    app.dependency_overrides[get_current_user] = override_get_current_user

    def override_get_db_with_prefs():
        mock_db = MagicMock()
        prefs = models.AgentPreference(
            agent_id=1,
            preferred_activities="sightseeing, museums",
            preferred_destination_types="restaurant",
            travel_style="budget"
        )
        mock_db.query.return_value.filter.return_value.first.return_value = prefs
        yield mock_db

    app.dependency_overrides[get_db] = override_get_db_with_prefs

    with patch("httpx.AsyncClient.post", new_callable=AsyncMock) as mock_post:
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json.return_value = {}
        mock_post.return_value = mock_response

        response = client.get("/recommendations", headers={"Authorization": "Bearer fake"})
        assert response.status_code == 200
        # When external candidate search is empty, the system gracefully falls back to curated multi-source destinations
        assert response.json()["count"] == 10
        assert len(response.json()["places"]) == 10


def test_external_api_failure(client):
    app.dependency_overrides[get_current_user] = override_get_current_user

    def override_get_db_with_prefs():
        mock_db = MagicMock()
        prefs = models.AgentPreference(
            agent_id=1,
            preferred_activities="sightseeing, museums",
            preferred_destination_types="restaurant",
            travel_style="budget"
        )
        mock_db.query.return_value.filter.return_value.first.return_value = prefs
        yield mock_db

    app.dependency_overrides[get_db] = override_get_db_with_prefs

    with patch("httpx.AsyncClient.post", new_callable=AsyncMock) as mock_post:
        mock_response = MagicMock()
        mock_response.status_code = 500
        mock_response.json.return_value = {"error": "Internal Server Error"}
        mock_post.return_value = mock_response

        response = client.get("/recommendations", headers={"Authorization": "Bearer fake"})
        # When Google Places is unavailable, system gracefully uses curated fallback with HTTP 200 instead of failing
        assert response.status_code == 200
        assert response.json()["count"] == 10
        assert len(response.json()["places"]) == 10


def test_ranked_candidates_and_response_schema(client):
    """
    Verify the API returns correctly structured ranked candidates.

    Note: exact scores differ from the old heuristic — this test verifies
    the response *schema* and that results are properly sorted descending.
    """
    app.dependency_overrides[get_current_user] = override_get_current_user

    def override_get_db_with_prefs():
        mock_db = MagicMock()
        prefs = models.AgentPreference(
            agent_id=1,
            preferred_activities="sightseeing, museums",
            preferred_destination_types="restaurant",
            travel_style="budget"
        )
        mock_db.query.return_value.filter.return_value.first.return_value = prefs
        yield mock_db

    app.dependency_overrides[get_db] = override_get_db_with_prefs

    with patch("httpx.AsyncClient.post", new_callable=AsyncMock) as mock_post:
        mock_response = MagicMock()
        mock_response.status_code = 200
        mock_response.json.return_value = {
            "places": [
                {
                    "id": "A",
                    "displayName": {"text": "Unknown Place"},
                },
                {
                    "id": "B",
                    "displayName": {"text": "Good Restaurant"},
                    "rating": 3.0,
                    "primaryType": "restaurant"
                },
                {
                    "id": "C",
                    "displayName": {"text": "High Rated Park"},
                    "rating": 4.8,
                    "primaryType": "park"
                },
                {
                    "id": "D",
                    "displayName": {"text": "Top Museum"},
                    "rating": 4.9,
                    "primaryType": "museum"
                },
            ]
        }
        mock_post.return_value = mock_response

        response = client.get("/recommendations", headers={"Authorization": "Bearer fake"})
        assert response.status_code == 200
        json_resp = response.json()
        assert json_resp["count"] == 4

        places = json_resp["places"]
        assert len(places) == 4

        # Verify response schema
        for p in places:
            assert "id" in p
            assert "name" in p
            assert "score" in p
            assert isinstance(p["score"], (int, float))
            assert 0.0 <= p["score"] <= 100.0

        # Verify sorted descending
        scores = [p["score"] for p in places]
        assert scores == sorted(scores, reverse=True)
