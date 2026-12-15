import logging
import os
import urllib.parse
from typing import Optional, Dict, Any, List
from datetime import datetime, timezone
import httpx

from schemas import RouteData

logger = logging.getLogger(__name__)

_ROUTES_COMPUTE_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
_FIELD_MASK = "routes.distanceMeters,routes.duration"
_DETAILED_FIELD_MASK = (
    "routes.distanceMeters,"
    "routes.duration,"
    "routes.description,"
    "routes.routeLabels,"
    "routes.polyline.encodedPolyline"
)
_REQUEST_TIMEOUT_SECONDS = 10.0


def _decode_polyline(encoded: str, max_points: int = 200) -> List[List[float]]:
    """Decode Google encoded polyline string into sampled [[lat, lng], ...] pairs."""
    if not encoded or not isinstance(encoded, str):
        return []
    coords: List[List[float]] = []
    index = 0
    lat = 0
    lng = 0
    length = len(encoded)
    try:
        while index < length:
            shift = 0
            result = 0
            while True:
                b = ord(encoded[index]) - 63
                index += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            dlat = ~(result >> 1) if (result & 1) else (result >> 1)
            lat += dlat

            shift = 0
            result = 0
            while True:
                b = ord(encoded[index]) - 63
                index += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            dlng = ~(result >> 1) if (result & 1) else (result >> 1)
            lng += dlng

            coords.append([round(lat / 1e5, 5), round(lng / 1e5, 5)])
    except Exception:
        return coords

    if max_points > 2 and len(coords) > max_points:
        step = (len(coords) - 1) / (max_points - 1)
        sampled = [coords[int(round(i * step))] for i in range(max_points - 1)]
        sampled.append(coords[-1])
        return sampled
    return coords


def build_google_maps_directions_url(
    origin: str,
    destination: str,
    travel_mode: str = "driving",
    waypoints: Optional[List[str]] = None,
) -> str:
    """Build a standard Google Maps Directions deep-link URL to launch turn-by-turn navigation."""
    low = (travel_mode or "").strip().lower()
    gmaps_mode = "driving"
    if any(k in low for k in ("transit", "train", "rail", "bus", "metro", "public", "shared", "flight", "fly", "air")):
        gmaps_mode = "transit"
    elif "walk" in low:
        gmaps_mode = "walking"
    elif "bicycl" in low or "cycl" in low:
        gmaps_mode = "bicycling"

    params = [
        ("api", "1"),
        ("origin", str(origin or "").strip()),
        ("destination", str(destination or "").strip()),
        ("travelmode", gmaps_mode),
    ]
    clean_wps = [str(w).strip() for w in (waypoints or []) if str(w).strip()][:8]
    if clean_wps:
        params.append(("waypoints", "|".join(clean_wps)))
    return "https://www.google.com/maps/dir/?" + urllib.parse.urlencode(params)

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

    def compute_routes_with_polylines(
        self,
        origin_location: List[float],
        destination_location: List[float],
        travel_mode: str = "DRIVE",
        origin_label: Optional[str] = None,
        destination_label: Optional[str] = None,
        compute_alternatives: bool = True,
    ) -> List[Dict[str, Any]]:
        """Fetch primary + alternative routes from Google Routes API with decoded map polylines."""
        if not origin_location or not destination_location:
            return []
        try:
            api_key = self._get_api_key()
        except RoutesConfigurationError:
            return []

        valid_modes = {"DRIVE", "WALK", "TRANSIT", "BICYCLE", "TWO_WHEELER"}
        eff_mode = travel_mode if travel_mode in valid_modes else "DRIVE"

        body: Dict[str, Any] = {
            "origin": {"location": {"latLng": {"latitude": origin_location[0], "longitude": origin_location[1]}}},
            "destination": {"location": {"latLng": {"latitude": destination_location[0], "longitude": destination_location[1]}}},
            "travelMode": eff_mode,
            "computeAlternativeRoutes": bool(compute_alternatives and eff_mode == "DRIVE"),
        }
        if eff_mode in {"DRIVE", "TWO_WHEELER"}:
            body["routingPreference"] = "TRAFFIC_AWARE"

        headers = {
            "X-Goog-Api-Key": api_key,
            "X-Goog-FieldMask": _DETAILED_FIELD_MASK,
            "Content-Type": "application/json",
        }

        try:
            with httpx.Client(timeout=_REQUEST_TIMEOUT_SECONDS) as client:
                response = client.post(_ROUTES_COMPUTE_URL, json=body, headers=headers)
        except Exception as e:
            logger.warning("Detailed Google Routes request failed: %s", e)
            return []

        if response.status_code != 200:
            logger.warning("Detailed Google Routes returned %s: %s", response.status_code, response.text[:200])
            return []

        raw_routes = response.json().get("routes", []) or []
        origin_param = origin_label or f"{origin_location[0]},{origin_location[1]}"
        dest_param = destination_label or f"{destination_location[0]},{destination_location[1]}"
        dir_url = build_google_maps_directions_url(origin_param, dest_param, travel_mode=eff_mode)

        parsed_routes: List[Dict[str, Any]] = []
        for idx, r in enumerate(raw_routes[:3]):
            dist_m = r.get("distanceMeters")
            dur_str = r.get("duration", "")
            dur_sec = None
            if dur_str and dur_str.endswith("s"):
                try:
                    dur_sec = int(float(dur_str[:-1]))
                except ValueError:
                    dur_sec = None
            mins = max(1, int(round(dur_sec / 60))) if dur_sec else None
            hrs, rem = divmod(mins, 60) if mins is not None else (0, 0)
            dur_txt = (f"{hrs} hr {rem} min" if hrs and rem else (f"{hrs} hr" if hrs else f"{rem} min")) if mins is not None else None

            encoded_poly = (r.get("polyline") or {}).get("encodedPolyline") or ""
            coords = _decode_polyline(encoded_poly) if encoded_poly else []
            desc = (r.get("description") or "").strip()
            labels = r.get("routeLabels") or []
            is_best = idx == 0 or "DEFAULT_ROUTE" in labels

            parsed_routes.append({
                "index": idx,
                "label": "Best Route" if is_best and idx == 0 else f"Alternative Route {idx}",
                "summary": f"via {desc}" if desc else ("Fastest route" if idx == 0 else "Alternate highway route"),
                "distance_km": round(dist_m / 1000.0, 1) if dist_m is not None else None,
                "distance_meters": dist_m,
                "duration_seconds": dur_sec,
                "duration_text": dur_txt,
                "travel_mode": eff_mode,
                "is_best": is_best and idx == 0,
                "polyline": coords,
                "google_maps_directions_url": dir_url,
            })

        return parsed_routes


routes_service = RoutesService()
