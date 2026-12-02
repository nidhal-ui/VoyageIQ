import logging
import httpx
import re
from typing import Optional

logger = logging.getLogger(__name__)

async def get_destination_wikipedia(destination: str) -> Optional[dict]:
    """
    Fetch Wikipedia REST summary for a destination.
    """
    logger.info("Wikipedia request started.")
    try:
        url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{destination}"
        headers = {"User-Agent": "VoyageIQ/1.0 (contact@voyageiq.com)"}

        async with httpx.AsyncClient(headers=headers) as client:
            response = await client.get(url, timeout=10.0)
            response.raise_for_status()
            logger.info("Wikipedia page found.")

            data = response.json()

        extract = data.get("extract")
        if not extract:
            logger.warning(f"Wikipedia summary empty for {destination}")
            return None

        logger.info("Overview extracted.")

        history = None
        try:
            action_url = "https://en.wikipedia.org/w/api.php"
            params = {
                "action": "query",
                "prop": "extracts",
                "explaintext": "1",
                "titles": destination,
                "format": "json"
            }
            async with httpx.AsyncClient(headers=headers) as client:
                res = await client.get(action_url, params=params, timeout=10.0)
                if res.status_code == 200:
                    pages = res.json().get("query", {}).get("pages", {})
                    page_id = list(pages.keys())[0]
                    if page_id != "-1":
                        full_extract = pages[page_id].get("extract", "")
                        match = re.search(r"==\s*History\s*==\n(.*?)(?=\n==\s*|$)", full_extract, re.DOTALL | re.IGNORECASE)
                        if match:
                            history = match.group(1).strip()
        except Exception as e:
            logger.warning(f"Failed to fetch history for {destination}: {e}")

        if history:
            logger.info("History extracted.")
        else:
            logger.info("History unavailable.")

        import time
        import os
        fetched_at = time.time()
        ttl = float(os.getenv("RAG_TTL_SECONDS", "86400"))

        return {
            "overview": extract,
            "overview_provenance": {
                "source_type": "Wikipedia",
                "source_id": destination,
                "destination": destination,
                "entity_type": "destination_overview",
                "fetched_at": fetched_at,
                "expires_at": fetched_at + ttl
            },
            "history": history if history is not None else "",
            "history_provenance": {
                "source_type": "Wikipedia",
                "source_id": destination,
                "destination": destination,
                "entity_type": "destination_history",
                "fetched_at": fetched_at,
                "expires_at": fetched_at + ttl
            }
        }

    except httpx.HTTPStatusError as e:
        logger.warning(f"Wikipedia page not found or unavailable for {destination}: {e.response.status_code}")
        return None
    except Exception as e:
        logger.warning(f"Failed to fetch Wikipedia data for {destination}: {e}")
        return None
