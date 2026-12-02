"""
VoyageIQ - Cloudflare Smoke Test Unit and Mock Test Suite
Verifies smoke test behavior under all success, failure, empty output,
unexpected response, and error conditions using isolated mocks.
"""

import pytest
from unittest.mock import MagicMock
import httpx

from app.smoke_test_cloudflare import run_cloudflare_smoke_test, is_valid_single_word_token
from app.ai.multi_provider import (
    ProviderAuthError,
    ProviderNonRecoverableError,
    ProviderRecoverableError,
)


def test_is_valid_single_word_token():
    """Verifies that only intended single-word responses pass, rejecting phrases like 'NOT READY'."""
    assert is_valid_single_word_token("READY", "READY")
    assert is_valid_single_word_token("ready", "READY")
    assert is_valid_single_word_token("READY.", "READY")
    assert is_valid_single_word_token("  READY!  \n", "READY")
    assert is_valid_single_word_token("**READY**", "READY")
    assert is_valid_single_word_token("`READY`", "READY")
    assert is_valid_single_word_token('"READY"', "READY")
    assert is_valid_single_word_token("'READY'", "READY")

    # Phrases containing the word must NOT pass
    assert not is_valid_single_word_token("NOT READY", "READY")
    assert not is_valid_single_word_token("I am ready", "READY")
    assert not is_valid_single_word_token("READY OR NOT", "READY")
    assert not is_valid_single_word_token("NOT_READY", "READY")
    assert not is_valid_single_word_token("UNREADY", "READY")
    assert not is_valid_single_word_token("READY READY", "READY")
    assert not is_valid_single_word_token("", "READY")
    assert not is_valid_single_word_token("   ", "READY")


def test_smoke_test_unconfigured(monkeypatch):
    """When credentials are not configured or placeholder, status is UNCONFIGURED."""
    monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID", raising=False)
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN", raising=False)

    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = False

    outcome = run_cloudflare_smoke_test(provider_override=mock_provider)
    assert outcome["status"] == "UNCONFIGURED"
    assert outcome["error_category"] == "MISSING_CREDENTIALS"
    assert not outcome["configured"]


def test_smoke_test_success_with_verified_token():
    """When model generates valid text containing single expected token, status is SUCCESS."""
    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = True
    mock_provider.get_candidates.return_value = ["@cf/meta/llama-3.1-8b-instruct-fast"]
    mock_provider.base_url = "https://api.cloudflare.com/client/v4"
    mock_provider.generate_text.return_value = "READY."

    outcome = run_cloudflare_smoke_test(provider_override=mock_provider, expected_token="READY")
    assert outcome["status"] == "SUCCESS"
    assert outcome["configured"]
    assert "READY." in outcome["response_preview"]
    assert outcome["error_category"] is None


def test_smoke_test_not_ready_fails():
    """When model responds with 'NOT READY', smoke test must fail with UNEXPECTED_OUTPUT."""
    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = True
    mock_provider.get_candidates.return_value = ["@cf/meta/llama-3.1-8b-instruct-fast"]
    mock_provider.base_url = "https://api.cloudflare.com/client/v4"
    mock_provider.generate_text.return_value = "NOT READY"

    outcome = run_cloudflare_smoke_test(provider_override=mock_provider, expected_token="READY")
    assert outcome["status"] == "UNEXPECTED_OUTPUT"
    assert outcome["error_category"] == "UNEXPECTED_RESPONSE"
    assert "did not match expected verification token" in outcome["message"]
    assert "NOT READY" in outcome["message"]


def test_smoke_test_empty_output_fails():
    """When model returns empty string, smoke test must fail with EMPTY_OUTPUT."""
    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = True
    mock_provider.get_candidates.return_value = ["@cf/meta/llama-3.1-8b-instruct-fast"]
    mock_provider.base_url = "https://api.cloudflare.com/client/v4"
    mock_provider.generate_text.return_value = ""

    outcome = run_cloudflare_smoke_test(provider_override=mock_provider)
    assert outcome["status"] == "EMPTY_OUTPUT"
    assert outcome["error_category"] == "EMPTY_RESPONSE"
    assert "empty response" in outcome["message"].lower()


def test_smoke_test_whitespace_output_fails():
    """When model returns whitespace only, smoke test must fail with EMPTY_OUTPUT."""
    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = True
    mock_provider.get_candidates.return_value = ["@cf/meta/llama-3.1-8b-instruct-fast"]
    mock_provider.base_url = "https://api.cloudflare.com/client/v4"
    mock_provider.generate_text.return_value = "   \n\t  "

    outcome = run_cloudflare_smoke_test(provider_override=mock_provider)
    assert outcome["status"] == "EMPTY_OUTPUT"
    assert outcome["error_category"] == "EMPTY_RESPONSE"


def test_smoke_test_unexpected_output_fails():
    """When model returns arbitrary conversational output, smoke test must fail with UNEXPECTED_OUTPUT."""
    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = True
    mock_provider.get_candidates.return_value = ["@cf/meta/llama-3.1-8b-instruct-fast"]
    mock_provider.base_url = "https://api.cloudflare.com/client/v4"
    mock_provider.generate_text.return_value = "I am an AI assistant and cannot say that."

    outcome = run_cloudflare_smoke_test(provider_override=mock_provider, expected_token="READY")
    assert outcome["status"] == "UNEXPECTED_OUTPUT"
    assert outcome["error_category"] == "UNEXPECTED_RESPONSE"
    assert "did not match expected verification token" in outcome["message"]


def test_smoke_test_does_not_echo_arbitrary_expected_token():
    """Verifies that unexpected-response error messages do not echo arbitrary expected_token values."""
    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = True
    mock_provider.get_candidates.return_value = ["@cf/meta/llama-3.1-8b-instruct-fast"]
    mock_provider.base_url = "https://api.cloudflare.com/client/v4"
    mock_provider.generate_text.return_value = "UNMATCHED_REPLY"

    arbitrary_token = "SECRET_CANARY_TOKEN_XYZ987"
    outcome = run_cloudflare_smoke_test(provider_override=mock_provider, expected_token=arbitrary_token)

    assert outcome["status"] == "UNEXPECTED_OUTPUT"
    assert outcome["error_category"] == "UNEXPECTED_RESPONSE"
    assert arbitrary_token not in outcome["message"]
    assert arbitrary_token not in outcome["response_preview"]
    assert "did not match expected verification token" in outcome["message"]


def test_smoke_test_redacts_tokens_and_account_id(monkeypatch):
    """Verifies that response preview and all error messages redact both API token and Account ID."""
    raw_token = "cfut_sensitive_secret_token_12345"
    raw_account = "bdd92cde40dfc655497fca71449891e8"
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", raw_token)
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", raw_account)

    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = True
    mock_provider.get_candidates.return_value = ["@cf/meta/llama-3.1-8b-instruct-fast"]
    mock_provider.base_url = "https://api.cloudflare.com/client/v4"

    # 1. Preview redaction
    mock_provider.generate_text.return_value = f"READY token={raw_token} account={raw_account}"
    outcome = run_cloudflare_smoke_test(provider_override=mock_provider)
    assert raw_token not in outcome["response_preview"]
    assert raw_account not in outcome["response_preview"]

    # 2. Auth error redaction
    mock_provider.generate_text.side_effect = ProviderAuthError(f"Auth failed with token {raw_token} for account {raw_account}")
    outcome = run_cloudflare_smoke_test(provider_override=mock_provider)
    assert raw_token not in outcome["message"]
    assert raw_account not in outcome["message"]

    # 3. Non-recoverable error redaction
    mock_provider.generate_text.side_effect = ProviderNonRecoverableError(f"Bad request: token {raw_token} account {raw_account}")
    outcome = run_cloudflare_smoke_test(provider_override=mock_provider)
    assert raw_token not in outcome["message"]
    assert raw_account not in outcome["message"]

    # 4. Recoverable error redaction
    mock_provider.generate_text.side_effect = ProviderRecoverableError(f"500 Internal error with token {raw_token} on {raw_account}")
    outcome = run_cloudflare_smoke_test(provider_override=mock_provider)
    assert raw_token not in outcome["message"]
    assert raw_account not in outcome["message"]

    # 5. Generic exception redaction
    mock_provider.generate_text.side_effect = RuntimeError(f"Unexpected crash containing {raw_token} and {raw_account}")
    outcome = run_cloudflare_smoke_test(provider_override=mock_provider)
    assert raw_token not in outcome["message"]
    assert raw_account not in outcome["message"]


def test_smoke_test_response_containing_api_token_or_account_id_is_redacted(monkeypatch):
    """
    Focused test verifying that when a raw model response contains the API token or Account ID,
    neither secret appears anywhere in the returned outcome (preview, message, or other fields).
    """
    secret_token = "cfut_very_secret_token_abc987654321"
    secret_account = "cf_account_secret_112233445566"
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", secret_token)
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", secret_account)

    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = True
    mock_provider.get_candidates.return_value = ["@cf/meta/llama-3.1-8b-instruct-fast"]
    mock_provider.base_url = "https://api.cloudflare.com/client/v4"
    mock_provider.api_token = secret_token
    mock_provider.account_id = secret_account

    # Scenario A: Response with token and account id embedded in text
    mock_provider.generate_text.return_value = f"READY API_TOKEN={secret_token} ACCOUNT_ID={secret_account}"

    outcome = run_cloudflare_smoke_test(provider_override=mock_provider, expected_token="READY")

    # Verify no field in the outcome dictionary contains either secret
    for key, value in outcome.items():
        val_str = str(value)
        assert secret_token not in val_str, f"Secret token leaked in outcome['{key}']"
        assert secret_account not in val_str, f"Secret account ID leaked in outcome['{key}']"

    assert outcome["status"] == "UNEXPECTED_OUTPUT"
    assert "[REDACTED" in outcome["response_preview"]
    assert "[REDACTED" in outcome["message"]

    # Scenario B: Response where the model literally echos only the secret token
    mock_provider.generate_text.return_value = secret_token
    outcome_echo = run_cloudflare_smoke_test(provider_override=mock_provider, expected_token="READY")
    for key, value in outcome_echo.items():
        val_str = str(value)
        assert secret_token not in val_str, f"Secret token leaked in echo outcome['{key}']"
        assert secret_account not in val_str, f"Secret account ID leaked in echo outcome['{key}']"
    assert outcome_echo["status"] == "UNEXPECTED_OUTPUT"

    # Scenario C: Response where the model literally echos only the account ID
    mock_provider.generate_text.return_value = secret_account
    outcome_acc = run_cloudflare_smoke_test(provider_override=mock_provider, expected_token="READY")
    for key, value in outcome_acc.items():
        val_str = str(value)
        assert secret_token not in val_str, f"Secret token leaked in acc outcome['{key}']"
        assert secret_account not in val_str, f"Secret account ID leaked in acc outcome['{key}']"
    assert outcome_acc["status"] == "UNEXPECTED_OUTPUT"


def test_smoke_test_real_httpx_timeout():
    """Verifies handling of real httpx.TimeoutException / ReadTimeout."""
    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = True
    mock_provider.get_candidates.return_value = ["@cf/meta/llama-3.1-8b-instruct-fast"]
    mock_provider.base_url = "https://api.cloudflare.com/client/v4"
    mock_provider.generate_text.side_effect = httpx.ReadTimeout("The read operation timed out")

    outcome = run_cloudflare_smoke_test(provider_override=mock_provider)
    assert outcome["status"] == "TIMEOUT"
    assert outcome["error_category"] == "TIMEOUT"
    assert "timed out" in outcome["message"].lower()


def test_smoke_test_provider_recoverable_timeout():
    """Verifies handling of provider-classified recoverable timeout error."""
    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = True
    mock_provider.get_candidates.return_value = ["@cf/meta/llama-3.1-8b-instruct-fast"]
    mock_provider.base_url = "https://api.cloudflare.com/client/v4"
    mock_provider.generate_text.side_effect = ProviderRecoverableError("Timeout on @cf/meta/llama-3.1-8b-instruct-fast: ReadTimeout")

    outcome = run_cloudflare_smoke_test(provider_override=mock_provider)
    assert outcome["status"] == "TIMEOUT"
    assert outcome["error_category"] == "TIMEOUT"
    assert "timed out" in outcome["message"].lower()


def test_smoke_test_model_not_found():
    """When Cloudflare returns 404 resource not found, status is MODEL_NOT_FOUND."""
    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = True
    mock_provider.get_candidates.return_value = ["@cf/meta/invalid-model"]
    mock_provider.base_url = "https://api.cloudflare.com/client/v4"
    mock_provider.generate_text.side_effect = ProviderNonRecoverableError("Cloudflare not found (404): model does not exist")

    outcome = run_cloudflare_smoke_test(provider_override=mock_provider)
    assert outcome["status"] == "MODEL_NOT_FOUND"
    assert outcome["error_category"] == "INVALID_MODEL_OR_ENDPOINT"


def test_smoke_test_rate_limited():
    """When Cloudflare returns rate limit or quota exceeded, status is RATE_LIMITED."""
    mock_provider = MagicMock()
    mock_provider.is_configured.return_value = True
    mock_provider.get_candidates.return_value = ["@cf/meta/llama-3.1-8b-instruct-fast"]
    mock_provider.base_url = "https://api.cloudflare.com/client/v4"
    mock_provider.generate_text.side_effect = ProviderRecoverableError("Cloudflare quota exceeded (429)")

    outcome = run_cloudflare_smoke_test(provider_override=mock_provider)
    assert outcome["status"] == "RATE_LIMITED"
    assert outcome["error_category"] == "RATE_LIMIT_OR_QUOTA"
