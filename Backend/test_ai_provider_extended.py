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

def test_primary_returns_400(provider, mock_genai_client):
    mock_response = MagicMock()
    mock_response.text = "Success fallback!"
    mock_genai_client.models.generate_content.side_effect = [
        _create_api_error(400, "Bad Request"),
        mock_response
    ]
    with pytest.raises(AIProviderError):
        provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
    # Candidate 2 must NOT be attempted for permanent 400 error
    assert mock_genai_client.models.generate_content.call_count == 1
    entry1 = provider.registry.models["gemini-3.1-flash-lite"]
    assert entry1.health_status["text"] == HealthStatus.HEALTHY
    assert entry1.cooldown_until["text"] == 0.0

def test_primary_returns_422(provider, mock_genai_client):
    mock_response = MagicMock()
    mock_response.text = "Success fallback!"
    mock_genai_client.models.generate_content.side_effect = [
        _create_api_error(422, "Unprocessable Entity"),
        mock_response
    ]
    with pytest.raises(AIProviderError):
        provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
    # Candidate 2 must NOT be attempted for permanent 422 error
    assert mock_genai_client.models.generate_content.call_count == 1
    entry1 = provider.registry.models["gemini-3.1-flash-lite"]
    assert entry1.health_status["text"] == HealthStatus.HEALTHY
    assert entry1.cooldown_until["text"] == 0.0

def test_primary_returns_401(provider, mock_genai_client):
    mock_response = MagicMock()
    mock_response.text = "Success fallback!"
    mock_genai_client.models.generate_content.side_effect = [
        _create_api_error(401, "Unauthorized"),
        mock_response
    ]
    with pytest.raises(AIProviderError):
        provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
    entry1 = provider.registry.models["gemini-3.1-flash-lite"]
    assert entry1.health_status["text"] == HealthStatus.AUTH_ERROR

def test_primary_returns_404(provider, mock_genai_client):
    mock_response = MagicMock()
    mock_response.text = "Success fallback!"
    mock_genai_client.models.generate_content.side_effect = [
        _create_api_error(404, "Not Found"),
        mock_response
    ]
    result = provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
    assert result == "Success fallback!"
    entry1 = provider.registry.models["gemini-3.1-flash-lite"]
    assert entry1.health_status["text"] == HealthStatus.UNSUPPORTED

def test_primary_returns_unknown_error(provider, mock_genai_client):
    mock_response = MagicMock()
    mock_response.text = "Success fallback!"
    mock_genai_client.models.generate_content.side_effect = [
        ConnectionError("Network connection reset"),
        mock_response
    ]
    result = provider.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
    assert result == "Success fallback!"
    entry1 = provider.registry.models["gemini-3.1-flash-lite"]
    assert entry1.failure_category["text"] == FailureCategory.GENERATION_FAILURE

def test_count_tokens(provider, mock_genai_client):
    mock_response = MagicMock()
    mock_response.total_tokens = 42
    mock_genai_client.models.count_tokens.return_value = mock_response
    count = provider.count_tokens([{"role": "user", "content": "hi"}])
    assert count == 42

def test_count_tokens_fallback(provider, mock_genai_client):
    mock_genai_client.models.count_tokens.side_effect = Exception("API error")
    count = provider.count_tokens([{"role": "user", "content": "this is a test content"}])
    # Length of "this is a test content" is 22. 22 // 4 = 5
    assert count == 5

def test_convert_messages(provider):
    messages = [
        {"role": "system", "content": "sys_instruction"},
        {"role": "user", "content": "user_instruction"},
        {"role": "assistant", "content": "assistant_instruction"},
        {"role": "ai", "content": "ai_instruction"},
        {"role": "unknown", "content": "unknown_instruction"}
    ]
    contents = provider._convert_messages(messages)
    assert contents[0].role == "user"
    assert "System Instruction: sys_instruction" in contents[0].parts[0].text
    assert contents[1].role == "model"
    assert contents[1].parts[0].text == "assistant_instruction"
    assert contents[1].parts[1].text == "ai_instruction"
