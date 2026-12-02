from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

import models
import schemas
from deps import get_current_user, get_db
from ai.planner import extract_travel_requirements
from ai.parser import normalize_travel_requirements
from services.destination_resolver import resolve_destination, suggest_destinations
from rag.document_builder import build_destination_document
from rag.chunker import chunk_destination_document
from rag.generator import embed_document_chunks, generate_grounded_response, apply_chat_itinerary_edit
from rag.vector_store import VectorStore
from rag.retriever import retrieve_context
from ai.orchestrator import plan_trip
from ai.nlp_utils import contains_any_term
from services.personalization import personalization_service
import crud

router = APIRouter(
    prefix="/ai",
    tags=["ai"],
)

@router.post(
    "/planner/extract",
    response_model=schemas.PlannerExtractResponse,
    summary="Extract travel preferences using AI",
)
def extract_preferences(request: schemas.PlannerExtractRequest):
    """
    Accepts a free-text travel prompt and extracts structured travel preferences.
    """
    extracted_data = extract_travel_requirements(
        request.prompt,
        current_destination=request.current_destination,
    )
    normalized_data = normalize_travel_requirements(extracted_data)
    return normalized_data

@router.get(
    "/destinations/resolve",
    response_model=schemas.DestinationResolveResponse,
    summary="Resolve and spellcheck a destination query",
)
def resolve_destination_endpoint(query: str = Query(..., min_length=1)):
    """
    Checks destination spelling and returns canonical destination,
    'did you mean' suggestions, and alternatives.
    """
    return resolve_destination(query)

@router.post(
    "/rag/document",
    response_model=schemas.RAGDocumentResponse,
    summary="Build a comprehensive RAG document for a destination",
)
async def build_rag_document(request: schemas.RAGDocumentRequest):
    """
    Generates a consolidated document about a destination using RAG.
    """
    document_data = await build_destination_document(request.destination)
    return document_data

@router.post(
    "/chat",
    response_model=schemas.ChatbotResponse,
    summary="Travel Chatbot RAG Pipeline",
)
async def travel_chatbot(request: schemas.ChatbotRequest):
    """
    Complete the RAG pipeline to answer user questions about a destination.
    """
    # 2. Build temporary destination document
    document = await build_destination_document(request.destination)

    # 3. Chunk the document
    chunks = chunk_destination_document(document)

    # 4. Generate embeddings
    embedded_chunks = embed_document_chunks(chunks)

    # 5. Store embeddings temporarily in the Vector Store
    vector_store = VectorStore()
    vector_store.add_documents(embedded_chunks)

    try:
        q_text = request.question or ""
        no_stay_requested = contains_any_term(q_text, (
            "no stay", "no hotel", "don't want stay", "dont want stay",
            "friend's house", "friends house", "staying with friend", "skip stay", "day trip"
        ))
        is_weather_or_stay_q = contains_any_term(q_text, (
            "weather", "rain", "temperature", "pack", "packing", "climate",
            "hotel", "hotels", "stay", "stays", "resort", "resorts", "lodging"
        ))
        is_food_request = (not is_weather_or_stay_q) and contains_any_term(q_text, (
            "food", "restaurant", "restaurants", "eat", "eating", "dining",
            "cafe", "cafes", "coffee", "tea", "snack", "snacks",
            "breakfast", "lunch", "dinner", "nearby food", "route food", "break stop", "break stops"
        ))

        # Build structured categorized food response + live itinerary update if requested
        food_spots = getattr(document, "food_spots", {}) or {}
        if is_food_request and (food_spots.get("nearby_trendy") or food_spots.get("along_route") or food_spots.get("break_spots")):
            def _fmt(items):
                lines = []
                for item in items[:4]:
                    dist_txt = f" (~{item['distance_km']} km away)" if item.get("distance_km") is not None else ""
                    rating_txt = f" · ★ {item['rating']}" if item.get("rating") else ""
                    addr_txt = f" — {item['address']}" if item.get("address") else ""
                    lines.append(f"• **{item['name']}**{dist_txt}{rating_txt}{addr_txt}")
                return "\n".join(lines)

            sections = []
            if no_stay_requested:
                sections.append("Got it — I removed the stay selection from your plan.")
            sections.append(f"Here are food spots around **{request.destination}**, grouped for your trip:")
            if food_spots.get("nearby_trendy"):
                sections.append("**1. Nearby & Popular Spots**\n" + _fmt(food_spots["nearby_trendy"]))
            if food_spots.get("along_route"):
                sections.append("**2. Food Spots Along Your Route**\n" + _fmt(food_spots["along_route"]))
            if food_spots.get("break_spots"):
                sections.append("**3. Quick Breaks & Tea/Snack Stops**\n" + _fmt(food_spots["break_spots"]))

            updated_itinerary = None
            if request.current_itinerary:
                nearby_pool = (food_spots.get("nearby_trendy") or []) + (food_spots.get("along_route") or [])
                break_pool = food_spots.get("break_spots") or nearby_pool
                updated_days = []
                for idx, day in enumerate(request.current_itinerary):
                    acts = list(day.get("activities") or [])
                    new_acts = []
                    replaced_meal = False
                    replaced_break = False
                    for a in acts:
                        is_meal_slot = contains_any_term(a, ("restaurant", "lunch", "dinner", "dining", "meal", "eat", "food", "gastronomy", "bistro"))
                        is_break_slot = contains_any_term(a, ("cafe", "café", "coffee", "tea", "snack", "break", "rest"))
                        if is_meal_slot and nearby_pool and not replaced_meal:
                            spot = nearby_pool[idx % len(nearby_pool)]
                            dist_s = f" (~{spot['distance_km']} km away)" if spot.get("distance_km") is not None else ""
                            new_acts.append(f"Meal stop at {spot['name']}{dist_s} — popular nearby local food spot")
                            replaced_meal = True
                        elif is_break_slot and break_pool and not replaced_break:
                            bspot = break_pool[idx % len(break_pool)]
                            dist_b = f" (~{bspot['distance_km']} km away)" if bspot.get("distance_km") is not None else ""
                            new_acts.append(f"Quick tea & rest break at {bspot['name']}{dist_b}")
                            replaced_break = True
                        else:
                            new_acts.append(a)
                    if not replaced_meal and nearby_pool:
                        spot = nearby_pool[idx % len(nearby_pool)]
                        dist_s = f" (~{spot['distance_km']} km away)" if spot.get("distance_km") is not None else ""
                        new_acts.append(f"Lunch / dinner at {spot['name']}{dist_s}")
                    if not replaced_break and break_pool:
                        bspot = break_pool[idx % len(break_pool)]
                        dist_b = f" (~{bspot['distance_km']} km away)" if bspot.get("distance_km") is not None else ""
                        new_acts.append(f"Short rest & tea break at {bspot['name']}{dist_b}")
                    updated_days.append({**day, "activities": new_acts})
                updated_itinerary = updated_days
                sections.append("I've also updated your day-by-day itinerary on the right with these nearby food and break stops!")

            coords = (document.metadata or {}).get("coordinates")
            updated_map_data = {
                "center": coords,
                "destination": request.destination,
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
            }

            return schemas.ChatbotResponse(
                chatbot_answer="\n\n".join(sections),
                destination=request.destination,
                retrieved_chunks=[],
                clear_selected_stay=True if no_stay_requested else None,
                updated_itinerary=updated_itinerary,
                food_spots=food_spots,
                updated_map_data=updated_map_data,
            )

        # 6. Build structured live context (weather, hotels, sights, and current itinerary)
        extra_lines = []
        if getattr(document, "weather", None):
            w0 = document.weather[0]
            extra_lines.append(
                f"[LIVE WEATHER] Condition: {w0.get('condition')}, Temp: {w0.get('temperature_c')}°C, "
                f"Wind: {w0.get('wind_kmph')} km/h, Precipitation: {w0.get('precipitation_prob')}"
            )
        if getattr(document, "hotels", None):
            hotel_lines = [
                f"- {h.get('name')} (★ {h.get('rating', '-')}, {h.get('address', '')})"
                for h in document.hotels[:6]
            ]
            extra_lines.append("[AVAILABLE STAYS & HOTELS]\n" + "\n".join(hotel_lines))
        if getattr(document, "attractions", None):
            att_lines = [
                f"- {a.get('name')} (~{a.get('distance_km', '?')} km away)"
                for a in document.attractions[:10]
            ]
            extra_lines.append("[LOCAL ATTRACTIONS]\n" + "\n".join(att_lines))
        if request.current_itinerary:
            itin_summary = [
                f"Day {d.get('day')}: {d.get('title')} — {', '.join((d.get('activities') or [])[:4])}"
                for d in request.current_itinerary
            ]
            extra_lines.append("[CURRENT USER ITINERARY]\n" + "\n".join(itin_summary))
        extra_context = "\n\n".join(extra_lines) if extra_lines else None

        # 6b. Agentic itinerary modification when user asks to change/add/remove/reschedule stops
        is_edit_intent = bool(request.current_itinerary) and contains_any_term(q_text, (
            "add", "remove", "replace", "swap", "change", "update", "move", "skip",
            "edit", "reschedule", "earlier", "later", "more relaxed", "fewer"
        )) and not contains_any_term(q_text, ("what", "how", "where", "why", "tell me", "which", "weather", "pack"))

        if is_edit_intent:
            try:
                edit_res = apply_chat_itinerary_edit(
                    query=request.question,
                    current_itinerary=request.current_itinerary,
                    destination=request.destination,
                    places_context=extra_context or "",
                    chat_history=request.chat_history,
                )
                reply_txt = edit_res["reply"]
                if no_stay_requested:
                    reply_txt = "Got it — I've cleared the overnight stay from your plan.\n\n" + reply_txt
                return schemas.ChatbotResponse(
                    chatbot_answer=reply_txt,
                    destination=request.destination,
                    retrieved_chunks=[],
                    clear_selected_stay=True if no_stay_requested else None,
                    updated_itinerary=edit_res["updated_itinerary"],
                )
            except Exception:
                pass

        # 7. Retrieve the Top-K relevant chunks and generate grounded RAG answer
        retrieved_chunks = retrieve_context(request.question, vector_store)

        answer = generate_grounded_response(
            request.question,
            retrieved_chunks,
            request.chat_history,
            extra_context=extra_context,
        )
        if no_stay_requested:
            answer = "Got it — I've cleared the overnight stay from your plan.\n\n" + answer

        chunk_info = [
            schemas.RetrievedChunkInfo(title=c.title, section=c.section)
            for c in retrieved_chunks
        ]

        return schemas.ChatbotResponse(
            chatbot_answer=answer,
            destination=request.destination,
            retrieved_chunks=chunk_info,
            clear_selected_stay=True if no_stay_requested else None,
        )
    finally:
        # 8. Clear the temporary Vector Store
        vector_store.clear()

@router.post(
    "/plan-trip",
    response_model=schemas.PlanTripResponse,
    summary="Agentic AI Trip Planner Workflow",
)
async def plan_trip_endpoint(
    request: schemas.PlanTripRequest,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Executes the full agentic AI workflow to orchestrate a travel plan.
    """
    # Build personalization context
    p_context = personalization_service.build_context(db, current_user.id, request.client_id)

    # Inject context into prompt
    enhanced_prompt = request.prompt
    if p_context.context_str:
        enhanced_prompt = f"Personalization Context: {p_context.context_str}\n\nUser Request: {request.prompt}"

    # Enforce ownership if a trip_id is provided for persistence
    if request.trip_id:
        crud.get_trip(db, request.trip_id, current_user.id)

    return await plan_trip(
        enhanced_prompt,
        group_size=request.group_size,
        markup_percentage=request.markup_percentage,
        db=db,
        user_id=current_user.id,
        trip_id=request.trip_id
    )
