
import logging
from typing import List
import os

logger = logging.getLogger(__name__)

from ai.provider import ai_provider
from pydantic import BaseModel

from rag.chunker import DocumentChunk




class EmbeddedChunk(BaseModel):
    """A semantic chunk together with its embedding vector."""

    chunk: DocumentChunk
    embedding: List[float]


# -------------------------------------------------------
# Embedding Generation
# -------------------------------------------------------

def generate_embedding(text: str) -> List[float]:
    """
    Generate an embedding vector for a single piece of text.
    """

    vectors = ai_provider.embed_text(
        contents=[text],
    )

    return vectors[0]


def embed_document_chunks(chunks: List[DocumentChunk]) -> List[EmbeddedChunk]:
    """
    Generate embeddings for every semantic chunk.
    """

    texts = [chunk.content for chunk in chunks]
    if not texts:
        return []

    vectors = ai_provider.embed_text(
        contents=texts,
    )

    embedded_chunks: List[EmbeddedChunk] = []

    for chunk, vector in zip(chunks, vectors):
        embedded_chunks.append(
            EmbeddedChunk(
                chunk=chunk,
                embedding=vector,
            )
        )

    logger.info(f"Number of embeddings generated: {len(embedded_chunks)}")
    return embedded_chunks


# -------------------------------------------------------
# Grounded Response Generation
# -------------------------------------------------------

GROUNDING_SYSTEM_PROMPT = """
You are VoyageIQ's Expert AI Travel Architect.

Your role is to assist clients and travel agents with insightful, inspiring, and factual travel guidance grounded strictly on the provided destination context.

STRICT GUIDELINES:
1. Grounding: Answer using ONLY the verified facts from the destination context. Do not invent facts, fabricate ratings, or hallucinate places not present in the context. If something is missing from the context, state it gracefully.
2. Natural, Human Conversation: Write warmly and practically, like a well-traveled friend giving honest recommendations. Avoid cliché AI phrasing (never use words like "bespoke", "atelier", "curated", "tapestry", "nestled", or "culinary delights").
   - NEVER output raw markdown tables, pipe-delimited grids (|---|---|), or raw database dumps.
   - When presenting places or recommendations, use clean, readable bullet points (e.g. "• **Place Name** — Description").
3. Confidential Sources & Clean Output: NEVER cite or print internal system source names like "(from Wikipedia)", "(from Google Places API)", "(Source: ...)", or timestamps. Seamlessly blend the information into natural, engaging travel descriptions.
4. Practical Travel Focus: Highlight what a place actually feels like, what's worth seeing, local food, and real tips. Avoid dumping dry census statistics, exact land areas, or technical metadata unless explicitly asked.
5. Conciseness: Keep responses well-structured, warm, and easy to read within a chat interface.
"""


def generate_grounded_response(
    query: str,
    retrieved_chunks: List[DocumentChunk],
    chat_history: List[dict] = None,
    extra_context: str = None,
) -> str:
    """
    Generate a response grounded on retrieved RAG chunks and live trip context.
    """

    context_parts = [
        f"[{chunk.section}] {chunk.title} (Source: {chunk.source_type}, Freshness: {chunk.freshness})\n{chunk.content}"
        for chunk in retrieved_chunks
    ]
    if extra_context:
        context_parts.append(extra_context)
    context = "\n\n".join(context_parts)

    messages = [
        {"role": "system", "content": GROUNDING_SYSTEM_PROMPT},
    ]

    # Clean and handle chat history and summarization
    clean_history = [
        {"role": m.get("role", "user"), "content": m.get("content", "")}
        for m in (chat_history or [])
        if m.get("role") in ("user", "assistant") and m.get("content")
    ]
    if clean_history:
        history_limit = int(os.getenv("CHAT_HISTORY_TOKEN_LIMIT", "16000"))
        token_count = ai_provider.count_tokens(clean_history)
        # Only summarize older turns if conversation genuinely exceeds the high context budget
        if history_limit > 0 and token_count > history_limit and len(clean_history) > 6:
            logger.info(f"Chat history ({token_count} tokens) exceeded {history_limit}; summarizing older turns.")
            older_turns = clean_history[:-6]
            recent_turns = clean_history[-6:]
            try:
                summary_prompt = "Summarize the key points and context of the following chat history concisely:"
                summary_msgs = (
                    [{"role": "system", "content": summary_prompt}]
                    + older_turns
                    + [{"role": "user", "content": "Please provide a concise summary of the conversation above."}]
                )
                summary = ai_provider.generate_text(summary_msgs, task_type="fast")
                messages.append({"role": "system", "content": f"Previous conversation summary: {summary}"})
            except Exception as e:
                logger.warning(f"Older history summarization skipped due to error: {e}")
            messages.extend(recent_turns)
        else:
            messages.extend(clean_history)

    messages.append({"role": "user", "content": f"Destination Context:\n{context}\n\nQuestion: {query}"})

    response_text = ai_provider.generate_text(
        messages=messages,
        task_type="heavy"
    )

    logger.info("Chat response generated successfully.")
    return response_text


def apply_chat_itinerary_edit(
    query: str,
    current_itinerary: List[dict],
    destination: str,
    places_context: str,
    chat_history: List[dict] = None,
) -> dict:
    """
    Agentic itinerary editor: modifies the user's current itinerary according to
    their chat instruction using verified local places from the RAG document.
    Returns {"updated_itinerary": [...], "reply": "..."}.
    """
    import json

    system_prompt = (
        f"You are VoyageIQ's Agentic Trip Planner for {destination}.\n"
        "The traveler wants to update their current day-by-day itinerary.\n"
        "Use ONLY verified real places from the destination context (or keep existing valid stops).\n"
        "Keep every activity formatted with a clear timestamp (e.g., '09:30 AM - ...') and natural, practical tips.\n"
        "Return ONLY valid JSON matching:\n"
        "{\n"
        '  "reply": "Friendly 1-2 sentence confirmation explaining what you changed",\n'
        '  "updated_itinerary": [\n'
        '    {"day": 1, "title": "...", "activities": ["09:30 AM - ..."], "locations": ["Place Name"]}\n'
        "  ]\n"
        "}"
    )

    clean_history = [
        {"role": m.get("role", "user"), "content": m.get("content", "")}
        for m in (chat_history or [])[-6:]
        if m.get("role") in ("user", "assistant") and m.get("content")
    ]
    messages = [{"role": "system", "content": system_prompt}] + clean_history + [
        {
            "role": "user",
            "content": (
                f"Verified Places Context:\n{places_context}\n\n"
                f"Current Itinerary JSON:\n{json.dumps(current_itinerary, default=str)}\n\n"
                f"User Request: {query}"
            ),
        }
    ]
    raw = ai_provider.generate_json(messages=messages, task_type="heavy")
    data = json.loads(raw)
    if not isinstance(data.get("updated_itinerary"), list):
        raise ValueError("Invalid updated_itinerary returned by agentic editor")
    return {
        "updated_itinerary": data["updated_itinerary"],
        "reply": data.get("reply") or "I've updated your itinerary on the right!",
    }
