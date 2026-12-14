import json
import logging
import re
import time
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

import schemas
from ai.nlp_utils import contains_any_term, tokenize_words
from ai.provider import ai_provider
from services.seasonal import assess_destination_season

logger = logging.getLogger(__name__)


def _to_epoch_seconds(value: Any) -> float:
    """Safely convert numeric epoch, datetime, or ISO timestamp string into epoch seconds."""
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, datetime):
        return float(value.timestamp())
    if isinstance(value, str):
        try:
            return float(datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp())
        except Exception:
            return 0.0
    if hasattr(value, "timestamp"):
        try:
            return float(value.timestamp())
        except Exception:
            return 0.0
    return 0.0


def _collect_grounding_corpus(document: Any, context: str, destination: str = "") -> List[str]:
    """Collect verified place/entity names from the RAG DestinationDocument and context string."""
    entities: List[str] = []
    if destination:
        entities.append(destination)

    if document is not None:
        for attr_list in (
            getattr(document, "attractions", None) or [],
            getattr(document, "restaurants", None) or [],
            getattr(document, "hotels", None) or [],
        ):
            for item in attr_list:
                if isinstance(item, dict) and item.get("name"):
                    entities.append(str(item["name"]))
        fs = getattr(document, "food_spots", None) or {}
        if isinstance(fs, dict):
            for key in ("nearby_trendy", "along_route", "break_spots"):
                for item in (fs.get(key) or []):
                    if isinstance(item, dict) and item.get("name"):
                        entities.append(str(item["name"]))

    # Also extract bulleted "- Place Name (..." lines from structured context_str
    if context:
        for line in context.splitlines():
            line_s = line.strip()
            if line_s.startswith("- "):
                head = line_s[2:].split("(")[0].split("—")[0].strip()
                if 2 <= len(head) <= 90:
                    entities.append(head)

    deduped = list(dict.fromkeys(e.strip() for e in entities if e and e.strip()))
    return deduped


def _is_entity_grounded(place_name: str, corpus_entities: List[str], full_context: str) -> bool:
    """Return True if a planned location is supported by retrieved Places/RAG context."""
    low = (place_name or "").strip().lower()
    if not low:
        return True
    for ent in corpus_entities:
        ent_low = ent.lower()
        if low in ent_low or ent_low in low:
            return True
    p_tokens = set(tokenize_words(place_name, remove_stopwords=True))
    if not p_tokens:
        return True
    for ent in corpus_entities:
        e_tokens = set(tokenize_words(ent, remove_stopwords=True))
        if e_tokens and len(p_tokens.intersection(e_tokens)) >= max(1, min(len(p_tokens), 2)):
            return True
    if full_context:
        ctx_low = full_context.lower()
        matching_tokens = sum(1 for tok in p_tokens if len(tok) > 2 and re.search(rf"(?<!\w){re.escape(tok)}(?!\w)", ctx_low))
        if matching_tokens >= max(1, len(p_tokens) // 2 + 1 if len(p_tokens) > 1 else 1):
            return True
    return False


def _parse_window_bounds_minutes(time_window: str) -> Optional[Tuple[int, int]]:
    """Parse '9 AM - 6 PM' / 'Afternoon to Night (2 PM - 9 PM)' into (start_min, end_min)."""
    if not time_window:
        return None
    matches = re.findall(r"(\d{1,2})(?::(\d{2}))?\s*(am|pm)", time_window, re.IGNORECASE)
    if len(matches) < 2:
        return None

    def _to_mins(h_str: str, m_str: str, ampm: str) -> int:
        h = int(h_str) % 12
        if ampm.lower() == "pm":
            h += 12
        return h * 60 + int(m_str or 0)

    return _to_mins(*matches[0]), _to_mins(*matches[1])


def _extract_activity_minutes(activity_text: str) -> Optional[int]:
    m = re.match(r"^\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b", activity_text or "", re.IGNORECASE)
    if not m:
        return None
    h = int(m.group(1)) % 12
    if m.group(3).lower() == "pm":
        h += 12
    return h * 60 + int(m.group(2) or 0)


def validate_travel_plan(
    plan: Dict[str, Any],
    requirements: Dict[str, Any],
    context: str = "",
    document: Any = None,
) -> schemas.ValidationResult:
    """
    Multi-constraint RAG evaluator covering:
      1. itinerary_completeness
      2. travel_duration
      3. rag_grounding_fidelity
      4. route_and_pacing_feasibility
      5. seasonal_and_weather_suitability
      6. budget_and_stay_alignment
      7. semantic_requirements_and_grounding (LLM critic when available)
    """
    logger.info("Multi-constraint RAG validation started.")

    violations: List[str] = []
    warnings: List[str] = []
    checked_constraints: List[str] = []

    itinerary = plan.get("itinerary", []) or []
    dest = str(requirements.get("destination") or getattr(document, "destination", "") or "").strip()

    # 1. Structural Completeness Constraint
    checked_constraints.append("itinerary_completeness")
    if not itinerary:
        violations.append("Itinerary is empty.")
    else:
        for day in itinerary:
            day_num = day.get("day", "?")
            if not (day.get("title") or "").strip():
                warnings.append(f"Day {day_num} is missing a descriptive title.")
            acts = day.get("activities") or []
            if not acts:
                violations.append(f"Day {day_num} has no activities.")
            elif len(acts) < 2:
                warnings.append(f"Day {day_num} has fewer than 2 planned activities.")

    # 2. Duration Schema Constraint
    req_duration = requirements.get("duration_days")
    if req_duration:
        checked_constraints.append("travel_duration")
        if len(itinerary) != req_duration:
            violations.append(
                f"Itinerary day count ({len(itinerary)}) does not match requested duration ({req_duration})."
            )

    # 3. Quantitative RAG Entity Grounding Constraint
    checked_constraints.append("rag_grounding_fidelity")
    corpus_entities = _collect_grounding_corpus(document, context, destination=dest)
    has_grounding_pool = len(corpus_entities) > (1 if dest else 0)
    checked_locs = 0
    grounded_locs = 0
    ungrounded_names: List[str] = []

    if has_grounding_pool and itinerary:
        for day in itinerary:
            for loc in (day.get("locations") or []):
                loc_clean = str(loc or "").strip()
                if not loc_clean:
                    continue
                checked_locs += 1
                if _is_entity_grounded(loc_clean, corpus_entities, context):
                    grounded_locs += 1
                else:
                    ungrounded_names.append(loc_clean)

    grounding_score = (
        round(grounded_locs / checked_locs, 2)
        if checked_locs > 0
        else (1.0 if not has_grounding_pool else 0.75)
    )
    if ungrounded_names:
        sample = ", ".join(dict.fromkeys(ungrounded_names[:3]))
        if len(corpus_entities) >= 4 and checked_locs >= 2 and grounding_score < 0.25:
            violations.append(
                f"Itinerary locations ({sample}) could not be grounded in verified destination places."
            )
        else:
            warnings.append(f"Some spots need local verification: {sample}.")

    # 4. Route Logistics & Daily Time-Window Pacing Constraint
    checked_constraints.append("route_and_pacing_feasibility")
    tw_bounds = _parse_window_bounds_minutes(str(requirements.get("time_window") or ""))
    out_of_window_count = 0

    for day in itinerary:
        day_num = day.get("day", "?")
        acts = day.get("activities") or []
        locations = day.get("locations") or []
        route_facts = day.get("route_facts") or []

        if len(acts) > 7:
            warnings.append(f"Day {day_num} has {len(acts)} scheduled stops, which may feel rushed.")

        if len(locations) > 1 and len(route_facts) < (len(locations) - 1):
            warnings.append(f"Route data unavailable for some travel segments in Day {day_num}.")

        for route in route_facts:
            if not route:
                continue
            if route.get("distance_meters") is None:
                warnings.append(f"Day {day_num} is missing route distance information.")
            if route.get("duration_seconds") and route["duration_seconds"] > 14400:
                warnings.append(
                    f"Day {day_num} includes a single travel segment exceeding 4 hours ({route['duration_seconds'] // 3600}h)."
                )

        if tw_bounds:
            start_m, end_m = tw_bounds
            for act in acts:
                act_m = _extract_activity_minutes(str(act))
                if act_m is not None and (act_m < start_m - 30 or act_m > end_m + 30):
                    out_of_window_count += 1

    if out_of_window_count > 0:
        warnings.append(
            f"{out_of_window_count} scheduled stop{'s fall' if out_of_window_count != 1 else ' falls'} outside your preferred time window ({requirements.get('time_window')})."
        )

    # 5. Seasonal & Live Weather Suitability Constraint
    checked_constraints.append("seasonal_and_weather_suitability")
    coords = ((getattr(document, "metadata", None) or {}).get("coordinates")) if document else None
    lat = None
    if isinstance(coords, dict):
        lat = coords.get("lat") if coords.get("lat") is not None else coords.get("latitude")
    seasonal_info = assess_destination_season(
        dest,
        start_date=requirements.get("start_date"),
        travel_month=requirements.get("travel_month"),
        latitude=lat,
    ) if dest else None

    if seasonal_info and seasonal_info.get("suitability") in ("caution", "off_season"):
        warnings.append(
            f"Seasonal advisory ({seasonal_info['seasonal_badge']}): {seasonal_info['advisory']}"
        )

    avoid_w = [str(w).lower() for w in (requirements.get("avoid_weather") or []) if w]
    outdoor_risky_terms = ("trek", "hike", "waterfall", "swimming", "boat", "ridge", "cycling", "kayak")
    for day in itinerary:
        day_num = day.get("day", "?")
        weather_fact = day.get("weather_fact")
        if weather_fact:
            exp_ts = _to_epoch_seconds(weather_fact.get("expires_at"))
            if exp_ts > 0 and time.time() > exp_ts:
                warnings.append(f"Weather data for Day {day_num} is stale.")
            cond_low = str(weather_fact.get("condition") or "").lower()
            if avoid_w and any(aw in cond_low for aw in avoid_w):
                violations.append(
                    f"Day {day_num} weather forecast ({weather_fact.get('condition')}) conflicts with avoided weather ({', '.join(avoid_w)})."
                )
            elif any(k in cond_low for k in ("storm", "heavy rain", "thunder")):
                day_text = " ".join(str(a) for a in (day.get("activities") or []))
                if contains_any_term(day_text, outdoor_risky_terms):
                    warnings.append(
                        f"Day {day_num} includes outdoor activities despite forecasted {weather_fact.get('condition')}."
                    )
        else:
            if requirements.get("weather_preference") or requirements.get("avoid_weather"):
                warnings.append(
                    f"Day {day_num} is missing weather data (live forecast unavailable to verify weather preferences)."
                )

    # 6. Budget & Stay Preference Alignment Constraint
    checked_constraints.append("budget_and_stay_alignment")
    if requirements.get("needs_stay") is False:
        overnight_clash = False
        for day in itinerary:
            joined = f"{day.get('title', '')} {' '.join(day.get('activities') or [])}".lower()
            if contains_any_term(joined, ("hotel check-in", "check into hotel", "resort check-in", "overnight stay at hotel")):
                overnight_clash = True
                break
        if overnight_clash:
            warnings.append("Note: itinerary text mentions hotel check-in even though no overnight stay was requested.")

    # 7. Semantic LLM Critic Evaluation (when provider online)
    semantic_reqs: Dict[str, Any] = {}
    for k in [
        "destination", "trip_type", "travel_style", "travel_season",
        "transport_preference", "home_location",
        "budget_amount", "budget_currency", "interests",
        "must_do_activities", "food_preferences", "group_size", "number_of_travelers",
    ]:
        if requirements.get(k):
            semantic_reqs[k] = requirements[k]

    if requirements.get("age_group") == "family" or requirements.get("trip_type") == "family":
        semantic_reqs["family_friendly"] = True

    if semantic_reqs or context:
        checked_constraints.append("semantic_requirements_and_grounding")
        system_prompt = (
            "You are a strict Travel Plan Critic. Validate the generated travel plan against user requirements, seasonal suitability, and retrieved context.\n"
            "Rules:\n"
            "1. Output valid JSON matching: {\"violations\": [\"...\"], \"warnings\": [\"...\"]}\n"
            "2. 'violations': Contradictions with explicit user requirements (wrong destination, wrong day count, contradictory budget scale, missing requested must-do activities).\n"
            "3. 'warnings': Unverified place claims, minor pacing/seasonal mismatches, or weather cautions.\n"
            "4. Check constraints: destination, seasonal fit, travel style, requested activities, time window, and budget realism.\n"
            "5. If there are no violations or warnings, return empty lists."
        )
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Context:\n{context}\n\nRequirements:\n{json.dumps(semantic_reqs, default=str)}\n\nPlan to evaluate:\n{json.dumps(plan, default=str)}"},
        ]
        try:
            output_text = ai_provider.generate_json(messages=messages, task_type="evaluation")
            data = json.loads(output_text)
            if isinstance(data.get("violations"), list):
                violations.extend(str(v) for v in data["violations"] if v)
            if isinstance(data.get("warnings"), list):
                warnings.extend(str(w) for w in data["warnings"] if w)
        except Exception as e:
            logger.warning(f"Semantic validation could not be completed: {e}")
            warnings.append(f"Semantic critic check skipped due to provider limit: {str(e)}")

    dedup_warnings = list(dict.fromkeys(warnings))
    dedup_violations = list(dict.fromkeys(violations))
    is_valid = len(dedup_violations) == 0

    summary = {
        "total_checks": len(checked_constraints),
        "passed_checks": max(0, len(checked_constraints) - len(dedup_violations)),
        "grounding_pct": int(round(grounding_score * 100)),
        "grounded_locations": grounded_locs,
        "checked_locations": checked_locs,
        "seasonal_status": seasonal_info["suitability"] if seasonal_info else "good",
        "seasonal_badge": seasonal_info["seasonal_badge"] if seasonal_info else None,
        "budget_aligned": True,
    }

    logger.info(
        "Validation finished. Constraints checked: %d, Violations: %d, Warnings: %d, Grounding: %s, is_valid: %s",
        len(checked_constraints), len(dedup_violations), len(dedup_warnings), grounding_score, is_valid,
    )

    return schemas.ValidationResult(
        is_valid=is_valid,
        violations=dedup_violations,
        warnings=dedup_warnings,
        checked_constraints=checked_constraints,
        grounding_score=grounding_score,
        constraint_summary=summary,
    )


def apply_quote_evaluation(
    validation_result: Optional[schemas.ValidationResult],
    quote: Optional[Dict[str, Any]],
    requirements: Dict[str, Any],
) -> Optional[schemas.ValidationResult]:
    """Cross-check generated quote total against user's explicit budget ceiling."""
    if validation_result is None or not isinstance(quote, dict):
        return validation_result
    req_budget = requirements.get("budget_amount")
    total_price = quote.get("total_client_price") or quote.get("total_price")
    if req_budget and total_price:
        try:
            ratio = float(total_price) / float(req_budget)
            summary = dict(validation_result.constraint_summary or {})
            if ratio > 1.35:
                curr = requirements.get("budget_currency") or quote.get("currency") or "USD"
                msg = (
                    f"Estimated plan cost ({round(float(total_price)):,} {curr}) exceeds target budget "
                    f"({round(float(req_budget)):,} {curr}); consider budget-friendly stays or local transit."
                )
                if msg not in validation_result.warnings:
                    validation_result.warnings.append(msg)
                summary["budget_aligned"] = False
            else:
                summary["budget_aligned"] = True
            validation_result.constraint_summary = summary
        except Exception:
            pass
    return validation_result
