import logging
import json
from fastapi import HTTPException
import os
import asyncio
from ai.provider import ai_provider
from database import SessionLocal
from models import Review

logger = logging.getLogger(__name__)

async def get_destination_reviews(destination: str) -> dict:
    """
    Aggregates reviews for a destination from the database and uses an LLM
    to summarize them into traveler_insights and travel_tips.
    """
    try:
        def _get_reviews():
            db = SessionLocal()
            try:
                return db.query(Review).filter(Review.destination.ilike(f"%{destination}%")).all()
            except Exception as e:
                logger.warning(f"Review query failed (possibly missing client_id column or table): {e}. Returning empty list.")
                return []
            finally:
                db.close()

        reviews = await asyncio.to_thread(_get_reviews)

        if not reviews:
            combined_text = ""

        # Combine review texts
        combined_text = "\n\n".join([f"Rating: {r.rating}/5\nReview: {r.review_text}" for r in reviews if r.review_text])

        if not combined_text.strip():
            logger.info(f"No reviews found for {destination}. Skipping review summarization.")
            import time
            import os
            fetched_at = time.time()
            ttl = float(os.getenv("RAG_TTL_SECONDS", "86400"))
            return {
                "traveler_insights": [],
                "traveler_insights_provenance": {
                    "source_type": "VoyageIQ Reviews",
                    "source_id": destination,
                    "destination": destination,
                    "entity_type": "traveler_insights",
                    "fetched_at": fetched_at,
                    "expires_at": fetched_at + ttl
                },
                "travel_tips": [],
                "travel_tips_provenance": {
                    "source_type": "VoyageIQ Reviews",
                    "source_id": destination,
                    "destination": destination,
                    "entity_type": "travel_tips",
                    "fetched_at": fetched_at,
                    "expires_at": fetched_at + ttl
                }
            }

        system_prompt = (
            "You are a travel insights engine. Given a list of user reviews for a destination, "
            "summarize the raw reviews into two actionable lists: 'traveler_insights' (general observations) "
            "and 'travel_tips' (practical advice/warnings). Do not return raw reviews. "
            "Return ONLY JSON with 'traveler_insights' and 'travel_tips' keys mapped to lists of strings."
        )

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Destination: {destination}\n\nReviews:\n{combined_text[:4000]}"}
        ]
        completion_text = ai_provider.generate_json(messages=messages, task_type="heavy")

        import time
        import os
        fetched_at = time.time()
        ttl = float(os.getenv("RAG_TTL_SECONDS", "86400"))

        parsed = json.loads(completion_text)
        return {
            "traveler_insights": parsed.get("traveler_insights", []),
            "traveler_insights_provenance": {
                "source_type": "VoyageIQ Reviews",
                "source_id": destination,
                "destination": destination,
                "entity_type": "traveler_insights",
                "fetched_at": fetched_at,
                "expires_at": fetched_at + ttl
            },
            "travel_tips": parsed.get("travel_tips", []),
            "travel_tips_provenance": {
                "source_type": "VoyageIQ Reviews",
                "source_id": destination,
                "destination": destination,
                "entity_type": "travel_tips",
                "fetched_at": fetched_at,
                "expires_at": fetched_at + ttl
            }
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to aggregate reviews for {destination}: {e}")
        return {"traveler_insights": [], "travel_tips": []}
