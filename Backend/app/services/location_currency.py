"""
location_currency.py — Maps a user's optional home location to canonical location,
country, local currency, and realistic currency-tailored budget presets.
"""

import re
from typing import List, Optional, Tuple


_COUNTRY_OR_CITY_TO_CURRENCY = [
    # India
    (("india", "kerala", "keralam", "kochi", "cochin", "munnar", "wayanad", "kozhikode", "calicut",
      "trivandrum", "thiruvananthapuram", "bangalore", "bengaluru", "mumbai", "delhi", "new delhi",
      "chennai", "hyderabad", "pune", "kolkata", "goa", "jaipur", "ahmedabad", "kondotty", "malappuram",
      "alappuzha", "alleppey", "thrissur", "kannur", "kollam", "palakkad", "ernakulam", "kottayam",
      "idukki", "kasaragod", "pathanamthitta", "varkala", "kovalam", "kumarakom", "thekkady",
      "tamil nadu", "karnataka", "maharashtra", "rajasthan", "gujarat", "punjab", "himachal",
      "uttarakhand", "ladakh", "kashmir", "puducherry", "pondicherry", "varanasi", "udaipur",
      "jodhpur", "mysore", "mysuru", "mangalore", "coorg", "ooty", "manali", "shimla",
      "rishikesh", "haridwar", "darjeeling", "gangtok", "shillong", "surat", "nagpur",
      "indore", "bhopal", "patna", "lucknow", "chandigarh", "amritsar", "guwahati",
      "bhubaneswar", "visakhapatnam", "vizag", "madurai", "coimbatore", "tiruchirappalli"), "INR"),
    # United Kingdom
    (("united kingdom", "uk", "england", "scotland", "wales", "northern ireland", "london",
      "manchester", "edinburgh", "birmingham", "liverpool", "bristol", "glasgow", "belfast",
      "oxford", "cambridge", "isle of skye"), "GBP"),
    # Eurozone
    (("france", "paris", "lyon", "nice", "marseille", "germany", "berlin", "munich", "frankfurt",
      "hamburg", "cologne", "italy", "rome", "milan", "venice", "florence", "naples", "amalfi",
      "spain", "madrid", "barcelona", "seville", "valencia", "malaga", "portugal", "lisbon",
      "porto", "algarve", "netherlands", "amsterdam", "rotterdam", "greece", "athens", "santorini",
      "mykonos", "crete", "austria", "vienna", "salzburg", "belgium", "brussels", "bruges",
      "ireland", "dublin", "galway", "finland", "helsinki", "croatia", "dubrovnik", "split",
      "malta", "cyprus", "estonia", "latvia", "lithuania", "luxembourg", "slovakia", "slovenia"), "EUR"),
    # Switzerland
    (("switzerland", "zurich", "geneva", "zermatt", "interlaken", "bern", "lucerne", "basel"), "CHF"),
    # UAE & Gulf
    (("united arab emirates", "uae", "dubai", "abu dhabi", "sharjah", "ajman", "ras al khaimah"), "AED"),
    (("saudi arabia", "riyadh", "jeddah", "dammam", "mecca", "medina"), "SAR"),
    (("qatar", "doha"), "QAR"),
    (("oman", "muscat", "salalah"), "OMR"),
    # Asia Pacific
    (("japan", "tokyo", "kyoto", "osaka", "hokkaido", "sapporo", "fukuoka", "hiroshima", "nara"), "JPY"),
    (("singapore",), "SGD"),
    (("australia", "sydney", "melbourne", "brisbane", "perth", "adelaide", "gold coast"), "AUD"),
    (("new zealand", "auckland", "queenstown", "wellington", "christchurch"), "NZD"),
    (("thailand", "bangkok", "phuket", "chiang mai", "chiang rai", "krabi", "koh samui", "pattaya"), "THB"),
    (("malaysia", "kuala lumpur", "penang", "langkawi", "kota kinabalu"), "MYR"),
    (("indonesia", "bali", "jakarta", "ubud", "yogyakarta", "lombok"), "IDR"),
    (("south korea", "seoul", "busan", "jeju"), "KRW"),
    (("sri lanka", "colombo", "kandy", "galle", "ella", "nuwara eliya"), "LKR"),
    (("vietnam", "hanoi", "ho chi minh", "da nang", "hoi an", "phu quoc"), "VND"),
    (("maldives", "male"), "MVR"),
    # Americas
    (("canada", "toronto", "vancouver", "montreal", "banff", "calgary", "ottawa"), "CAD"),
    (("united states", "usa", "u.s.a", "new york", "los angeles", "san francisco", "chicago",
      "seattle", "miami", "boston", "austin", "denver", "las vegas", "honolulu",
      "california", "texas", "florida"), "USD"),
    # Nordics
    (("norway", "oslo", "tromso", "lofoten", "bergen"), "NOK"),
    (("sweden", "stockholm", "gothenburg"), "SEK"),
    (("denmark", "copenhagen", "aarhus"), "DKK"),
]

_CURRENCY_META = {
    "INR": {"symbol": "₹", "label": "Indian Rupee", "presets": ["₹15,000 INR", "₹35,000 INR", "₹75,000 INR", "₹1,50,000 INR"]},
    "USD": {"symbol": "$", "label": "US Dollar", "presets": ["$500 USD", "$1,000 USD", "$2,500 USD", "$5,000 USD"]},
    "EUR": {"symbol": "€", "label": "Euro", "presets": ["€600 EUR", "€1,500 EUR", "€3,000 EUR", "€6,000 EUR"]},
    "GBP": {"symbol": "£", "label": "British Pound", "presets": ["£500 GBP", "£1,200 GBP", "£2,500 GBP", "£5,000 GBP"]},
    "AED": {"symbol": "AED ", "label": "UAE Dirham", "presets": ["AED 2,000", "AED 5,000", "AED 12,000", "AED 25,000"]},
    "JPY": {"symbol": "¥", "label": "Japanese Yen", "presets": ["¥50,000 JPY", "¥120,000 JPY", "¥250,000 JPY", "¥500,000 JPY"]},
    "SGD": {"symbol": "S$", "label": "Singapore Dollar", "presets": ["S$600 SGD", "S$1,500 SGD", "S$3,500 SGD", "S$7,000 SGD"]},
    "AUD": {"symbol": "A$", "label": "Australian Dollar", "presets": ["A$700 AUD", "A$1,800 AUD", "A$4,000 AUD", "A$8,000 AUD"]},
    "CAD": {"symbol": "C$", "label": "Canadian Dollar", "presets": ["C$700 CAD", "C$1,500 CAD", "C$3,500 CAD", "C$7,000 CAD"]},
    "CHF": {"symbol": "CHF ", "label": "Swiss Franc", "presets": ["CHF 600", "CHF 1,500", "CHF 3,500", "CHF 7,000"]},
}

DEFAULT_MULTI_CURRENCY_PRESETS = ["₹15,000 INR", "₹35,000 INR", "$1,000 USD", "$2,500 USD"]


def _match_currency_keywords(text: str) -> Optional[str]:
    low = (text or "").strip().lower()
    if not low:
        return None
    for terms, code in _COUNTRY_OR_CITY_TO_CURRENCY:
        for term in terms:
            if re.search(rf"(?<!\w){re.escape(term)}(?!\w)", low):
                return code
    return None


def infer_currency_from_location(
    location_text: Optional[str],
    resolve_with_places: bool = False,
) -> Tuple[Optional[str], Optional[str]]:
    """
    Resolve an optional home location string into ``(canonical_location, currency_code)``.

    Returns ``(None, None)`` when no home location is supplied.
    Defaults to ``USD`` only if a real non-empty location is supplied whose
    local country could not be mapped cleanly to a specific currency.
    """
    raw = (location_text or "").strip()
    if not raw:
        return None, None

    currency = _match_currency_keywords(raw)
    canonical = raw

    if (currency is None or "," not in raw) and resolve_with_places:
        try:
            from services.destination_resolver import resolve_destination
            res = resolve_destination(raw)
            resolved_name = (res.get("canonical") or "").strip()
            if resolved_name:
                canonical = resolved_name
                if currency is None:
                    currency = _match_currency_keywords(resolved_name)
        except Exception:
            pass

    if not currency:
        currency = "USD"
    return canonical, currency


def extract_country_from_location(location_text: Optional[str]) -> Optional[str]:
    """Return the trailing country token from a canonical comma-separated place if present."""
    if not location_text or not location_text.strip():
        return None
    parts = [p.strip() for p in location_text.split(",") if p.strip()]
    if len(parts) >= 2:
        return parts[-1]
    return parts[0] if parts else None


def get_budget_quick_options(currency_code: Optional[str]) -> List[str]:
    """
    Return quick-reply budget options for the planner chat.

    Only tailors options to a single currency when ``currency_code`` is known
    from the user's home location; otherwise shows multi-currency options.
    """
    if not currency_code:
        return list(DEFAULT_MULTI_CURRENCY_PRESETS)

    code = currency_code.strip().upper()
    meta = _CURRENCY_META.get(code)
    if meta:
        return list(meta["presets"])
    return [f"500 {code}", f"1,500 {code}", f"3,500 {code}", f"7,500 {code}"]
