import logging
import json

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

def augment_plan_with_routes(plan: dict, document) -> dict:
    place_lookup = {}
    for place in document.attractions + document.restaurants + document.hotels:
        name = place.get("name")
        place_id = place.get("id")
        lat = place.get("latitude")
        lng = place.get("longitude")
        if name:
            place_lookup[name.lower()] = {"id": place_id, "location": [lat, lng] if lat and lng else None}

    route_cache = {}

    for day_plan in plan.get("itinerary", []):
        locations = day_plan.get("locations", [])
        route_facts = []
        for i in range(len(locations) - 1):
            origin_name = locations[i].lower()
            dest_name = locations[i+1].lower()

            origin_info = place_lookup.get(origin_name)
            dest_info = place_lookup.get(dest_name)

            if not origin_info or not dest_info:
                continue

            origin_id = origin_info.get("id")
            dest_id = dest_info.get("id")
            travel_mode = day_plan.get("travel_mode", "DRIVE")
            routing_pref = "TRAFFIC_AWARE" if travel_mode == "DRIVE" else None

            cache_key = (origin_id, dest_id, travel_mode, routing_pref)
            if cache_key in route_cache:
                route = route_cache[cache_key]
            else:
                try:
                    route = routes_service.compute_route(
                        origin_id=origin_id,
                        origin_location=origin_info.get("location"),
                        destination_id=dest_id,
                        destination_location=dest_info.get("location"),
                        travel_mode=travel_mode,
                        routing_preference=routing_pref if travel_mode == "DRIVE" else "TRAFFIC_AWARE" # routing_pref is ignored if not DRIVE
                    )
                    route_cache[cache_key] = route
                except Exception as e:
                    logger.warning(f"Route calculation failed: {e}")
                    route = None
                    route_cache[cache_key] = None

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
        weather_fact = None
        if target_date_str and target_date_str in weather_lookup:
            weather_fact = weather_lookup[target_date_str]
        elif not start_date and "current" in weather_lookup:
            pass

        day_plan["weather_fact"] = weather_fact

    return plan

MAX_REVISION_ATTEMPTS = 0

async def plan_trip(
    prompt: str,
    group_size: int = 1,
    markup_percentage: float = 10.0,
    db=None,
    user_id: int = None,
    trip_id: int = None
) -> dict:
    """
    Complete Agentic AI backend workflow for VoyageIQ.
    """
    logger.info("Planner started.")

    # 1. Extract travel requirements
    extracted_data = extract_travel_requirements(prompt)
    requirements = normalize_travel_requirements(extracted_data)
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
    embedded_chunks = embed_document_chunks(chunks)

    vector_store = VectorStore()
    vector_store.add_documents(embedded_chunks)

    try:
        # Extract explicit time window if passed in prompt (e.g. "Time window: 9 AM - 6 PM")
        import re as _re
        tw_match = _re.search(r"Time window:\s*([^\n.]+)", prompt or "", _re.IGNORECASE)
        if tw_match and not requirements.get("time_window"):
            requirements["time_window"] = tw_match.group(1).strip()

        # Use semantic retrieval + explicit structured local Places & Weather summary
        retrieved_chunks = retrieve_context(prompt, vector_store, top_k=10)
        rag_text = "\n\n".join(f"[{c.section}] {c.title}\n{c.content}" for c in retrieved_chunks)

        # Explicitly inject verified nearby sights, food spots (nearby/route/breaks), and live weather
        extra_blocks = []
        attractions_list = getattr(document, "attractions", []) or []
        if attractions_list:
            att_lines = [
                f"- {a.get('name')} (~{a.get('distance_km', '?')} km away, {a.get('description', 'Local sight')})"
                for a in attractions_list[:8]
            ]
            extra_blocks.append("[VERIFIED NEARBY SIGHTS]\n" + "\n".join(att_lines))

        fs = getattr(document, "food_spots", {}) or {}
        for label, key in [
            ("NEARBY & POPULAR FOOD SPOTS", "nearby_trendy"),
            ("FOOD SPOTS ALONG ROUTE", "along_route"),
            ("QUICK BREAK & TEA/SNACK STOPS", "break_spots"),
        ]:
            items = fs.get(key) or []
            if items:
                f_lines = [
                    f"- {r.get('name')} (~{r.get('distance_km', '?')} km away, ★ {r.get('rating', '-')}, {r.get('address', '')})"
                    for r in items[:5]
                ]
                extra_blocks.append(f"[{label}]\n" + "\n".join(f_lines))

        weather_list = getattr(document, "weather", []) or []
        if weather_list:
            w0 = weather_list[0]
            extra_blocks.append(
                f"[LIVE WEATHER]\nCondition: {w0.get('condition')}, Temp: {w0.get('temperature_c')}°C, Wind: {w0.get('wind_kmph')} km/h, Precipitation: {w0.get('precipitation_prob')}"
            )

        context_str = "\n\n".join(extra_blocks + ([rag_text] if rag_text else []))

        # 5 & 6. Generate destination recommendations & day-wise itinerary
        plan = generate_travel_plan(requirements, context_str)

        revision_attempts = 0
        original_versions = []
        validation_result = None

        # Allow 1 revision for heavy trips (>= 7 days) and up to 2 for shorter trips to prevent timeouts
        duration_val = requirements.get("duration_days") or 3
        effective_max_revisions = MAX_REVISION_ATTEMPTS

        while revision_attempts <= effective_max_revisions:
            plan = augment_plan_with_routes(plan, document)
            plan = augment_plan_with_weather(plan, document, requirements)
            # Validate
            validation_result = validate_travel_plan(plan, requirements, context_str)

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
                plan = generate_travel_plan(rev_reqs, context_str)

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

        # Ensure duration_days and group_size are accurately reflected in requirements
        if not requirements.get("duration_days") and itinerary:
            requirements["duration_days"] = len(itinerary)
        if not requirements.get("group_size"):
            requirements["group_size"] = group_size or 1

        currency = requirements.get("budget_currency") or "USD"
        budget = requirements.get("budget_amount")

        # 7. Generate B2B Quote
        effective_group_size = requirements.get("group_size") or group_size or 1
        quote = generate_quote(
            itinerary=itinerary,
            group_size=effective_group_size,
            markup_percentage=markup_percentage,
            currency=currency,
            budget=budget,
        )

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
            "destination_overview": getattr(document, "overview", ""),
            "needs_stay": needs_stay,
            "food_spots": food_spots,
            "map_data": map_data,
            "cover_image": (document.metadata or {}).get("cover_image"),
        }
    finally:
        vector_store.clear()
