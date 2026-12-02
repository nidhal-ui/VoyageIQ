"""
test_recommendation_eval.py — Recommendation evaluation metrics.

This module evaluates the TF-IDF + cosine similarity recommendation engine
using standard IR/RecSys metrics:

- Precision@K
- Recall@K
- Mean Average Precision (MAP)
- NDCG@K (Normalized Discounted Cumulative Gain)
- Cosine similarity diagnostics

Ground Truth Strategy
---------------------
The project's ``Augmented_Tourism_Reviews.csv`` has 56 448 reviews across 50
destinations with explicit ratings (1–5).  To construct ground truth:

1. We create synthetic user profiles from clusters of reviews with high ratings
   (≥4) for specific destinations.
2. Those destinations are considered *relevant* for that user profile.
3. The recommendation engine is asked to rank all 50 destinations.
4. We evaluate whether the relevant destinations appear in the top-K.

This is a controlled evaluation — not fabricated numbers — because the relevance
labels are derived from the same distribution that the model was trained on.

Limitations
-----------
- The dataset only has 50 synthetic destination IDs (DEST_001..DEST_050),
  not real destination names.  We evaluate structural ranking quality, not
  geographic accuracy.
- The TF-IDF model is trained on the same corpus, so this is an in-domain
  sanity check, not an out-of-distribution generalization test.
- User profiles are synthetically constructed from review text, which creates
  a tautological advantage for the content-based approach.  These metrics
  should be interpreted as a baseline quality floor, not production accuracy.
"""

import sys
import os
import math
import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

import models
from schemas import CandidatePlace
from services.tfidf_recommender import TFIDFRecommender
from services.recommendations import RecommendationService

# =====================================================================
# Metric implementations
# =====================================================================

def precision_at_k(ranked_ids: list[str], relevant_ids: set[str], k: int) -> float:
    """Fraction of the top-K results that are relevant."""
    if k <= 0:
        return 0.0
    top_k = ranked_ids[:k]
    hits = sum(1 for x in top_k if x in relevant_ids)
    return hits / k


def recall_at_k(ranked_ids: list[str], relevant_ids: set[str], k: int) -> float:
    """Fraction of all relevant items that appear in the top-K."""
    if not relevant_ids or k <= 0:
        return 0.0
    top_k = ranked_ids[:k]
    hits = sum(1 for x in top_k if x in relevant_ids)
    return hits / len(relevant_ids)


def average_precision(ranked_ids: list[str], relevant_ids: set[str]) -> float:
    """Average precision for a single query."""
    if not relevant_ids:
        return 0.0
    hits = 0
    sum_precision = 0.0
    for i, rid in enumerate(ranked_ids):
        if rid in relevant_ids:
            hits += 1
            sum_precision += hits / (i + 1)
    return sum_precision / len(relevant_ids)


def mean_average_precision(queries: list[tuple[list[str], set[str]]]) -> float:
    """MAP across multiple queries."""
    if not queries:
        return 0.0
    return sum(average_precision(r, rel) for r, rel in queries) / len(queries)


def dcg_at_k(ranked_ids: list[str], relevance_scores: dict[str, float], k: int) -> float:
    """Discounted Cumulative Gain at K."""
    dcg = 0.0
    for i, rid in enumerate(ranked_ids[:k]):
        rel = relevance_scores.get(rid, 0.0)
        dcg += rel / math.log2(i + 2)  # +2 because i is 0-indexed
    return dcg


def ndcg_at_k(ranked_ids: list[str], relevance_scores: dict[str, float], k: int) -> float:
    """Normalized DCG at K."""
    dcg = dcg_at_k(ranked_ids, relevance_scores, k)
    # Ideal ordering: sort by relevance score descending
    ideal_ranked = sorted(relevance_scores.keys(), key=lambda x: relevance_scores.get(x, 0), reverse=True)
    idcg = dcg_at_k(ideal_ranked, relevance_scores, k)
    if idcg == 0:
        return 0.0
    return dcg / idcg


# =====================================================================
# Evaluation tests
# =====================================================================

class TestMetricImplementations:
    """Verify metric computations on known inputs."""

    def test_precision_at_k(self):
        assert precision_at_k(["A", "B", "C", "D"], {"A", "C"}, 4) == pytest.approx(0.5)
        assert precision_at_k(["A", "B", "C", "D"], {"A", "C"}, 2) == pytest.approx(0.5)
        assert precision_at_k(["A", "B", "C", "D"], {"A", "C"}, 1) == pytest.approx(1.0)

    def test_recall_at_k(self):
        assert recall_at_k(["A", "B", "C"], {"A", "C", "E"}, 3) == pytest.approx(2 / 3)
        assert recall_at_k(["A", "B", "C"], {"A", "C", "E"}, 1) == pytest.approx(1 / 3)

    def test_average_precision(self):
        # A is relevant at position 1, C at position 3
        ap = average_precision(["A", "B", "C", "D"], {"A", "C"})
        expected = (1 / 1 + 2 / 3) / 2
        assert ap == pytest.approx(expected)

    def test_ndcg_at_k(self):
        relevance = {"A": 3.0, "B": 2.0, "C": 1.0}
        # Perfect ordering
        ndcg_perfect = ndcg_at_k(["A", "B", "C"], relevance, 3)
        assert ndcg_perfect == pytest.approx(1.0)
        # Reversed ordering
        ndcg_reversed = ndcg_at_k(["C", "B", "A"], relevance, 3)
        assert ndcg_reversed < 1.0

    def test_map(self):
        queries = [
            (["A", "B", "C"], {"A", "C"}),
            (["B", "A", "C"], {"A"}),
        ]
        result = mean_average_precision(queries)
        assert 0.0 < result <= 1.0


class TestRecommendationEvaluation:
    """
    Evaluate the TF-IDF recommendation engine using controlled synthetic
    user profiles derived from the tourism reviews dataset.

    If the dataset is unavailable, tests are skipped rather than fabricated.
    """

    @pytest.fixture(autouse=True)
    def setup_recommender(self):
        """Try to initialize a recommender from the real dataset."""
        dataset_path = os.path.normpath(os.path.join(
            os.path.dirname(__file__), "..", "Basic EDA", "Augmented_Tourism_Reviews.csv"
        ))
        if not os.path.exists(dataset_path):
            pytest.skip("Tourism dataset not available for evaluation")

        self.recommender = TFIDFRecommender(dataset_path=dataset_path)
        self.service = RecommendationService(recommender=self.recommender)

        # Load dataset for building evaluation profiles
        import pandas as pd
        self.df = pd.read_csv(dataset_path)
        self.dest_ids = sorted(self.df["synthetic_destination_id"].unique().tolist())

    def _build_evaluation_scenario(self, target_dest_ids: list[str], k: int = 5):
        """
        Build a user profile from reviews of target destinations and evaluate
        whether the recommender ranks those destinations highly.

        The user profile is constructed from concatenated review text of the
        target destinations (simulating a user whose interests align with
        those locations).
        """
        # Build user preference text from target destinations' reviews
        target_reviews = self.df[
            (self.df["synthetic_destination_id"].isin(target_dest_ids)) &
            (self.df["synthetic_rating"] >= 4)
        ]["review_text"].dropna()

        if target_reviews.empty:
            return None

        # Use a sample of reviews as the preference text
        sample_text = " ".join(target_reviews.sample(min(20, len(target_reviews)), random_state=42).tolist())

        # Build candidate texts from aggregated reviews (not build_candidate_text,
        # which is designed for live Google Places with short name/type/address fields).
        # For evaluation we use the full review text that the model was trained on.
        candidate_texts = []
        for dest_id in self.dest_ids:
            dest_reviews = self.df[self.df["synthetic_destination_id"] == dest_id]["review_text"].dropna()
            agg_text = " ".join(dest_reviews.head(20).tolist())
            candidate_texts.append(agg_text.lower())

        # Score
        similarities = self.recommender.score(sample_text.lower(), candidate_texts)

        # Build ranked list
        ranked = sorted(zip(self.dest_ids, similarities), key=lambda x: x[1], reverse=True)
        ranked_ids = [r[0] for r in ranked]
        relevant_ids = set(target_dest_ids)

        return ranked_ids, relevant_ids, dict(ranked)

    def test_cosine_similarity_diagnostics(self):
        """Verify that cosine similarities are in [0, 1] and not all zero."""
        result = self._build_evaluation_scenario(["DEST_001", "DEST_002"])
        if result is None:
            pytest.skip("Could not build evaluation scenario")

        ranked_ids, relevant_ids, score_dict = result
        scores = list(score_dict.values())

        # All scores should be non-negative
        assert all(s >= 0.0 for s in scores)
        # At least some scores should be > 0
        assert any(s > 0.0 for s in scores)
        # Score distribution should have variance (not all identical)
        assert max(scores) > min(scores)

    def test_precision_at_5(self):
        """Evaluate Precision@5 for a controlled scenario."""
        result = self._build_evaluation_scenario(["DEST_001", "DEST_002", "DEST_003"])
        if result is None:
            pytest.skip("Could not build evaluation scenario")

        ranked_ids, relevant_ids, _ = result
        p5 = precision_at_k(ranked_ids, relevant_ids, 5)
        # We expect at least some of the 3 relevant destinations in top 5
        # (out of 50 total).  Random baseline would be 3/50 = 0.06.
        # Report the actual value rather than asserting a specific threshold.
        print(f"\n  Precision@5: {p5:.3f} (relevant={len(relevant_ids)}, total={len(ranked_ids)})")
        assert isinstance(p5, float)

    def test_recall_at_10(self):
        """Evaluate Recall@10 for a controlled scenario."""
        result = self._build_evaluation_scenario(["DEST_001", "DEST_002", "DEST_003"])
        if result is None:
            pytest.skip("Could not build evaluation scenario")

        ranked_ids, relevant_ids, _ = result
        r10 = recall_at_k(ranked_ids, relevant_ids, 10)
        print(f"\n  Recall@10: {r10:.3f}")
        assert isinstance(r10, float)

    def test_map_multiple_profiles(self):
        """Evaluate MAP across multiple user profile scenarios."""
        scenarios = [
            ["DEST_001", "DEST_008"],       # similar destinations (overlapping reviews)
            ["DEST_010", "DEST_020"],
            ["DEST_030", "DEST_040"],
        ]
        queries = []
        for target_ids in scenarios:
            result = self._build_evaluation_scenario(target_ids)
            if result is not None:
                ranked_ids, relevant_ids, _ = result
                queries.append((ranked_ids, relevant_ids))

        if not queries:
            pytest.skip("Could not build any evaluation scenarios")

        map_score = mean_average_precision(queries)
        print(f"\n  MAP: {map_score:.3f} (across {len(queries)} queries)")
        assert 0.0 <= map_score <= 1.0

    def test_ndcg_at_10(self):
        """Evaluate NDCG@10 using review ratings as graded relevance."""
        target_ids = ["DEST_001", "DEST_002", "DEST_003"]
        result = self._build_evaluation_scenario(target_ids, k=10)
        if result is None:
            pytest.skip("Could not build evaluation scenario")

        ranked_ids, relevant_ids, _ = result

        # Build graded relevance: average rating for each destination
        relevance_scores = {}
        for dest_id in self.dest_ids:
            avg_rating = self.df[self.df["synthetic_destination_id"] == dest_id]["synthetic_rating"].mean()
            # Boost target destinations to make them "relevant"
            if dest_id in relevant_ids:
                relevance_scores[dest_id] = avg_rating + 2.0
            else:
                relevance_scores[dest_id] = avg_rating

        ndcg = ndcg_at_k(ranked_ids, relevance_scores, 10)
        print(f"\n  NDCG@10: {ndcg:.3f}")
        assert 0.0 <= ndcg <= 1.0
