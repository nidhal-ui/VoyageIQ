"""
services/places.py — Google Places API (New) client for the VoyageIQ backend.

Responsibilities
----------------
- Read the ``GOOGLE_PLACES_API_KEY`` from the environment.
- Build and send Text Search requests to the Google Places API (New).
- Validate and normalise the API response into ``CandidatePlace`` objects.
- Raise typed exceptions that the router translates into HTTP status codes.

Architecture
------------
FastAPI Router → PlacesService → Google Places API (New)

All external HTTP communication is isolated in this module so that routers
stay clean and the service can be independently tested or swapped out.

References
----------
- Text Search (New): https://developers.google.com/maps/documentation/places/web-service/text-search
- Nearby Search (New): https://developers.google.com/maps/documentation/places/web-service/nearby-search
- Field masks: https://developers.google.com/maps/documentation/places/web-service/choose-fields
"""

import logging
import os
from typing import Optional

import httpx
import math

from schemas import CandidatePlace

# ---------------------------------------------------------------------------
# Module logger — never log the API key itself.
# ---------------------------------------------------------------------------
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Google Places API (New) constants
# ---------------------------------------------------------------------------
_PLACES_TEXT_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"

# Field mask controls which fields Google returns.  We request only the
# fields that map to CandidatePlace so we are not billed for unused data.
_FIELD_MASK = (
    "places.id,"
    "places.displayName,"
    "places.formattedAddress,"
    "places.location,"
    "places.rating,"
    "places.primaryType,"
    "places.addressComponents,"
    "places.timeZone,"
    "places.priceLevel,"
    "places.userRatingCount,"
    "places.editorialSummary,"
    "places.reviews"
)

# Hard timeout for outbound requests to avoid hanging indefinitely.
_REQUEST_TIMEOUT_SECONDS = 10.0

# Maximum number of results the Google Places API (New) allows per request.
_MAX_RESULT_COUNT_LIMIT = 20


# ===========================================================================
# Custom exception hierarchy
# ===========================================================================

class PlacesServiceError(Exception):
    """
    Base exception for all errors raised by :class:`PlacesService`.

    Sub-classes allow the router to map each failure mode to the correct
    HTTP status code without inspecting raw exception messages.
    """


class PlacesConfigurationError(PlacesServiceError):
    """
    Raised when the service cannot be used due to a missing or invalid
    API key configuration.

    The router should translate this to HTTP 503 (Service Unavailable) so
    the client knows the problem is on the server side, not in their request.
    """


class PlacesAPIError(PlacesServiceError):
    """
    Raised when the upstream Google Places API returns an error response
    (4xx/5xx) or is unreachable.

    The router translates this to HTTP 502 (Bad Gateway) or 503
    (Service Unavailable) depending on the underlying cause.

    Attributes
    ----------
    status_code : int | None
        The HTTP status code returned by the upstream API, or ``None`` if
        the request could not be completed (e.g. timeout, connection error).
    """

    def __init__(self, message: str, status_code: Optional[int] = None) -> None:
        """
        Initialise the exception.

        Parameters
        ----------
        message : str
            Human-readable description of the failure.
        status_code : int | None
            Upstream HTTP status code, if available.
        """
        super().__init__(message)
        self.status_code = status_code


class PlacesRequestError(PlacesServiceError):
    """
    Raised when the caller supplies invalid search parameters.

    The router translates this to HTTP 400 (Bad Request).
    """


# ===========================================================================
# PlacesService
# ===========================================================================

class PlacesService:
    """
    Client for the Google Places API (New).

    Usage
    -----
    Instantiate once (e.g. at module level or as a FastAPI dependency) and
    call :meth:`search_text` to retrieve candidate places.

    The API key is read from the ``GOOGLE_PLACES_API_KEY`` environment
    variable at construction time.  A :class:`PlacesConfigurationError` is
    raised immediately if the variable is unset or empty so that
    misconfiguration is detected early rather than on the first request.

    Parameters
    ----------
    api_key : str | None
        Optional override for the API key (useful in tests).  If ``None``
        the key is read from the ``GOOGLE_PLACES_API_KEY`` environment
        variable.

    Raises
    ------
    PlacesConfigurationError
        If the API key is not available.
    """

    def __init__(self, api_key: Optional[str] = None) -> None:
        """
        Initialise the service and validate that an API key is available.

        Parameters
        ----------
        api_key : str | None
            Explicit API key override.  When ``None`` the key is sourced
            from the ``GOOGLE_PLACES_API_KEY`` environment variable.

        Raises
        ------
        PlacesConfigurationError
            If neither *api_key* nor the environment variable provides a
            non-empty key string.
        """
        resolved_key = api_key or os.getenv("GOOGLE_PLACES_API_KEY", "")
        if not resolved_key:
            logger.error(
                "GOOGLE_PLACES_API_KEY is not configured; "
                "place searches will not be available."
            )
            raise PlacesConfigurationError(
                "Google Places API key is not configured. "
                "Set the GOOGLE_PLACES_API_KEY environment variable."
            )
        # Store as a private attribute — never log or expose it.
        self._api_key: str = resolved_key
        logger.debug("PlacesService initialised successfully.")

    # -----------------------------------------------------------------------
    # Public interface
    # -----------------------------------------------------------------------

    async def search_text(
        self,
        query: str,
        max_results: int = 10,
        language_code: str = "en",
        included_type: Optional[str] = None,
        location_restriction: Optional[dict] = None,
    ) -> list[CandidatePlace]:
        """
        Perform a Text Search against the Google Places API (New).

        Sends ``POST https://places.googleapis.com/v1/places:searchText``
        and normalises the response into a list of :class:`~schemas.CandidatePlace`
        objects.

        Parameters
        ----------
        query : str
            Free-text search query, e.g. ``"restaurants in Paris"``.
            Must be non-empty.
        max_results : int
            Maximum number of candidate places to return.  Must be between
            1 and 20 inclusive.  Defaults to 10.
        language_code : str
            BCP-47 language code for localised place names and addresses,
            e.g. ``"en"``, ``"fr"``.  Defaults to ``"en"``.
        included_type : str | None
            Optional Google Place type to filter results (e.g. ``"restaurant"``,
            ``"museum"``).  When ``None`` no type filter is applied.

        Returns
        -------
        list[CandidatePlace]
            Normalised list of candidate places.  May be empty if the API
            returns no results for the given query.

        Raises
        ------
        PlacesRequestError
            If *query* is empty or *max_results* is outside [1, 20].
        PlacesAPIError
            If the upstream API returns an error response, is unreachable,
            or times out.
        """
        # --- Parameter validation -------------------------------------------
        query = query.strip()
        if not query:
            raise PlacesRequestError("Search query must not be empty.")
        if not (1 <= max_results <= _MAX_RESULT_COUNT_LIMIT):
            raise PlacesRequestError(
                f"max_results must be between 1 and {_MAX_RESULT_COUNT_LIMIT}; "
                f"received {max_results}."
            )

        logger.info(
            "Place search requested: query=%r max_results=%d language=%s included_type=%s",
            query,
            max_results,
            language_code,
            included_type or "none",
        )

        # --- Build request body ---------------------------------------------
        request_body: dict = {
            "textQuery": query,
            "maxResultCount": max_results,
            "languageCode": language_code,
        }
        if included_type:
            request_body["includedType"] = included_type

        if location_restriction:
            lat = location_restriction["lat"]
            lng = location_restriction["lng"]
            radius_km = location_restriction.get("radius", 50000.0) / 1000.0

            # Approximate a bounding box for the radius
            # 1 degree of latitude is ~111 km
            lat_offset = radius_km / 111.0
            # 1 degree of longitude is ~111 km * cos(lat)
            lng_offset = radius_km / (111.0 * math.cos(math.radians(lat)))

            request_body["locationRestriction"] = {
                "rectangle": {
                    "low": {
                        "latitude": lat - lat_offset,
                        "longitude": lng - lng_offset
                    },
                    "high": {
                        "latitude": lat + lat_offset,
                        "longitude": lng + lng_offset
                    }
                }
            }

        # --- Send request ---------------------------------------------------
        raw_places = await self._call_text_search(request_body)

        # --- Normalise results ----------------------------------------------
        candidates = [self._normalise_place(p) for p in raw_places]

        if candidates:
            logger.info(
                "Candidate places retrieved: count=%d query=%r",
                len(candidates),
                query,
            )
        else:
            logger.info("No candidate places found for query=%r", query)

        return candidates

    # -----------------------------------------------------------------------
    # Private helpers
    # -----------------------------------------------------------------------

    async def _call_text_search(self, request_body: dict) -> list[dict]:
        """
        Send the Text Search POST request to the Google Places API (New).

        Parameters
        ----------
        request_body : dict
            JSON body for the ``/places:searchText`` endpoint.

        Returns
        -------
        list[dict]
            Raw list of place dictionaries from the ``places`` key of the
            API response, or an empty list if no results were returned.

        Raises
        ------
        PlacesAPIError
            On network errors, timeouts, upstream 4xx/5xx responses, or
            unexpected response shapes.
        """
        headers = {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": self._api_key,
            "X-Goog-FieldMask": _FIELD_MASK,
        }

        logger.info(
            "External Google Places API request started: url=%s",
            _PLACES_TEXT_SEARCH_URL,
        )

        try:
            async with httpx.AsyncClient(timeout=_REQUEST_TIMEOUT_SECONDS) as client:
                response = await client.post(
                    _PLACES_TEXT_SEARCH_URL,
                    json=request_body,
                    headers=headers,
                )
        except httpx.TimeoutException:
            logger.error(
                "External Places API request timed out after %.1f seconds.",
                _REQUEST_TIMEOUT_SECONDS,
            )
            raise PlacesAPIError(
                "The Google Places API did not respond in time. "
                "Please try again later.",
                status_code=None,
            )
        except httpx.RequestError as exc:
            logger.error(
                "External Places API request failed (network error): %s",
                type(exc).__name__,
            )
            raise PlacesAPIError(
                "Could not reach the Google Places API. "
                "Please check your network connection.",
                status_code=None,
            )

        # --- Handle upstream HTTP errors ------------------------------------
        if response.status_code == 400:
            logger.warning(
                "Google Places API returned 400 Bad Request. "
                "Check search parameters."
            )
            raise PlacesRequestError(
                "The search request was rejected by the Google Places API. "
                "Check your search parameters."
            )

        if response.status_code == 403:
            # 403 almost always means an invalid or missing API key.
            logger.error(
                "Google Places API returned 403 Forbidden. "
                "The API key may be invalid or the Places API (New) may not be "
                "enabled on the Google Cloud project."
            )
            raise PlacesConfigurationError(
                "Google Places API authentication failed. "
                "Verify that GOOGLE_PLACES_API_KEY is valid and that the "
                "Places API (New) is enabled."
            )

        if response.status_code == 429:
            logger.warning(
                "Google Places API returned 429 Too Many Requests (rate limit)."
            )
            raise PlacesAPIError(
                "The Google Places API rate limit has been exceeded. "
                "Please try again later.",
                status_code=429,
            )

        if response.status_code >= 500:
            logger.error(
                "Google Places API returned server error: status=%d",
                response.status_code,
            )
            raise PlacesAPIError(
                "The Google Places API is currently unavailable. "
                "Please try again later.",
                status_code=response.status_code,
            )

        if response.status_code != 200:
            logger.error(
                "Unexpected response from Google Places API: status=%d",
                response.status_code,
            )
            raise PlacesAPIError(
                f"Unexpected response from the Google Places API "
                f"(status {response.status_code}).",
                status_code=response.status_code,
            )

        # --- Parse response body -------------------------------------------
        try:
            data = response.json()
        except Exception:
            logger.error(
                "Google Places API returned a non-JSON response."
            )
            raise PlacesAPIError(
                "Received an unexpected response format from the Google Places API."
            )

        if not isinstance(data, dict):
            logger.error(
                "Google Places API response was not a JSON object."
            )
            raise PlacesAPIError(
                "Received an unexpected response format from the Google Places API."
            )

        # The API returns an empty object ``{}`` when there are no results.
        return data.get("places", [])

    @staticmethod
    def _normalise_place(raw: dict) -> CandidatePlace:
        """
        Normalise a single raw Google Places API place dict into a
        :class:`~schemas.CandidatePlace`.

        Only fields declared in ``_FIELD_MASK`` will be present in *raw*.
        Missing optional fields default to ``None``.

        Parameters
        ----------
        raw : dict
            A single element from the ``places`` list in the API response.

        Returns
        -------
        CandidatePlace
            Normalised, application-friendly place representation.
        """
        location = raw.get("location", {})
        display_name = raw.get("displayName", {})

        components = raw.get("addressComponents", [])
        country = None
        state = None
        city = None

        for comp in components:
            types = comp.get("types", [])
            if "country" in types:
                country = comp.get("longText")
            elif "administrative_area_level_1" in types:
                state = comp.get("longText")
            elif "locality" in types:
                city = comp.get("longText")
            elif not city and "administrative_area_level_2" in types:
                city = comp.get("longText")

        timezone_data = raw.get("timeZone", {})
        timezone = timezone_data.get("id") if isinstance(timezone_data, dict) else None

        editorial = raw.get("editorialSummary", {})
        editorial_summary = editorial.get("text") if isinstance(editorial, dict) else None

        raw_reviews = raw.get("reviews", [])
        reviews_sample = []
        if isinstance(raw_reviews, list):
            for r in raw_reviews[:3]:
                if not isinstance(r, dict):
                    continue
                author = r.get("authorAttribution", {}).get("displayName") or "Google Verified Reviewer"
                text_dict = r.get("text")
                text_val = text_dict.get("text") if isinstance(text_dict, dict) else (text_dict or "")
                if text_val:
                    reviews_sample.append({
                        "author": author,
                        "rating": r.get("rating", 5),
                        "text": text_val[:220] + ("…" if len(text_val) > 220 else ""),
                        "time": r.get("relativePublishTimeDescription", "Recent")
                    })

        return CandidatePlace(
            id=raw.get("id", ""),
            name=display_name.get("text", "") if isinstance(display_name, dict) else "",
            address=raw.get("formattedAddress"),
            latitude=location.get("latitude") if isinstance(location, dict) else None,
            longitude=location.get("longitude") if isinstance(location, dict) else None,
            rating=raw.get("rating"),
            primary_type=raw.get("primaryType"),
            country=country,
            state=state,
            city=city,
            timezone=timezone,
            price_level=raw.get("priceLevel"),
            user_rating_count=raw.get("userRatingCount"),
            editorial_summary=editorial_summary,
            reviews_sample=reviews_sample if reviews_sample else None,
        )


# Global in-memory cache for place photos so repeat lookups are instant
_PHOTO_CACHE: dict[str, str] = {}


async def fetch_google_place_photo(query: str, max_width: int = 1200) -> Optional[str]:
    """
    Fetch a real high-resolution photo URL for a destination/place using
    Google Places API (New) Text Search + Photo Media endpoint.
    """
    if not query or not query.strip():
        return None
    cache_key = query.strip().lower()
    if cache_key in _PHOTO_CACHE:
        return _PHOTO_CACHE[cache_key]

    api_key = os.getenv("GOOGLE_PLACES_API_KEY", "").strip()
    if not api_key:
        return None

    headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": api_key,
        "X-Goog-FieldMask": "places.displayName,places.photos",
    }

    # Try exact query first, then broader region/city if comma-separated
    queries_to_try = [query.strip()]
    if "," in query:
        parts = [p.strip() for p in query.split(",") if p.strip()]
        if len(parts) >= 2:
            queries_to_try.append(", ".join(parts[1:]))
        if len(parts) >= 1:
            queries_to_try.append(parts[-1])

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            for q in queries_to_try:
                resp = await client.post(
                    _PLACES_TEXT_SEARCH_URL,
                    headers=headers,
                    json={"textQuery": q, "maxResultCount": 3, "languageCode": "en"},
                )
                if resp.status_code != 200:
                    continue
                places = resp.json().get("places") or []
                for p in places:
                    photos = p.get("photos") or []
                    if photos:
                        photo_name = photos[0].get("name")
                        if not photo_name:
                            continue
                        media_res = await client.get(
                            f"https://places.googleapis.com/v1/{photo_name}/media",
                            params={"maxWidthPx": max_width, "key": api_key, "skipHttpRedirect": "true"},
                        )
                        if media_res.status_code == 200:
                            uri = media_res.json().get("photoUri")
                            if uri:
                                _PHOTO_CACHE[cache_key] = uri
                                return uri
    except Exception as exc:
        logger.warning("Failed to fetch Google Places photo for %r: %s", query, exc)

    return None


def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate the great-circle distance between two points on the Earth surface in kilometers."""
    R = 6371.0 # km
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2)**2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2)**2
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return R * c

# ===========================================================================
# RAG Document Builder Wrapper
# ===========================================================================

async def extract_search_intent(query: str, destination: str) -> dict:
    if not query:
        return {"category": "general", "optimized_query": destination}

    from ai.provider import ai_provider
    import json

    system_prompt = """
    You are a travel intent extraction engine.
    Extract the core search intent from the user's query and destination.
    Format the response strictly as JSON with keys:
    - optimized_query: a short optimized string to search Google Places (e.g. "budget hotels in Rome", "family friendly attractions in Tokyo")
    - category: string ("hotel", "restaurant", "attraction", "general")
    - budget_level: string (e.g. "budget", "luxury", "moderate") or null
    - travel_style: string (e.g. "family", "romantic", "solo", "adventure") or null
    """

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"Query: {query}\\nDestination: {destination}"}
    ]

    try:
        res = ai_provider.generate_json(messages, task_type="requirement_extraction")
        return json.loads(res)
    except Exception as e:
        logger.error(f"Intent extraction failed: {e}")
        return {"category": "general", "optimized_query": f"{query} in {destination}"}


async def get_destination_places(destination: str, query: str = None) -> dict:
    """
    Fetch comprehensive destination data required by the RAG DestinationDocument
    using the underlying PlacesService.

    Returns normalized data matching the expected schema.
    """
    try:
        service = PlacesService()

        # 1. Fetch the main destination for coordinates and ID
        dest_results = await service.search_text(destination, max_results=1)

        metadata = {
            "country": None,
            "state": None,
            "city": None,
            "place_id": None,
            "coordinates": None,
            "timezone": None,
        }

        location_restriction = None

        name = destination
        nearby_food_restriction = None
        if dest_results:
            dest = dest_results[0]
            metadata["place_id"] = dest.id
            if dest.latitude is not None and dest.longitude is not None:
                metadata["coordinates"] = {"latitude": dest.latitude, "longitude": dest.longitude}
                # Use tighter 15 km radius for general sights/stays and 6 km for truly nearby food spots
                location_restriction = {"lat": dest.latitude, "lng": dest.longitude, "radius": 15000.0}
                nearby_food_restriction = {"lat": dest.latitude, "lng": dest.longitude, "radius": 6000.0}

            metadata["country"] = dest.country
            metadata["state"] = dest.state
            metadata["city"] = dest.city

            timezone = dest.timezone
            if not timezone and dest.latitude is not None and dest.longitude is not None:
                try:
                    async with httpx.AsyncClient() as client:
                        tz_url = f"https://timeapi.io/api/TimeZone/coordinate?latitude={dest.latitude}&longitude={dest.longitude}"
                        tz_res = await client.get(tz_url, timeout=5.0)
                        if tz_res.status_code == 200:
                            timezone = tz_res.json().get("timeZone")
                except Exception as e:
                    logger.warning(f"Failed to fetch timezone fallback for {destination}: {e}")
            metadata["timezone"] = timezone
            name = dest.city or destination

        # Extract intent
        intent = await extract_search_intent(query, name)
        logger.info(f"Extracted Intent: {intent}")

        import asyncio
        tasks = []

        # Baseline queries (tight nearby search for food + cafés/break stops)
        tasks.append(service.search_text(query=f"top attractions in {destination}", max_results=10, location_restriction=location_restriction))
        tasks.append(service.search_text(query=f"best nearby restaurants in {destination}", max_results=10, included_type="restaurant", location_restriction=nearby_food_restriction or location_restriction))
        tasks.append(service.search_text(query=f"hotels homestays near {destination}", max_results=10, included_type="lodging", location_restriction=location_restriction))
        tasks.append(service.search_text(query=f"cafes tea snacks bakery near {destination}", max_results=8, included_type="cafe", location_restriction=nearby_food_restriction or location_restriction))

        # Intent query
        if query and intent.get("optimized_query"):
            cat = intent.get("category", "")
            inc_type = None
            if cat == "hotel":
                inc_type = "lodging"
            elif cat == "restaurant":
                inc_type = "restaurant"
            tasks.append(service.search_text(query=intent["optimized_query"], max_results=10, included_type=inc_type, location_restriction=nearby_food_restriction if cat == "restaurant" else location_restriction))

        results = await asyncio.gather(*tasks, return_exceptions=True)

        attractions_raw = results[0] if not isinstance(results[0], Exception) else []
        restaurants_raw = results[1] if not isinstance(results[1], Exception) else []
        hotels_raw = results[2] if not isinstance(results[2], Exception) else []
        cafes_raw = results[3] if not isinstance(results[3], Exception) else []
        user_query_raw = results[4] if query and len(results) > 4 and not isinstance(results[4], Exception) else []

        # Widen food search to 15 km only if fewer than 3 nearby restaurants found
        if len(restaurants_raw) < 3 and location_restriction:
            try:
                wider = await service.search_text(query=f"restaurants near {destination}", max_results=8, included_type="restaurant", location_restriction=location_restriction)
                restaurants_raw = list(restaurants_raw) + list(wider)
            except Exception:
                pass

        all_places_map = {}

        def add_place_to_map(place, category):
            # Geo filter post-response if coords available
            if location_restriction and place.latitude and place.longitude:
                dist = haversine_distance(location_restriction["lat"], location_restriction["lng"], place.latitude, place.longitude)
                if dist > 50.0:  # 50km
                    return

            if place.id in all_places_map:
                existing_place, existing_cat = all_places_map[place.id]
                # Merge richest metadata
                if place.editorial_summary and not existing_place.editorial_summary:
                    existing_place.editorial_summary = place.editorial_summary
                if place.price_level and not existing_place.price_level:
                    existing_place.price_level = place.price_level
            else:
                all_places_map[place.id] = (place, category)

        for p in attractions_raw:
            add_place_to_map(p, "attraction")
        for p in restaurants_raw:
            add_place_to_map(p, "restaurant")
        for p in cafes_raw:
            add_place_to_map(p, "cafe")
        for p in hotels_raw:
            add_place_to_map(p, "hotel")

        # Re-assign user query results to their extracted intent category
        target_cat = intent.get("category", "attraction")
        if target_cat not in ["hotel", "restaurant", "attraction"]:
            target_cat = "attraction"

        for p in user_query_raw:
            add_place_to_map(p, target_cat)

        attractions = []
        restaurants = []
        cafes = []
        hotels = []

        import time
        import os
        fetched_at = time.time()
        ttl = float(os.getenv("RAG_TTL_SECONDS", "86400"))

        dest_lat = metadata["coordinates"]["latitude"] if metadata.get("coordinates") else None
        dest_lng = metadata["coordinates"]["longitude"] if metadata.get("coordinates") else None

        for place_obj, internal_category in all_places_map.values():
            dist_km = None
            if dest_lat is not None and dest_lng is not None and place_obj.latitude is not None and place_obj.longitude is not None:
                dist_km = round(haversine_distance(dest_lat, dest_lng, place_obj.latitude, place_obj.longitude), 2)

            p_dict = {
                "name": place_obj.name,
                "description": place_obj.editorial_summary or place_obj.primary_type or "Place",
                "rating": place_obj.rating,
                "user_rating_count": place_obj.user_rating_count,
                "address": place_obj.address,
                "price_level": place_obj.price_level,
                "primary_type": place_obj.primary_type,
                "latitude": place_obj.latitude,
                "longitude": place_obj.longitude,
                "distance_km": dist_km,
                "provenance": {
                    "source_type": "Google Places API",
                    "source_id": place_obj.id,
                    "destination": destination,
                    "entity_type": internal_category,
                    "fetched_at": fetched_at,
                    "expires_at": fetched_at + ttl
                }
            }
            if internal_category == "attraction":
                attractions.append(p_dict)
            elif internal_category == "restaurant":
                restaurants.append(p_dict)
            elif internal_category == "cafe":
                cafes.append(p_dict)
            elif internal_category == "hotel":
                hotels.append(p_dict)

        # Sort by closeness (distance_km ascending) then rating descending
        def _prox_sort(item):
            d = item.get("distance_km")
            r = item.get("rating") or 0
            return (d if d is not None else 999.0, -r)

        restaurants.sort(key=_prox_sort)
        cafes.sort(key=_prox_sort)
        hotels.sort(key=_prox_sort)
        attractions.sort(key=_prox_sort)

        # Organize food spots into 3 practical groups:
        # 1. Nearby & Trendy (closest popular spots)
        # 2. Along Your Route (spots along roads/highways or mid-distance corridor)
        # 3. Break & Rest Spots (cafes, tea/coffee shops, bakeries, snacks)
        nearby_trendy = [r for r in restaurants if (r.get("distance_km") is None or r["distance_km"] <= 7.0)][:5]
        if not nearby_trendy:
            nearby_trendy = restaurants[:5]
        nearby_names = {r["name"] for r in nearby_trendy}

        from ai.nlp_utils import contains_any_term as _contains_any_term
        along_route = [
            r for r in restaurants
            if r["name"] not in nearby_names and (
                (r.get("distance_km") is not None and r["distance_km"] > 4.0)
                or _contains_any_term(r.get("address") or "", ("highway", "road", "rd", "bypass", "nh", "junction", "main"))
            )
        ][:5]

        break_spots = cafes[:5]
        if len(break_spots) < 3:
            for r in restaurants:
                if r["name"] not in nearby_names and _contains_any_term(f"{r.get('name', '')} {r.get('primary_type', '')}", ("cafe", "coffee", "tea", "bakery", "juice", "snack", "bistro")):
                    break_spots.append(r)
                if len(break_spots) >= 5:
                    break

        # Merge cafes into restaurants list so RAG still indexes them too
        combined_restaurants = restaurants + [c for c in cafes if c["name"] not in {r["name"] for r in restaurants}]

        # 5. Fetch Transport
        airport_results = await service.search_text(f"airport near {destination}", max_results=1, included_type="airport", location_restriction=location_restriction)
        nearest_airport = airport_results[0].name if airport_results else "None"
        distance_from_airport = "Unknown"

        if airport_results and airport_results[0].latitude and dest_results and dest_results[0].latitude:
            dist = haversine_distance(
                dest_results[0].latitude, dest_results[0].longitude,
                airport_results[0].latitude, airport_results[0].longitude
            )
            distance_from_airport = f"{dist:.1f} km"

        train_results = await service.search_text(f"train station near {destination}", max_results=1, included_type="train_station", location_restriction=location_restriction)
        nearest_railway = train_results[0].name if train_results else "None"

        transit_results = await service.search_text(f"public transit stations in {destination}", max_results=10, location_restriction=location_restriction)
        local_options = set()
        for t in transit_results:
            if t.primary_type and t.primary_type not in ["tourist_attraction", "point_of_interest", "establishment"]:
                local_options.add(t.primary_type.replace("_", " ").title())

        if not local_options:
            local_options = {"Taxi", "Bus", "Private Hire"}

        transport = {
            "nearest_airport": nearest_airport,
            "distance_from_airport": distance_from_airport,
            "nearest_railway_station": nearest_railway,
            "local_transport_options": list(local_options)
        }

        # Diagnostic logging
        logger.info(f"Retrieval Diagnostic for {destination} (Query: {query})")
        logger.info(f"Intent: {intent}")
        logger.info(f"Deduplicated Counts - Attractions: {len(attractions)}, Restaurants: {len(restaurants)}, Hotels: {len(hotels)}")

        # Fetch real Google Places cover photo for the destination and top hotels in parallel
        cover_image = await fetch_google_place_photo(destination)
        metadata["cover_image"] = cover_image

        async def _attach_hotel_photo(h_item):
            photo = await fetch_google_place_photo(f"{h_item['name']} {h_item.get('address', destination)}", max_width=800)
            if photo:
                h_item["image"] = photo

        if hotels:
            await asyncio.gather(*[_attach_hotel_photo(h) for h in hotels[:6]], return_exceptions=True)

        return {
            **metadata,
            "attractions": attractions,
            "restaurants": combined_restaurants,
            "food_spots": {
                "nearby_trendy": nearby_trendy,
                "along_route": along_route,
                "break_spots": break_spots,
            },
            "hotels": hotels,
            "transport": transport
        }
    except Exception as e:
        logger.error(f"Failed to fetch places data for {destination}: {e}")
        return {}
