"""
services/recommendations.py — Content-based recommendation engine (TF-IDF + cosine similarity).

Responsibilities
----------------
- Score a list of candidate places against a user's preferences using
  TF-IDF vectorization and cosine similarity.
- Apply explicit personalization adjustments and rating signals on top
  of the base ML similarity score.
- Return a sorted list of ranked candidate places.

Architecture
------------
The scoring pipeline has three clearly separated layers:

1. **Base ML Score (TF-IDF + cosine similarity)**
   Each candidate place's textual attributes are projected into a pre-fitted
   TF-IDF space (trained on the project's tourism reviews dataset).  The user's
   preference profile is likewise projected, and cosine similarity measures
   how well each candidate matches the user's expressed interests.

2. **Personalization Adjustment**
   If the user/client has past trip or review history, an additive bonus is
   applied to candidates whose names match highly-rated past destinations.
   This is a separate, transparent adjustment — not hidden inside the ML score.

3. **Rating Signal**
   The Google Places rating (0–5) provides a quality signal.  A small additive
   contribution rewards well-reviewed places without dominating the content
   relevance score.

Final score formula (before normalization):
    raw_score = (cosine_similarity * SIMILARITY_WEIGHT)
              + (normalized_rating * RATING_WEIGHT)
              + personalization_bonus

All scores are then min–max normalized to [0, 100] for the response schema.
"""

import logging
from typing import Optional

from models import AgentPreference
from schemas import CandidatePlace, RankedCandidatePlace
from services.tfidf_recommender import get_tfidf_recommender, TFIDFRecommender

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Score weights — transparent and tunable
# ---------------------------------------------------------------------------
SIMILARITY_WEIGHT = 70.0    # Max contribution from cosine similarity
RATING_WEIGHT = 15.0        # Max contribution from Google Places rating
PERSONALIZATION_BONUS = 15.0  # Additive bonus for history-matched candidates


class RecommendationService:
    """
    Content-based recommendation engine for VoyageIQ.

    Uses TF-IDF + cosine similarity to rank candidate places against the
    user's preference profile.  Personalization (trip/review history) and
    place ratings are applied as explicit additive adjustments on top of
    the base similarity score.

    The TF-IDF vectorizer fits dynamically on live PostgreSQL traveler reviews,
    past trips, and live Google Places candidates, ensuring every score reflects
    real, up-to-date destination data rather than static offline files.
    """

    def __init__(self, recommender: Optional[TFIDFRecommender] = None):
        """
        Parameters
        ----------
        recommender : TFIDFRecommender, optional
            Injected recommender instance.  Defaults to the module-level
            singleton (fitted on first access).
        """
        self._recommender = recommender or get_tfidf_recommender()

    def score_candidates(
        self,
        preferences: AgentPreference,
        candidates: list[CandidatePlace],
        p_context=None,
    ) -> list[RankedCandidatePlace]:
        """
        Score and rank candidate places against user preferences using
        TF-IDF + cosine similarity with personalization adjustments.

        Steps
        -----
        1. Build a text document for each candidate from its name, type,
           and address.
        2. Build a text document for the user's preference profile from
           their stored preferences and personalization context.
        3. Compute cosine similarity between the preference vector and
           each candidate vector in the pre-fitted TF-IDF space.
        4. Add a rating signal proportional to the place's Google rating.
        5. Add a personalization bonus for candidates matching past
           highly-rated destinations.
        6. Normalize all scores to [0, 100] and sort descending.

        Parameters
        ----------
        preferences : AgentPreference
            The authenticated user's travel preferences.
        candidates : list[CandidatePlace]
            Candidate places retrieved from Google Places.
        p_context : PersonalizationContext, optional
            Context built from the client's past trips and reviews.

        Returns
        -------
        list[RankedCandidatePlace]
            Ranked places sorted descending by final score.
        """
        if not candidates:
            return []

        logger.info(
            "Scoring %d candidates against preferences for agent_id=%d "
            "(method=TF-IDF + cosine similarity)",
            len(candidates),
            preferences.agent_id,
        )

        recommender = self._recommender

        # 1. Build text representations
        candidate_texts = [
            recommender.build_candidate_text(place) for place in candidates
        ]
        preference_text = recommender.build_preference_text(preferences, p_context)

        logger.debug("Preference text: %r", preference_text[:200])

        # 2. Compute base cosine similarity scores
        base_similarities = recommender.score(preference_text, candidate_texts)

        # 3. Compute raw composite scores
        raw_scores = []
        for i, place in enumerate(candidates):
            # Base ML score (cosine similarity scaled by weight)
            sim_score = base_similarities[i] * SIMILARITY_WEIGHT

            # Rating signal (normalized 0–1 from 0–5 scale)
            rating = place.rating if place.rating is not None else 3.0
            rating_score = (rating / 5.0) * RATING_WEIGHT

            # Personalization bonus
            personalization = 0.0
            if p_context and place.name:
                place_name_lower = place.name.lower()
                for past_dest in getattr(p_context, "highly_rated_destinations", []):
                    if past_dest.lower() in place_name_lower:
                        personalization = PERSONALIZATION_BONUS
                        break

            raw_score = sim_score + rating_score + personalization
            raw_scores.append(raw_score)

        # 4. Min–max normalization to [0, 100]
        min_score = min(raw_scores) if raw_scores else 0.0
        max_score = max(raw_scores) if raw_scores else 0.0
        score_range = max_score - min_score

        ranked_places = []
        for i, place in enumerate(candidates):
            if score_range > 0:
                normalized = ((raw_scores[i] - min_score) / score_range) * 100.0
            else:
                # All scores identical — assign 50.0
                normalized = 50.0

            ranked_place = RankedCandidatePlace(
                id=place.id,
                name=place.name,
                address=place.address,
                latitude=place.latitude,
                longitude=place.longitude,
                rating=place.rating,
                primary_type=place.primary_type,
                score=round(normalized, 1),
            )
            ranked_places.append(ranked_place)

        # 5. Sort descending by score
        ranked_places.sort(key=lambda x: x.score, reverse=True)

        logger.info(
            "TF-IDF recommendation complete: %d candidates ranked. "
            "Top score=%.1f, bottom score=%.1f",
            len(ranked_places),
            ranked_places[0].score if ranked_places else 0,
            ranked_places[-1].score if ranked_places else 0,
        )

        return ranked_places
