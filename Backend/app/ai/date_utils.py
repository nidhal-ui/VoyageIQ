"""
date_utils.py — Strict travel date parsing and validation utilities.

Ensures all travel dates across requirement extraction, RAG trip planning,
and Trip CRUD endpoints are valid calendar dates, non-past (for new plans),
and logically ordered (end_date >= start_date).
"""

import re
from datetime import date, datetime, timedelta, timezone
from typing import Optional, Tuple, Union

_MONTH_MAP = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}


def resolve_reference_today(client_today: Optional[Union[date, str]] = None) -> date:
    """
    Resolve "today" safely across server UTC vs client local timezones.

    Accepts a client-supplied calendar date only if it is within +/- 1 day of
    server UTC date (accounting for UTC-12 .. UTC+14 without allowing backdating).
    """
    server_today = date.today()
    if not client_today:
        return server_today

    parsed: Optional[date] = None
    if isinstance(client_today, date) and not isinstance(client_today, datetime):
        parsed = client_today
    elif isinstance(client_today, str):
        try:
            parsed = date.fromisoformat(client_today.strip()[:10])
        except ValueError:
            parsed = None

    if parsed is None:
        return server_today

    utc_today = datetime.now(timezone.utc).date()
    if abs((parsed - utc_today).days) <= 1:
        return parsed
    return server_today


def validate_date_obj(
    d: date,
    allow_past: bool = False,
    reference_today: Optional[date] = None,
) -> Optional[str]:
    """Validate a parsed ``date`` object. Returns an error string or ``None``."""
    today = reference_today or date.today()
    if not allow_past and d < today:
        return f"Travel date ({d.isoformat()}) cannot be in the past. Please pick today or a future date."
    if d > today + timedelta(days=730):
        return f"Travel date ({d.isoformat()}) is too far in the future. Please choose a date within the next 2 years."
    return None


def parse_and_validate_travel_date(
    raw: Optional[str],
    allow_past: bool = False,
    reference_today: Optional[date] = None,
) -> Tuple[Optional[str], Optional[str]]:
    """
    Parse and validate a date string.

    Returns ``(iso_date, error_message)``.
    If ``raw`` is empty/None, returns ``(None, None)``.
    """
    if not raw or not str(raw).strip():
        return None, None

    text = str(raw).strip()
    lower = text.lower()
    today = reference_today or date.today()

    # Relative keywords (including explicit past keywords so error is specific)
    if re.fullmatch(r"today", lower):
        err = validate_date_obj(today, allow_past=allow_past, reference_today=today)
        return (None, err) if err else (today.isoformat(), None)

    if re.fullmatch(r"yesterday", lower):
        d = today - timedelta(days=1)
        err = validate_date_obj(d, allow_past=allow_past, reference_today=today)
        return (None, err) if err else (d.isoformat(), None)

    if re.fullmatch(r"last\s+week", lower):
        d = today - timedelta(days=7)
        err = validate_date_obj(d, allow_past=allow_past, reference_today=today)
        return (None, err) if err else (d.isoformat(), None)

    if re.fullmatch(r"last\s+month", lower):
        d = today - timedelta(days=30)
        err = validate_date_obj(d, allow_past=allow_past, reference_today=today)
        return (None, err) if err else (d.isoformat(), None)

    if re.fullmatch(r"last\s+year", lower):
        d = today - timedelta(days=365)
        err = validate_date_obj(d, allow_past=allow_past, reference_today=today)
        return (None, err) if err else (d.isoformat(), None)

    if re.fullmatch(r"tomorrow|tmrw", lower):
        d = today + timedelta(days=1)
        return d.isoformat(), None

    if re.fullmatch(r"(?:this\s+)?weekend", lower):
        # Upcoming Saturday (or next Saturday if today is Saturday)
        days_until_sat = (5 - today.weekday()) % 7
        d = today + timedelta(days=days_until_sat or 7)
        return d.isoformat(), None

    if re.fullmatch(r"next\s+week", lower):
        d = today + timedelta(days=7)
        return d.isoformat(), None

    if re.fullmatch(r"next\s+month", lower):
        d = today + timedelta(days=30)
        return d.isoformat(), None

    parsed: Optional[date] = None

    # 1. ISO YYYY-MM-DD (or YYYY/MM/DD)
    iso_m = re.fullmatch(r"(\d{4})[-/](\d{1,2})[-/](\d{1,2})", text)
    if iso_m:
        y, m, day = int(iso_m.group(1)), int(iso_m.group(2)), int(iso_m.group(3))
        try:
            parsed = date(y, m, day)
        except ValueError:
            return None, f"'{text}' is not a valid calendar date. Please enter a real date (e.g., {today.isoformat()})."

    # 2. DD/MM/YYYY or DD-MM-YYYY (with unambiguous MM/DD/YYYY fallback when second field > 12)
    if parsed is None:
        dmy_m = re.fullmatch(r"(\d{1,2})[-/](\d{1,2})[-/](\d{4})", text)
        if dmy_m:
            first, second, y = int(dmy_m.group(1)), int(dmy_m.group(2)), int(dmy_m.group(3))
            try:
                if 1 <= first <= 12 and 13 <= second <= 31:
                    parsed = date(y, first, second)
                else:
                    parsed = date(y, second, first)
            except ValueError:
                return None, f"'{text}' is not a valid calendar date. Please use YYYY-MM-DD or DD/MM/YYYY with a real date."

    # 3. "Month DD, YYYY" or "Month DD"
    if parsed is None:
        mdy_m = re.fullmatch(r"([a-zA-Z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(\d{4}))?", text)
        if mdy_m and mdy_m.group(1).lower() in _MONTH_MAP:
            m = _MONTH_MAP[mdy_m.group(1).lower()]
            day = int(mdy_m.group(2))
            y = int(mdy_m.group(3)) if mdy_m.group(3) else today.year
            try:
                parsed = date(y, m, day)
                if not mdy_m.group(3) and parsed < today and not allow_past:
                    parsed = date(y + 1, m, day)
            except ValueError:
                return None, f"'{text}' is not a valid calendar date."

    # 4. "DD Month YYYY" or "DD Month"
    if parsed is None:
        dmy_txt = re.fullmatch(r"(\d{1,2})(?:st|nd|rd|th)?\s+([a-zA-Z]+)(?:,?\s*(\d{4}))?", text)
        if dmy_txt and dmy_txt.group(2).lower() in _MONTH_MAP:
            day = int(dmy_txt.group(1))
            m = _MONTH_MAP[dmy_txt.group(2).lower()]
            y = int(dmy_txt.group(3)) if dmy_txt.group(3) else today.year
            try:
                parsed = date(y, m, day)
                if not dmy_txt.group(3) and parsed < today and not allow_past:
                    parsed = date(y + 1, m, day)
            except ValueError:
                return None, f"'{text}' is not a valid calendar date."

    if parsed is None:
        return None, f"Could not understand date '{text}'. Please enter a valid date like {today.isoformat()} or DD/MM/YYYY."

    err = validate_date_obj(parsed, allow_past=allow_past, reference_today=today)
    if err:
        return None, err
    return parsed.isoformat(), None


def extract_date_from_text(
    prompt: str,
    allow_past: bool = False,
    reference_today: Optional[date] = None,
) -> Tuple[Optional[str], Optional[str]]:
    """
    Scan a free-text prompt for an explicit date expression and validate it.

    Returns ``(iso_date, error_message)``.
    Returns ``(None, None)`` if no date-like token is present in the prompt.
    """
    if not prompt:
        return None, None

    patterns = [
        r"\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b",
        r"\b\d{1,2}[-/]\d{1,2}[-/]\d{4}\b",
        r"\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{4})?\b",
        r"\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:,?\s*\d{4})?\b",
        r"\b(?:today|yesterday|tomorrow|tmrw|this\s+weekend|next\s+week|next\s+month|last\s+week|last\s+month|last\s+year)\b",
    ]
    for pat in patterns:
        m = re.search(pat, prompt, re.IGNORECASE)
        if m:
            return parse_and_validate_travel_date(
                m.group(0),
                allow_past=allow_past,
                reference_today=reference_today,
            )
    return None, None
