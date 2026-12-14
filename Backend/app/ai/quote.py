import json
import logging
from ai.provider import ai_provider
from typing import List, Dict, Any

logger = logging.getLogger(__name__)

def generate_quote(
    itinerary: List[Dict[str, Any]],
    group_size: int = 1,
    markup_percentage: float = 10.0,
    currency: str = "USD",
    budget: float = None,
    transport_preference: str = None,
    origin_distance_km: float = None,
) -> Dict[str, Any]:
    """
    Generate a B2B pricing quote for an itinerary.
    Output must clearly separate base supplier costs from the agent's commission.
    """
    tp_low = (transport_preference or "").lower()
    is_standard_tier = any(
        k in tp_low for k in ("local transit", "public transit", "shared", "bus", "train", "rail", "metro", "bike", "scooter", "motorcycle")
    )
    baseline_tier = "standard" if is_standard_tier else "chauffeur"
    transport_hint = f"\nChosen Transport Mode: {transport_preference}." if transport_preference else ""
    if origin_distance_km is not None:
        transport_hint += f" Origin distance from hometown: {round(origin_distance_km)} km."

    system_prompt = (
        "You are VoyageIQ's Expert B2B Pricing Engine powered by Qwen 3.\n"
        "Based on the provided day-by-day itinerary, group size, and agent markup percentage, "
        "estimate the pricing for the trip. Provide a detailed pricing matrix in valid JSON format.\n"
        "IMPORTANT RULES:\n"
        f"1. Currency: Use {currency} as the currency code. "
        + (f"Client budget is {budget} {currency}; scale estimated costs realistically within this budget.\n" if budget else "Keep pricing realistic.\n")
        + "2. Break down the estimated base costs (supplier costs) for accommodations, transport, and activities"
        + (f" respecting transport mode ({transport_preference}).\n" if transport_preference else ".\n")
        + "3. Apply the agent's markup percentage to the total base cost to calculate the agent's commission.\n"
        "4. Calculate the total client price (base cost + commission).\n"
        "5. Output MUST be valid JSON matching this schema exactly:\n"
        "{\n"
        "  \"base_costs\": {\n"
        "    \"accommodation\": 1500,\n"
        "    \"transport\": 500,\n"
        "    \"activities\": 300,\n"
        "    \"total_base\": 2300\n"
        "  },\n"
        "  \"commission\": {\n"
        "    \"markup_percentage\": 10.0,\n"
        "    \"amount\": 230\n"
        "  },\n"
        "  \"total_client_price\": 2530,\n"
        f"  \"currency\": \"{currency}\"\n"
        "}\n"
    )

    messages = [
        {"role": "system", "content": system_prompt},
        {
            "role": "user",
            "content": f"Itinerary:\n{json.dumps(itinerary, indent=2, default=str)}\n\nGroup Size: {group_size}\nMarkup Percentage: {markup_percentage}%\nCurrency: {currency}" + (f"\nBudget: {budget}" if budget else "") + transport_hint
        }
    ]

    try:
        output_text = ai_provider.generate_json(
            messages=messages,
            task_type="fast"
        )
        data = json.loads(output_text)
    except Exception as exc:
        logger.warning("Quote LLM generation fell back to deterministic breakdown: %s", exc)
        data = {}

    if not isinstance(data, dict):
        data = {}

    default_base_by_curr = {
        "INR": 35000, "JPY": 250000, "IDR": 15000000, "KRW": 1800000,
        "VND": 25000000, "LKR": 120000, "THB": 35000, "AED": 7500,
        "SAR": 7500, "QAR": 7500, "MYR": 8000,
    }
    raw_base_costs = data.get("base_costs") if isinstance(data.get("base_costs"), dict) else {}
    total_base = (
        raw_base_costs.get("total_base")
        or (
            (raw_base_costs.get("accommodation") or 0)
            + (raw_base_costs.get("transport") or 0)
            + (raw_base_costs.get("activities") or 0)
        )
        or data.get("base_cost")
        or (round(budget * 0.9, 2) if budget else default_base_by_curr.get((currency or "USD").upper(), 2000))
    )

    duration_days = max(len(itinerary), 1)
    nights = max(duration_days - 1, 1)

    accom_cost = raw_base_costs.get("accommodation") or round(total_base * 0.45, 2)
    dining_cost = raw_base_costs.get("dining") or round(total_base * 0.20, 2)
    trans_cost = raw_base_costs.get("transport") or round(total_base * 0.20, 2)
    acts_cost = raw_base_costs.get("activities") or round(total_base * 0.15, 2)

    # Re-normalize to exact total_base
    calculated_base = accom_cost + dining_cost + trans_cost + acts_cost
    if calculated_base != total_base and calculated_base > 0:
        total_base = calculated_base

    commission_dict = data.get("commission") if isinstance(data.get("commission"), dict) else {}
    markup_pct = commission_dict.get("markup_percentage") or markup_percentage
    markup_amt = commission_dict.get("amount") or round(total_base * (markup_pct / 100.0), 2)
    total_price = data.get("total_client_price") or data.get("total_price") or round(total_base + markup_amt, 2)
    effective_currency = data.get("currency") or currency

    data["base_costs"] = {
        "accommodation": accom_cost,
        "dining": dining_cost,
        "transport": trans_cost,
        "original_transport": trans_cost,
        "baseline_tier": baseline_tier,
        "activities": acts_cost,
        "total_base": total_base,
    }

    # Itemized Breakdown for rich UI
    data["itemized_breakdown"] = {
        "accommodation": {
            "label": "Stays & Hotels",
            "nights": nights,
            "rate_per_night": round(accom_cost / nights, 2),
            "subtotal": accom_cost,
        },
        "dining": {
            "label": "Food & Local Dining",
            "days": duration_days,
            "per_day_per_person": round(dining_cost / (duration_days * max(group_size or 1, 1)), 2),
            "subtotal": dining_cost,
        },
        "transport": {
            "label": "Getting Around & Transfers",
            "days": duration_days,
            "daily_rate": round(trans_cost / duration_days, 2),
            "subtotal": trans_cost,
            "mode_summary": transport_preference,
            "origin_distance_km": origin_distance_km,
        },
        "activities": {
            "label": "Activities & Tickets",
            "subtotal": acts_cost,
            "items": [
                {"name": "Viewpoints, boat rides & entry passes", "amount": round(acts_cost * 0.45, 2)},
                {"name": "Parks, gardens & nature walks", "amount": round(acts_cost * 0.35, 2)},
                {"name": "Local tastings & cultural stops", "amount": round(acts_cost * 0.20, 2)},
            ]
        },
        "concierge": {
            "label": "Planning Fee & 24/7 Trip Support",
            "markup_percentage": markup_pct,
            "subtotal": markup_amt,
        }
    }

    # Expense percentage distribution for progress bars
    if total_base > 0:
        data["expense_distribution"] = {
            "accommodation_pct": round((accom_cost / total_base) * 100),
            "dining_pct": round((dining_cost / total_base) * 100),
            "transport_pct": round((trans_cost / total_base) * 100),
            "activities_pct": round((acts_cost / total_base) * 100),
        }
    else:
        data["expense_distribution"] = {
            "accommodation_pct": 45,
            "dining_pct": 20,
            "transport_pct": 20,
            "activities_pct": 15,
        }

    data["commission"] = {
        "markup_percentage": markup_pct,
        "amount": markup_amt,
    }
    data["total_client_price"] = total_price
    data["total_price"] = total_price
    data["base_cost"] = total_base
    data["markup_percentage"] = markup_pct
    data["markup_amount"] = markup_amt
    data["currency"] = effective_currency
    data["duration_days"] = duration_days
    data["per_person"] = round(total_price / max(group_size or 1, 1), 2)
    data["per_day"] = round(total_price / max(duration_days, 1), 2)
    if "includes" not in data or not isinstance(data["includes"], list):
        data["includes"] = [
            "Handpicked accommodations",
            "Curated daily activities & entry tickets",
            "Local ground transportation coordination",
            "Dedicated 24/7 travel concierge support",
        ]

    return data

