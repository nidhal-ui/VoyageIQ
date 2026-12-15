"""
planner_agent.py — Schema Readiness & Validation Agent for the VoyageIQ Planner.

Evaluates user messages against the full travel requirement schema:
  - destination (resolved & disambiguated)
  - duration_days (1..30)
  - start_date (strict calendar + non-past + <= 2y validation via date_utils)
  - group_size (1..50)
  - budget_amount + budget_currency (> 0, sanity-checked)
  - travel_style
  - time_window
  - needs_stay (True / False)

If fields are invalid (e.g. invalid/past dates), halts plan generation and asks
the user to correct them. If the user asks a destination question mid-flow,
answers using the live RAG pipeline while preserving collected preferences.
"""

import re
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from ai.date_utils import (
    extract_date_from_text,
    parse_and_validate_travel_date,
    resolve_reference_today,
)
from ai.nlp_utils import contains_any_term, detect_destination_change_intent
from ai.parser import normalize_travel_requirements
from ai.planner import extract_travel_requirements
from services.destination_resolver import get_place_location, resolve_destination
from services.location_currency import infer_currency_from_location
from services.origin_travel import compute_origin_travel
from services.seasonal import assess_destination_season


_WORD_NUMBERS = {
    "one": "1", "two": "2", "three": "3", "four": "4", "five": "5",
    "six": "6", "seven": "7", "eight": "8", "nine": "9", "ten": "10",
    "eleven": "11", "twelve": "12", "thirteen": "13", "fourteen": "14",
    "fifteen": "15", "twenty": "20",
}

_COMPANION_NOUNS = (
    r"(?:friend\w{0,3}|frnd\w{0,2}|freind\w{0,2}|frend\w{0,2}|buddy|buddies|"
    r"pal\w{0,2}|mate\w{0,2}|guy\w{0,2}|cousin\w{0,2}|colleague\w{0,2}|"
    r"pepole|peopl\w{0,2}|ppl|people|person\w{0,2}|member\w{0,2}|sibling\w{0,2})"
)
_GROUP_NOUNS = (
    r"(?:people|pepole|peopl\w?|ppl|guests?|guets|travelers?|travellers?|travler\w?|"
    r"pax|adults?|persons?|friends?|friendds|freinds|frnds|members?|guys|mates|pals|family)"
)


def _replace_word_numbers(text: str) -> str:
    out = re.sub(r"\ba\s+couple\s+of\b", "2", text, flags=re.IGNORECASE)
    out = re.sub(r"\b(?:a\s+)?few\s+(?=days?|nights?|friends?)", "3 ", out, flags=re.IGNORECASE)
    out = re.sub(r"\ba\s+(?=week|month)", "1 ", out, flags=re.IGNORECASE)
    for word, digit in _WORD_NUMBERS.items():
        out = re.sub(rf"\b{word}\b", digit, out, flags=re.IGNORECASE)
    return out


def _parse_duration_text(text: str) -> tuple[Optional[int], Optional[str]]:
    lower = _replace_word_numbers(text.strip()).lower()
    if re.search(r"\blong\s+weekend\b", lower):
        return 3, None
    if re.fullmatch(r"(?:a\s+)?weekend", lower):
        return 2, None
    if re.search(r"\bfortnight\b", lower):
        return 14, None
    m_days = re.search(r"\b(-?\d{1,3})\s*(?:days?|d)\b", lower)
    if m_days:
        val = int(m_days.group(1))
        if val < 1 or val > 30:
            return None, "Please enter a trip length between 1 and 30 days."
        return val, None
    m_nights = re.search(r"\b(-?\d{1,3})\s*nights?\b", lower)
    if m_nights:
        val = int(m_nights.group(1))
        if val < 1 or val > 30:
            return None, "Please enter a trip length between 1 and 30 days."
        return val, None
    m_weeks = re.search(r"\b(-?\d{1,2})\s*weeks?\b", lower)
    if m_weeks:
        val = int(m_weeks.group(1)) * 7
        if val < 1 or val > 30:
            return None, "Please keep the trip length between 1 and 30 days (up to 4 weeks)."
        return val, None
    if re.fullmatch(r"-?\d{1,3}", text.strip()):
        val = int(text.strip())
        if val < 1 or val > 30:
            return None, "Please enter a trip length between 1 and 30 days."
        return val, None
    return None, None


def _parse_group_text(text: str, allow_bare: bool = False) -> tuple[Optional[int], Optional[str]]:
    lower = _replace_word_numbers(text.strip()).lower()
    if re.search(r"\b(solo|just\s+me|alone|myself|only\s+me|1\s+person)\b", lower):
        return 1, None
    if re.search(r"\b(couple|both\s+of\s+us|just\s+the\s+two\s+of\s+us|2\s+of\s+us|partner\s+and\s+me|wife\s+and\s+me|husband\s+and\s+me)\b", lower):
        return 2, None
    if re.search(r"\b(?:with\s+(?:my|our)\s+(?:partner|wife|husband|spouse))\b", lower):
        return 2, None

    # Companions: "with 2 of my friendds", "me and 3 friends", "me + 2 pals", "along with 2 cousins"
    m_comp = re.search(
        rf"(?:\b(?:with|me\s+and|i\s+and|me\s*\+|along\s+with|joining\s+with)\s+)(-?\d{{1,3}})\s+(?:of\s+(?:my|our)\s+)?{_COMPANION_NOUNS}\b",
        lower,
    )
    if m_comp:
        companions = int(m_comp.group(1))
        if companions < 0 or companions + 1 > 50:
            return None, "Group size must be between 1 and 50 travelers."
        return companions + 1, None

    # Inclusive group phrasings: "3 of us", "group of 4", "family of 5", "for 4 people", "2 of my friends"
    m_of = re.search(
        r"(?:\b(?:group|family|team|party)\s+of\s+(-?\d{1,3})\b|\b(-?\d{1,3})\s+of\s+(?:us|them)\b|\bwe\s+are\s+(-?\d{1,3})\b)",
        lower,
    )
    if m_of:
        val = int(next(g for g in m_of.groups() if g is not None))
        if val < 1 or val > 50:
            return None, "Group size must be between 1 and 50 travelers."
        return val, None

    # Direct count + group noun (or typo variant): "2 travelers", "4 ppl", "3 friendds"
    m = re.search(rf"\b(-?\d{{1,3}})\s*(?:of\s+(?:my|our)\s+)?{_GROUP_NOUNS}\b", lower)
    if m:
        val = int(m.group(1))
        if val < 1 or val > 50:
            return None, "Group size must be between 1 and 50 travelers."
        return val, None

    # Handle chip like "Small group (4 people)"
    m_paren = re.search(r"\((\d{1,2})\s*(?:person|people|travelers?)\)", lower)
    if m_paren:
        val = int(m_paren.group(1))
        return max(1, min(val, 50)), None

    if allow_bare and re.fullmatch(r"-?\d{1,3}", text.strip()):
        val = int(text.strip())
        if val < 1 or val > 50:
            return None, "Group size must be between 1 and 50 travelers."
        return val, None
    return None, None


_MIN_SANE_BUDGET = {
    "JPY": 1000,
    "IDR": 10000,
    "KRW": 10000,
    "VND": 20000,
    "INR": 500,
    "LKR": 1000,
    "THB": 50,
    "AED": 50,
    "SAR": 50,
    "QAR": 50,
    "MYR": 50,
}


def _min_sane_for_currency(currency: Optional[str]) -> int:
    code = (currency or "USD").strip().upper()
    return _MIN_SANE_BUDGET.get(code, 10)


def _parse_budget_text(text: str, allow_bare_number: bool = False) -> tuple[Optional[int], Optional[str], Optional[str]]:
    cleaned = text.replace(",", "").strip()
    lower = cleaned.lower()

    def _scale_amount(num_str: str, mult_str: str) -> int:
        amt = float(num_str)
        m_low = (mult_str or "").lower()
        if m_low == "k":
            amt *= 1000
        elif m_low in ("lakh", "lakhs", "lac", "lacs"):
            amt *= 100000
        return int(round(amt))

    curr_tokens = (
        r"s\$|a\$|c\$|nz\$|rs\.?|inr|usd|eur|gbp|aed|sgd|aud|cad|chf|jpy|yen|thb|baht|"
        r"myr|ringgit|sar|qar|omr|nzd|idr|krw|lkr|vnd|mvr|nok|sek|dkk|"
        r"rupees?|rupes?|rups?|dollars?|dollers?|euros?|pounds?|dirhams?|francs?|[\$€£₹¥฿]"
    )
    curr_words = rf"(?:{curr_tokens})"
    explicit_currency_pat = (
        rf"(?:({curr_tokens})\s*(-?\d{{1,9}}(?:\.\d+)?)\s*(k|lakhs?|lacs?)?)"
        rf"|(?:(-?\d{{1,9}}(?:\.\d+)?)\s*(k|lakhs?|lacs?)?\s*{curr_words})"
    )
    budget_kw_pat = (
        rf"(?:\bbudget(?:\s+of|\s*is|\s*:)?\s*(?:{curr_tokens})?\s*(-?\d{{1,9}}(?:\.\d+)?)\s*(k|lakhs?|lacs?)?\b"
        r"|\b(-?\d{1,9}(?:\.\d+)?)\s*(k|lakhs?|lacs?)?\s*budget\b)"
    )

    val = None
    inferred_lakh = False
    m_curr = re.search(explicit_currency_pat, cleaned, re.IGNORECASE)
    if m_curr:
        if m_curr.group(2):
            val = _scale_amount(m_curr.group(2), m_curr.group(3))
            inferred_lakh = bool(m_curr.group(3) and "l" in m_curr.group(3).lower())
        else:
            val = _scale_amount(m_curr.group(4), m_curr.group(5))
            inferred_lakh = bool(m_curr.group(5) and "l" in m_curr.group(5).lower())
    else:
        m_kw = re.search(budget_kw_pat, cleaned, re.IGNORECASE)
        if m_kw:
            if m_kw.group(1):
                val = _scale_amount(m_kw.group(1), m_kw.group(2))
                inferred_lakh = bool(m_kw.group(2) and "l" in m_kw.group(2).lower())
            else:
                val = _scale_amount(m_kw.group(3), m_kw.group(4))
                inferred_lakh = bool(m_kw.group(4) and "l" in m_kw.group(4).lower())
        elif allow_bare_number:
            m_bare = re.fullmatch(r"\s*(-?\d{1,9}(?:\.\d+)?)\s*(k|lakhs?|lacs?)?\s*", cleaned, re.IGNORECASE)
            if m_bare:
                val = _scale_amount(m_bare.group(1), m_bare.group(2))
                inferred_lakh = bool(m_bare.group(2) and "l" in m_bare.group(2).lower())

    if val is None:
        return None, None, None

    curr = None
    if inferred_lakh or re.search(r"(?:₹|\b(?:inr|rs\.?|rupees?|rupes?|rups?|lakhs?|lacs?)\b)", lower):
        curr = "INR"
    elif "s$" in lower or re.search(r"\bsgd\b", lower):
        curr = "SGD"
    elif "a$" in lower or re.search(r"\baud\b", lower):
        curr = "AUD"
    elif "c$" in lower or re.search(r"\bcad\b", lower):
        curr = "CAD"
    elif "nz$" in lower or re.search(r"\bnzd\b", lower):
        curr = "NZD"
    elif re.search(r"(?:€|\b(?:eur|euros?)\b)", lower):
        curr = "EUR"
    elif re.search(r"(?:£|\b(?:gbp|pounds?)\b)", lower):
        curr = "GBP"
    elif re.search(r"\b(?:aed|dirhams?)\b", lower):
        curr = "AED"
    elif re.search(r"(?:¥|\b(?:jpy|yen)\b)", lower):
        curr = "JPY"
    elif re.search(r"\b(?:chf|francs?)\b", lower):
        curr = "CHF"
    elif re.search(r"(?:฿|\b(?:thb|baht)\b)", lower):
        curr = "THB"
    elif re.search(r"\b(?:myr|ringgit)\b", lower):
        curr = "MYR"
    else:
        for code in ("SAR", "QAR", "OMR", "IDR", "KRW", "LKR", "VND", "MVR", "NOK", "SEK", "DKK"):
            if re.search(rf"\b{code.lower()}\b", lower):
                curr = code
                break
        if not curr and ("$" in lower or re.search(r"\b(?:usd|dollars?|dollers?)\b", lower)):
            curr = "USD"

    if val <= 0:
        return None, curr, "Budget must be greater than zero. Please enter your target trip budget."
    min_sane = _min_sane_for_currency(curr)
    if val < min_sane:
        return None, curr, f"That budget ({val} {curr or ''}) seems too low to build a realistic trip plan. Please enter a realistic total budget."
    return val, curr, None


def _detect_travel_style(text: str) -> Optional[str]:
    lower = text.lower()
    if any(k in lower for k in ["relaxed", "easygoing", "slow", "chill", "leisure", "sightseeing"]):
        return "Relaxed sightseeing"
    if any(k in lower for k in ["adventure", "outdoor", "trek", "hiking", "nature", "wildlife"]):
        return "Adventure & outdoors"
    if any(k in lower for k in ["food", "culture", "heritage", "museum", "culinary", "local"]):
        return "Food & local culture"
    if any(k in lower for k in ["luxury", "comfort", "boutique"]):
        return "Comfort & boutique"
    if any(k in lower for k in ["balanced", "mix", "everything"]):
        return "Balanced mix"
    return None


def _detect_time_window(text: str) -> Optional[str]:
    lower = text.lower()
    if "morning to evening" in lower or "9 am" in lower:
        return "Morning to Evening (9 AM – 6 PM)"
    if "early start" in lower or "6 am" in lower:
        return "Early Start to Afternoon (6 AM – 3 PM)"
    if "afternoon to night" in lower or "2 pm" in lower:
        return "Afternoon to Night (2 PM – 9 PM)"
    if "flexible" in lower or "8 am" in lower:
        return "Full Flexible Day (8 AM – 9 PM)"
    if re.search(r"\b\d{1,2}\s*(?:am|pm)\b", lower):
        return text.strip()
    return None


def _is_single_day_trip_phrase(text: str) -> bool:
    """Return True for a 1-day excursion ('day trip', 'a day trip', '1 day trip'), never '3 day trip'."""
    if not text:
        return False
    if re.search(r"\b(?:[2-9]|\d{2,})[\s-]+day[\s-]+trip\b", text, re.IGNORECASE):
        return False
    return bool(re.search(r"(?<!\d\s)(?<!\d-)\b(?:just\s+a\s+|a\s+|one[\s-]+|1[\s-]+)?day[\s-]+trip\b", text, re.IGNORECASE))


def _detect_stay_preference(text: str) -> Optional[bool]:
    if contains_any_term(
        text,
        (
            "no stay", "no hotel", "no stays", "don't want stay", "dont want stay",
            "don't need stay", "dont need stay", "staying with friends", "friends house",
            "friend's house", "own place", "skip stay", "without stay",
        ),
    ) or _is_single_day_trip_phrase(text) or re.search(r"\b(?:staying with friends|no stay)\b", text, re.IGNORECASE):
        return False
    if contains_any_term(
        text,
        (
            "stays included", "stay included", "hotels included", "with stay", "with stays",
            "with hotel", "with hotels", "show available stays", "show stays", "need stay",
            "need hotel", "include stay", "include hotel", "looking for stay", "accommodation included",
            "book room", "book hotel",
        ),
    ) or re.search(r"\b(?:show available stays|stays?\s*included|hotels?\s*included)\b", text, re.IGNORECASE):
        return True
    return None


def _detect_transport_preference(text: str, pending_step: Optional[str] = None) -> Optional[str]:
    """Detect traveler's transport preference from explicit phrases or an active transport prompt."""
    low = (text or "").strip().lower()
    if not low:
        return None

    exact_map = {
        "flight + local cab": "Flight + Local Cab",
        "flight + local cab / rental": "Flight + Local Cab / Rental",
        "flight + public transit": "Flight + Public Transit",
        "flight + private cab / car rental": "Flight + Private Cab / Car Rental",
        "flight + shared rides": "Flight + Shared Rides",
        "train / sleeper bus + local transit": "Train / Sleeper Bus + Local Transit",
        "train / bus + local transit": "Train / Bus + Local Transit",
        "bus / train + local rides": "Bus / Train + Local Rides",
        "own car / self-drive": "Own Car / Self-Drive",
        "self-drive car / private cab": "Self-Drive Car / Private Cab",
        "long road trip (car / bike)": "Long Road Trip (Car / Bike)",
        "bike / motorcycle": "Bike / Motorcycle",
        "bike / scooter": "Bike / Scooter",
        "private cab / chauffeur": "Private Cab / Chauffeur",
        "private cab / auto": "Private Cab / Auto",
        "local bus / metro": "Local Bus / Metro",
    }
    if low in exact_map:
        return exact_map[low]

    has_flight = contains_any_term(low, ("flight", "flights", "airline", "airlines", "fly", "flying", "plane", "airway", "indigo", "air india"))
    has_train = contains_any_term(low, ("train", "trains", "rail", "railway", "vande bharat", "rajdhani", "sleeper"))
    has_bus = contains_any_term(low, ("bus", "buses", "ksrtc", "volvo", "public transit", "local transit", "shared rides", "metro", "shuttle"))
    has_bike = contains_any_term(low, ("bike", "bikes", "motorcycle", "motorbike", "two-wheeler", "two wheeler", "royal enfield", "scooter", "scooty"))
    has_car = contains_any_term(low, ("own car", "self-drive", "self drive", "road trip", "my car", "driving", "car"))
    has_cab = contains_any_term(low, ("private cab", "cab", "cabs", "taxi", "chauffeur", "car rental", "rental car", "innova", "auto"))

    if has_flight and (has_train or has_bus):
        return "Flight + Public Transit"
    if has_flight and has_cab:
        return "Flight + Local Cab"
    if has_flight:
        return "Flight + Local Transit"
    if has_train or has_bus:
        return "Train / Bus + Local Transit"
    if has_bike and not has_cab:
        return "Bike / Motorcycle"
    if has_car and not has_cab:
        return "Own Car / Self-Drive"
    if has_cab:
        return "Private Cab / Chauffeur"

    if pending_step == "transport" and not low.endswith("?") and len(low.split()) <= 10:
        return text.strip()
    return None


def _detect_origin_location(text: str, pending_step: Optional[str] = None, home_location: Optional[str] = None) -> Optional[str]:
    """
    Detect an explicit starting location from user text, or sentinel markers when
    answering the active 'origin' prompt ('__USE_HOME__', '__MISSING__', '__ASK_DIFFERENT__').
    """
    raw = (text or "").strip()
    if not raw:
        return "__MISSING__" if pending_step == "origin" else None
    low = raw.lower()

    if pending_step == "origin":
        if home_location and (
            low.startswith("use home:")
            or low.startswith("yes, start from")
            or bool(re.match(r"^(yes|yeah|yep|yup|sure|ok|okay|same|home|use\s+home|my\s+home|home\s+location|start\s+from\s+home)\b", low))
        ):
            return "__USE_HOME__"
        if re.match(r"^(skip|none|no\b|nope|nah|don'?t\s+know|dont\s+know|not\s+sure|anywhere|no\s+home|idk|no\s+start)", low):
            if re.search(r"\b(?:different|another|other)\b", low):
                return "__ASK_DIFFERENT__"
            return "__MISSING__"
        if re.match(r"^(?:use\s+(?:a\s+)?(?:different|another|other)|different\s+(?:location|city|place)|somewhere\s+else)\s*$", low):
            return "__ASK_DIFFERENT__"
        cleaned = re.sub(
            r"^(?:i\s+am\s+starting\s+from|i'?m\s+starting\s+from|starting\s+from|departing\s+from|start\s+from|coming\s+from|travell?ing\s+from|starting\s+at|from|at|origin\s*:?|my\s+(?:home|location)\s+is)\s+",
            "",
            raw,
            flags=re.IGNORECASE,
        ).strip(" ,.!?")
        if cleaned and not cleaned.endswith("?"):
            return cleaned
        return None

    # Outside pending_step=='origin': capture only clear origin patterns, never dates/times/stays
    bad_from_tokens = (
        "tomorrow", "tmrw", "today", "yesterday", "tonight", "weekend", "next ", "this ", "last ",
        "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec",
        "friend", "friends", "hotel", "stay", "morning", "evening", "afternoon", "night",
        "₹", "$", "€", "£",
    )
    m_explicit = re.search(
        r"(?:\b(?:starting|departing|travell?ing|coming)\s+from|\bmy\s+hometown\s+is|\borigin\s*:)\s+([A-Za-z][A-Za-z\s,.-]{1,80}?)(?=\s+(?:to|for|on|with|in|starting|budget|by|at|\d)|[.,!?]|$)",
        raw,
        re.IGNORECASE,
    )
    if m_explicit:
        cand = m_explicit.group(1).strip(" ,.-")
        if cand and not any(cand.lower().startswith(b) for b in bad_from_tokens):
            return cand

    m_pair = re.search(
        r"\bfrom\s+([A-Za-z][A-Za-z\s.-]{1,40}?)\s+to\s+[A-Za-z][A-Za-z\s.-]{1,60}",
        raw,
        re.IGNORECASE,
    )
    if m_pair:
        cand = m_pair.group(1).strip(" ,.-")
        if cand and not any(cand.lower().startswith(b) for b in bad_from_tokens) and not re.match(r"^\d", cand):
            return cand

    return None


def _transport_mode_for_routes(transport_pref: Optional[str]) -> str:
    tp_low = (transport_pref or "").lower()
    if any(k in tp_low for k in ("bike", "motorcycle", "motorbike", "scooter", "two-wheeler", "two wheeler")):
        return "TWO_WHEELER"
    if any(k in tp_low for k in ("local transit", "public transit", "bus", "train", "rail", "metro", "shared rides", "flight", "fly")):
        return "TRANSIT"
    if "walk" in tp_low:
        return "WALK"
    return "DRIVE"


def _format_missing_summary(state: Dict[str, Any]) -> List[str]:
    missing = []
    if not state.get("destination"):
        missing.append("destination")
    if not state.get("duration_days"):
        missing.append("number of days")
    if not state.get("start_date"):
        missing.append("travel start date")
    if not state.get("group_size"):
        missing.append("group size")
    if not state.get("budget_amount"):
        missing.append("target budget")
    if not state.get("travel_style"):
        missing.append("travel style")
    if not state.get("time_window"):
        missing.append("daily time window")
    if state.get("needs_stay") is None:
        missing.append("whether you need a stay")
    if not state.get("origin_confirmed"):
        missing.append("where you are starting from")
    if not state.get("transport_preference"):
        missing.append("how you're traveling & getting around")
    return missing


async def _answer_question_with_rag(
    question: str,
    destination: str,
    chat_history: List[Dict[str, str]],
    start_date: Optional[str] = None,
    home_location: Optional[str] = None,
) -> str:
    from rag.document_builder import build_destination_document
    from rag.chunker import chunk_destination_document
    from rag.generator import embed_document_chunks, generate_grounded_response
    from rag.vector_store import VectorStore
    from rag.retriever import retrieve_context

    doc = await build_destination_document(destination)
    chunks = chunk_destination_document(doc)
    embedded = embed_document_chunks(chunks)
    store = VectorStore()
    store.add_documents(embedded)
    try:
        retrieved = retrieve_context(question, store, top_k=6)
        extra_lines = []
        seasonal = assess_destination_season(destination, start_date=start_date)
        extra_lines.append(
            f"[SEASONAL CONTEXT ({seasonal['month_name']})] {seasonal['season_label']}: {seasonal['advisory']}"
        )
        if home_location:
            doc_coords = (getattr(doc, "metadata", None) or {}).get("coordinates")
            origin_info = compute_origin_travel(home_location, destination, dest_coords=doc_coords)
            if origin_info:
                extra_lines.append(
                    f"[ORIGIN TRAVEL FROM HOMETOWN ({home_location})] {origin_info['summary_line']} Recommended modes: {', '.join(origin_info['recommended_modes'])}."
                )
        if getattr(doc, "weather", None):
            w0 = doc.weather[0]
            extra_lines.append(
                f"[LIVE WEATHER] {w0.get('condition')}, {w0.get('temperature_c')}°C, Wind {w0.get('wind_kmph')} km/h"
            )
        if getattr(doc, "hotels", None):
            extra_lines.append(
                "[HOTELS] " + ", ".join(h.get("name", "") for h in doc.hotels[:4] if h.get("name"))
            )
        return generate_grounded_response(
            question,
            retrieved,
            chat_history,
            extra_context="\n".join(extra_lines) if extra_lines else None,
        )
    finally:
        store.clear()


async def evaluate_planner_turn(
    user_message: str,
    current_state: Optional[Dict[str, Any]] = None,
    pending_step: Optional[str] = None,
    pending_destination_options: Optional[List[str]] = None,
    chat_history: Optional[List[Dict[str, str]]] = None,
    client_today: Optional[str] = None,
    home_location: Optional[str] = None,
    home_currency: Optional[str] = None,
    origin_location: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Evaluate a planner turn against the full requirement schema and decide
    whether to ask a validation/missing-field follow-up, answer a live RAG question,
    or trigger full itinerary generation.
    """
    state: Dict[str, Any] = dict(current_state or {})
    text = (user_message or "").strip()
    pending_opts = list(pending_destination_options or [])
    history = list(chat_history or [])
    ref_today = resolve_reference_today(client_today)

    eff_home_loc = (home_location or state.get("home_location") or "").strip() or None
    eff_home_curr = (home_currency or state.get("home_currency") or "").strip().upper() or None
    if eff_home_loc and not eff_home_curr:
        _, eff_home_curr = infer_currency_from_location(eff_home_loc)
    if eff_home_loc:
        state["home_location"] = eff_home_loc
    if eff_home_curr:
        state["home_currency"] = eff_home_curr
    if origin_location and str(origin_location).strip():
        state["origin_location"] = str(origin_location).strip()
        state["origin_confirmed"] = True

    # 1. Handle simple greeting before any requirements exist
    if (
        not state.get("destination")
        and not pending_step
        and re.match(r"^(hi|hello|hey|hola|greetings|good\s+(morning|afternoon|evening))\b", text, re.IGNORECASE)
        and not any(w in text.lower() for w in ["plan", "go to", "trip", "visit", "budget", "day"])
    ):
        return {
            "status": "needs_input",
            "ready_to_plan": False,
            "next_step": "destination",
            "assistant_message": "Hey! Where would you like to travel? Tell me your destination, trip dates or days, group size, and budget to get started.",
            "options": [],
            "show_date_picker": False,
            "updated_state": state,
            "validation_errors": [],
        }

    # Detect explicit or misspelled destination switch intent upfront
    is_changing_dest, switch_dest_target = detect_destination_change_intent(text)

    # 2. Handle pending destination disambiguation choice
    dest_just_confirmed = False
    if is_changing_dest and pending_step == "destination":
        # User asked for a completely new place instead of picking from previous top-5 matches
        pending_step = None
        pending_opts = []
        state.pop("unconfirmed_destination", None)

    if pending_step == "destination" and pending_opts:
        if re.match(r"^(no|nope|nah|neither|none|wrong)\b", text, re.IGNORECASE):
            state.pop("destination", None)
            return {
                "status": "needs_input",
                "ready_to_plan": False,
                "next_step": "destination",
                "assistant_message": "No problem! Type the exact city or region you want to visit.",
                "options": [],
                "show_date_picker": False,
                "updated_state": state,
                "validation_errors": [],
            }
        # Strip 'Keep "..."' if user clicked that pill
        if text.startswith('Keep "') and text.endswith('"'):
            confirmed_dest = text[6:-1].strip()
            state["destination"] = confirmed_dest
            pending_step = None
            dest_just_confirmed = True
        elif text in pending_opts:
            state["destination"] = text
            pending_step = None
            dest_just_confirmed = True
        elif re.match(r"^(yes|yeah|yep|sure|ok|okay|confirm|correct|right|that one|y)\b", text, re.IGNORECASE):
            state["destination"] = pending_opts[0]
            pending_step = None
            dest_just_confirmed = True

    origin_just_confirmed = False
    if pending_step == "origin" and pending_opts and not any(o.startswith("Use Home:") for o in pending_opts):
        if text.startswith('Keep "') and text.endswith('"'):
            state["origin_location"] = text[6:-1].strip()
            state["origin_confirmed"] = True
            pending_step = None
            origin_just_confirmed = True
        elif text in pending_opts:
            state["origin_location"] = text
            state["origin_confirmed"] = True
            pending_step = None
            origin_just_confirmed = True

    is_transport_q = contains_any_term(text, (
        "how to reach", "how far", "distance", "airport", "railway", "station",
        "flight", "flights", "trains", "buses", "road condition", "getting there",
    )) and (pending_step != "transport" or text.endswith("?") or bool(re.match(r"^(how|what|which|where|is|are|can|any)\b", text, re.IGNORECASE)))

    is_likely_rag_question = (
        text.endswith("?")
        or bool(re.match(r"^(what|which|where|when|how|why|can you|tell me|is it|are there)\b", text, re.IGNORECASE))
        or contains_any_term(text, ("weather", "rain", "temperature", "pack", "packing", "hotels", "stays", "restaurants", "food", "places to visit", "things to do"))
        or is_transport_q
    ) and not re.search(r"\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b|\b\d{1,2}[-/]\d{1,2}[-/]\d{4}\b|\b(today|yesterday|tomorrow|tmrw|weekend|next week|next month|last week|last month|last year)\b", text, re.IGNORECASE)

    # Fast-path deterministic step answers & direct single-place inputs to avoid 10-30s LLM overhead
    has_other_cues = bool(
        re.search(r"\d", text)
        or contains_any_term(text, ("tomorrow", "tmrw", "today", "yesterday", "weekend", "next week", "next month", "days", "nights", "stay", "stays", "hotel", "friends", "budget"))
    )
    skip_llm_extraction = (
        dest_just_confirmed
        or origin_just_confirmed
        or (is_changing_dest and bool(switch_dest_target) and not has_other_cues)
        or (bool(is_likely_rag_question) and bool(state.get("destination")) and not is_changing_dest)
    )
    if not skip_llm_extraction:
        if pending_step == "duration" and not is_changing_dest and _parse_duration_text(text) != (None, None):
            skip_llm_extraction = True
        elif pending_step == "date" and not is_changing_dest and not is_likely_rag_question:
            skip_llm_extraction = True
        elif pending_step == "group_size" and not is_changing_dest and _parse_group_text(text, allow_bare=True) != (None, None):
            skip_llm_extraction = True
        elif pending_step == "budget" and not is_changing_dest and _parse_budget_text(text, allow_bare_number=True) != (None, None, None):
            skip_llm_extraction = True
        elif pending_step == "travel_style" and not is_changing_dest and _detect_travel_style(text) is not None:
            skip_llm_extraction = True
        elif pending_step == "time_window" and not is_changing_dest and _detect_time_window(text) is not None:
            skip_llm_extraction = True
        elif pending_step == "stay" and not is_changing_dest and _detect_stay_preference(text) is not None:
            skip_llm_extraction = True
        elif pending_step == "origin" and not is_changing_dest and not is_likely_rag_question:
            skip_llm_extraction = True
        elif pending_step == "transport" and not is_changing_dest and _detect_transport_preference(text, pending_step="transport") is not None:
            skip_llm_extraction = True
        elif (
            not state.get("destination")
            and not pending_step
            and 1 <= len(text.split()) <= 6
            and not re.search(r"\d", text)
            and not text.endswith("?")
            and not contains_any_term(text, ("plan", "trip", "weekend", "today", "tomorrow", "yesterday"))
        ):
            skip_llm_extraction = True

    # 3. Extract raw requirements via LLM (when needed) + deterministic step-aware parsers
    raw_extracted: Dict[str, Any] = {}
    if not skip_llm_extraction:
        try:
            raw_extracted = extract_travel_requirements(
                text,
                current_destination=state.get("destination"),
                reference_today=ref_today,
            )
        except Exception:
            raw_extracted = {}

    # Preserve raw group_size presence BEFORE normalize_travel_requirements defaults None -> 1
    llm_explicit_group = raw_extracted.get("group_size") or raw_extracted.get("number_of_travelers")
    normalized = normalize_travel_requirements(dict(raw_extracted)) if raw_extracted else {}

    validation_errors: List[str] = []

    # 3a. Strict Date validation (deterministic + LLM, skips RAG questions without date tokens)

    step_date_iso = None
    step_date_err = None
    if pending_step == "date" and state.get("destination") and not is_likely_rag_question:
        step_date_iso, step_date_err = parse_and_validate_travel_date(text, reference_today=ref_today)
    elif not is_likely_rag_question:
        # Always run deterministic date extraction even if AI providers were offline
        det_iso, det_err = extract_date_from_text(text, reference_today=ref_today)
        if det_err:
            step_date_err = det_err
        elif det_iso and not normalized.get("start_date"):
            normalized["start_date"] = det_iso

    deferred_date_error = None
    if step_date_err:
        deferred_date_error = step_date_err
    elif raw_extracted.get("date_error"):
        deferred_date_error = raw_extracted["date_error"]

    chosen_date = None if deferred_date_error else (step_date_iso or normalized.get("start_date"))
    if chosen_date:
        state["start_date"] = chosen_date

    # 3b. Duration validation
    dur_val, dur_err = _parse_duration_text(text) if (
        pending_step == "duration"
        or re.search(r"\b(days?|nights?|weeks?|weekend|fortnight)\b", text, re.IGNORECASE)
    ) else (None, None)
    if dur_err:
        validation_errors.append(dur_err)
    elif raw_extracted.get("duration_days") is not None and dur_val is None:
        raw_d = normalized.get("duration_days")
        if raw_d is not None and (raw_d < 1 or raw_d > 30):
            validation_errors.append("Please enter a trip length between 1 and 30 days.")
        else:
            dur_val = raw_d
    if validation_errors:
        return {
            "status": "validation_error",
            "ready_to_plan": False,
            "next_step": "duration",
            "assistant_message": f"⚠️ {validation_errors[0]}",
            "options": ["Weekend (2 days)", "3 days", "5 days", "1 week"],
            "show_date_picker": False,
            "updated_state": state,
            "validation_errors": validation_errors,
        }
    if dur_val:
        state["duration_days"] = dur_val

    # 3c. Group size validation (explicit / companion-aware, typo-tolerant, no silent default to 1!)
    grp_val, grp_err = _parse_group_text(text, allow_bare=(pending_step == "group_size"))
    if grp_err:
        validation_errors.append(grp_err)
    elif grp_val is None and llm_explicit_group is not None:
        grp_parsed = normalized.get("group_size")
        if grp_parsed is not None and (grp_parsed < 1 or grp_parsed > 50):
            validation_errors.append("Group size must be between 1 and 50 travelers.")
        else:
            grp_val = grp_parsed
    if validation_errors:
        return {
            "status": "validation_error",
            "ready_to_plan": False,
            "next_step": "group_size",
            "assistant_message": f"⚠️ {validation_errors[0]}",
            "options": ["Solo (1 person)", "Couple (2 people)", "Small group (4 people)"],
            "show_date_picker": False,
            "updated_state": state,
            "validation_errors": validation_errors,
        }
    if grp_val:
        state["group_size"] = grp_val

    # 3d. Budget validation
    has_budget_cue = bool(
        pending_step == "budget"
        or re.search(
            r"(?:[\$€£₹¥฿]|s\$|a\$|c\$|nz\$|\b(?:inr|usd|eur|gbp|aed|sgd|aud|cad|chf|jpy|yen|thb|baht|myr|ringgit|sar|qar|omr|nzd|idr|krw|lkr|vnd|mvr|nok|sek|dkk|rs|budget|rupees?|rupes?|rups?|dollars?|dollers?|euros?|pounds?|dirhams?|francs?|lakhs?|lacs?)\b|\d+(?:\.\d+)?k\b)",
            text,
            re.IGNORECASE,
        )
    )
    bud_val, bud_curr, bud_err = _parse_budget_text(text, allow_bare_number=(pending_step == "budget")) if has_budget_cue else (None, None, None)
    if bud_err:
        validation_errors.append(bud_err)
    elif bud_val is None and raw_extracted.get("budget_amount") is not None:
        raw_b = normalized.get("budget_amount")
        raw_c = normalized.get("budget_currency") or state.get("budget_currency") or eff_home_curr or "USD"
        if raw_b is not None:
            min_sane = _min_sane_for_currency(raw_c)
            if raw_b <= 0 or raw_b < min_sane:
                validation_errors.append(f"Please enter a realistic total budget (at least {min_sane} {raw_c}).")
            else:
                bud_val = raw_b
                bud_curr = raw_c
    if validation_errors:
        return {
            "status": "validation_error",
            "ready_to_plan": False,
            "next_step": "budget",
            "assistant_message": f"⚠️ {validation_errors[0]}",
            "options": [],
            "show_date_picker": False,
            "show_budget_input": True,
            "updated_state": state,
            "validation_errors": validation_errors,
        }
    if bud_val:
        resolved_curr = bud_curr or state.get("budget_currency") or normalized.get("budget_currency") or eff_home_curr or "USD"
        min_sane_chk = _min_sane_for_currency(resolved_curr)
        if bud_val < min_sane_chk:
            return {
                "status": "validation_error",
                "ready_to_plan": False,
                "next_step": "budget",
                "assistant_message": f"⚠️ That budget ({bud_val} {resolved_curr}) seems too low to build a realistic trip plan. Please enter at least {min_sane_chk} {resolved_curr}.",
                "options": [],
                "show_date_picker": False,
                "show_budget_input": True,
                "updated_state": state,
                "validation_errors": [f"Budget below minimum ({min_sane_chk} {resolved_curr})."],
            }
        state["budget_amount"] = bud_val
        state["budget_currency"] = resolved_curr

    # 3e. Travel style, Time window, Stay preference, Interests
    detected_style = _detect_travel_style(text) or normalized.get("travel_style")
    if detected_style:
        state["travel_style"] = detected_style

    detected_tw = _detect_time_window(text) or normalized.get("time_window")
    if detected_tw:
        state["time_window"] = detected_tw

    detected_stay = _detect_stay_preference(text)
    has_explicit_stay_mention = contains_any_term(
        text,
        (
            "stay", "stays", "hotel", "hotels", "resort", "resorts", "hostel", "villa",
            "lodge", "room", "accommodation", "friend", "friends", "homestay",
        ),
    ) or _is_single_day_trip_phrase(text)
    if detected_stay is None and has_explicit_stay_mention and raw_extracted.get("needs_stay") is not None:
        detected_stay = bool(raw_extracted.get("needs_stay"))
    if detected_stay is not None:
        state["needs_stay"] = detected_stay

    detected_transport = _detect_transport_preference(text, pending_step=pending_step) if not is_likely_rag_question else None
    if detected_transport is None and not is_likely_rag_question and raw_extracted.get("transport_preference"):
        has_transport_mention = contains_any_term(
            text,
            ("flight", "fly", "airline", "train", "rail", "bus", "car", "bike", "motorcycle", "scooter", "cab", "taxi", "transit", "drive", "ride"),
        )
        if has_transport_mention:
            detected_transport = str(raw_extracted["transport_preference"]).strip()
    if detected_transport:
        state["transport_preference"] = detected_transport

    # Detect starting origin location (explicitly mentioned early OR answered during origin step)
    origin_sentinel = None
    detected_origin_name = None
    if not origin_just_confirmed and not is_likely_rag_question and not is_changing_dest:
        orig_raw = _detect_origin_location(text, pending_step=pending_step, home_location=eff_home_loc)
        if orig_raw == "__USE_HOME__" and eff_home_loc:
            state["origin_location"] = eff_home_loc
            state["origin_confirmed"] = True
            state.pop("transport_preference", None)
            origin_just_confirmed = True
        elif orig_raw in ("__MISSING__", "__ASK_DIFFERENT__"):
            origin_sentinel = orig_raw
        elif orig_raw:
            orig_resolved = resolve_destination(orig_raw)
            orig_coords = get_place_location(orig_resolved.get("canonical") or orig_raw)
            if not orig_coords:
                orig_coords = get_place_location(orig_raw)
            if orig_coords:
                detected_origin_name = orig_resolved.get("canonical") or orig_raw
                if state.get("origin_location") != detected_origin_name:
                    state.pop("transport_preference", None)
                state["origin_location"] = detected_origin_name
                state["origin_confirmed"] = True
                origin_just_confirmed = True
            elif pending_step == "origin":
                orig_sugs = list(dict.fromkeys(
                    ([orig_resolved.get("did_you_mean")] if orig_resolved.get("did_you_mean") else [])
                    + list(orig_resolved.get("suggestions") or [])
                ))[:5]
                if orig_sugs:
                    pill_opts = orig_sugs + ([f'Keep "{orig_raw}"'] if orig_raw.lower() not in [s.lower() for s in orig_sugs] else [])
                    return {
                        "status": "needs_confirmation",
                        "ready_to_plan": False,
                        "next_step": "origin",
                        "assistant_message": f'I found a few matches for **{orig_raw}** — please pick your starting city/town:',
                        "options": pill_opts,
                        "show_date_picker": False,
                        "show_origin_input": True,
                        "updated_state": state,
                        "validation_errors": [],
                    }
                origin_sentinel = "__INVALID__"

    if normalized.get("interests"):
        existing_int = list(state.get("interests") or [])
        for item in normalized["interests"]:
            if item not in existing_int:
                existing_int.append(item)
        state["interests"] = existing_int

    # 3f. Destination resolution & Top-5 Google Places disambiguation
    if not state.get("destination") or is_changing_dest:
        prev_destination = state.get("destination")
        words = text.split()
        looks_like_direct_place = (
            not prev_destination
            and not is_changing_dest
            and not dur_val and not grp_val and not bud_val and not chosen_date
            and not detected_style and not detected_tw and detected_stay is None and detected_transport is None
            and 1 <= len(words) <= 8 and len(text) > 2
            and not text.endswith("?")
        )
        raw_dest_phrase = None
        if is_changing_dest and switch_dest_target:
            raw_dest_phrase = switch_dest_target
        elif looks_like_direct_place:
            raw_dest_phrase = text.strip()
        elif raw_extracted.get("raw_destination"):
            cand_raw = str(raw_extracted["raw_destination"]).strip()
            if not is_changing_dest or cand_raw.lower() != (prev_destination or "").strip().lower():
                raw_dest_phrase = cand_raw
        else:
            m_dest = re.search(
                r"\b(?:trip\s+to|visit|to|in)\s+([A-Za-z][A-Za-z\s,.-]{1,120}?)(?=\s+(?:for|on|with|starting|from|budget|by|at|instead|\d)|[.,!?]|$)",
                text,
                re.IGNORECASE,
            )
            if m_dest:
                raw_dest_phrase = m_dest.group(1).strip(" ,.-")

        norm_dest = normalized.get("destination")
        if is_changing_dest and norm_dest and prev_destination and norm_dest.strip().lower() == prev_destination.strip().lower():
            norm_dest = None

        candidate_dest = raw_dest_phrase or norm_dest or state.pop("unconfirmed_destination", None)
        if is_changing_dest and not candidate_dest:
            # User explicitly asked to change destination without specifying the new one yet
            state.pop("destination", None)
            state.pop("unconfirmed_destination", None)
            state.pop("origin_travel_summary", None)
            state.pop("origin_distance_km", None)
        elif candidate_dest:
            if is_changing_dest:
                state.pop("destination", None)
                state.pop("unconfirmed_destination", None)
                state.pop("origin_travel_summary", None)
                state.pop("origin_distance_km", None)
            resolved = resolve_destination(candidate_dest)
            has_options_to_confirm = bool(
                raw_extracted.get("is_destination_typo")
                or raw_extracted.get("did_you_mean")
                or resolved.get("is_typo")
            )
            did_you_mean = (
                raw_extracted.get("did_you_mean")
                or resolved.get("did_you_mean")
                or resolved.get("canonical")
            )
            sugs = list(dict.fromkeys(
                ([did_you_mean] if did_you_mean else [])
                + list(resolved.get("suggestions") or [])
                + list(raw_extracted.get("destination_suggestions") or [])
            ))[:5]

            if deferred_date_error:
                # Preserve unconfirmed destination so Top-5 confirmation shows once date is valid
                if has_options_to_confirm and len(sugs) > 1:
                    state["unconfirmed_destination"] = candidate_dest
                else:
                    state["destination"] = resolved.get("canonical") or candidate_dest
            elif has_options_to_confirm and sugs:
                keep_label = candidate_dest
                pill_opts = sugs + ([f'Keep "{keep_label}"'] if keep_label.lower() not in [s.lower() for s in sugs] else [])
                return {
                    "status": "needs_confirmation",
                    "ready_to_plan": False,
                    "next_step": "destination",
                    "assistant_message": (
                        f'Did you mean **{sugs[0]}**? Choose one option below or keep "{keep_label}":'
                        if len(sugs) == 1
                        else f'I found top matches for **{keep_label}** on Google Places — please pick the exact destination (or keep what you typed):'
                    ),
                    "options": pill_opts,
                    "show_date_picker": False,
                    "updated_state": state,
                    "validation_errors": [],
                }
            else:
                state["destination"] = resolved.get("canonical") or candidate_dest

    # Halt cleanly if a date error occurred (after saving non-date fields like destination/days/group!)
    if deferred_date_error:
        return {
            "status": "validation_error",
            "ready_to_plan": False,
            "next_step": "date",
            "assistant_message": f"⚠️ {deferred_date_error}",
            "options": ["Tomorrow", "This Weekend", "Next Week"],
            "show_date_picker": True,
            "updated_state": state,
            "validation_errors": [deferred_date_error],
        }

    # Keep end_date & seasonal metadata in sync whenever start_date/destination exist
    if state.get("start_date") and state.get("duration_days"):
        try:
            sd = datetime.strptime(state["start_date"], "%Y-%m-%d").date()
            ed = sd + timedelta(days=max(0, int(state["duration_days"]) - 1))
            state["end_date"] = ed.isoformat()
        except Exception:
            pass

    seasonal_hint_note = ""
    if state.get("destination") and (state.get("start_date") or state.get("travel_month")):
        s_info = assess_destination_season(
            state["destination"],
            start_date=state.get("start_date"),
            travel_month=state.get("travel_month"),
        )
        state["travel_season"] = s_info["season_label"]
        state["seasonal_advisory"] = s_info["advisory"]
        if chosen_date:
            if s_info["suitability"] in ("caution", "off_season"):
                seasonal_hint_note = f" (Heads up: {s_info['month_name']} is {s_info['season_label']} there — we'll adjust the plan accordingly.) "
            elif s_info["suitability"] == "peak":
                seasonal_hint_note = f" ({s_info['season_label']} in {s_info['month_name']}!) "

    # 4. Handle mid-planning travel question via live RAG without losing schema state
    just_gave_input = any([
        chosen_date is not None,
        dur_val is not None,
        grp_val is not None,
        bud_val is not None,
        detected_style is not None,
        detected_tw is not None,
        detected_stay is not None,
        detected_transport is not None,
    ])
    is_question_intent = bool(raw_extracted.get("is_question")) or (
        text.endswith("?") and not just_gave_input
    ) or (
        contains_any_term(text, (
            "weather", "rain", "temperature", "pack", "packing", "hotels", "stays",
            "restaurants", "food", "places to visit", "things to do",
            "how to reach", "how far", "distance", "airport", "railway",
        ))
        and not just_gave_input
    )

    if is_question_intent and state.get("destination") and not just_gave_input:
        try:
            rag_answer = await _answer_question_with_rag(
                text,
                state["destination"],
                history,
                start_date=state.get("start_date"),
                home_location=state.get("origin_location") or eff_home_loc,
            )
        except Exception:
            rag_answer = f"I checked {state['destination']}, though I hit a temporary snag fetching full details right now."
        missing = _format_missing_summary(state)
        hint = (
            f"\n\nTo finish building your plan for **{state['destination']}**, I still need: {', '.join(missing)}."
            if missing
            else f"\n\nEverything is ready to build your plan for **{state['destination']}**!"
        )
        return {
            "status": "rag_answer",
            "ready_to_plan": False,
            "next_step": pending_step,
            "assistant_message": f"{rag_answer}{hint}",
            "options": [],
            "show_date_picker": False,
            "updated_state": state,
            "validation_errors": [],
        }

    # Acknowledge newly captured details clearly so the user knows they won't be re-asked
    noted_bits: List[str] = []
    if chosen_date:
        noted_bits.append(f"start date **{chosen_date}**")
    if dur_val:
        noted_bits.append(f"**{dur_val}-day** duration")
    if grp_val:
        noted_bits.append(f"**{grp_val} traveler{'s' if grp_val != 1 else ''}**")
    if bud_val:
        noted_bits.append(f"**{bud_val:,} {state.get('budget_currency', 'USD')}** budget")
    if detected_style:
        noted_bits.append(f"**{detected_style}** style")
    if origin_just_confirmed and state.get("origin_location"):
        noted_bits.append(f"starting from **{state['origin_location']}**")
    if detected_transport:
        noted_bits.append(f"**{detected_transport}** travel mode")
    noted_prefix = f"Noted {', '.join(noted_bits)}!{seasonal_hint_note or ' '}" if noted_bits else ""

    # 5. Schema Readiness Gate — check every required schema field step by step!
    dest = state.get("destination")
    if not dest:
        return {
            "status": "needs_input",
            "ready_to_plan": False,
            "next_step": "destination",
            "assistant_message": f"{noted_prefix}Where would you like to travel? Share a destination (city, hill station, or country).",
            "options": [],
            "show_date_picker": False,
            "updated_state": state,
            "validation_errors": [],
        }

    if not state.get("duration_days"):
        return {
            "status": "needs_input",
            "ready_to_plan": False,
            "next_step": "duration",
            "assistant_message": (
                f"{noted_prefix}How many days are you planning for **{dest}**?"
                if noted_prefix
                else f"Great choice — **{dest}**! How many days are you planning for this trip?"
            ),
            "options": ["Weekend (2 days)", "3 days", "5 days", "1 week"],
            "show_date_picker": False,
            "updated_state": state,
            "validation_errors": [],
        }

    if not state.get("start_date"):
        today_str = ref_today.isoformat()
        return {
            "status": "needs_input",
            "ready_to_plan": False,
            "next_step": "date",
            "assistant_message": f"{noted_prefix}When are you planning to start your {state['duration_days']}-day trip to **{dest}**? Pick a quick option, choose a date below, or type one (e.g., `{today_str}`):",
            "options": ["Tomorrow", "This Weekend", "Next Week"],
            "show_date_picker": True,
            "updated_state": state,
            "validation_errors": [],
        }

    if not state.get("group_size"):
        return {
            "status": "needs_input",
            "ready_to_plan": False,
            "next_step": "group_size",
            "assistant_message": f"{noted_prefix}Starting **{state['start_date']}** in **{dest}** — how many travelers are going?",
            "options": ["Solo (1 person)", "Couple (2 people)", "Small group (4 people)"],
            "show_date_picker": False,
            "updated_state": state,
            "validation_errors": [],
        }

    if not state.get("budget_amount"):
        curr_hint = (
            f"Enter your amount below (defaults to **{eff_home_curr}** from your home location {eff_home_loc}, or switch currency)."
            if eff_home_curr
            else "Enter your budget amount and pick your preferred currency below (e.g. `3000 INR` or `500 USD`)."
        )
        return {
            "status": "needs_input",
            "ready_to_plan": False,
            "next_step": "budget",
            "assistant_message": f"{noted_prefix}What is your target total budget for {state['group_size']} traveler{'s' if state['group_size'] != 1 else ''} in **{dest}**? {curr_hint}",
            "options": [],
            "show_date_picker": False,
            "show_budget_input": True,
            "updated_state": state,
            "validation_errors": [],
        }

    if not state.get("travel_style"):
        return {
            "status": "needs_input",
            "ready_to_plan": False,
            "next_step": "travel_style",
            "assistant_message": f"{noted_prefix}What kind of pace and vibe do you want for **{dest}**?",
            "options": ["Relaxed sightseeing", "Adventure & outdoors", "Food & local culture", "Balanced mix"],
            "show_date_picker": False,
            "updated_state": state,
            "validation_errors": [],
        }

    if not state.get("time_window"):
        return {
            "status": "needs_input",
            "ready_to_plan": False,
            "next_step": "time_window",
            "assistant_message": f"{noted_prefix}What daily sightseeing hours work best for your trip to **{dest}**?",
            "options": [
                "Morning to Evening (9 AM – 6 PM)",
                "Early Start to Afternoon (6 AM – 3 PM)",
                "Afternoon to Night (2 PM – 9 PM)",
                "Full Flexible Day (8 AM – 9 PM)",
            ],
            "show_date_picker": False,
            "updated_state": state,
            "validation_errors": [],
        }

    if state.get("needs_stay") is None:
        return {
            "status": "needs_input",
            "ready_to_plan": False,
            "next_step": "stay",
            "assistant_message": f"{noted_prefix}Should I include place-to-stay options in **{dest}**, or are you staying with friends / visiting just for the day?",
            "options": ["Show available stays (optional)", "Staying with friends (no stay)", "Day trip (no stay)"],
            "show_date_picker": False,
            "updated_state": state,
            "validation_errors": [],
        }

    # Confirm or collect starting location BEFORE asking how they want to travel,
    # so distance & routes drive the exact transport options shown.
    if not state.get("origin_confirmed"):
        if origin_sentinel == "__INVALID__":
            return {
                "status": "validation_error",
                "ready_to_plan": False,
                "next_step": "origin",
                "assistant_message": "I couldn't pinpoint that starting city/town on the map. Please enter a clear city or town (e.g., `Kochi`, `Bengaluru`, `Vadodara`) or add your **Home Location** in Profile.",
                "options": ([f"Use Home: {eff_home_loc}"] if eff_home_loc else []),
                "show_date_picker": False,
                "show_origin_input": True,
                "needs_home_location_cta": not bool(eff_home_loc),
                "updated_state": state,
                "validation_errors": ["Please specify a valid starting city or town."],
            }
        if origin_sentinel == "__MISSING__":
            err_msg = (
                f"To calculate distance, show the best routes on the map, and suggest the right transport options to **{dest}**, please confirm your saved Home Location (**{eff_home_loc}**) or type another starting city/town below."
                if eff_home_loc
                else f"To calculate distance, show the best routes on the map, and recommend the right transport options to **{dest}**, please add your **Home Location** in Profile or enter a specific starting city/town below (e.g., `Kochi`, `Bengaluru`)."
            )
            return {
                "status": "validation_error",
                "ready_to_plan": False,
                "next_step": "origin",
                "assistant_message": err_msg,
                "options": ([f"Use Home: {eff_home_loc}"] if eff_home_loc else []),
                "show_date_picker": False,
                "show_origin_input": True,
                "needs_home_location_cta": not bool(eff_home_loc),
                "updated_state": state,
                "validation_errors": ["Starting location or Home Location is needed to compute distance and routes."],
            }
        if origin_sentinel == "__ASK_DIFFERENT__":
            return {
                "status": "needs_input",
                "ready_to_plan": False,
                "next_step": "origin",
                "assistant_message": f"Sure — which city or town are you starting your trip to **{dest}** from?",
                "options": [],
                "show_date_picker": False,
                "show_origin_input": True,
                "needs_home_location_cta": False,
                "updated_state": state,
                "validation_errors": [],
            }
        if eff_home_loc:
            return {
                "status": "needs_input",
                "ready_to_plan": False,
                "next_step": "origin",
                "assistant_message": f"{noted_prefix}Are you traveling from your saved home location (**{eff_home_loc}**), or starting from another location?",
                "options": [f"Use Home: {eff_home_loc}"],
                "show_date_picker": False,
                "show_origin_input": True,
                "needs_home_location_cta": False,
                "updated_state": state,
                "validation_errors": [],
            }
        return {
            "status": "needs_input",
            "ready_to_plan": False,
            "next_step": "origin",
            "assistant_message": f"{noted_prefix}From where are you starting to travel to **{dest}**? Enter your starting city/town below — or add your **Home Location** in Profile so VoyageIQ uses it automatically.",
            "options": [],
            "show_date_picker": False,
            "show_origin_input": True,
            "needs_home_location_cta": True,
            "updated_state": state,
            "validation_errors": [],
        }

    active_origin = (state.get("origin_location") or eff_home_loc or "").strip() or None

    if not state.get("transport_preference"):
        origin_info = compute_origin_travel(active_origin, dest) if active_origin else None
        if origin_info:
            state["origin_travel_summary"] = origin_info["summary_line"]
            state["origin_distance_km"] = origin_info["distance_km"]
            transport_prompt = (
                f"{noted_prefix}{origin_info['summary_line']} "
                f"Here are the best routes below based on this distance — how are you planning to travel to **{dest}** and get around?"
            )
            transport_options = origin_info["recommended_modes"]
        elif active_origin:
            origin_city = active_origin.split(",")[0].strip() or active_origin
            transport_prompt = (
                f"{noted_prefix}Traveling from **{origin_city}** to **{dest}** — how are you planning to travel and get around?"
            )
            transport_options = [
                "Flight + Local Cab / Rental",
                "Train / Bus + Local Transit",
                "Own Car / Self-Drive",
                "Bike / Motorcycle",
                "Private Cab / Chauffeur",
            ]
        else:
            transport_prompt = f"{noted_prefix}How are you planning to travel to **{dest}** and get around during your trip?"
            transport_options = [
                "Flight + Local Cab / Rental",
                "Train / Bus + Local Transit",
                "Own Car / Self-Drive",
                "Bike / Motorcycle",
                "Private Cab / Chauffeur",
            ]
        return {
            "status": "needs_input",
            "ready_to_plan": False,
            "next_step": "transport",
            "assistant_message": transport_prompt,
            "options": transport_options,
            "show_date_picker": False,
            "origin_travel": origin_info,
            "updated_state": state,
            "validation_errors": [],
        }

    state.pop("unconfirmed_destination", None)

    # All required fields present & validated! Final defense check on date
    _, final_date_err = parse_and_validate_travel_date(state["start_date"], reference_today=ref_today)
    if final_date_err:
        state.pop("start_date", None)
        state.pop("end_date", None)
        return {
            "status": "validation_error",
            "ready_to_plan": False,
            "next_step": "date",
            "assistant_message": f"⚠️ {final_date_err}",
            "options": ["Tomorrow", "This Weekend", "Next Week"],
            "show_date_picker": True,
            "updated_state": state,
            "validation_errors": [final_date_err],
        }

    final_origin_info = (
        compute_origin_travel(
            active_origin,
            dest,
            travel_mode=_transport_mode_for_routes(state.get("transport_preference")),
        )
        if active_origin
        else None
    )

    return {
        "status": "ready",
        "ready_to_plan": True,
        "next_step": None,
        "assistant_message": (
            f"All set! Putting together your **{state['duration_days']}-day** trip to **{dest}** "
            f"starting **{state['start_date']}** for **{state['group_size']}** traveler"
            f"{'s' if state['group_size'] != 1 else ''} ({state['budget_amount']} {state.get('budget_currency', 'USD')} budget, "
            f"{state['travel_style']}, {state['transport_preference']})..."
        ),
        "options": [],
        "show_date_picker": False,
        "origin_travel": final_origin_info,
        "updated_state": state,
        "validation_errors": [],
    }
