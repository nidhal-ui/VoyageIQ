"""
routers/places.py — Place search routes for the VoyageIQ API.

Routes
------
GET  /places/search — Search for candidate places via the Google Places API.

Architecture
------------
This router delegates all external API communication to
:class:`services.places.PlacesService`.  The router is only responsible for:

  1. Validating incoming query parameters (FastAPI / Pydantic handle this).
  2. Calling the service.
  3. Mapping service exceptions to appropriate HTTP status codes.
  4. Returning the normalised response to the client.

Authentication
--------------
All routes require a valid Bearer JWT (via ``get_current_user``).

Dependency order note
---------------------
The ``_get_places_service`` dependency returns ``None`` when the API key is
missing rather than raising immediately.  This allows FastAPI's own query
parameter validation (422) to run first; the route then checks for ``None``
and raises 503 before attempting any external API call.
"""

import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status

import models
import schemas
from deps import get_current_user
from services.places import (
    PlacesAPIError,
    PlacesConfigurationError,
    PlacesRequestError,
    PlacesService,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/places", tags=["places"])


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _get_places_service() -> Optional[PlacesService]:
    """
    FastAPI dependency factory for :class:`~services.places.PlacesService`.

    Returns ``None`` when the API key is not configured rather than raising
    immediately.  This allows FastAPI's own query-parameter validation (which
    produces 422 responses) to execute first; the route handler then checks
    for ``None`` and raises HTTP 503 before attempting any external call.

    Returns
    -------
    PlacesService | None
        A ready-to-use places service instance, or ``None`` if the
        ``GOOGLE_PLACES_API_KEY`` environment variable is not set.
    """
    try:
        return PlacesService()
    except PlacesConfigurationError as exc:
        logger.error(
            "PlacesService not available (configuration problem): %s", exc
        )
        return None


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get(
    "/photo",
    summary="Fetch a real Google Places cover photo for any destination",
)
async def get_place_photo_endpoint(
    query: str = Query(..., min_length=1, description="Destination or place name"),
):
    """Return a real Google Places photo URL for the given destination/city/state."""
    from services.places import fetch_google_place_photo

    photo_url = await fetch_google_place_photo(query)
    return {"query": query, "photo_url": photo_url}


@router.get(
    "/search",
    response_model=schemas.PlaceSearchResponse,
    summary="Search for candidate places",
)
async def search_places(
    query: str = Query(
        ...,
        min_length=1,
        description=(
            "Free-text search query, e.g. 'museums in Rome' or "
            "'coffee shops near the Eiffel Tower'."
        ),
    ),
    max_results: int = Query(
        default=10,
        ge=1,
        le=20,
        description="Maximum number of candidate places to return (1–20).",
    ),
    language_code: str = Query(
        default="en",
        description="BCP-47 language code for localised results (e.g. 'en', 'fr').",
    ),
    included_type: Optional[str] = Query(
        default=None,
        description=(
            "Optional Google Place type filter (e.g. 'restaurant', 'museum', "
            "'tourist_attraction'). Leave blank to return all types."
        ),
    ),
    current_user: models.Agent = Depends(get_current_user),
    service: Optional[PlacesService] = Depends(_get_places_service),
) -> schemas.PlaceSearchResponse:
    """
    Retrieve candidate places matching the provided search query.

    Calls the Google Places API (New) Text Search endpoint, normalises the
    response into :class:`~schemas.CandidatePlace` objects, and returns
    them wrapped in a :class:`~schemas.PlaceSearchResponse`.

    Parameters
    ----------
    query : str
        Free-text search query (required, min length 1).
    max_results : int
        Maximum number of results to return.  Must be between 1 and 20.
        Defaults to 10.
    language_code : str
        BCP-47 language code for localised place names and addresses.
        Defaults to ``"en"``.
    included_type : str | None
        Optional Google Place type to filter results.  When ``None`` no
        type filter is applied and all place types may be returned.
    current_user : models.Agent
        Injected authenticated user (JWT required).
    service : PlacesService
        Injected places service instance.

    Returns
    -------
    schemas.PlaceSearchResponse
        ``{"places": [...], "count": <int>}``

    Raises
    ------
    HTTPException
        400 if the search parameters are rejected by the upstream API.
        401 if the Bearer token is missing or invalid.
        503 if the Google Places API key is not configured.
        502 if the upstream API is unavailable or returns an error.
        500 for unexpected internal errors.
    """
    # Guard: raise 503 if the service could not be initialised (missing key).
    # This check runs after FastAPI has already validated query parameters,
    # so a missing ``query`` param still yields 422 rather than 503.
    if service is None:
        logger.error(
            "Place search aborted: service unavailable (missing API key). "
            "user_id=%d",
            current_user.id,
        )
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "The place search service is not available due to a server "
                "configuration problem. Please contact the administrator."
            ),
        )

    logger.info(
        "Place search requested: user_id=%d query=%r max_results=%d "
        "language=%s included_type=%s",
        current_user.id,
        query,
        max_results,
        language_code,
        included_type or "none",
    )

    try:
        candidates = await service.search_text(
            query=query,
            max_results=max_results,
            language_code=language_code,
            included_type=included_type,
        )
    except PlacesConfigurationError as exc:
        logger.error("Place search failed (configuration): %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "The place search service is not available due to a server "
                "configuration problem. Please contact the administrator."
            ),
        )
    except PlacesRequestError as exc:
        logger.warning("Place search failed (bad request): %s", exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        )
    except PlacesAPIError as exc:
        if exc.status_code == 429:
            logger.warning("Place search failed (rate limited): %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "The place search service is temporarily unavailable due to "
                    "rate limiting. Please try again later."
                ),
            )
        logger.error(
            "Place search failed (upstream API error): status=%s message=%s",
            exc.status_code,
            exc,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                "The place search service is currently unavailable. "
                "Please try again later."
            ),
        )
    except Exception as exc:
        logger.exception("Unexpected error during place search: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An unexpected error occurred while searching for places.",
        )

    logger.info(
        "Place search completed: user_id=%d query=%r results=%d",
        current_user.id,
        query,
        len(candidates),
    )

    return schemas.PlaceSearchResponse(
        places=candidates,
        count=len(candidates),
    )
