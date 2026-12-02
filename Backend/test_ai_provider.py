import pytest
from unittest.mock import MagicMock, patch
import time

from app.ai.provider import (
    GeminiProvider, AIProviderError, HealthStatus, FailureCategory
)
from google.genai.errors import APIError

@pytest.fixture
def mock_genai_client():
    with patch("app.ai.provider.genai.Client") as mock_client_cls:
        mock_client = MagicMock()
        mock_client_cls.return_value = mock_client
        yield mock_client

@pytest.fixture
def provider(mock_genai_client, monkeypatch):
    monkeypatch.setattr("dotenv.load_dotenv", lambda *args, **kwargs: None)
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.delenv("FAST_MODEL_POOL", raising=False)
    monkeypatch.delenv("SMART_MODEL_POOL", raising=False)
    monkeypatch.delenv("RAG_MODEL_POOL", raising=False)
    monkeypatch.delenv("JSON_MODEL_POOL", raising=False)
    monkeypatch.delenv("EVALUATION_MODEL_POOL", raising=False)
    monkeypatch.delenv("CHAT_MODEL_POOL", raising=False)
    provider = GeminiProvider()
    return provider

def _create_api_error(code, message="Error"):
    err = APIError(message, response_json={})
    err.code = code
    err.message = message
    return err

def test_primary_model_succeeds(provider, mock_genai_client):
    mock_response = MagicMock()
    mock_response.text = "Success!"
    mock_genai_client.models.generate_content.return_value = mock_response

    result = provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
    assert result == "Success!"
    assert mock_genai_client.models.generate_content.call_count == 1

    # Check that model health is recorded as success
    # First model in 'fast' pool is gemini-3.1-flash-lite
    entry = provider.registry.models["gemini-3.1-flash-lite"]
    assert entry.health_status["text"] == HealthStatus.HEALTHY
    assert entry.cooldown_until["text"] == 0

def test_primary_returns_429_fallback(provider, mock_genai_client):
    mock_response = MagicMock()
    mock_response.text = "Success fallback!"

    # First call throws 429 (rate limit), second call succeeds
    mock_genai_client.models.generate_content.side_effect = [
        _create_api_error(429, "Rate limit"),
        mock_response
    ]

    result = provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
    assert result == "Success fallback!"
    assert mock_genai_client.models.generate_content.call_count == 2

    # Check first model is RATE_LIMITED
    entry1 = provider.registry.models["gemini-3.1-flash-lite"]
    assert entry1.health_status["text"] == HealthStatus.RATE_LIMITED
    assert entry1.cooldown_until["text"] > time.time()
    assert entry1.failure_category["text"] == FailureCategory.RATE_LIMIT

def test_primary_returns_rpd_quota_error(provider, mock_genai_client):
    mock_response = MagicMock()
    mock_response.text = "Success fallback!"

    # First call throws quota 429
    mock_genai_client.models.generate_content.side_effect = [
        _create_api_error(429, "You exceeded your current quota"),
        mock_response
    ]

    result = provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
    assert result == "Success fallback!"

    entry1 = provider.registry.models["gemini-3.1-flash-lite"]
    assert entry1.health_status["text"] == HealthStatus.QUOTA_EXHAUSTED
    assert entry1.failure_category["text"] == FailureCategory.DAILY_QUOTA
    assert entry1.cooldown_until["text"] > time.time() + 1000 # Long cooldown

def test_quarantined_model_skipped_next_request(provider, mock_genai_client):
    # Set first model to Quota Exhausted
    entry1 = provider.registry.models["gemini-3.1-flash-lite"]
    entry1.health_status["text"] = HealthStatus.QUOTA_EXHAUSTED
    entry1.cooldown_until["text"] = time.time() + 86400

    mock_response = MagicMock()
    mock_response.text = "Success!"
    mock_genai_client.models.generate_content.return_value = mock_response

    provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

    # Should use gemini-3.5-flash-lite (2nd in fast pool) directly
    call_args = mock_genai_client.models.generate_content.call_args[1]
    assert call_args["model"] == "gemini-3.5-flash-lite"
    assert mock_genai_client.models.generate_content.call_count == 1

def test_primary_returns_503(provider, mock_genai_client):
    mock_response = MagicMock()
    mock_response.text = "Success fallback!"

    mock_genai_client.models.generate_content.side_effect = [
        _create_api_error(503, "High demand"),
        mock_response
    ]

    result = provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
    assert result == "Success fallback!"

    entry1 = provider.registry.models["gemini-3.1-flash-lite"]
    assert entry1.health_status["text"] == HealthStatus.TEMPORARILY_UNAVAILABLE
    assert entry1.failure_category["text"] == FailureCategory.HIGH_DEMAND

def test_primary_returns_500_502(provider, mock_genai_client):
    mock_response = MagicMock()
    mock_response.text = "Success fallback!"

    mock_genai_client.models.generate_content.side_effect = [
        _create_api_error(502, "Bad Gateway"),
        mock_response
    ]

    result = provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
    assert result == "Success fallback!"

def test_token_generation_completion_failure(provider, mock_genai_client):
    mock_response_empty = MagicMock()
    mock_response_empty.text = None # Empty generation

    mock_response_success = MagicMock()
    mock_response_success.text = "Success fallback!"

    mock_genai_client.models.generate_content.side_effect = [
        mock_response_empty,
        mock_response_success
    ]

    result = provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
    assert result == "Success fallback!"
    assert mock_genai_client.models.generate_content.call_count == 2

    entry1 = provider.registry.models["gemini-3.1-flash-lite"]
    assert entry1.failure_category["text"] == FailureCategory.GENERATION_FAILURE

def test_structured_json_failure(provider, mock_genai_client):
    # Only models that support json should be in the pool when require_json=True
    # Let's say we set the first one to NOT support JSON
    provider.registry.models["gemini-3.6-flash"].supports_structured_json = False

    mock_response = MagicMock()
    mock_response.text = '{"success": true}'
    mock_genai_client.models.generate_content.return_value = mock_response

    # "requirement_extraction" pool starts with gemini-3.6-flash
    result = provider.generate_json([{"role": "user", "content": "hi"}])

    # Should skip 3.6-flash and use the next one in the pool which is gemini-3.5-flash
    call_args = mock_genai_client.models.generate_content.call_args[1]
    assert call_args["model"] == "gemini-3.5-flash"
    assert result == '{"success": true}'

def test_max_model_attempts_respected(provider, mock_genai_client):
    provider.registry.max_attempts = 2

    # Make all calls fail
    mock_genai_client.models.generate_content.side_effect = _create_api_error(503, "High demand")

    with pytest.raises(AIProviderError, match="All 2 fallback attempts failed"):
        provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

    assert mock_genai_client.models.generate_content.call_count == 2

def test_all_compatible_models_fail(provider, mock_genai_client):
    mock_genai_client.models.generate_content.side_effect = _create_api_error(503, "High demand")

    with pytest.raises(AIProviderError):
        provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

def test_temporary_cooldown_expires(provider, mock_genai_client):
    entry1 = provider.registry.models["gemini-3.1-flash-lite"]
    entry1.health_status["text"] = HealthStatus.RATE_LIMITED
    entry1.cooldown_until["text"] = time.time() - 10 # expired 10 seconds ago

    mock_response = MagicMock()
    mock_response.text = "Success!"
    mock_genai_client.models.generate_content.return_value = mock_response

    provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

    # Should use gemini-3.1-flash-lite because cooldown expired
    call_args = mock_genai_client.models.generate_content.call_args[1]
    assert call_args["model"] == "gemini-3.1-flash-lite"
    assert entry1.health_status["text"] == HealthStatus.HEALTHY

def test_daily_quota_quarantine_remains_active(provider, mock_genai_client):
    entry1 = provider.registry.models["gemini-3.1-flash-lite"]
    entry1.health_status["text"] = HealthStatus.QUOTA_EXHAUSTED
    entry1.cooldown_until["text"] = time.time() + 3600 # active for 1 hour

    mock_response = MagicMock()
    mock_response.text = "Success!"
    mock_genai_client.models.generate_content.return_value = mock_response

    provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

    # Should SKIP gemini-3.1-flash-lite
    call_args = mock_genai_client.models.generate_content.call_args[1]
    assert call_args["model"] != "gemini-3.1-flash-lite"

def test_embedding_code_remains_unchanged(provider, mock_genai_client):
    mock_emb_response = MagicMock()
    mock_emb_result = MagicMock()
    mock_emb_result.values = [0.1, 0.2]
    mock_emb_response.embeddings = [mock_emb_result]
    mock_genai_client.models.embed_content.return_value = mock_emb_response

    result = provider.embed_text(["test"])
    assert result == [[0.1, 0.2]]

    call_args = mock_genai_client.models.embed_content.call_args[1]
    assert call_args["model"] == provider.embedding_model

def test_task_specific_pools_are_respected(provider, mock_genai_client):
    mock_response = MagicMock()
    mock_response.text = "Success!"
    mock_genai_client.models.generate_content.return_value = mock_response

    provider.generate_text([{"role": "user", "content": "hi"}], task_type="rag_grounded_answer")

    # "rag_grounded_answer" pool starts with gemini-3.6-flash
    call_args = mock_genai_client.models.generate_content.call_args[1]
    assert call_args["model"] == "gemini-3.6-flash"

def test_incompatible_model_is_skipped(provider, mock_genai_client):
    provider.registry.models["gemini-3.6-flash"].supports_structured_json = False

    mock_response = MagicMock()
    mock_response.text = '{"success": true}'
    mock_genai_client.models.generate_content.return_value = mock_response

    provider.generate_json([{"role": "user", "content": "hi"}], task_type="requirement_extraction")

    call_args = mock_genai_client.models.generate_content.call_args[1]
    assert call_args["model"] != "gemini-3.6-flash"
