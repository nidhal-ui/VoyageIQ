"""
VoyageIQ - Semantic Retriever

Retrieves the most relevant document chunks from the temporary vector store
using cosine similarity.
"""

import logging
from math import sqrt
from typing import List

logger = logging.getLogger(__name__)

from rag.chunker import DocumentChunk
from rag.generator import EmbeddedChunk, generate_embedding
from rag.vector_store import VectorStore
from ai.nlp_utils import contains_any_term, lexical_overlap_score

TOP_K_RESULTS = 7


# -------------------------------------------------------
# Cosine Similarity
# -------------------------------------------------------

def cosine_similarity(vector1: List[float], vector2: List[float]) -> float:
    """
    Calculate cosine similarity between two embedding vectors.
    """
    if not vector1 or not vector2 or len(vector1) != len(vector2):
        return 0.0

    dot_product = sum(a * b for a, b in zip(vector1, vector2))

    magnitude1 = sqrt(sum(a * a for a in vector1))
    magnitude2 = sqrt(sum(b * b for b in vector2))

    if magnitude1 == 0 or magnitude2 == 0:
        return 0.0

    return dot_product / (magnitude1 * magnitude2)


# -------------------------------------------------------
# Retrieval
# -------------------------------------------------------

def retrieve_context(
    query: str,
    vector_store: VectorStore,
    top_k: int = TOP_K_RESULTS,
    similarity_threshold: float = 0.25,
) -> List[DocumentChunk]:
    """
    Retrieve the most relevant semantic chunks for a user query.
    """

    query_embedding = generate_embedding(query)

    # Whole-word intent detection for domain boosting (prevents substring false positives)
    is_weather_query = contains_any_term(query, [
        "weather", "temperature", "rain", "rainy", "forecast", "climate",
        "temp", "pack", "packing", "hot", "cold", "monsoon", "wind", "sun", "sunny", "umbrella"
    ])
    is_stay_query = contains_any_term(query, [
        "hotel", "hotels", "stay", "stays", "resort", "resorts", "accommodation",
        "lodge", "villa", "hostel", "room", "rooms", "guesthouse", "homestay"
    ])
    is_food_query = (not is_weather_query and not is_stay_query) and contains_any_term(query, [
        "food", "eat", "eating", "restaurant", "restaurants", "cafe", "cafes",
        "dining", "cuisine", "dish", "dishes", "chocolate", "tea", "coffee", "bakery", "snacks"
    ])

    scored_chunks = []
    all_scored = []

    for embedded_chunk in vector_store.get_all_documents():
        semantic_score = cosine_similarity(
            query_embedding,
            embedded_chunk.embedding,
        )
        lexical_score = lexical_overlap_score(
            query,
            f"{embedded_chunk.chunk.title} {embedded_chunk.chunk.content}",
        )
        # Hybrid score blends dense embedding similarity with whole-word lexical match
        score = semantic_score + (0.20 * lexical_score)

        chunk_id = (embedded_chunk.chunk.chunk_id or "").lower()
        section = (embedded_chunk.chunk.section or "").lower()
        source_type = (embedded_chunk.chunk.source_type or "").lower()

        # Domain-aware relevance boosting
        if is_weather_query and ("weather" in chunk_id or "weather" in section or "weather" in source_type):
            score += 0.35
        elif is_stay_query and ("hotel" in chunk_id or "hotel" in section or "stay" in section):
            score += 0.25
        elif is_food_query and ("restaurant" in chunk_id or "restaurant" in section or "food" in section):
            score += 0.25

        all_scored.append((score, embedded_chunk.chunk))
        if score >= similarity_threshold:
            scored_chunks.append((score, embedded_chunk.chunk))

    if scored_chunks:
        scored_chunks.sort(key=lambda item: item[0], reverse=True)
        retrieved = [chunk for _, chunk in scored_chunks[:top_k]]
    else:
        # Never starve the LLM with 0 chunks if the vector store has documents
        all_scored.sort(key=lambda item: item[0], reverse=True)
        retrieved = [chunk for _, chunk in all_scored[:min(3, top_k)]]

    all_docs = vector_store.get_all_documents()
    total_candidates = len(all_docs)
    unique_candidates = len(set(doc.chunk.source_id for doc in all_docs if doc.chunk.source_id != "unknown"))
    fresh_docs = sum(1 for c in retrieved if c.freshness == "fresh")
    stale_docs = sum(1 for c in retrieved if c.freshness == "stale")
    from collections import Counter
    source_distribution = dict(Counter(c.source_type for c in retrieved))

    logger.info(
        f"Retrieval Diagnostics: Total candidates={total_candidates}, "
        f"Unique candidates={unique_candidates}, Documents retrieved={len(retrieved)}, "
        f"Fresh={fresh_docs}, Stale={stale_docs}, Sources={source_distribution}"
    )

    return retrieved
