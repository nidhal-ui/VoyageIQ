import pytest
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))
from unittest.mock import patch, MagicMock
from rag.generator import embed_document_chunks, generate_grounded_response, EmbeddedChunk
from rag.chunker import DocumentChunk
from google.genai.errors import APIError

def test_embed_document_chunks_success():
    chunks = [DocumentChunk(chunk_id="1", section="test", title="T", content="C")]
    with patch("rag.generator.ai_provider.embed_text") as mock_embed:
        mock_embed.return_value = [[0.1, 0.2, 0.3]]

        embedded = embed_document_chunks(chunks)
        assert len(embedded) == 1
        assert embedded[0].chunk.chunk_id == "1"
        assert embedded[0].embedding == [0.1, 0.2, 0.3]

def test_embed_document_chunks_empty():
    embedded = embed_document_chunks([])
    assert len(embedded) == 0

def test_generate_grounded_response_chat_history_summary():
    chunks = [DocumentChunk(chunk_id="1", section="sec", title="title", content="context")]
    chat_history = [{"role": "user", "content": "hi"} for _ in range(50)] # fake long history

    with patch("rag.generator.ai_provider.count_tokens") as mock_count, \
         patch("rag.generator.ai_provider.generate_text") as mock_gen:

        mock_count.return_value = 20000 # triggers summary (> 16000 CHAT_HISTORY_TOKEN_LIMIT)

        # generate_text called twice: once for summary, once for response
        mock_gen.side_effect = ["This is a summary", "This is the final response"]

        resp = generate_grounded_response("query", chunks, chat_history)

        assert resp == "This is the final response"
        assert mock_gen.call_count == 2

        # check summary message injection
        final_call_args = mock_gen.call_args[1]["messages"]
        assert any("Previous conversation summary: This is a summary" in m["content"] for m in final_call_args if m["role"] == "system")

def test_generate_grounded_response_no_summary():
    chunks = [DocumentChunk(chunk_id="1", section="sec", title="title", content="context")]
    chat_history = [{"role": "user", "content": "hi"}]

    with patch("rag.generator.ai_provider.count_tokens") as mock_count, \
         patch("rag.generator.ai_provider.generate_text") as mock_gen:

        mock_count.return_value = 100 # no summary
        mock_gen.return_value = "Response"

        resp = generate_grounded_response("query", chunks, chat_history)

        assert resp == "Response"
        assert mock_gen.call_count == 1

        final_call_args = mock_gen.call_args[1]["messages"]
        assert len(final_call_args) == 3 # system, user (history), user (current)
