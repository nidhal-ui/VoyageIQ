import logging
import os
from typing import Optional, Dict, Any, List
from datetime import datetime, timezone
import httpx

from schemas import RouteData

logger = logging.getLogger(__name__)

_ROUTES_COMPUTE_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
_FIELD_MASK = "routes.distanceMeters,routes.duration"
_REQUEST_TIMEOUT_SECONDS = 10.0

class RoutesServiceError(Exception):
    pass

class RoutesConfigurationError(RoutesServiceError):
    pass

class RoutesAPIError(RoutesServiceError):
    def __init__(self, message: str, status_code: Optional[int] = None) -> None:
        super().__init__(message)
        self.status_code = status_code

class RoutesRequestError(RoutesServiceError):
    pass


class RoutesService:
    def __init__(self, api_key: Optional[str] = None) -> None:
        self._api_key = api_key

    def _get_api_key(self) -> str:
        resolved_key = self._api_key or os.getenv("GOOGLE_ROUTES_API_KEY") or os.getenv("GOOGLE_PLACES_API_KEY", "")
        if not resolved_key:
            logger.error("GOOGLE_ROUTES_API_KEY and GOOGLE_PLACES_API_KEY are not configured.")
            raise RoutesConfigurationError("Google Routes API key is not configured.")
        return resolved_key

    def compute_route(
        self,
        origin_id: Optional[str] = None,
        origin_location: Optional[List[float]] = None,
        destination_id: Optional[str] = None,
        destination_location: Optional[List[float]] = None,
        travel_mode: str = "DRIVE",
        routing_preference: str = "TRAFFIC_AWARE"
    ) -> Optional[RouteData]:

        valid_modes = {"DRIVE", "WALK", "TRANSIT", "BICYCLE", "TWO_WHEELER"}
        if travel_mode not in valid_modes:
            raise RoutesRequestError(f"Unsupported travel mode: {travel_mode}")

        api_key = self._get_api_key()

        body = {
            "travelMode": travel_mode
        }

        if origin_id:
            body["origin"] = {"placeId": origin_id}
        elif origin_location:
            body["origin"] = {"location": {"latLng": {"latitude": origin_location[0], "longitude": origin_location[1]}}}
        else:
            raise RoutesRequestError("Origin is missing.")

        if destination_id:
            body["destination"] = {"placeId": destination_id}
        elif destination_location:
            body["destination"] = {"location": {"latLng": {"latitude": destination_location[0], "longitude": destination_location[1]}}}
        else:
            raise RoutesRequestError("Destination is missing.")

        if travel_mode == "DRIVE":
            body["routingPreference"] = routing_preference

        headers = {
            "X-Goog-Api-Key": api_key,
            "X-Goog-FieldMask": _FIELD_MASK,
            "Content-Type": "application/json"
        }

        try:
            with httpx.Client(timeout=_REQUEST_TIMEOUT_SECONDS) as client:
                response = client.post(_ROUTES_COMPUTE_URL, json=body, headers=headers)
        except httpx.TimeoutException:
            logger.error("Timeout connecting to Google Routes API.")
            raise RoutesAPIError("Request to Google Routes API timed out.")
        except httpx.RequestError as e:
            logger.error(f"Network error connecting to Google Routes API: {e}")
            raise RoutesAPIError(f"Network error: {e}")

        if response.status_code != 200:
            logger.error(f"Routes API error: {response.status_code} - {response.text}")
            raise RoutesAPIError(f"Routes API returned an error: {response.text}", status_code=response.status_code)

        data = response.json()
        routes = data.get("routes", [])

        if not routes:
            return None # No route found

        route = routes[0]

        distance = route.get("distanceMeters")
        duration_str = route.get("duration", "")
        duration_seconds = None
        if duration_str and duration_str.endswith("s"):
            try:
                duration_seconds = int(float(duration_str[:-1]))
            except ValueError:
                logger.warning(f"Failed to parse duration: {duration_str}")

        warnings = []
        if travel_mode in {"WALK", "BICYCLE", "TWO_WHEELER"}:
            warnings.append(f"Beta routing: {travel_mode} directions may not always reflect real-world conditions.")

        return RouteData(
            origin_id=origin_id,
            origin_location=origin_location,
            destination_id=destination_id,
            destination_location=destination_location,
            travel_mode=travel_mode,
            distance_meters=distance,
            duration_seconds=duration_seconds,
            fetched_at=datetime.now(timezone.utc),
            warnings=warnings
        )

routes_service = RoutesService()
