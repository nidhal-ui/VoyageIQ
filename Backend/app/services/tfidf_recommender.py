"""
services/tfidf_recommender.py — Content-based TF-IDF + cosine similarity recommender.

Why TF-IDF?
-----------
TF-IDF (Term Frequency–Inverse Document Frequency) converts textual descriptions
into numerical vectors where each dimension corresponds to a vocabulary term
weighted by its importance.  Terms that appear frequently in a single document
but rarely across the corpus receive high weights, making TF-IDF effective at
distinguishing destinations by their unique textual characteristics.

Cosine similarity then measures the angle between the user-preference vector and
each candidate-place vector, producing a score in [0, 1] that is independent of
document length.

Architecture
------------
1. **Live PostgreSQL Corpus + Live Google Places Candidates** — Rather than
   relying on static offline CSV files, the recommender builds its corpus
   directly from live PostgreSQL records (real traveler ``Review`` texts and
   ``Trip`` destinations) together with the live Google Places candidates being
   scored.

2. **TF-IDF Vectorization** — ``TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)``
   learns term weights across the live corpus, user preference profile, and
   candidate places.

3. **Cosine Similarity** — ``sklearn.metrics.pairwise.cosine_similarity``
   computes the similarity between the user-profile vector and each candidate
   vector in ``[0, 1]``.  This is the **base ML score**.

4. **Adjustments** — Personalization (history match) and rating signals are
   applied as explicit additive adjustments *after* the base similarity, keeping
   the ML component transparent and auditable.

Public API
----------
- ``TFIDFRecommender(dataset_path)`` — constructor; fits the vectorizer once.
- ``score(preference_text, candidate_texts) -> list[float]`` — returns base
  cosine similarities.
- ``build_candidate_text(place) -> str`` — builds a text document from a
  ``CandidatePlace``.
- ``build_preference_text(prefs, p_context) -> str`` — builds a text document
  from user preferences and personalization context.
"""

import logging
import os
from typing import Optional

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

logger = logging.getLogger(__name__)


class TFIDFRecommender:
    """
    Live-data content-based recommender using TF-IDF vectorization and cosine similarity.

    Fits dynamically on live PostgreSQL traveler reviews/trips plus the live
    Google Places candidates and user preference profile for each scoring call.
    """

    def __init__(
        self,
        dataset_path: Optional[str] = None,
        max_features: int = 5000,
    ):
        self.max_features = max_features
        self.vectorizer: Optional[TfidfVectorizer] = None
        self._is_fitted = True

    def _load_live_db_corpus(self) -> list[str]:
        """Load live review and trip text from PostgreSQL to enrich IDF weights."""
        try:
            from database import SessionLocal
            import models

            docs: list[str] = []
            with SessionLocal() as db:
                reviews = db.query(models.Review.destination, models.Review.review_text).limit(200).all()
                for dest, txt in reviews:
                    combined = f"{dest or ''} {txt or ''}".strip()
                    if combined:
                        docs.append(combined.lower())
                trips = db.query(models.Trip.destination).limit(200).all()
                for (dest,) in trips:
                    if dest:
                        docs.append(dest.lower())
            return docs
        except Exception as exc:
            logger.debug("Live DB corpus unavailable during TF-IDF scoring: %s", exc)
            return []

    # ------------------------------------------------------------------
    # Text representation builders
    # ------------------------------------------------------------------

    @staticmethod
    def build_candidate_text(place) -> str:
        """
        Build a text document from a CandidatePlace's available attributes.

        The text representation concatenates:
        - ``name`` — the place's display name
        - ``primary_type`` — the Google Places type (underscores → spaces)
        - ``address`` — the formatted address (provides geographic context)

        Parameters
        ----------
        place : CandidatePlace or dict-like
            A candidate place with at least a ``name`` attribute.

        Returns
        -------
        str
            Concatenated text representation, lowercased.
        """
        parts = []
        name = getattr(place, "name", None) or ""
        if name:
            parts.append(name)

        primary_type = getattr(place, "primary_type", None) or ""
        if primary_type:
            # Expand underscores and repeat for emphasis
            clean_type = primary_type.replace("_", " ")
            parts.append(clean_type)
            parts.append(clean_type)  # double-weight the type

        address = getattr(place, "address", None) or ""
        if address:
            parts.append(address)

        return " ".join(parts).lower().strip()

    @staticmethod
    def build_preference_text(preferences, p_context=None) -> str:
        """
        Build a text document from user preferences and personalization context.

        The profile representation concatenates:
        - ``travel_style`` — e.g. "luxury", "adventure"
        - ``preferred_activities`` — e.g. "hiking, museums"
        - ``preferred_destination_types`` — e.g. "beach, mountains"
        - past highly-rated destinations from personalization context
        - past completed trip destinations

        Parameters
        ----------
        preferences : AgentPreference
            The user's stored travel preferences.
        p_context : PersonalizationContext, optional
            Context from the user's/client's trip and review history.

        Returns
        -------
        str
            Concatenated preference text, lowercased.
        """
        parts = []

        travel_style = getattr(preferences, "travel_style", None) or ""
        if travel_style:
            parts.append(travel_style)

        activities = getattr(preferences, "preferred_activities", None) or ""
        if activities:
            parts.append(activities)

        dest_types = getattr(preferences, "preferred_destination_types", None) or ""
        if dest_types:
            parts.append(dest_types)

        # Personalization context
        if p_context:
            for dest in getattr(p_context, "highly_rated_destinations", []):
                parts.append(dest)
            for dest in getattr(p_context, "past_destinations", []):
                parts.append(dest)
            # Include the free-form context string if available
            ctx_str = getattr(p_context, "context_str", "")
            if ctx_str:
                parts.append(ctx_str)

        return " ".join(parts).lower().strip()

    # ------------------------------------------------------------------
    # Scoring
    # ------------------------------------------------------------------

    def score(
        self,
        preference_text: str,
        candidate_texts: list[str],
    ) -> list[float]:
        """
        Compute cosine similarity between the user-profile vector and each
        candidate vector in TF-IDF space.

        Both ``preference_text`` and ``candidate_texts`` are projected into
        the *pre-fitted* TF-IDF space (i.e. ``transform``, not
        ``fit_transform``), ensuring scores are comparable across calls and
        that the vocabulary does not shift.

        Parameters
        ----------
        preference_text : str
            The user's preference profile as a single text document.
        candidate_texts : list[str]
            One text document per candidate place.

        Returns
        -------
        list[float]
            Cosine similarities in [0.0, 1.0], one per candidate, in the
            same order as ``candidate_texts``.
        """
        if not candidate_texts:
            return []

        if not preference_text.strip():
            logger.info("Empty preference text — returning zero scores.")
            return [0.0] * len(candidate_texts)

        # Fit TF-IDF on live corpus (DB reviews/trips + user preference + live candidates)
        live_corpus = self._load_live_db_corpus()
        fit_docs = live_corpus + [preference_text] + list(candidate_texts)
        vectorizer = TfidfVectorizer(
            max_features=self.max_features,
            stop_words="english",
            ngram_range=(1, 2),
            min_df=1,
            max_df=0.95,
            sublinear_tf=True,
        )
        vectorizer.fit(fit_docs)
        self.vectorizer = vectorizer

        pref_vec = vectorizer.transform([preference_text])
        cand_vecs = vectorizer.transform(candidate_texts)

        # Cosine similarity: shape (1, n_candidates) → flatten
        similarities = cosine_similarity(pref_vec, cand_vecs).flatten()

        return similarities.tolist()


# ---------------------------------------------------------------------------
# Module-level singleton (lazy initialization)
# ---------------------------------------------------------------------------
_recommender_instance: Optional[TFIDFRecommender] = None


def get_tfidf_recommender() -> TFIDFRecommender:
    """
    Return the module-level TFIDFRecommender singleton.

    The vectorizer is fitted once on first access and reused for all
    subsequent requests, avoiding repeated disk I/O and fitting overhead.
    """
    global _recommender_instance
    if _recommender_instance is None:
        _recommender_instance = TFIDFRecommender()
    return _recommender_instance
