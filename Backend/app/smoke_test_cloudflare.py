"""
VoyageIQ - Cloudflare Workers AI Direct Smoke Test
Tests real Cloudflare Workers AI inference directly from the backend environment.
Bypasses MultiProviderAI fallback so failure or success is purely Cloudflare.
Safe for production and CI: Never exposes API tokens or Account IDs.
"""

import os
import sys
import re
import time
import logging
from typing import Optional, Any, Dict

import httpx

# Ensure parent and app directories are in sys.path
current_dir = os.path.dirname(os.path.abspath(__file__))
parent_dir = os.path.dirname(current_dir)
for path in [current_dir, parent_dir]:
    if path not in sys.path:
        sys.path.insert(0, path)

try:
    from dotenv import load_dotenv
    # Load from common locations if present (host-mode); in Docker, env vars are injected directly
    load_dotenv(os.path.join(parent_dir, ".env"))
    load_dotenv(os.path.join(current_dir, ".env"))
    load_dotenv()
except ImportError:
    pass

try:
    from app.ai.cloudflare_provider import CloudflareWorkersAIProvider
    from app.ai.multi_provider import (
        ProviderAuthError,
        ProviderNonRecoverableError,
        ProviderRecoverableError,
        sanitize_secret,
    )
except ImportError:
    from ai.cloudflare_provider import CloudflareWorkersAIProvider
    from ai.multi_provider import (
        ProviderAuthError,
        ProviderNonRecoverableError,
        ProviderRecoverableError,
        sanitize_secret,
    )

logger = logging.getLogger("cloudflare_smoke_test")


def is_valid_single_word_token(response: str, expected_token: str) -> bool:
    """
    Validates that the response contains strictly the expected token as a single word,
    allowing reasonable surrounding whitespace, quotes, markdown formatting, or punctuation,
    while rejecting responses like 'NOT READY', 'I am ready', or 'READY OR NOT'.
    """
    if not response or not expected_token:
        return False
    # Strip whitespace, quotes, markdown backticks/asterisks/underscores, and trailing sentence punctuation
    cleaned = re.sub(r"^[\s\"'`*_~]+|[\s\"'`*_~.,!?:;]+$", "", response).strip()
    return cleaned.upper() == expected_token.strip().upper()


def run_cloudflare_smoke_test(
    timeout: Optional[float] = None,
    expected_token: str = "READY",
    provider_override: Optional[Any] = None,
) -> Dict[str, Any]:
    """
    Executes a test inference request against Cloudflare Workers AI directly.
    Verifies that the model produces non-empty output strictly matching the expected token.
    Fails appropriately on empty output or unexpected responses (e.g. 'NOT READY').
    Returns a dictionary containing structured outcome details without exposing secrets.
    """
    results: Dict[str, Any] = {
        "status": "UNKNOWN",
        "configured": False,
        "account_id_present": False,
        "api_token_present": False,
        "endpoint": "",
        "model_tested": "",
        "latency_seconds": 0.0,
        "response_preview": "",
        "error_category": None,
        "message": "",
    }

    raw_account_id = os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip()
    raw_api_token = os.getenv("CLOUDFLARE_API_TOKEN", "").strip()

    results["account_id_present"] = bool(
        raw_account_id and raw_account_id not in ("your-cloudflare-account-id", "placeholder")
    )
    results["api_token_present"] = bool(
        raw_api_token and raw_api_token not in ("your-cloudflare-api-token", "placeholder")
    )

    provider = provider_override or CloudflareWorkersAIProvider(timeout=timeout)
    results["configured"] = bool(provider.is_configured())

    if not results["configured"]:
        results["status"] = "UNCONFIGURED"
        results["error_category"] = "MISSING_CREDENTIALS"
        results["message"] = (
            "Cloudflare credentials are not configured or contain placeholder values. "
            "Please configure CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN."
        )
        return results

    # Identify test model from fast pool or default
    candidates = provider.get_candidates("fast") if hasattr(provider, "get_candidates") else []
    test_model = candidates[0] if candidates else "@cf/meta/llama-3.1-8b-instruct-fast"
    results["model_tested"] = test_model
    base_url = getattr(provider, "base_url", "https://api.cloudflare.com/client/v4")
    results["endpoint"] = f"{base_url}/accounts/[REDACTED_ACCOUNT]/ai/run/{test_model}"

    test_prompt = [
        {"role": "user", "content": f"Respond with the single word: {expected_token}"}
    ]

    def _safe_sanitize(text: Any) -> str:
        if text is None:
            return ""
        s = str(text)
        try:
            if hasattr(provider, "_sanitize") and callable(provider._sanitize):
                res = provider._sanitize(s)
                if isinstance(res, str):
                    s = res
                else:
                    s = sanitize_secret(s, [raw_api_token, raw_account_id])
            else:
                s = sanitize_secret(s, [raw_api_token, raw_account_id])
        except Exception:
            s = sanitize_secret(s, [raw_api_token, raw_account_id])

        # Explicit redaction ensures both API token and Account ID are never exposed
        prov_token = getattr(provider, "api_token", "")
        prov_account = getattr(provider, "account_id", "")
        for tok in [raw_api_token, prov_token]:
            if tok and isinstance(tok, str) and len(tok) >= 4:
                s = s.replace(tok, "[REDACTED_CF_TOKEN]")
        for aid in [raw_account_id, prov_account]:
            if aid and isinstance(aid, str) and len(aid) >= 4:
                s = s.replace(aid, "[REDACTED_ACCOUNT]")
        return str(s)

    start_time = time.time()
    try:
        # Direct call to Cloudflare provider (bypasses Gemini/Groq multi-provider fallback)
        raw_response = provider.generate_text(
            messages=test_prompt,
            task_type="fast",
        )
        latency = round(time.time() - start_time, 2)
        results["latency_seconds"] = latency

        # Immediately sanitize raw response before any previewing, logging, or inspection
        sanitized_response = _safe_sanitize(raw_response)

        # Validate response: empty output check
        cleaned = sanitized_response.strip()
        if not cleaned:
            results["status"] = "EMPTY_OUTPUT"
            results["error_category"] = "EMPTY_RESPONSE"
            results["message"] = f"Cloudflare model {test_model} returned an empty response."
            return results

        # Preview from sanitized response
        results["response_preview"] = cleaned[:100]

        # Validate response: strict single-word expected token check
        if expected_token and not is_valid_single_word_token(cleaned, expected_token):
            results["status"] = "UNEXPECTED_OUTPUT"
            results["error_category"] = "UNEXPECTED_RESPONSE"
            results["message"] = (
                "Cloudflare response did not match expected verification token. "
                f"Received: '{results['response_preview']}'"
            )
            return results

        results["status"] = "SUCCESS"
        results["message"] = f"Inference succeeded in {latency}s via {test_model} with verified response token."
        return results

    except ProviderAuthError as e:
        results["latency_seconds"] = round(time.time() - start_time, 2)
        results["status"] = "AUTH_FAILURE"
        results["error_category"] = "AUTHENTICATION_ERROR"
        results["message"] = (
            f"Authentication failed: {_safe_sanitize(e)}. "
            "Verify that CLOUDFLARE_API_TOKEN is valid and has 'Workers AI: Read' permissions."
        )
        return results

    except ProviderNonRecoverableError as e:
        results["latency_seconds"] = round(time.time() - start_time, 2)
        err_msg = _safe_sanitize(e)
        if "404" in err_msg or "not found" in err_msg.lower():
            results["status"] = "MODEL_NOT_FOUND"
            results["error_category"] = "INVALID_MODEL_OR_ENDPOINT"
            results["message"] = f"Resource or model not found (404): {err_msg}."
        else:
            results["status"] = "INVALID_REQUEST"
            results["error_category"] = "REQUEST_ERROR"
            results["message"] = f"Request error: {err_msg}."
        return results

    except (httpx.TimeoutException, TimeoutError) as e:
        results["latency_seconds"] = round(time.time() - start_time, 2)
        err_msg = _safe_sanitize(e)
        results["status"] = "TIMEOUT"
        results["error_category"] = "TIMEOUT"
        results["message"] = f"Request timed out: {err_msg}."
        return results

    except ProviderRecoverableError as e:
        results["latency_seconds"] = round(time.time() - start_time, 2)
        err_msg = _safe_sanitize(e)
        if "429" in err_msg or "quota" in err_msg.lower() or "rate limit" in err_msg.lower():
            results["status"] = "RATE_LIMITED"
            results["error_category"] = "RATE_LIMIT_OR_QUOTA"
            results["message"] = f"Rate limited or quota exceeded (429): {err_msg}."
        elif "timeout" in err_msg.lower():
            results["status"] = "TIMEOUT"
            results["error_category"] = "TIMEOUT"
            results["message"] = f"Request timed out: {err_msg}."
        elif "empty" in err_msg.lower():
            results["status"] = "EMPTY_OUTPUT"
            results["error_category"] = "EMPTY_RESPONSE"
            results["message"] = f"Candidate models returned empty output: {err_msg}."
        else:
            results["status"] = "RECOVERABLE_FAILURE"
            results["error_category"] = "SERVICE_ERROR"
            results["message"] = f"Service failure: {err_msg}."
        return results

    except Exception as e:
        results["latency_seconds"] = round(time.time() - start_time, 2)
        err_msg = _safe_sanitize(e)
        if "timeout" in err_msg.lower():
            results["status"] = "TIMEOUT"
            results["error_category"] = "TIMEOUT"
            results["message"] = f"Connection timed out: {err_msg}."
        else:
            results["status"] = "UNEXPECTED_ERROR"
            results["error_category"] = "UNKNOWN_ERROR"
            results["message"] = f"Unexpected error: {err_msg}."
        return results


def main() -> int:
    """CLI entrypoint for running directly in terminal or container."""
    print("=" * 65)
    print(" VoyageIQ — Cloudflare Workers AI Smoke Test")
    print("=" * 65)

    outcome = run_cloudflare_smoke_test()

    print(f"Status:             {outcome['status']}")
    print(f"Account ID Set:     {'YES (redacted)' if outcome['account_id_present'] else 'NO'}")
    print(f"API Token Set:      {'YES (redacted)' if outcome['api_token_present'] else 'NO'}")
    print(f"Configured:         {outcome['configured']}")
    if outcome["model_tested"]:
        print(f"Model Tested:       {outcome['model_tested']}")
    if outcome["endpoint"]:
        print(f"Endpoint:           {outcome['endpoint']}")
    if outcome["latency_seconds"] > 0:
        print(f"Latency:            {outcome['latency_seconds']}s")
    if outcome["response_preview"]:
        print(f"Response Preview:   {outcome['response_preview']}")
    print(f"Details:            {outcome['message']}")
    print("=" * 65)

    if outcome["status"] == "SUCCESS":
        print("RESULT: PASS — Live Cloudflare Workers AI integration verified.")
        return 0
    elif outcome["status"] == "UNCONFIGURED":
        print("RESULT: SKIP — Cloudflare credentials are not configured.")
        return 0
    else:
        print(f"RESULT: FAIL — {outcome['status']}")
        return 1


# Pytest compatibility: skipped by default in ordinary test runs
try:
    import pytest

    @pytest.mark.skipif(
        os.getenv("RUN_LIVE_CLOUDFLARE_TEST", "").lower() not in ("true", "1", "yes"),
        reason="Skipped by default. Set RUN_LIVE_CLOUDFLARE_TEST=true to execute live inference."
    )
    def test_cloudflare_live_inference():
        outcome = run_cloudflare_smoke_test()
        assert outcome["configured"], f"Cloudflare is not configured: {outcome['message']}"
        assert outcome["status"] == "SUCCESS", f"Live Cloudflare call failed ({outcome['status']}): {outcome['message']}"
except ImportError:
    pass

if __name__ == "__main__":
    sys.exit(main())
