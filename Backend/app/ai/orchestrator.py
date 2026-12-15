import asyncio
import logging
import json
from typing import Optional

logger = logging.getLogger(__name__)
from ai.planner import extract_travel_requirements
from ai.parser import normalize_travel_requirements
from rag.document_builder import build_destination_document
from rag.chunker import chunk_destination_document
from rag.generator import embed_document_chunks
from rag.vector_store import VectorStore
from rag.retriever import retrieve_context
from ai.itinerary import generate_travel_plan
from ai.quote import generate_quote
import crud
import schemas
from ai.validator import validate_travel_plan
from services.routes import routes_service

def _haversine_meters(loc1: list[float], loc2: list[float]) -> Optional[int]:
    """Great-circle distance in meters between two [lat, lng] pairs."""
    import math
    try:
        lat1, lon1 = float(loc1[0]), float(loc1[1])
        lat2, lon2 = float(loc2[0]), float(loc2[1])
    except (TypeError, ValueError, IndexError):
        return None
    if (lat1 == 0.0 and lon1 == 0.0) or (lat2 == 0.0 and lon2 == 0.0):
        return None
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return int(round(2 * r * math.asin(min(1.0, math.sqrt(a)))))


def _extract_place_coords(place: dict) -> Optional[list[float]]:
    if not isinstance(place, dict):
        return None
    lat = place.get("latitude")
    lng = place.get("longitude")
    if lat is None or lng is None:
        coords = place.get("coordinates") or place.get("location") or {}
        if isinstance(coords, dict):
            lat = lat if lat is not None else (coords.get("latitude") if coords.get("latitude") is not None else coords.get("lat"))
            lng = lng if lng is not None else (coords.get("longitude") if coords.get("longitude") is not None else coords.get("lng"))
    if lat is not None and lng is not None:
        return [float(lat), float(lng)]
    return None


def _estimate_gps_route(origin_info: dict, dest_info: dict, travel_mode: str) -> Optional[schemas.RouteData]:
    from datetime import datetime, timezone
    loc1 = origin_info.get("location")
    loc2 = dest_info.get("location")
    if not loc1 or not loc2:
        return None
    straight_m = _haversine_meters(loc1, loc2)
    if straight_m is None:
        return None
    road_m = max(300, int(round(straight_m * 1.35)))
    speed_kmh = {
        "WALK": 4.5,
        "BICYCLE": 14.0,
        "TWO_WHEELER": 28.0,
        "TRANSIT": 26.0,
        "DRIVE": 34.0,
    }.get(travel_mode, 34.0)
    duration_sec = max(120, int(round((road_m / 1000.0) / speed_kmh * 3600)))
    return schemas.RouteData(
        origin_id=origin_info.get("id"),
        origin_location=loc1,
        destination_id=dest_info.get("id"),
        destination_location=loc2,
        travel_mode=travel_mode,
        distance_meters=road_m,
        duration_seconds=duration_sec,
        fetched_at=datetime.now(timezone.utc),
        source="estimated_gps",
        warnings=["Estimated from GPS coordinates (enable Google Routes API for live traffic times)."],
    )


def augment_plan_with_routes(plan: dict, document) -> dict:
    from services.routes import RoutesAPIError

    place_lookup = {}
    pool_places = []
    for attr_name in ("attractions", "restaurants", "hotels"):
        vals = getattr(document, attr_name, None)
        if isinstance(vals, list):
            pool_places.extend(vals)
    fs = getattr(document, "food_spots", None)
    if isinstance(fs, dict):
        for key in ("nearby_trendy", "along_route", "break_spots"):
            sub_vals = fs.get(key)
            if isinstance(sub_vals, list):
                pool_places.extend(sub_vals)

    for place in pool_places:
        if not isinstance(place, dict):
            continue
        name = place.get("name")
        if name:
            norm = str(name).strip().lower()
            coords = _extract_place_coords(place)
            pid = place.get("id") or place.get("place_id")
            existing = place_lookup.get(norm)
            if existing is None:
                place_lookup[norm] = {
                    "id": pid,
                    "location": coords,
                    "cache_id": f"{norm}:{coords}",
                }
            else:
                if pid and not existing.get("id"):
                    existing["id"] = pid
                if coords and not existing.get("location"):
                    existing["location"] = coords
                    existing["cache_id"] = f"{norm}:{coords}"

    def _find_place(raw_name: str):
        key = str(raw_name or "").strip().lower()
        if not key:
            return None
        if key in place_lookup:
            return place_lookup[key]
        matches = [
            (pname, info)
            for pname, info in place_lookup.items()
            if len(pname) >= 4 and (pname in key or key in pname)
        ]
        if matches:
            return max(matches, key=lambda kv: len(kv[0]))[1]
        return None

    route_cache = {}
    routes_api_forbidden = False

    for day_plan in plan.get("itinerary", []):
        locations = day_plan.get("locations", [])
        route_facts = []
        for i in range(len(locations) - 1):
            origin_info = _find_place(locations[i])
            dest_info = _find_place(locations[i + 1])

            if not origin_info or not dest_info:
                continue

            origin_id = origin_info.get("id")
            dest_id = dest_info.get("id")
            travel_mode = day_plan.get("travel_mode", "DRIVE")
            routing_pref = "TRAFFIC_AWARE" if travel_mode == "DRIVE" else None

            cache_key = (
                origin_id or origin_info.get("cache_id"),
                dest_id or dest_info.get("cache_id"),
                travel_mode,
                routing_pref,
            )
            if cache_key in route_cache:
                route = route_cache[cache_key]
            elif routes_api_forbidden:
                route = _estimate_gps_route(origin_info, dest_info, travel_mode)
                route_cache[cache_key] = route
            else:
                try:
                    route = routes_service.compute_route(
                        origin_id=origin_id,
                        origin_location=origin_info.get("location"),
                        destination_id=dest_id,
                        destination_location=dest_info.get("location"),
                        travel_mode=travel_mode,
                        routing_preference=routing_pref if travel_mode == "DRIVE" else "TRAFFIC_AWARE",
                    )
                    route_cache[cache_key] = route
                except Exception as e:
                    if type(e).__name__ == "RoutesAPIError" and getattr(e, "status_code", None) in (401, 403):
                        if not routes_api_forbidden:
                            logger.warning(
                                "Google Routes API returned %s Permission Denied (routes.googleapis.com disabled); using GPS coordinate estimates.",
                                getattr(e, "status_code", None),
                            )
                        routes_api_forbidden = True
                        route = _estimate_gps_route(origin_info, dest_info, travel_mode)
                    else:
                        logger.warning(f"Route calculation failed: {e}")
                        route = None
                    route_cache[cache_key] = route

            if route:
                route_facts.append(route.model_dump(mode="json"))

        day_plan["route_facts"] = route_facts

    return plan

from datetime import datetime, timedelta

def augment_plan_with_weather(plan: dict, document, requirements: dict) -> dict:
    start_date_str = requirements.get("start_date")
    start_date = None
    if start_date_str:
        try:
            start_date = datetime.strptime(start_date_str, "%Y-%m-%d").date()
        except ValueError:
            pass

    weather_facts = document.weather if hasattr(document, "weather") else []
    if not weather_facts:
        return plan

    # Create a lookup for weather facts by date
    weather_lookup = {
        w.get("forecast_date"): w for w in weather_facts
    }

    for day_plan in plan.get("itinerary", []):
        day_number = day_plan.get("day", 1)

        target_date_str = None
        if start_date:
            target_date = start_date + timedelta(days=day_number - 1)
            target_date_str = target_date.strftime("%Y-%m-%d")

        # If we have a specific date for this itinerary day, look it up in forecast
        if target_date_str:
            day_plan["date"] = target_date_str
        weather_fact = None
        if target_date_str and target_date_str in weather_lookup:
            weather_fact = weather_lookup[target_date_str]
        elif not start_date and "current" in weather_lookup:
            pass

        day_plan["weather_fact"] = weather_fact

    return plan

MAX_REVISION_ATTEMPTS = 2

async def plan_trip(
    prompt: str,
    group_size: int = 1,
    markup_percentage: float = 10.0,
    start_date: str = None,
    db=None,
    user_id: int = None,
    trip_id: int = None,
    home_location: str = None,
    home_currency: str = None,
) -> dict:
    """
    Complete Agentic AI backend workflow for VoyageIQ.
    """
    logger.info("Planner started.")

    # 1. Extract travel requirements
    extracted_data = await asyncio.to_thread(extract_travel_requirements, prompt)
    requirements = normalize_travel_requirements(extracted_data)
    if start_date:
        requirements["start_date"] = start_date
        requirements["date_error"] = None
    if requirements.get("date_error"):
        return {
            "extracted_requirements": requirements,
            "recommendations": [],
            "itinerary": [],
            "travel_chat_context": requirements["date_error"],
            "quote": {}
        }
    if requirements.get("start_date"):
        try:
            sd = datetime.strptime(requirements["start_date"], "%Y-%m-%d").date()
            dur = max(1, int(requirements.get("duration_days") or 1))
            requirements["end_date"] = (sd + timedelta(days=dur - 1)).isoformat()
        except Exception:
            pass
    logger.info("Requirements extracted.")

    # 2. Identify the destination
    destination = requirements.get("destination")
    if not destination:
        return {
            "extracted_requirements": requirements,
            "recommendations": [],
            "itinerary": [],
            "travel_chat_context": "Could not identify a destination from the prompt.",
            "quote": {}
        }

    # 3. Build temporary destination document
    document = await build_destination_document(destination)

    # 4. Retrieve destination knowledge through the RAG pipeline
    chunks = chunk_destination_document(document)
    embedded_chunks = await asyncio.to_thread(embed_document_chunks, chunks)

    vector_store = VectorStore()
    vector_store.add_documents(embedded_chunks)

    try:
        # Extract explicit time window if passed in prompt (e.g. "Time window: 9 AM - 6 PM")
        import re as _re
        tw_match = _re.search(r"Time window:\s*([^\n.]+)", prompt or "", _re.IGNORECASE)
        if tw_match and not requirements.get("time_window"):
            requirements["time_window"] = tw_match.group(1).strip()
        tp_match = _re.search(r"Transport preference:\s*([^\n.]+)", prompt or "", _re.IGNORECASE)
        if tp_match and not requirements.get("transport_preference"):
            requirements["transport_preference"] = tp_match.group(1).strip()
        orig_match = _re.search(r"Origin location:\s*([^\n.]+)", prompt or "", _re.IGNORECASE)
        effective_origin_loc = (orig_match.group(1).strip() if orig_match else None) or home_location
        if effective_origin_loc and not requirements.get("home_location"):
            requirements["home_location"] = effective_origin_loc
        if home_currency and not requirements.get("budget_currency"):
            requirements["budget_currency"] = home_currency

        from services.seasonal import assess_destination_season
        from services.origin_travel import compute_origin_travel
        raw_meta = getattr(document, "metadata", None)
        doc_coords = raw_meta.get("coordinates") if isinstance(raw_meta, dict) else None
        doc_lat = None
        if isinstance(doc_coords, dict):
            doc_lat = doc_coords.get("lat") if doc_coords.get("lat") is not None else doc_coords.get("latitude")
        seasonal_info = assess_destination_season(
            destination,
            start_date=requirements.get("start_date"),
            travel_month=requirements.get("travel_month"),
            latitude=doc_lat,
        )
        requirements["travel_season"] = seasonal_info["season_label"]
        requirements["seasonal_advisory"] = seasonal_info["advisory"]

        # Determine Google Routes travel_mode from transport preference
        tp_low = (requirements.get("transport_preference") or "").lower()
        default_travel_mode = "DRIVE"
        if any(k in tp_low for k in ("bike", "motorcycle", "motorbike", "scooter", "two-wheeler", "two wheeler")):
            default_travel_mode = "TWO_WHEELER"
        elif any(k in tp_low for k in ("local transit", "public transit", "bus", "train", "rail", "metro", "shared rides", "flight", "fly")):
            default_travel_mode = "TRANSIT"
        elif "walk" in tp_low:
            default_travel_mode = "WALK"

        origin_travel = (
            await asyncio.to_thread(
                compute_origin_travel,
                effective_origin_loc,
                destination,
                dest_coords=doc_coords,
                travel_mode=default_travel_mode,
            )
            if effective_origin_loc
            else None
        )
        if origin_travel:
            requirements["origin_travel_summary"] = origin_travel.get("summary_line")
            requirements["origin_distance_km"] = origin_travel.get("distance_km")

        # Use semantic retrieval + explicit structured local Places & Weather summary
        retrieved_chunks = await asyncio.to_thread(retrieve_context, prompt, vector_store, top_k=10)
        rag_text = "\n\n".join(f"[{c.section}] {c.title}\n{c.content}" for c in retrieved_chunks)

        # Explicitly inject verified nearby sights, food spots (nearby/route/breaks), and live weather
        extra_blocks = []
        attractions_list = getattr(document, "attractions", None)
        if isinstance(attractions_list, list) and attractions_list:
            att_lines = [
                f"- {a.get('name')} (~{a.get('distance_km', '?')} km away, {a.get('description', 'Local sight')})"
                for a in attractions_list[:8]
                if isinstance(a, dict)
            ]
            if att_lines:
                extra_blocks.append("[VERIFIED NEARBY SIGHTS]\n" + "\n".join(att_lines))

        fs = getattr(document, "food_spots", None)
        if isinstance(fs, dict):
            for label, key in [
                ("NEARBY & POPULAR FOOD SPOTS", "nearby_trendy"),
                ("FOOD SPOTS ALONG ROUTE", "along_route"),
                ("QUICK BREAK & TEA/SNACK STOPS", "break_spots"),
            ]:
                items = fs.get(key)
                if isinstance(items, list) and items:
                    f_lines = [
                        f"- {r.get('name')} (~{r.get('distance_km', '?')} km away, ★ {r.get('rating', '-')}, {r.get('address', '')})"
                        for r in items[:5]
                        if isinstance(r, dict)
                    ]
                    if f_lines:
                        extra_blocks.append(f"[{label}]\n" + "\n".join(f_lines))

        weather_raw = getattr(document, "weather", None)
        weather_list = weather_raw if isinstance(weather_raw, list) else []
        if weather_list:
            w0 = weather_list[0]
            extra_blocks.append(
                f"[LIVE WEATHER]\nCondition: {w0.get('condition')}, Temp: {w0.get('temperature_c')}°C, Wind: {w0.get('wind_kmph')} km/h, Precipitation: {w0.get('precipitation_prob')}"
            )

        extra_blocks.append(
            f"[SEASONAL CONTEXT FOR {seasonal_info['month_name'].upper()}]\nStatus: {seasonal_info['season_label']} ({seasonal_info['suitability']})\nAdvisory: {seasonal_info['advisory']}"
        )
        if origin_travel or requirements.get("transport_preference"):
            orig_lines = []
            if origin_travel:
                orig_lines.append(f"Journey from Hometown: {origin_travel['summary_line']} (band: {origin_travel['distance_band']})")
            if requirements.get("transport_preference"):
                orig_lines.append(f"Traveler Selected Transport: {requirements['transport_preference']}")
            orig_lines.append("Plan Day 1 arrival logistics, inter-stop pacing, and practical local tips to match this transport mode.")
            extra_blocks.append("[ORIGIN & TRANSPORTATION CONTEXT]\n" + "\n".join(orig_lines))

        context_str = "\n\n".join(extra_blocks + ([rag_text] if rag_text else []))

        # 5 & 6. Generate destination recommendations & day-wise itinerary
        plan = await asyncio.to_thread(generate_travel_plan, requirements, context_str)

        revision_attempts = 0
        original_versions = []
        validation_result = None

        # Allow 1 revision for heavy trips (>= 7 days) and up to 2 for shorter trips to prevent timeouts
        duration_val = requirements.get("duration_days") or 3
        effective_max_revisions = MAX_REVISION_ATTEMPTS

        while revision_attempts <= effective_max_revisions:
            for d_item in plan.get("itinerary", []):
                if isinstance(d_item, dict) and not d_item.get("travel_mode"):
                    d_item["travel_mode"] = default_travel_mode
            plan = await asyncio.to_thread(augment_plan_with_routes, plan, document)
            plan = augment_plan_with_weather(plan, document, requirements)
            # Multi-constraint RAG evaluation
            validation_result = await asyncio.to_thread(validate_travel_plan, plan, requirements, context_str, document=document)

            if validation_result.is_valid or not validation_result.violations:
                break

            # If hard violations, we need a revision
            logger.warning(f"Plan validation failed with {len(validation_result.violations)} violations. Triggering revision {revision_attempts + 1}.")

            reason = f"Validation failed: {', '.join(validation_result.violations)}"
            persisted_version_num = None

            if db and user_id and trip_id:
                try:
                    existing_versions = crud.get_itinerary_versions(db, trip_id)
                    next_v = max([v.version_number for v in existing_versions], default=0) + 1

                    v_data = schemas.ItineraryVersionCreate(
                        version_number=next_v,
                        revision_reason=reason,
                        is_active=False
                    )
                    v_record = crud.create_itinerary_version(db, user_id, trip_id, v_data)

                    for day_plan in plan.get("itinerary", []):
                        i_data = schemas.ItineraryCreate(
                            day_number=day_plan["day"],
                            title=day_plan.get("title", ""),
                            description="\n".join(day_plan.get("activities", [])),
                            version_id=v_record.id
                        )
                        crud.create_itinerary(db, trip_id, i_data)
                    persisted_version_num = next_v
                except Exception as e:
                    logger.error(f"Failed to persist version: {e}")
                    raise e

            # Preserve original version
            original_versions.append({
                "itinerary": plan.get("itinerary", []),
                "recommendations": plan.get("recommendations", []),
                "revision_reason": reason,
                "version_number": persisted_version_num
            })

            revision_attempts += 1
            if revision_attempts <= effective_max_revisions:
                # Add validation result to requirements for revision
                rev_reqs = dict(requirements)
                rev_reqs["previous_violations"] = validation_result.violations
                plan = await asyncio.to_thread(generate_travel_plan, rev_reqs, context_str)

        itinerary = plan.get("itinerary", [])

        final_version_num = None
        if db and user_id and trip_id:
            try:
                existing_versions = crud.get_itinerary_versions(db, trip_id)
                next_v = max([v.version_number for v in existing_versions], default=0) + 1
                reason = "Initial generated plan" if revision_attempts == 0 else "Revised generated plan"

                v_data = schemas.ItineraryVersionCreate(
                    version_number=next_v,
                    revision_reason=reason,
                    is_active=True
                )
                v_record = crud.create_itinerary_version(db, user_id, trip_id, v_data)

                for day_plan in itinerary:
                    i_data = schemas.ItineraryCreate(
                        day_number=day_plan["day"],
                        title=day_plan.get("title", ""),
                        description="\n".join(day_plan.get("activities", [])),
                        version_id=v_record.id
                    )
                    crud.create_itinerary(db, trip_id, i_data)
                final_version_num = next_v
            except Exception as e:
                logger.error(f"Failed to persist final version: {e}")
                raise e

        if effective_origin_loc:
            requirements["origin_location"] = effective_origin_loc
            requirements["home_location"] = effective_origin_loc

        # Ensure duration_days and group_size are accurately reflected in requirements
        if not requirements.get("duration_days") and itinerary:
            requirements["duration_days"] = len(itinerary)
        if not requirements.get("group_size"):
            requirements["group_size"] = group_size or 1

        currency = requirements.get("budget_currency") or home_currency or "USD"
        requirements["budget_currency"] = currency
        budget = requirements.get("budget_amount")

        # 7. Generate B2B Quote
        effective_group_size = requirements.get("group_size") or group_size or 1
        quote = await asyncio.to_thread(
            generate_quote,
            itinerary=itinerary,
            group_size=effective_group_size,
            markup_percentage=markup_percentage,
            currency=currency,
            budget=budget,
            transport_preference=requirements.get("transport_preference"),
            origin_distance_km=origin_travel.get("distance_km") if origin_travel else None,
        )

        from ai.validator import apply_quote_evaluation
        validation_result = apply_quote_evaluation(validation_result, quote, requirements)

        # 8. Curated hotel options from Google Places document (never auto-selected)
        from ai.nlp_utils import contains_any_term as _contains_any_term
        no_stay_phrases = (
            "no stay", "no hotel", "don't want stay", "dont want stay",
            "don't need stay", "dont need stay", "friend's house", "friends house",
            "staying with friend", "staying at friend", "own place", "day trip",
            "without stay", "not staying", "skip stay"
        )
        needs_stay = not _contains_any_term(prompt or "", no_stay_phrases)

        hotel_options = []
        raw_hotels = getattr(document, "hotels", []) or []
        default_hotel_images = [
            "https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=800&auto=format&fit=crop",
            "https://images.unsplash.com/photo-1582719508461-905c673771fd?q=80&w=800&auto=format&fit=crop",
            "https://images.unsplash.com/photo-1571896349842-33c89424de2d?q=80&w=800&auto=format&fit=crop",
            "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?q=80&w=800&auto=format&fit=crop",
        ]
        vibes = ["Lakefront Hotel", "Quiet Pine Villa", "Mountain Guesthouse", "Central Boutique Stay"]

        base_nightly = quote.get("itemized_breakdown", {}).get("accommodation", {}).get("rate_per_night") or 1800
        multipliers = [1.0, 1.25, 0.85, 1.5]

        for i, h in enumerate(raw_hotels[:4]):
            h_rate = round(base_nightly * multipliers[i % len(multipliers)])
            hotel_options.append({
                "id": f"hotel-{i+1}",
                "name": h.get("name", f"Stay {i+1}"),
                "rating": h.get("rating", 4.5),
                "reviews_count": h.get("user_rating_count", 340),
                "address": h.get("address", f"{destination}"),
                "description": h.get("description") or f"Comfortable stay with great local charm in {destination}.",
                "vibe": vibes[i % len(vibes)],
                "price_per_night": h_rate,
                "image": h.get("image") or default_hotel_images[i % len(default_hotel_images)],
                "latitude": h.get("latitude"),
                "longitude": h.get("longitude"),
                "distance_km": h.get("distance_km"),
                "selected": False
            })

        if not hotel_options:
            hotel_options = [
                {
                    "id": "hotel-1",
                    "name": f"The {destination} Grand Hotel",
                    "rating": 4.8,
                    "reviews_count": 1240,
                    "address": f"Scenic Ridge, {destination}",
                    "description": f"Classic heritage hotel with garden views, walkable location, and friendly staff.",
                    "vibe": "Heritage Comfort",
                    "price_per_night": round(base_nightly),
                    "image": default_hotel_images[0],
                    "selected": False
                },
                {
                    "id": "hotel-2",
                    "name": f"Villa Retreat {destination}",
                    "rating": 4.6,
                    "reviews_count": 780,
                    "address": f"Promenade Path, {destination}",
                    "description": f"Quiet boutique villa tucked among trees with great breakfasts and fresh air.",
                    "vibe": "Quiet Boutique Villa",
                    "price_per_night": round(base_nightly * 1.15),
                    "image": default_hotel_images[1],
                    "selected": False
                },
                {
                    "id": "hotel-3",
                    "name": f"{destination} Valley Guesthouse",
                    "rating": 4.5,
                    "reviews_count": 420,
                    "address": f"Upper Lake Road, {destination}",
                    "description": f"Warm, family-run guesthouse with homemade breakfast and relaxed views.",
                    "vibe": "Cozy Homestay",
                    "price_per_night": round(base_nightly * 0.8),
                    "image": default_hotel_images[2],
                    "selected": False
                }
            ]

        # Since stays are optional and never auto-selected upfront, start accommodation at 0 until picked
        if isinstance(quote.get("base_costs"), dict):
            dining_c = quote["base_costs"].get("dining", 0)
            trans_c = quote["base_costs"].get("transport", 0)
            acts_c = quote["base_costs"].get("activities", 0)
            new_base = dining_c + trans_c + acts_c
            m_pct = quote.get("commission", {}).get("markup_percentage", markup_percentage)
            m_amt = round(new_base * (m_pct / 100.0), 2)
            new_total = round(new_base + m_amt, 2)
            quote["base_costs"]["accommodation"] = 0
            quote["base_costs"]["total_base"] = new_base
            quote["base_cost"] = new_base
            quote["commission"] = {"markup_percentage": m_pct, "amount": m_amt}
            quote["markup_amount"] = m_amt
            quote["total_client_price"] = new_total
            quote["total_price"] = new_total
            quote["per_person"] = round(new_total / max(effective_group_size, 1), 2)
            quote["per_day"] = round(new_total / max(len(itinerary), 1), 2)
            if isinstance(quote.get("itemized_breakdown"), dict) and isinstance(quote["itemized_breakdown"].get("accommodation"), dict):
                quote["itemized_breakdown"]["accommodation"]["subtotal"] = 0
            if new_base > 0:
                quote["expense_distribution"] = {
                    "accommodation_pct": 0,
                    "dining_pct": round((dining_c / new_base) * 100),
                    "transport_pct": round((trans_c / new_base) * 100),
                    "activities_pct": round((acts_c / new_base) * 100),
                }

        food_spots = getattr(document, "food_spots", {}) or {}
        coords = (document.metadata or {}).get("coordinates")
        map_data = {
            "center": coords,
            "destination": destination,
            "origin_travel": origin_travel,
            "attractions": [
                {
                    "name": a.get("name"),
                    "address": a.get("address"),
                    "rating": a.get("rating"),
                    "latitude": a.get("latitude"),
                    "longitude": a.get("longitude"),
                    "distance_km": a.get("distance_km"),
                    "category": "attraction",
                }
                for a in (getattr(document, "attractions", []) or [])[:8]
                if a.get("latitude") is not None and a.get("longitude") is not None
            ],
            "food_spots": [
                {
                    "name": r.get("name"),
                    "address": r.get("address"),
                    "rating": r.get("rating"),
                    "latitude": r.get("latitude"),
                    "longitude": r.get("longitude"),
                    "distance_km": r.get("distance_km"),
                    "category": "food",
                }
                for r in (
                    (food_spots.get("nearby_trendy") or [])
                    + (food_spots.get("along_route") or [])
                    + (food_spots.get("break_spots") or [])
                )[:12]
                if r.get("latitude") is not None and r.get("longitude") is not None
            ],
            "hotels": [
                {
                    "name": h.get("name"),
                    "address": h.get("address"),
                    "rating": h.get("rating"),
                    "latitude": h.get("latitude"),
                    "longitude": h.get("longitude"),
                    "distance_km": h.get("distance_km"),
                    "category": "stay",
                }
                for h in hotel_options
                if h.get("latitude") is not None and h.get("longitude") is not None
            ],
        }

        # Extract live weather summary
        weather_summary = None
        raw_weather = getattr(document, "weather", []) or []
        if raw_weather:
            current_w = raw_weather[0]
            weather_summary = {
                "condition": current_w.get("condition", "Partly Cloudy"),
                "temperature_c": current_w.get("temperature_c", 22),
                "wind_kmph": current_w.get("wind_kmph", 8),
                "precipitation": current_w.get("precipitation_prob", "0mm"),
                "forecast_date": current_w.get("forecast_date", "current"),
                "tip": f"Mild weather in {destination}. Comfortable for daytime sightseeing; light layers recommended for evenings."
            }

        # 9. Return final travel plan
        return {
            "extracted_requirements": requirements,
            "recommendations": plan.get("recommendations", []),
            "itinerary": itinerary,
            "travel_chat_context": context_str,
            "quote": quote,
            "validation": validation_result,
            "revision_attempts": revision_attempts,
            "original_versions": original_versions,
            "final_version_number": final_version_num,
            "hotel_options": hotel_options,
            "weather_summary": weather_summary,
            "seasonal_info": seasonal_info,
            "origin_travel": origin_travel,
            "destination_overview": getattr(document, "overview", ""),
            "needs_stay": needs_stay,
            "food_spots": food_spots,
            "map_data": map_data,
            "cover_image": (document.metadata or {}).get("cover_image"),
        }
    finally:
        vector_store.clear()
