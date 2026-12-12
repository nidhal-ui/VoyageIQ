"""
VoyageIQ - Whole-Word NLP & Hybrid Lexical Utilities

Provides boundary-aware word/phrase matching and clean tokenization so
intent detection, slot classification, and RAG retrieval never suffer from
naive substring false positives (e.g. 'eat' matching 'weather' or 'rest'
matching 'forest').
"""

import difflib
import re
from functools import lru_cache
from typing import Iterable, List, Optional, Set, Tuple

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


_DEST_CHANGE_ACTIONS = (
    "change", "switch", "replace", "swap", "update", "modify", "edit",
    "alter", "move", "set", "pick", "choose", "select", "wrong", "another", "different",
)
_DEST_NOUNS = ("destination", "place", "location", "city", "town", "spot", "country", "area")
_DEST_SHORT_EXACT = {"dest", "city", "spot", "area", "town"}
_NON_DEST_TARGETS = re.compile(
    r"^(?:\d{4}-\d{1,2}-\d{1,2}|\d+(?:\.\d+)?k?|\d+\s*(?:days?|nights?|weeks?|people|travelers?|inr|usd|eur|gbp|aed|sgd|jpy|rupees?|dollars?|lakhs?)|"
    r"today|tomorrow|tmrw|yesterday|this\s+weekend|weekend|next\s+\w+|last\s+\w+|"
    r"staying(?:\s+with\s+friends.*)?|day\s+trip.*|show\s+available\s+stays.*|"
    r"relaxed(?:\s+sightseeing)?|adventure(?:\s+&\s+outdoors)?|food\s+&\s+local\s+culture|balanced(?:\s+mix)?|"
    r"(?:early\s+start|morning\s+to\s+evening|afternoon\s+to\s+night|full\s+flexible\s+day).*|"
    r"stays?|stay|hotels?|friends?|no\s+stay|budget|date|days?|time|style)$",
    re.IGNORECASE,
)


def _fuzzy_matches(word: str, candidates: Iterable[str], min_ratio: float = 0.74) -> bool:
    w = (word or "").strip().lower()
    if not w:
        return False
    for cand in candidates:
        if w == cand:
            return True
        if cand in _DEST_SHORT_EXACT:
            continue
        if len(w) < 4 or abs(len(w) - len(cand)) > 3:
            continue
        ratio = difflib.SequenceMatcher(None, w, cand).ratio()
        if ratio >= min_ratio:
            return True
    return False


def _clean_dest_fragment(fragment: str) -> Optional[str]:
    if not fragment:
        return None
    s_raw = re.sub(
        r"^(?:to|as|into|with|for|be|is|the|a|an|:|,|-|—)+\s*",
        "",
        fragment.strip(),
        flags=re.IGNORECASE,
    ).strip(" ,.:;-—!?\"'")
    if not s_raw or _NON_DEST_TARGETS.match(s_raw):
        return None
    # Strip trailing requirement clauses while preserving multi-word place names
    s = re.split(
        r"\s+(?:instead|please|plz|pls|for\s+(?:\d+|a\s+couple|a\s+few|one|two|three|four|five|six|seven|week|weekend)|"
        r"starting\s+|from\s+\d|on\s+\d{4}|with\s+(?:\d+|my|a\s+couple|friends?)|"
        r"budget\b|under\s+[\$€£₹\d])\b",
        s_raw,
        maxsplit=1,
        flags=re.IGNORECASE,
    )[0].strip(" ,.:;!?\"'")
    if not s or _NON_DEST_TARGETS.match(s):
        return None
    return s[:120]


def detect_destination_change_intent(text: str) -> Tuple[bool, Optional[str]]:
    """
    Detect destination change/switch intent even with misspellings (e.g. 'change destinaiton to ...',
    'chnge loaction, Munnar', 'switch place wayanad', 'take me to Ooty instead').

    Returns ``(is_changing_destination, extracted_new_destination_or_None)``.
    """
    raw = (text or "").strip()
    if not raw:
        return False, None

    # 1. Word-span fuzzy check: (action verb) + (destination noun) or reverse ("destination change to X")
    token_matches = list(re.finditer(r"[A-Za-z]+", raw))
    for i, m_i in enumerate(token_matches):
        w_i = m_i.group().lower()
        is_act_i = _fuzzy_matches(w_i, _DEST_CHANGE_ACTIONS, min_ratio=0.75)
        is_noun_i = _fuzzy_matches(w_i, _DEST_NOUNS + tuple(_DEST_SHORT_EXACT), min_ratio=0.73)
        if not (is_act_i or is_noun_i):
            continue

        for j in range(i + 1, min(len(token_matches), i + 4)):
            m_j = token_matches[j]
            w_j = m_j.group().lower()
            paired = (
                (is_act_i and _fuzzy_matches(w_j, _DEST_NOUNS + tuple(_DEST_SHORT_EXACT), min_ratio=0.73))
                or (is_noun_i and _fuzzy_matches(w_j, _DEST_CHANGE_ACTIONS, min_ratio=0.75))
            )
            if paired:
                after_pair = raw[m_j.end():]
                target = _clean_dest_fragment(after_pair)
                return True, target

    # 2. Explicit natural-language switch phrases without needing "destination" noun
    explicit_patterns = [
        r"(?:^|\b)(?:switch|swich|change|chnage|move|update|instead\s+go|rather\s+go|actually\s+go|actually\s+let'?s\s+go|let'?s\s+go|lets\s+go|take\s+me|new\s+trip|rather\s+visit|actually\s+visit)\s+(?:to|for)\s+(.+)$",
        r"(?:^|\b)(?:actually|rather)\s+(?:plan\s+(?:a\s+trip\s+)?)?(?:to|for)\s+(.+)$",
        r"(?:^|\b)(?:destination|destinaiton|destintion|destnation)\s*[:,-]\s*(.+)$",
    ]
    for pat in explicit_patterns:
        m = re.search(pat, raw, re.IGNORECASE)
        if m:
            target = _clean_dest_fragment(m.group(1))
            if target:
                return True, target

    # 3. Trailing / standalone "instead" (e.g. "go to Munnar instead", "Ooty instead")
    if re.search(r"\b(?:instead|insted)\b", raw, re.IGNORECASE):
        before = re.split(r"\b(?:instead|insted)\b", raw, maxsplit=1, flags=re.IGNORECASE)[0].strip()
        before = re.sub(
            r"^(?:i\s+want\s+to\s+go\s+to|i\s+would\s+rather\s+go\s+to|let'?s\s+go\s+to|lets\s+go\s+to|"
            r"go\s+to|visit|plan\s+(?:a\s+trip\s+)?(?:to|for)|make\s+it|pick|do)\s+",
            "",
            before,
            flags=re.IGNORECASE,
        )
        target = _clean_dest_fragment(before)
        return True, target

    return False, None
