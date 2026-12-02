"""
VoyageIQ - Multi-Provider AI Fallback Integration Test Suite
Verifies all 11 testing requirements for Gemini, Groq, and Cloudflare Workers AI fallback.
"""

import os
import json
import time
import pytest
from unittest.mock import MagicMock, patch

from app.ai.provider import (
    GeminiProvider,
    GroqProvider,
    CloudflareWorkersAIProvider,
    MultiProviderAI,
    AIProviderError,
    ProviderRecoverableError,
    ProviderNonRecoverableError,
    ProviderAuthError,
    HealthStatus,
    ModelRegistry,
    sanitize_secret,
)
from google.genai.errors import APIError

def _create_gemini_api_error(code: int, message: str = "Error"):
    err = APIError(message, response_json={})
    err.code = code
    err.message = message
    return err

def _create_mock_httpx_response(status_code: int, json_data: dict, text: str = ""):
    resp = MagicMock()
    resp.status_code = status_code
    resp.json.return_value = json_data
    resp.text = text or json.dumps(json_data)
    return resp


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------

@pytest.fixture
def clean_env(monkeypatch):
    monkeypatch.setattr("dotenv.load_dotenv", lambda *args, **kwargs: None)
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.setenv("GROQ_API_KEY", "test-groq-key")
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "test-cf-account")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "test-cf-token")
    monkeypatch.delenv("AI_PROVIDER_FALLBACK_ORDER", raising=False)
    monkeypatch.delenv("FAST_MODEL_POOL", raising=False)
    monkeypatch.delenv("SMART_MODEL_POOL", raising=False)
    monkeypatch.delenv("RAG_MODEL_POOL", raising=False)
    monkeypatch.delenv("JSON_MODEL_POOL", raising=False)
    monkeypatch.delenv("EVALUATION_MODEL_POOL", raising=False)
    monkeypatch.delenv("CHAT_MODEL_POOL", raising=False)
    for pool_var in [
        "GROQ_SMART_MODEL_POOL", "GROQ_RAG_MODEL_POOL", "GROQ_JSON_MODEL_POOL",
        "GROQ_FAST_MODEL_POOL", "GROQ_EVALUATION_MODEL_POOL", "GROQ_CHAT_MODEL_POOL",
        "CLOUDFLARE_SMART_MODEL_POOL", "CLOUDFLARE_RAG_MODEL_POOL", "CLOUDFLARE_JSON_MODEL_POOL",
        "CLOUDFLARE_FAST_MODEL_POOL", "CLOUDFLARE_EVALUATION_MODEL_POOL", "CLOUDFLARE_CHAT_MODEL_POOL",
    ]:
        monkeypatch.delenv(pool_var, raising=False)


@pytest.fixture(autouse=True)
def reset_global_cooldowns():
    from app.ai.provider import ai_provider
    if hasattr(ai_provider, "reset_cooldowns"):
        ai_provider.reset_cooldowns()
    yield
    if hasattr(ai_provider, "reset_cooldowns"):
        ai_provider.reset_cooldowns()

@pytest.fixture
def mock_genai_client():
    with patch("app.ai.provider.genai.Client") as mock_cls:
        client = MagicMock()
        mock_cls.return_value = client
        yield client


@pytest.fixture
def orchestrator(clean_env, mock_genai_client):
    gemini = GeminiProvider(api_key="test-gemini-key")
    groq = GroqProvider(api_key="test-groq-key")
    cf = CloudflareWorkersAIProvider(account_id="test-cf-account", api_token="test-cf-token")
    return MultiProviderAI(gemini_provider=gemini, groq_provider=groq, cloudflare_provider=cf)


# ---------------------------------------------------------------------------
# Requirement 1: Gemini succeeds without invoking another provider
# ---------------------------------------------------------------------------

def test_1_gemini_succeeds_without_invoking_others(orchestrator, mock_genai_client):
    mock_resp = MagicMock()
    mock_resp.text = "Hello from Gemini!"
    mock_genai_client.models.generate_content.return_value = mock_resp

    with patch("httpx.Client.post") as mock_http_post:
        result = orchestrator.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

        assert result == "Hello from Gemini!"
        assert mock_genai_client.models.generate_content.call_count == 1
        # Neither Groq nor Cloudflare should be called
        assert mock_http_post.call_count == 0


# ---------------------------------------------------------------------------
# Requirement 2: Gemini quota exhaustion triggers Groq fallback
# ---------------------------------------------------------------------------

def test_2_gemini_quota_exhaustion_triggers_groq(orchestrator, mock_genai_client):
    # Gemini throws 429 quota exhaustion on all models
    mock_genai_client.models.generate_content.side_effect = _create_gemini_api_error(
        429, "Resource has been exhausted (e.g. check quota)."
    )

    groq_resp = {
        "choices": [{"message": {"content": "Hello from Groq fallback!"}}]
    }

    with patch("httpx.Client.post") as mock_http_post:
        mock_http_post.return_value = _create_mock_httpx_response(200, groq_resp)

        result = orchestrator.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

        assert result == "Hello from Groq fallback!"
        assert mock_http_post.call_count == 1
        # Verify Groq was called (endpoint contains groq.com)
        call_url = mock_http_post.call_args[0][0]
        assert "groq.com" in call_url


# ---------------------------------------------------------------------------
# Requirement 3: Gemini and Groq failures trigger Cloudflare fallback
# ---------------------------------------------------------------------------

def test_3_gemini_and_groq_failures_trigger_cloudflare(orchestrator, mock_genai_client):
    # 1. Gemini fails with 429
    mock_genai_client.models.generate_content.side_effect = _create_gemini_api_error(
        429, "Quota exceeded"
    )

    # 2. Groq fails with 503 (service unavailable)
    # 3. Cloudflare succeeds with 200
    cf_resp = {
        "success": True,
        "result": {"response": "Hello from Cloudflare Workers AI fallback!"}
    }

    with patch("httpx.Client.post") as mock_http_post:
        def side_effect(url, **kwargs):
            if "groq.com" in url:
                return _create_mock_httpx_response(503, {}, "Service Unavailable")
            elif "cloudflare.com" in url:
                return _create_mock_httpx_response(200, cf_resp)
            raise ValueError(f"Unexpected url {url}")

        mock_http_post.side_effect = side_effect

        result = orchestrator.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

        assert result == "Hello from Cloudflare Workers AI fallback!"
        assert mock_http_post.call_count == 3  # Groq tried candidate models (2), then Cloudflare succeeded (1)


# ---------------------------------------------------------------------------
# Requirement 4: A successful fallback returns a valid result (including JSON)
# ---------------------------------------------------------------------------

def test_4_successful_fallback_returns_valid_json(orchestrator, mock_genai_client):
    # Gemini fails with 503
    mock_genai_client.models.generate_content.side_effect = _create_gemini_api_error(
        503, "High demand"
    )

    valid_json_payload = {"destination": "Tokyo", "days": 5, "budget": "medium"}
    groq_resp = {
        "choices": [{"message": {"content": json.dumps(valid_json_payload)}}]
    }

    with patch("httpx.Client.post") as mock_http_post:
        mock_http_post.return_value = _create_mock_httpx_response(200, groq_resp)

        result_str = orchestrator.generate_json(
            [{"role": "user", "content": "plan trip"}],
            task_type="requirement_extraction"
        )

        parsed = json.loads(result_str)
        assert parsed["destination"] == "Tokyo"
        assert parsed["days"] == 5
        assert parsed["budget"] == "medium"


# ---------------------------------------------------------------------------
# Requirement 5: All providers failing produces a controlled error without secrets
# ---------------------------------------------------------------------------

def test_5_all_providers_failing_controlled_error(orchestrator, mock_genai_client):
    # Gemini fails with 429
    mock_genai_client.models.generate_content.side_effect = _create_gemini_api_error(
        429, "Quota exhausted for AIzaSyFakeSecretGeminiKey123456789"
    )

    with patch("httpx.Client.post") as mock_http_post:
        mock_http_post.return_value = _create_mock_httpx_response(
            500,
            {},
            "Internal Error with Bearer gsk_secret_groq_token_123456789"
        )

        with pytest.raises(AIProviderError) as exc_info:
            orchestrator.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

        err_msg = str(exc_info.value)
        # Controlled message mentioning all providers failed
        assert "All configured AI providers" in err_msg
        # Must not expose any API key or secret
        assert "AIzaSyFakeSecretGeminiKey" not in err_msg
        assert "gsk_secret_groq_token" not in err_msg
        assert "[REDACTED" in err_msg


# ---------------------------------------------------------------------------
# Requirement 6: Non-retryable errors do not trigger unnecessary fallback
# ---------------------------------------------------------------------------

def test_6_non_retryable_error_does_not_trigger_fallback(orchestrator, monkeypatch):
    # When provider raises ProviderNonRecoverableError (e.g. 400 Bad Request)
    monkeypatch.setenv("AI_PROVIDER_FALLBACK_ORDER", "groq,cloudflare")
    orch = MultiProviderAI()

    with patch("httpx.Client.post") as mock_http_post:
        mock_http_post.return_value = _create_mock_httpx_response(
            400,
            {"error": {"message": "Invalid JSON schema in prompt"}},
            "Bad Request"
        )

        with pytest.raises(ProviderNonRecoverableError):
            orch.generate_text([{"role": "user", "content": "bad"}], task_type="fast")

        # Cloudflare must NOT have been called
        assert mock_http_post.call_count == 1
        call_url = mock_http_post.call_args[0][0]
        assert "groq.com" in call_url
        assert "cloudflare.com" not in call_url


# ---------------------------------------------------------------------------
# Requirement 7: Missing credentials are handled correctly
# ---------------------------------------------------------------------------

def test_7_missing_credentials_handled_correctly(clean_env, mock_genai_client, monkeypatch):
    # Gemini has key, Groq is MISSING key, Cloudflare has key
    monkeypatch.setenv("GEMINI_API_KEY", "test-gemini-key")
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "test-cf-account")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "test-cf-token")

    gemini = GeminiProvider(api_key="test-gemini-key")
    groq = GroqProvider(api_key=None)
    cf = CloudflareWorkersAIProvider(account_id="test-cf-account", api_token="test-cf-token")
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq, cloudflare_provider=cf)

    # Gemini fails with 429
    mock_genai_client.models.generate_content.side_effect = _create_gemini_api_error(429, "Quota exhausted")

    cf_resp = {
        "success": True,
        "result": {"response": "Hello from Cloudflare after skipping unconfigured Groq!"}
    }

    with patch("httpx.Client.post") as mock_http_post:
        mock_http_post.return_value = _create_mock_httpx_response(200, cf_resp)

        result = orch.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

        assert result == "Hello from Cloudflare after skipping unconfigured Groq!"
        # Only Cloudflare should have been called via HTTP, Groq was skipped without network call
        assert mock_http_post.call_count == 1
        assert "cloudflare.com" in mock_http_post.call_args[0][0]


# ---------------------------------------------------------------------------
# Requirement 8: Provider timeouts and cooldowns work as intended
# ---------------------------------------------------------------------------

def test_8_provider_timeouts_and_cooldowns(orchestrator, monkeypatch):
    # Configure Groq -> Cloudflare
    monkeypatch.setenv("AI_PROVIDER_FALLBACK_ORDER", "groq,cloudflare")
    orch = MultiProviderAI(groq_provider=orchestrator.groq_provider, cloudflare_provider=orchestrator.cloudflare_provider)

    # 1. Groq times out, Cloudflare succeeds
    cf_resp = {
        "success": True,
        "result": {"response": "Success from CF!"}
    }

    import httpx
    with patch("httpx.Client.post") as mock_http_post:
        def side_effect(url, **kwargs):
            if "groq.com" in url:
                raise httpx.ReadTimeout("Request timed out")
            elif "cloudflare.com" in url:
                return _create_mock_httpx_response(200, cf_resp)

        mock_http_post.side_effect = side_effect

        # First call: Groq times out -> triggers cooldown -> falls back to CF
        res1 = orch.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
        assert res1 == "Success from CF!"
        assert orch.is_provider_cooling_down("groq")

        # Second call: Groq is cooling down, so it is SKIPPED IMMEDIATELY without network call!
        mock_http_post.reset_mock()
        mock_http_post.return_value = _create_mock_httpx_response(200, cf_resp)

        res2 = orch.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
        assert res2 == "Success from CF!"
        # Only 1 HTTP call made directly to Cloudflare
        assert mock_http_post.call_count == 1
        assert "cloudflare.com" in mock_http_post.call_args[0][0]

        # After cooldown expires, Groq can be attempted again
        orch.provider_cooldown["groq"] = time.time() - 10
        orch.groq_provider.cooldown_until = time.time() - 10
        assert not orch.is_provider_cooling_down("groq")


# ---------------------------------------------------------------------------
# Requirement 9: Task-specific model selection remains functional
# ---------------------------------------------------------------------------

def test_9_task_specific_model_selection(clean_env):
    groq = GroqProvider(api_key="test-key")
    cf = CloudflareWorkersAIProvider(account_id="test-acc", api_token="test-token")

    # Fast pool candidates
    assert groq.get_candidates("fast")[0] == "openai/gpt-oss-20b"
    assert cf.get_candidates("fast")[0] == "@cf/meta/llama-3.1-8b-instruct-fast"

    # Heavy / Planner pool candidates
    assert groq.get_candidates("heavy")[0] == "openai/gpt-oss-120b"
    assert cf.get_candidates("heavy")[0] == "@cf/qwen/qwen3.8-27b"

    # JSON requirement extraction pool candidates
    assert groq.get_candidates("requirement_extraction")[0] == "qwen/qwen3.8-27b"
    assert cf.get_candidates("requirement_extraction")[0] == "@cf/qwen/qwen3.8-27b"

    # Evaluation pool candidates
    assert "openai/gpt-oss-120b" in groq.get_candidates("evaluation")
    assert "@cf/qwen/qwen3.8-27b" in cf.get_candidates("evaluation")
    assert "@cf/meta/llama-3.3-70b-instruct-fp8-fast" in cf.get_candidates("evaluation")


def test_9b_groq_reasoning_format_in_json_mode(clean_env):
    groq = GroqProvider(api_key="test-key")
    with patch("httpx.Client.post") as mock_post:
        mock_post.return_value = _create_mock_httpx_response(
            200,
            {"choices": [{"message": {"content": "{\"status\": \"ok\"}"}}]}
        )
        res = groq.generate_text(
            [{"role": "user", "content": "return json"}],
            task_type="heavy",  # picks openai/gpt-oss-120b
            response_format="json_object"
        )
        assert res == "{\"status\": \"ok\"}"
        assert mock_post.call_count == 1
        _, kwargs = mock_post.call_args
        sent_json = kwargs["json"]
        assert sent_json["response_format"] == {"type": "json_object"}
        assert sent_json["reasoning_format"] == "hidden"


# ---------------------------------------------------------------------------
# Requirement 10: Existing AI provider, orchestrator and RAG tests do not regress
# ---------------------------------------------------------------------------

def test_10_embed_text_delegated_to_gemini(orchestrator, mock_genai_client):
    mock_emb_response = MagicMock()
    mock_emb_result = MagicMock()
    mock_emb_result.values = [0.1, 0.2, 0.3]
    mock_emb_response.embeddings = [mock_emb_result]
    mock_genai_client.models.embed_content.return_value = mock_emb_response

    vectors = orchestrator.embed_text(["VoyageIQ test snippet"])
    assert vectors == [[0.1, 0.2, 0.3]]
    assert mock_genai_client.models.embed_content.call_count == 1


# ---------------------------------------------------------------------------
# Requirement 11: .env.example configuration is parsed correctly
# ---------------------------------------------------------------------------

def test_11_env_configuration_parsing(monkeypatch):
    monkeypatch.setenv("AI_PROVIDER_FALLBACK_ORDER", "cloudflare,groq,gemini")
    monkeypatch.setenv("GROQ_SMART_MODEL_POOL", "custom-groq-smart-1,custom-groq-smart-2")
    monkeypatch.setenv("CLOUDFLARE_FAST_MODEL_POOL", "@cf/custom/fast-1")
    monkeypatch.setenv("GROQ_TIMEOUT", "45")

    orch = MultiProviderAI()

    # Fallback order parsed correctly
    assert orch.get_fallback_order() == ["cloudflare", "groq", "gemini"]

    # Model pools parsed correctly
    assert orch.groq_provider.get_candidates("heavy") == ["custom-groq-smart-1", "custom-groq-smart-2"]
    assert orch.cloudflare_provider.get_candidates("fast") == ["@cf/custom/fast-1"]
    assert orch.groq_provider.timeout == 45.0


# ---------------------------------------------------------------------------
# Reliability Review Tests: Model Failover, Error Classification,
# Streaming Safety, JSON Validation & Bounded Retries
# ---------------------------------------------------------------------------

def test_12_groq_model_failover_on_recoverable_error(clean_env):
    """
    Requirement 1 & 7: First model in Groq pool fails with 503;
    advances to candidate 2 which succeeds.
    """
    groq = GroqProvider(api_key="test-groq-key")
    # Candidates for heavy: ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]
    call_log = []

    def mock_post(url, **kwargs):
        payload = kwargs.get("json", {})
        model = payload.get("model")
        call_log.append(model)
        if model == "openai/gpt-oss-120b":
            return _create_mock_httpx_response(503, {}, "Model temporarily overloaded")
        elif model == "qwen/qwen3.8-27b":
            return _create_mock_httpx_response(200, {
                "choices": [{"message": {"content": "Success from Qwen 3.8 backup"}}]
            })
        raise ValueError(f"Unexpected model {model}")

    with patch("httpx.Client.post", side_effect=mock_post):
        result = groq.generate_text([{"role": "user", "content": "hello"}], task_type="heavy")
        assert result == "Success from Qwen 3.8 backup"
        assert call_log == ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]
        # Provider should NOT be cooling down because model 2 succeeded
        assert not groq.is_cooling_down()


def test_13_cloudflare_model_failover_on_recoverable_error(clean_env):
    """
    Requirement 1 & 7: First model in Cloudflare pool fails with 500;
    advances to candidate 2 which succeeds.
    """
    cf = CloudflareWorkersAIProvider(account_id="test-cf-id", api_token="test-cf-token")
    call_log = []

    def mock_post(url, **kwargs):
        # Model is in the endpoint URL
        call_log.append(url)
        if "@cf/qwen/qwen3.8-27b" in url:
            return _create_mock_httpx_response(500, {}, "Internal server error")
        elif "@cf/meta/llama-3.3-70b-instruct-fp8-fast" in url:
            return _create_mock_httpx_response(200, {
                "success": True,
                "result": {"response": "Success from Cloudflare model 2"}
            })
        raise ValueError(f"Unexpected url {url}")

    with patch("httpx.Client.post", side_effect=mock_post):
        result = cf.generate_text([{"role": "user", "content": "hello"}], task_type="heavy")
        assert result == "Success from Cloudflare model 2"
        assert len(call_log) == 2
        assert not cf.is_cooling_down()


def test_14_unexpected_programming_errors_are_surfaced_not_recovered(orchestrator, mock_genai_client):
    """
    Requirement 2 & 7: Unexpected Python programming bugs (TypeError, KeyError, etc.)
    must NOT be classified as recoverable provider outages or trigger silent fallback.
    """
    mock_genai_client.models.generate_content.side_effect = TypeError("Unexpected NoneType in generator logic")

    with patch("httpx.Client.post") as mock_http_post:
        with pytest.raises(TypeError, match="Unexpected NoneType"):
            orchestrator.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

        # Groq must NEVER be called for programming errors
        assert mock_http_post.call_count == 0


def test_15_streaming_fails_before_first_chunk_falls_back_safely(clean_env, mock_genai_client):
    """
    Requirement 3 & 7: If provider 1 fails before yielding any chunk,
    streaming fallback to provider 2 is safe.
    """
    # Gemini fails immediately on stream initiation
    mock_genai_client.models.generate_content_stream.side_effect = _create_gemini_api_error(503, "Unavailable")

    gemini = GeminiProvider(api_key="test-key")
    groq = GroqProvider(api_key="test-key")
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq)

    # Groq stream returns SSE data lines
    sse_lines = [
        b'data: {"choices": [{"delta": {"content": "Hello"}}]}\n',
        b'data: {"choices": [{"delta": {"content": " world!"}}]}\n',
        b'data: [DONE]\n'
    ]

    mock_resp = MagicMock()
    mock_resp.iter_lines.return_value = sse_lines

    with patch("httpx.Client.stream") as mock_stream:
        mock_stream.return_value.__enter__.return_value = mock_resp

        chunks = list(orch.stream_text([{"role": "user", "content": "hi"}], task_type="fast"))
        assert "".join(chunks) == "Hello world!"


def test_16_streaming_fails_after_first_chunk_halts_without_corrupted_response(clean_env, mock_genai_client):
    """
    Requirement 3 & 7: If provider 1 fails AFTER yielding at least one chunk,
    it must fail clearly rather than restarting from provider 2 to prevent duplicate/corrupted output.
    """
    chunk1 = MagicMock()
    chunk1.text = "Start of response..."

    def failing_stream():
        yield chunk1
        raise RuntimeError("Network connection dropped mid-stream!")

    mock_genai_client.models.generate_content_stream.return_value = failing_stream()

    gemini = GeminiProvider(api_key="test-key")
    groq = GroqProvider(api_key="test-key")
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq)

    with patch("httpx.Client.stream") as mock_groq_stream:
        stream_gen = orch.stream_text([{"role": "user", "content": "hi"}], task_type="fast")

        # First chunk yielded successfully
        first_chunk = next(stream_gen)
        assert first_chunk == "Start of response..."

        # Mid-stream error raises AIProviderError and does NOT fall back to Groq
        with pytest.raises(AIProviderError, match="failed after partial response"):
            next(stream_gen)

        assert mock_groq_stream.call_count == 0


def test_17_malformed_json_triggers_model_failover(clean_env):
    """
    Requirement 4 & 7: Malformed JSON from model 1 advances to candidate 2.
    """
    groq = GroqProvider(api_key="test-key")

    call_log = []
    def mock_post(url, **kwargs):
        payload = kwargs.get("json", {})
        model = payload.get("model")
        call_log.append(model)
        if model == "qwen/qwen3.8-27b":
            # Returns broken JSON
            return _create_mock_httpx_response(200, {
                "choices": [{"message": {"content": "This is totally not JSON at all {"}}]
            })
        elif model == "openai/gpt-oss-120b":
            # Returns valid JSON
            return _create_mock_httpx_response(200, {
                "choices": [{"message": {"content": '{"destination": "Tokyo", "days": 5}'}}]
            })

    with patch("httpx.Client.post", side_effect=mock_post):
        result = groq.generate_json([{"role": "user", "content": "plan"}], task_type="requirement_extraction")
        assert json.loads(result) == {"destination": "Tokyo", "days": 5}
        assert call_log == ["qwen/qwen3.8-27b", "openai/gpt-oss-120b"]


def test_18_markdown_fenced_json_is_cleaned_and_validated(clean_env):
    """
    Requirement 4 & 7: Markdown-fenced JSON (```json ... ```) is cleanly extracted and valid.
    """
    groq = GroqProvider(api_key="test-key")

    fenced_content = "```json\n{\n  \"status\": \"confirmed\",\n  \"code\": 200\n}\n```"
    with patch("httpx.Client.post") as mock_post:
        mock_post.return_value = _create_mock_httpx_response(200, {
            "choices": [{"message": {"content": fenced_content}}]
        })
        res = groq.generate_json([{"role": "user", "content": "status"}], task_type="requirement_extraction")
        parsed = json.loads(res)
        assert parsed == {"status": "confirmed", "code": 200}
        assert "```" not in res


def test_19_bounded_retries_and_auth_cooldown(clean_env, monkeypatch):
    """
    Requirement 5 & 7:
    - Bounded retries: max_retries=1 means exactly 2 attempts.
    - Auth error (401) sets quota cooldown and raises ProviderAuthError,
      blocking subsequent calls without HTTP requests.
    """
    monkeypatch.setenv("GROQ_MAX_RETRIES", "1")
    monkeypatch.setenv("GROQ_SMART_MODEL_POOL", "single-model-groq")
    groq = GroqProvider(api_key="test-key")

    # 1. Test bounded retries on 503
    with patch("httpx.Client.post") as mock_post:
        mock_post.return_value = _create_mock_httpx_response(503, {}, "Service Unavailable")
        with pytest.raises(ProviderRecoverableError):
            groq.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

        # 1 initial attempt + 1 retry = exactly 2 calls
        assert mock_post.call_count == 2

    # 2. Test 401 auth error sets quota cooldown
    groq.cooldown_until = 0.0
    with patch("httpx.Client.post") as mock_post:
        mock_post.return_value = _create_mock_httpx_response(401, {}, "Invalid API Key")
        with pytest.raises(ProviderAuthError):
            groq.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

        assert groq.is_cooling_down()

        # Subsequent call is immediately rejected without HTTP request
        mock_post.reset_mock()
        with pytest.raises(ProviderRecoverableError, match="in cooldown"):
            groq.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

        assert mock_post.call_count == 0


def test_20_groq_programming_errors_propagate_immediately_without_model_failover(clean_env):
    """
    Requirement 1 & 6: Programming errors (TypeError, KeyError, AttributeError, AssertionError)
    inside GroqProvider must propagate immediately without advancing to candidate model 2,
    without setting provider cooldown, and without conversion to generic ProviderRecoverableError.
    """
    groq = GroqProvider(api_key="test-key")

    for err_type, err_inst in [
        (TypeError, TypeError("Unexpected NoneType in Groq response parsing")),
        (KeyError, KeyError("missing_key_in_internal_state")),
        (AttributeError, AttributeError("'NoneType' object has no attribute 'get'")),
        (AssertionError, AssertionError("State invariant violated in Groq")),
    ]:
        with patch("httpx.Client.post", side_effect=err_inst) as mock_post:
            with pytest.raises(err_type):
                groq.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

            # Must NOT advance to candidate model 2: exactly 1 attempt made
            assert mock_post.call_count == 1
            # Programming errors must never trigger provider cooldown
            assert not groq.is_cooling_down()


def test_21_cloudflare_programming_errors_propagate_immediately_without_model_failover(clean_env):
    """
    Requirement 1 & 6: Programming errors (TypeError, KeyError, AttributeError, AssertionError)
    inside CloudflareWorkersAIProvider must propagate immediately without advancing to candidate model 2,
    without setting provider cooldown, and without conversion to generic ProviderRecoverableError.
    """
    cf = CloudflareWorkersAIProvider(account_id="test-cf-id", api_token="test-cf-token")

    for err_type, err_inst in [
        (TypeError, TypeError("Unexpected NoneType in Cloudflare response parsing")),
        (KeyError, KeyError("missing_key_in_cf_state")),
        (AttributeError, AttributeError("'str' object has no attribute 'get'")),
        (AssertionError, AssertionError("State invariant violated in Cloudflare")),
    ]:
        with patch("httpx.Client.post", side_effect=err_inst) as mock_post:
            with pytest.raises(err_type):
                cf.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

            # Must NOT advance to candidate model 2: exactly 1 attempt made
            assert mock_post.call_count == 1
            # Programming errors must never trigger provider cooldown
            assert not cf.is_cooling_down()


def test_22_orchestrator_halts_fallback_when_groq_encounters_programming_error(clean_env, mock_genai_client):
    """
    Requirement 1, 2 & 6: When Gemini fails with a recoverable error (503),
    and fallback provider Groq encounters a programming error (KeyError),
    the orchestrator must immediately raise KeyError and NOT fall back to Cloudflare.
    """
    mock_genai_client.models.generate_content.side_effect = _create_gemini_api_error(503, "Gemini Unavailable")

    gemini = GeminiProvider(api_key="test-key")
    groq = GroqProvider(api_key="test-key")
    cf = CloudflareWorkersAIProvider(account_id="test-cf-id", api_token="test-cf-token")
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq, cloudflare_provider=cf)

    def mock_post(url, **kwargs):
        if "groq.com" in url:
            raise KeyError("unexpected_missing_key_in_groq_handler")
        elif "cloudflare.com" in url:
            return _create_mock_httpx_response(200, {"success": True, "result": {"response": "CF response"}})
        raise ValueError(f"Unexpected URL: {url}")

    with patch("httpx.Client.post", side_effect=mock_post) as mock_http:
        with pytest.raises(KeyError, match="unexpected_missing_key_in_groq_handler"):
            orch.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

        # Groq made 1 attempt which raised KeyError; Cloudflare was NEVER called
        assert mock_http.call_count == 1


def test_23_streaming_programming_errors_propagate_without_silent_fallback(clean_env, mock_genai_client):
    """
    Requirement 1, 4 & 6: Programming errors during streaming must propagate immediately
    without being wrapped in generic ProviderRecoverableError or triggering cross-provider fallback.
    """
    # 1. Groq stream_text directly raises programming error
    groq = GroqProvider(api_key="test-key")
    with patch("httpx.Client.stream", side_effect=TypeError("Stream handler type error")):
        with pytest.raises(TypeError, match="Stream handler type error"):
            list(groq.stream_text([{"role": "user", "content": "hi"}], task_type="heavy"))

    # 2. Cloudflare stream_text directly raises programming error
    cf = CloudflareWorkersAIProvider(account_id="test-cf-id", api_token="test-cf-token")
    with patch("httpx.Client.stream", side_effect=AttributeError("Stream response attr error")):
        with pytest.raises(AttributeError, match="Stream response attr error"):
            list(cf.stream_text([{"role": "user", "content": "hi"}], task_type="heavy"))

    # 3. In orchestrator stream_text, Gemini encountering a programming error halts fallback immediately
    gemini = GeminiProvider(api_key="test-key")
    mock_genai_client.models.generate_content_stream.side_effect = TypeError("Gemini stream programming bug")
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq, cloudflare_provider=cf)

    with patch("httpx.Client.stream") as mock_groq_stream:
        with pytest.raises(TypeError, match="Gemini stream programming bug"):
            list(orch.stream_text([{"role": "user", "content": "hi"}], task_type="heavy"))

        # Groq stream must NEVER be invoked
        assert mock_groq_stream.call_count == 0


# ---------------------------------------------------------------------------
# Requirement 7: Unexpected Application Exceptions and Secret-Safe Logging
# ---------------------------------------------------------------------------

class CustomApplicationError(Exception):
    """Custom application exception not part of standard standard programming errors."""
    pass


def test_24_unexpected_application_exceptions_propagate_without_gemini_model_failover(clean_env, mock_genai_client):
    """
    Requirement 2 & 3: Unexpected exceptions (RuntimeError, CustomApplicationError)
    must propagate immediately out of GeminiProvider without candidate model failover.
    """
    gemini = GeminiProvider(api_key="test-key")

    for err in [RuntimeError("Database connection dropped unexpectedly"), CustomApplicationError("Domain logic failure")]:
        mock_genai_client.models.generate_content.side_effect = err
        with pytest.raises(type(err), match=str(err)):
            gemini.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

        # Must not advance through candidates: only 1 attempt made
        assert mock_genai_client.models.generate_content.call_count == 1
        mock_genai_client.models.generate_content.reset_mock()


def test_25_unexpected_application_exceptions_propagate_without_groq_model_failover(clean_env):
    """
    Requirement 2 & 3: Unexpected exceptions (RuntimeError, CustomApplicationError)
    must propagate immediately out of GroqProvider without candidate model failover.
    """
    groq = GroqProvider(api_key="test-key")

    for err in [RuntimeError("Threadpool exhausted in Groq handler"), CustomApplicationError("Custom pipeline error")]:
        with patch("httpx.Client.post", side_effect=err) as mock_post:
            with pytest.raises(type(err), match=str(err)):
                groq.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

            # Must not failover to model 2: exactly 1 attempt
            assert mock_post.call_count == 1
            assert not groq.is_cooling_down()


def test_26_unexpected_application_exceptions_propagate_without_cloudflare_model_failover(clean_env):
    """
    Requirement 2 & 3: Unexpected exceptions (RuntimeError, CustomApplicationError)
    must propagate immediately out of CloudflareWorkersAIProvider without candidate failover.
    """
    cf = CloudflareWorkersAIProvider(account_id="test-cf-id", api_token="test-cf-token")

    for err in [RuntimeError("Memory buffer failure in Cloudflare parser"), CustomApplicationError("Pipeline error")]:
        with patch("httpx.Client.post", side_effect=err) as mock_post:
            with pytest.raises(type(err), match=str(err)):
                cf.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

            # Must not failover to model 2: exactly 1 attempt
            assert mock_post.call_count == 1
            assert not cf.is_cooling_down()


def test_27_orchestrator_halts_fallback_on_unexpected_application_exception(clean_env, mock_genai_client):
    """
    Requirement 2 & 3: When primary provider (Gemini) encounters an unexpected
    application exception, the orchestrator must propagate it immediately
    and NOT fall back to Groq or Cloudflare.
    """
    mock_genai_client.models.generate_content.side_effect = CustomApplicationError("Unexpected pipeline fault")

    gemini = GeminiProvider(api_key="test-key")
    groq = GroqProvider(api_key="test-key")
    cf = CloudflareWorkersAIProvider(account_id="test-cf-id", api_token="test-cf-token")
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq, cloudflare_provider=cf)

    with patch("httpx.Client.post") as mock_http:
        with pytest.raises(CustomApplicationError, match="Unexpected pipeline fault"):
            orch.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

        # Fallback providers must never be called
        assert mock_http.call_count == 0


def test_28_secret_sanitization_comprehensive():
    """
    Requirement 5: sanitize_secret must reliably scrub Gemini API keys,
    Groq API keys, Bearer tokens, Authorization headers, and sensitive params.
    """
    raw_text = (
        "Error with key AIzaSyA1B2C3D4E5F6G7H8I9J0K1L2M3N4O5P6 and groq key gsk_1234567890abcdef1234567890 "
        "and header {'Authorization': 'Bearer test-bearer-token-12345'} and url query ?api_key=secret_key_val "
        "and path /accounts/0123456789abcdef0123456789abcdef/ai/run"
    )
    sanitized = sanitize_secret(raw_text)

    assert "AIzaSy" not in sanitized
    assert "[REDACTED_GEMINI_KEY]" in sanitized
    assert "gsk_" not in sanitized
    assert "[REDACTED_GROQ_KEY]" in sanitized
    assert "test-bearer-token-12345" not in sanitized
    assert "[REDACTED_TOKEN]" in sanitized
    assert "secret_key_val" not in sanitized
    assert "[REDACTED]" in sanitized
    assert "0123456789abcdef0123456789abcdef" not in sanitized
    assert "[REDACTED_ACCOUNT]" in sanitized


def test_29_provider_logging_sanitizes_credentials(clean_env, mock_genai_client, caplog):
    """
    Requirement 5: Provider-level warning/error logs must never leak raw credentials.
    """
    secret_key = "AIzaSyTestSecretKeyNeverLogThisKey1234"
    gemini = GeminiProvider(api_key=secret_key)

    # Trigger recoverable error containing raw secret key in error string
    mock_genai_client.models.generate_content.side_effect = _create_gemini_api_error(
        503, f"Service unavailable for key {secret_key}"
    )

    with caplog.at_level("WARNING"):
        try:
            gemini.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
        except Exception:
            pass

    # Ensure log output contains warning, but secret_key is strictly redacted
    log_text = caplog.text
    assert secret_key not in log_text
    assert "[REDACTED_GEMINI_KEY]" in log_text


def test_30_gemini_permanent_400_halts_fallback_without_cooldown(clean_env, mock_genai_client):
    """
    Issue 2: Permanent client errors (400 Bad Request) on Gemini must raise
    ProviderNonRecoverableError, must NOT trigger fallback to Groq or Cloudflare,
    and must NOT put any provider into cooldown.
    """
    mock_genai_client.models.generate_content.side_effect = _create_gemini_api_error(
        400, "Invalid JSON schema in prompt"
    )

    gemini = GeminiProvider(api_key="test-key")
    groq = GroqProvider(api_key="test-key")
    cf = CloudflareWorkersAIProvider(account_id="test-cf-id", api_token="test-cf-token")
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq, cloudflare_provider=cf)

    with patch("httpx.Client.post") as mock_http:
        with pytest.raises(ProviderNonRecoverableError, match="400"):
            orch.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

        # Gemini must only be called once (no model candidate retries on 400)
        assert mock_genai_client.models.generate_content.call_count == 1
        # Neither Groq nor Cloudflare should ever be called
        assert mock_http.call_count == 0
        assert not orch.is_provider_cooling_down("gemini")
        assert not orch.is_provider_cooling_down("groq")
        assert not orch.is_provider_cooling_down("cloudflare")


def test_31_gemini_streaming_permanent_400_halts_fallback(clean_env, mock_genai_client):
    """
    Issue 2: Permanent client errors (400) during streaming setup on Gemini must raise
    ProviderNonRecoverableError and must NOT fall back to Groq or Cloudflare streaming.
    """
    mock_genai_client.models.generate_content_stream.side_effect = _create_gemini_api_error(
        400, "Malformed streaming request"
    )

    gemini = GeminiProvider(api_key="test-key")
    groq = GroqProvider(api_key="test-key")
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq)

    with patch("httpx.Client.stream") as mock_groq_stream:
        with pytest.raises(ProviderNonRecoverableError, match="400"):
            list(orch.stream_text([{"role": "user", "content": "hi"}], task_type="fast"))

        assert mock_groq_stream.call_count == 0


def test_32_sanitizer_failure_falls_back_to_safe_fixed_message(clean_env):
    """
    Issue 1 & 4: If sanitize_secret or internal regex encounters an error,
    it must return a safe fixed string and NEVER leak raw error text or secrets.
    ModelRegistry.report_failure must also safely store fixed fallback text.
    """
    # 1. Direct sanitize_secret failure fallback
    with patch("re.sub", side_effect=RuntimeError("Regex engine failure")):
        safe_result = sanitize_secret("sensitive_text_AIzaSyFakeKey123")
        assert safe_result == "[Error details redacted: sanitization failed]"
        assert "AIzaSy" not in safe_result

    # 2. ModelRegistry.report_failure fallback when sanitize_secret fails
    registry = GeminiProvider(api_key="test-key").registry
    model_name = "gemini-3.1-flash-lite"
    raw_sensitive_error = ValueError("Secret key leaked in error: AIzaSySecretKey999")

    with patch("app.ai.multi_provider.sanitize_secret", side_effect=Exception("Sanitization crashed")):
        registry.report_failure(model_name, raw_sensitive_error)
        stored_err = registry.models[model_name].last_error["text"]
        assert stored_err == "[Error details redacted: sanitization failed]"
        assert "AIzaSy" not in stored_err

    # 3. Provider _sanitize helpers fallback
    groq = GroqProvider(api_key="gsk_secret123")
    cf = CloudflareWorkersAIProvider(account_id="cf_acc_123", api_token="cf_tok_123")
    with patch("app.ai.multi_provider.sanitize_secret", side_effect=Exception("Boom")):
        assert groq._sanitize("some error with gsk_secret123") == "[Error details redacted: sanitization failed]"
        assert cf._sanitize("some error with cf_tok_123") == "[Error details redacted: sanitization failed]"


def test_33_groq_and_cloudflare_logging_sanitizes_credentials(clean_env, caplog):
    """
    Issue 4: Provider-level warning/error logs in Groq and Cloudflare must scrub all credentials.
    """
    groq_key = "gsk_SecretGroqKey1234567890abcdef"
    groq = GroqProvider(api_key=groq_key)

    with caplog.at_level("WARNING"):
        with patch("httpx.Client.post") as mock_post:
            mock_post.return_value = _create_mock_httpx_response(
                503, {}, f"Service unavailable for Authorization: Bearer {groq_key}"
            )
            try:
                groq.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
            except Exception:
                pass

        assert groq_key not in caplog.text
        assert "[REDACTED_GROQ_KEY]" in caplog.text or "[REDACTED_TOKEN]" in caplog.text

    caplog.clear()

    cf_token = "cf_secret_token_123456789"
    cf_acc = "0123456789abcdef0123456789abcdef"
    cf = CloudflareWorkersAIProvider(account_id=cf_acc, api_token=cf_token)

    with caplog.at_level("WARNING"):
        with patch("httpx.Client.post") as mock_post:
            mock_post.return_value = _create_mock_httpx_response(
                500, {}, f"Server error at /accounts/{cf_acc}/ with token {cf_token}"
            )
            try:
                cf.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
            except Exception:
                pass

        assert cf_acc not in caplog.text
        assert cf_token not in caplog.text
        assert "[REDACTED_ACCOUNT]" in caplog.text


def test_34_surfaced_fallback_summary_sanitizes_credentials(clean_env, mock_genai_client):
    """
    Issue 4: When all providers fail, surfaced AIProviderError summary
    must never contain raw API keys or query params.
    """
    gemini_key = "AIzaSySecretGeminiKey1234567890"
    groq_key = "gsk_SecretGroqKey123456789012345"

    mock_genai_client.models.generate_content.side_effect = _create_gemini_api_error(
        503, f"Gemini high demand with ?key={gemini_key}"
    )

    gemini = GeminiProvider(api_key=gemini_key)
    groq = GroqProvider(api_key=groq_key)
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq)

    with patch("httpx.Client.post") as mock_post:
        mock_post.return_value = _create_mock_httpx_response(
            503, {}, f"Groq high demand with Bearer {groq_key}"
        )

        with pytest.raises(AIProviderError) as exc_info:
            orch.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

        err_text = str(exc_info.value)
        assert gemini_key not in err_text
        assert groq_key not in err_text
        assert "[REDACTED" in err_text


def test_35_gemini_permanent_422_halts_immediately_without_model_or_provider_retries(clean_env, mock_genai_client):
    """
    Issue 1: Permanent client errors (422 Unprocessable Entity) on Gemini must halt immediately
    on model attempt 1, without attempting model 2/3, without fallback to Groq/Cloudflare,
    and without setting cooldown.
    """
    mock_genai_client.models.generate_content.side_effect = _create_gemini_api_error(
        422, "Invalid schema structure"
    )
    gemini = GeminiProvider(api_key="test-key")
    groq = GroqProvider(api_key="test-key")
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq)

    with patch("httpx.Client.post") as mock_http:
        with pytest.raises(ProviderNonRecoverableError, match="422"):
            orch.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

        # Gemini must only be called ONCE (no candidate retries)
        assert mock_genai_client.models.generate_content.call_count == 1
        # Groq must NEVER be called
        assert mock_http.call_count == 0
        assert not orch.is_provider_cooling_down("gemini")


@pytest.mark.parametrize("status_code", [400, 404, 422])
def test_36_groq_permanent_errors_halt_without_model_retries_or_cooldown(clean_env, status_code):
    """
    Issue 2: Groq permanent 4xx errors (400, 404, 422) must halt immediately on model attempt 1,
    must NOT attempt candidate 2/3 in Groq pool, and must NOT set cooldown.
    """
    groq = GroqProvider(api_key="test-key")
    call_count = 0

    def mock_post(url, **kwargs):
        nonlocal call_count
        call_count += 1
        return _create_mock_httpx_response(status_code, {}, f"Client error ({status_code})")

    with patch("httpx.Client.post", side_effect=mock_post):
        with pytest.raises(ProviderNonRecoverableError):
            groq.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

        # Exactly 1 call: candidate 2 must NOT be attempted
        assert call_count == 1
        assert not groq.is_cooling_down()


@pytest.mark.parametrize("status_code", [400, 404, 422])
def test_37_cloudflare_permanent_errors_halt_without_model_retries_or_cooldown(clean_env, status_code):
    """
    Issue 2: Cloudflare permanent 4xx errors (400, 404, 422) must halt immediately on model attempt 1,
    must NOT attempt candidate 2/3 in Cloudflare pool, and must NOT set cooldown.
    """
    cf = CloudflareWorkersAIProvider(account_id="test-cf-id", api_token="test-cf-token")
    call_count = 0

    def mock_post(url, **kwargs):
        nonlocal call_count
        call_count += 1
        return _create_mock_httpx_response(status_code, {}, f"Client error ({status_code})")

    with patch("httpx.Client.post", side_effect=mock_post):
        with pytest.raises(ProviderNonRecoverableError):
            cf.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

        # Exactly 1 call: candidate 2 must NOT be attempted
        assert call_count == 1
        assert not cf.is_cooling_down()


def test_38_auth_error_policy_fallback_and_cooldown(clean_env, mock_genai_client):
    """
    Issue 3: When primary provider (Gemini) returns 401/403:
    - ProviderAuthError is raised by Gemini.
    - MultiProviderAI sets Gemini in HealthStatus.AUTH_ERROR and long cooldown.
    - MultiProviderAI falls back to Groq, which succeeds.
    """
    mock_genai_client.models.generate_content.side_effect = _create_gemini_api_error(
        401, "API key not valid. Please pass a valid API key."
    )
    gemini = GeminiProvider(api_key="test-key")
    groq = GroqProvider(api_key="test-key")
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq)

    with patch("httpx.Client.post") as mock_groq_post:
        mock_groq_post.return_value = _create_mock_httpx_response(200, {
            "choices": [{"message": {"content": "Groq response after Gemini 401"}}]
        })

        result = orch.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
        assert result == "Groq response after Gemini 401"

        # Gemini must be marked in AUTH_ERROR with cooldown active
        assert orch.is_provider_cooling_down("gemini")
        assert orch.provider_health["gemini"] == HealthStatus.AUTH_ERROR
        # Groq succeeded and is healthy
        assert not orch.is_provider_cooling_down("groq")


def test_39_groq_auth_error_falls_back_to_cloudflare(clean_env, mock_genai_client):
    """
    Issue 3: When Groq returns 401, MultiProviderAI sets Groq in AUTH_ERROR with long cooldown
    and falls back to Cloudflare.
    """
    gemini = GeminiProvider(api_key="test-key")
    groq = GroqProvider(api_key="test-key")
    cf = CloudflareWorkersAIProvider(account_id="test-cf-id", api_token="test-cf-token")
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq, cloudflare_provider=cf)
    orch.provider_cooldown["gemini"] = time.time() + 1000

    def mock_post(url, **kwargs):
        if "groq.com" in url:
            return _create_mock_httpx_response(401, {}, "Invalid Groq API key")
        elif "cloudflare.com" in url:
            return _create_mock_httpx_response(200, {
                "success": True,
                "result": {"response": "Cloudflare success after Groq 401"}
            })
        raise ValueError(f"Unexpected url: {url}")

    with patch("httpx.Client.post", side_effect=mock_post):
        result = orch.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
        assert result == "Cloudflare success after Groq 401"
        assert orch.is_provider_cooling_down("groq")
        assert orch.provider_health["groq"] == HealthStatus.AUTH_ERROR
        assert not orch.is_provider_cooling_down("cloudflare")


def test_40_model_registry_report_failure_with_extra_secrets_sanitization():
    """
    Issue 4: ModelRegistry.report_failure accepts extra_secrets, scrubs credentials,
    and returns fixed safe message without leaking secrets or causing circular imports.
    """
    gemini = GeminiProvider(api_key="AIzaSySecretGeminiKey123")
    registry = gemini.registry
    model_name = "gemini-3.1-flash-lite"
    raw_error = ValueError("Exception containing AIzaSySecretGeminiKey123 and custom token tok_999")

    registry.report_failure(model_name, raw_error, extra_secrets=["tok_999"])
    stored = registry.models[model_name].last_error["text"]
    assert "AIzaSySecretGeminiKey123" not in stored
    assert "tok_999" not in stored
    assert "[REDACTED" in stored

    # Also test sanitizer crash fallback
    with patch("app.ai.multi_provider.sanitize_secret", side_effect=RuntimeError("Sanitizer explosion")):
        registry.report_failure(model_name, raw_error, extra_secrets=["tok_999"])
        fallback_stored = registry.models[model_name].last_error["text"]
        assert fallback_stored == "[Error details redacted: sanitization failed]"
        assert "AIzaSySecretGeminiKey123" not in fallback_stored
        assert "tok_999" not in fallback_stored


def test_41_gemini_candidate_pool_exhausted_with_404_raises_non_recoverable_without_fallback(clean_env, mock_genai_client):
    """
    Requirement 1: When individual models return 404, Gemini attempts candidate 2.
    However, when all candidates in the Gemini pool fail with 404 (exhausting the candidate pool),
    GeminiProvider raises ProviderNonRecoverableError and MultiProviderAI halts immediately
    without triggering cross-provider fallback to Groq.
    """
    mock_genai_client.models.generate_content.side_effect = _create_gemini_api_error(
        404, "models/gemini-pool-model is not found for API version v1"
    )
    gemini = GeminiProvider(api_key="test-key")
    groq = GroqProvider(api_key="test-key")
    orch = MultiProviderAI(gemini_provider=gemini, groq_provider=groq)

    with patch("httpx.Client.post") as mock_groq_post:
        with pytest.raises(ProviderNonRecoverableError, match="404"):
            orch.generate_text([{"role": "user", "content": "hi"}], task_type="fast")

        # Gemini should attempt candidate models in pool (e.g. 3 models in fast pool)
        assert mock_genai_client.models.generate_content.call_count >= 2
        # Cross-provider fallback to Groq must NOT be triggered
        assert mock_groq_post.call_count == 0
        # No cooldown set on orchestrator for Gemini for permanent error
        assert not orch.is_provider_cooling_down("gemini")


def test_41b_gemini_single_model_404_fails_over_to_candidate_two_successfully(clean_env, mock_genai_client):
    """
    Requirement 1: An individual model returning 404 within Gemini allows failover
    to candidate 2 within Gemini, which succeeds.
    """
    resp_success = MagicMock()
    resp_success.text = "Success from candidate 2"
    mock_genai_client.models.generate_content.side_effect = [
        _create_gemini_api_error(404, "models/gemini-3.1-flash-lite not found"),
        resp_success
    ]
    gemini = GeminiProvider(api_key="test-key")
    result = gemini.generate_text([{"role": "user", "content": "hi"}], task_type="fast")
    assert result == "Success from candidate 2"
    assert mock_genai_client.models.generate_content.call_count == 2


def test_42_cloudflare_200_success_false_distinguishes_permanent_from_model_failover(clean_env):
    """
    Requirement 3: Cloudflare HTTP 200 with success=False:
    - Permanent request error (e.g. 'Invalid request schema') halts immediately via ProviderNonRecoverableError
      without attempting candidate 2 and without cooldown.
    - Model-specific error (e.g. 'Model not found') advances to candidate 2 which succeeds.
    """
    cf = CloudflareWorkersAIProvider(account_id="test-cf-id", api_token="test-cf-token")

    # Case A: Permanent request error halts immediately
    with patch("httpx.Client.post") as mock_post:
        mock_post.return_value = _create_mock_httpx_response(200, {
            "success": False,
            "errors": [{"message": "Invalid request schema: missing required messages field"}]
        })

        with pytest.raises(ProviderNonRecoverableError, match="Invalid request"):
            cf.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")

        # Must halt immediately on candidate 1: exactly 1 call
        assert mock_post.call_count == 1
        assert not cf.is_cooling_down()

    # Case B: Model-specific error fails over to candidate 2 which succeeds
    call_count = 0
    def mock_post_failover(url, **kwargs):
        nonlocal call_count
        call_count += 1
        if call_count == 1:
            return _create_mock_httpx_response(200, {
                "success": False,
                "errors": [{"message": "Model @cf/meta/llama-3.3-70b-instruct-fp8-fast is temporarily unavailable"}]
            })
        return _create_mock_httpx_response(200, {
            "success": True,
            "result": {"response": "Candidate 2 succeeded"}
        })

    with patch("httpx.Client.post", side_effect=mock_post_failover):
        res = cf.generate_text([{"role": "user", "content": "hi"}], task_type="heavy")
        assert res == "Candidate 2 succeeded"
        assert call_count == 2
        assert not cf.is_cooling_down()


def test_43_model_registry_unknown_env_model_registered_dynamically(monkeypatch):
    """
    Requirement 4: ModelRegistry.get_candidates() creates ModelEntry for unknown models
    configured via environment variables rather than skipping them, enabling health/cooldown
    tracking and dynamic configuration without code changes.
    """
    monkeypatch.setenv("FAST_MODEL_POOL", "gemini-custom-enterprise,gemini-3.1-flash-lite")
    registry = ModelRegistry()

    # Before calling get_candidates, custom model is not in registry.models
    assert "gemini-custom-enterprise" not in registry.models

    candidates = registry.get_candidates("fast")

    # Custom model is included in candidates
    assert candidates[0] == "gemini-custom-enterprise"
    # Dynamically created in registry.models
    assert "gemini-custom-enterprise" in registry.models
    entry = registry.models["gemini-custom-enterprise"]
    assert entry.family == "unknown"
    assert entry.enabled is True
    assert entry.supports_structured_json is True
    # Can track failure and cooldown without KeyError
    registry.report_failure("gemini-custom-enterprise", _create_gemini_api_error(429, "Resource exhausted: quota"))
    assert entry.health_status["text"] == HealthStatus.QUOTA_EXHAUSTED
    assert entry.cooldown_until["text"] > time.time()
