"""
VoyageIQ - Whole-Word NLP & Hybrid Lexical Utilities

Provides boundary-aware word/phrase matching and clean tokenization so
intent detection, slot classification, and RAG retrieval never suffer from
naive substring false positives (e.g. 'eat' matching 'weather' or 'rest'
matching 'forest').
"""

import re
from functools import lru_cache
from typing import Iterable, List, Set

_STOPWORDS: Set[str] = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has",
    "have", "how", "i", "in", "is", "it", "me", "my", "of", "on", "or",
    "our", "should", "that", "the", "their", "there", "these", "this", "to",
    "us", "was", "we", "what", "when", "where", "which", "who", "will",
    "with", "would", "you", "your",
}


@lru_cache(maxsize=512)
def _compile_term_pattern(term: str) -> re.Pattern:
    escaped = re.escape(term.strip().lower())
    # Allow flexible whitespace inside multi-word phrases
    escaped = escaped.replace(r"\ ", r"\s+")
    return re.compile(rf"(?<!\w){escaped}(?!\w)", re.IGNORECASE)


def contains_any_term(text: str, terms: Iterable[str]) -> bool:
    """
    Return True if `text` contains any of `terms` on whole-word / phrase
    boundaries (never matching inside unrelated words).
    """
    if not text:
        return False
    for term in terms:
        if not term or not term.strip():
            continue
        if _compile_term_pattern(term).search(text):
            return True
    return False


def tokenize_words(text: str, remove_stopwords: bool = True) -> List[str]:
    """Extract lowercase alphanumeric whole words from text."""
    if not text:
        return []
    words = re.findall(r"[a-z0-9]+", text.lower())
    if not remove_stopwords:
        return words
    return [w for w in words if w not in _STOPWORDS and len(w) > 1]


def lexical_overlap_score(query: str, document: str) -> float:
    """
    Compute a normalized whole-word overlap score in [0.0, 1.0] between
    a user query and a document chunk for hybrid RAG retrieval.
    """
    q_tokens = set(tokenize_words(query, remove_stopwords=True))
    if not q_tokens:
        return 0.0
    d_tokens = set(tokenize_words(document, remove_stopwords=True))
    if not d_tokens:
        return 0.0
    overlap = q_tokens.intersection(d_tokens)
    return len(overlap) / len(q_tokens)
