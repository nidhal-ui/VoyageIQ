"""
VoyageIQ - Temporary In-Memory Vector Store

Stores embedded chunks only for the lifetime of the current RAG request.
"""

import logging
from typing import List

logger = logging.getLogger(__name__)

from rag.generator import EmbeddedChunk


class VectorStore:
    """
    Temporary vector store for VoyageIQ's ephemeral RAG pipeline.
    """

    def __init__(self):
        self._vectors: List[EmbeddedChunk] = []

    def add_documents(self, embedded_chunks: List[EmbeddedChunk]) -> None:
        """
        Store embedded chunks in memory.
        """
        self._vectors.extend(embedded_chunks)
        logger.info(f"Number of vectors stored: {len(embedded_chunks)}")

    def get_all_documents(self) -> List[EmbeddedChunk]:
        """
        Return all embedded chunks currently stored.
        """
        return self._vectors

    def clear(self) -> None:
        """
        Clear all vectors after the request is completed.
        """
        self._vectors.clear()
        logger.info("Vector store cleared.")

    def __len__(self) -> int:
        """
        Number of embedded chunks currently stored.
        """
        return len(self._vectors)