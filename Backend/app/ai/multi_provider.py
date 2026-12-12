"""
VoyageIQ - Multi-Provider AI Fallback Orchestrator
Manages configurable fallback across Google Gemini, Groq, and Cloudflare Workers AI.
"""

import os
import re
import json
import time
import logging
from typing import List, Dict, Any, Optional

logger = logging.getLogger(__name__)

def sanitize_secret(text: Any, extra_secrets: Optional[List[Optional[str]]] = None) -> str:
    """
    Scrubs sensitive API keys, bearer tokens, headers, and secrets from error messages and logs.
    """
    if text is None:
        return ""
    try:
        s = str(text)
        # Gemini keys: AIzaSy...
        s = re.sub(r'AIza[0-9A-Za-z-_]{20,}', '[REDACTED_GEMINI_KEY]', s)
        # Groq keys: gsk_...
        s = re.sub(r'gsk_[0-9A-Za-z]{15,}', '[REDACTED_GROQ_KEY]', s)
        # General sk- keys:
        s = re.sub(r'sk-[a-zA-Z0-9_-]{15,}', '[REDACTED_API_KEY]', s)
        # Bearer tokens (standalone or in headers)
        s = re.sub(r'Bearer\s+[A-Za-z0-9-_.]+', 'Bearer [REDACTED_TOKEN]', s, flags=re.IGNORECASE)
        # Authorization header patterns: 'Authorization': 'Bearer ...' or 'Authorization': '...'
        s = re.sub(r'(?i)(["\']?authorization["\']?\s*:\s*["\']?)(?:bearer\s+)?[^"\'\}\n,]+(["\']?)', r'\1[REDACTED_TOKEN]\2', s)
        # Key-value / JSON / Query parameter secrets (api_key=..., "token": "...", etc.)
        s = re.sub(r'(?i)(api[-_]?key|token|secret|password|auth|x-api-key|\bkey)([\'"]?\s*[:=]\s*[\'"]?)([^\s&"\'\},]+)', r'\1\2[REDACTED]', s)
        # Cloudflare account paths if sensitive
        s = re.sub(r'/accounts/[0-9a-fA-F]{32}/', '/accounts/[REDACTED_ACCOUNT]/', s)
        if extra_secrets:
            for secret in extra_secrets:
                if secret and len(secret) >= 4 and secret not in ["placeholder", "your-gemini-key"]:
                    s = s.replace(secret, "[REDACTED]")
        return s
    except Exception:
        return "[Error details redacted: sanitization failed]"


def repair_truncated_json(s: str) -> Optional[str]:
    """
    Attempts to repair JSON strings truncated mid-stream by LLM output limits.
    Handles unclosed strings, trailing commas/colons, and unclosed arrays/objects.
    """
    import re
    start = -1
    for i, c in enumerate(s):
        if c in '{[':
            start = i
            break
    if start == -1:
        return None
    s = s[start:]

    stack = []
    in_string = False
    escape = False

    for ch in s:
        if escape:
            escape = False
            continue
        if ch == '\\':
            escape = True
            continue
        if ch == '"':
            in_string = not in_string
            continue
        if in_string:
            continue
        if ch == '{':
            stack.append('}')
        elif ch == '[':
            stack.append(']')
        elif ch in ('}', ']'):
            if stack and stack[-1] == ch:
                stack.pop()

    repaired = s
    if in_string:
        if repaired.endswith('\\'):
            repaired = repaired[:-1]
        repaired += '"'

    # Clean up trailing incomplete key or colon
    repaired = re.sub(r':\s*$', ': ""', repaired.strip())
    repaired = re.sub(r',\s*$', '', repaired.strip())

    while stack:
        repaired = re.sub(r',\s*$', '', repaired.strip())
        repaired = re.sub(r':\s*$', ': ""', repaired.strip())
        closer = stack.pop()
        repaired += closer

    # Fix trailing commas inside arrays or objects: [a, b,] -> [a, b]
    repaired = re.sub(r',\s*([\]}])', r'\1', repaired)

    try:
        parsed_repaired = json.loads(repaired)
        if not (isinstance(parsed_repaired, (dict, list)) and len(parsed_repaired) == 0):
            return repaired
    except Exception:
        pass
    # Fallback: strip back to last complete element
    for _ in range(5):
        last_comma = repaired.rfind(',')
        if last_comma != -1:
            temp = repaired[:last_comma]
            stk = []
            in_s = False
            esc = False
            for c in temp:
                if esc:
                    esc = False
                    continue
                if c == '\\':
                    esc = True
                    continue
                if c == '"':
                    in_s = not in_s
                    continue
                if in_s:
                    continue
                if c == '{':
                    stk.append('}')
                elif c == '[':
                    stk.append(']')
                elif c in ('}', ']'):
                    if stk and stk[-1] == c:
                        stk.pop()
            if in_s:
                temp += '"'
            while stk:
                temp = re.sub(r',\s*$', '', temp.strip())
                temp += stk.pop()
            temp = re.sub(r',\s*([\]}])', r'\1', temp)
            try:
                parsed_temp = json.loads(temp)
                if not (isinstance(parsed_temp, (dict, list)) and len(parsed_temp) == 0):
                    return temp
            except Exception:
                pass
    return None


def extract_and_validate_json(text: Any) -> str:
    """
    Strips markdown code block fences and surrounding text, and validates
    that the content is valid JSON syntax via json.loads.
    Attempts automatic repair if JSON is slightly truncated or contains trailing commas.
    Raises ValueError / JSONDecodeError if text is None, empty, or cannot be parsed as JSON.
    """
    if text is None:
        raise ValueError("Cannot extract JSON from None")

    cleaned = str(text).strip()
    if not cleaned:
        raise ValueError("Cannot extract JSON from empty content")

    import re

    # 1. Look for ```json ... ``` or ``` ... ``` code blocks anywhere
    code_block = re.search(r'```(?:json)?\s*([\s\S]*?)(?:```|$)', cleaned, re.IGNORECASE)
    if code_block and code_block.group(1).strip():
        candidate = code_block.group(1).strip()
        if "{" in candidate or "[" in candidate:
            cleaned = candidate

    # 2. Direct attempt: is it already valid JSON?
    try:
        json.loads(cleaned)
        return cleaned
    except Exception:
        pass

    # 3. Strip conversational preamble/suffix outside outermost braces/brackets
    if not (cleaned.startswith("{") or cleaned.startswith("[")):
        start_brace = cleaned.find("{")
        start_bracket = cleaned.find("[")
        start_idx = -1
        if start_brace != -1 and start_bracket != -1:
            start_idx = min(start_brace, start_bracket)
        elif start_brace != -1:
            start_idx = start_brace
        elif start_bracket != -1:
            start_idx = start_bracket

        if start_idx != -1:
            end_brace = cleaned.rfind("}")
            end_bracket = cleaned.rfind("]")
            end_idx = max(end_brace, end_bracket)
            if end_idx > start_idx:
                candidate = cleaned[start_idx:end_idx + 1]
                try:
                    json.loads(candidate)
                    return candidate
                except Exception:
                    pass

    # 4. Clean trailing commas inside arrays or objects: [1, 2,] -> [1, 2]
    cleaned_no_trailing = re.sub(r',\s*([\]}])', r'\1', cleaned)
    try:
        json.loads(cleaned_no_trailing)
        return cleaned_no_trailing
    except Exception:
        pass

    # 5. Attempt repair of truncated JSON (e.g. from token cutoff)
    repaired = repair_truncated_json(cleaned)
    if repaired:
        return repaired

    # 6. If all repair attempts fail, perform raw json.loads to raise a descriptive JSONDecodeError
    json.loads(cleaned)
    return cleaned


# Base error imported from sibling provider module
from .provider import (
    AIProviderError,
    HealthStatus,
    FailureCategory,
    ValidationError
)

class ProviderRecoverableError(AIProviderError):
    """
    Recoverable error that warrants attempting the next provider in the fallback chain.
    Includes rate limits (429), quota exhaustion, service unavailability (503/502/504),
    temporary network timeouts, and empty model outputs.
    """
    pass

class ProviderNonRecoverableError(AIProviderError):
    """
    Non-recoverable error that must NOT trigger provider fallback.
    Includes malformed input requests (400), invalid schema requests, or local validation failures.
    """
    pass

class ProviderAuthError(AIProviderError):
    """
    Authentication or authorization error (401/403 or missing credentials).
    Allows skipping unconfigured providers or attempting next configured provider.
    """
    pass


class MultiProviderAI:
    """
    Facade and orchestrator providing a unified AI interface with automatic,
    configurable multi-provider fallback.
    """

    def __init__(
        self,
        gemini_provider: Optional[Any] = None,
        groq_provider: Optional[Any] = None,
        cloudflare_provider: Optional[Any] = None,
        fallback_order: Optional[List[str]] = None,
    ):
        from dotenv import load_dotenv
        load_dotenv()

        # Import sibling providers cleanly inside the same package namespace
        from .provider import GeminiProvider
        from .groq_provider import GroqProvider
        from .cloudflare_provider import CloudflareWorkersAIProvider

        self.gemini_provider = gemini_provider or GeminiProvider()
        self.groq_provider = groq_provider or GroqProvider()
        self.cloudflare_provider = cloudflare_provider or CloudflareWorkersAIProvider()

        self.providers: Dict[str, Any] = {
            "gemini": self.gemini_provider,
            "groq": self.groq_provider,
            "cloudflare": self.cloudflare_provider,
        }

        self._custom_fallback_order = fallback_order

        # Provider health & cooldown tracking
        self.provider_cooldown: Dict[str, float] = {
            "gemini": 0.0,
            "groq": 0.0,
            "cloudflare": 0.0,
        }
        self.provider_health: Dict[str, HealthStatus] = {
            "gemini": HealthStatus.HEALTHY,
            "groq": HealthStatus.HEALTHY,
            "cloudflare": HealthStatus.HEALTHY,
        }

        self.provider_short_cooldown = int(os.getenv("SHORT_MODEL_COOLDOWN_SECONDS", "60"))
        self.provider_quota_cooldown = int(os.getenv("QUOTA_MODEL_COOLDOWN_SECONDS", "86400"))

    @property
    def registry(self):
        return self.gemini_provider.registry

    @property
    def client(self):
        return self.gemini_provider.client

    @property
    def embedding_model(self) -> str:
        return self.gemini_provider.embedding_model

    @property
    def temperature(self) -> float:
        return self.gemini_provider.temperature

    @property
    def max_tokens(self) -> int:
        return self.gemini_provider.max_tokens

    def get_fallback_order(self) -> List[str]:
        """
        Resolves the configured fallback order.
        Default: ['gemini', 'groq', 'cloudflare']
        """
        if self._custom_fallback_order:
            return [p.strip().lower() for p in self._custom_fallback_order if p.strip()]

        env_val = os.getenv("AI_PROVIDER_FALLBACK_ORDER")
        if env_val:
            order = [p.strip().lower() for p in env_val.split(",") if p.strip()]
            if order:
                return order

        return ["gemini", "groq", "cloudflare"]

    def is_provider_cooling_down(self, provider_name: str) -> bool:
        provider = self.providers.get(provider_name)
        # Check both orchestrator-level cooldown and provider-level cooldown
        orch_cooling = self.provider_cooldown.get(provider_name, 0.0) > time.time()
        prov_cooling = hasattr(provider, "is_cooling_down") and provider.is_cooling_down()
        return orch_cooling or prov_cooling

    def reset_cooldowns(self):
        """Resets all provider cooldowns to active/healthy state."""
        for p in self.providers.keys():
            self.provider_cooldown[p] = 0.0
            self.provider_health[p] = HealthStatus.HEALTHY
            prov = self.providers.get(p)
            if hasattr(prov, "cooldown_until"):
                prov.cooldown_until = 0.0
            if hasattr(prov, "registry") and hasattr(prov.registry, "models"):
                for model_entry in prov.registry.models.values():
                    for cap in ["text", "json"]:
                        model_entry.cooldown_until[cap] = 0.0
                        model_entry.health_status[cap] = HealthStatus.HEALTHY

    def report_provider_success(self, provider_name: str):
        self.provider_health[provider_name] = HealthStatus.HEALTHY
        self.provider_cooldown[provider_name] = 0.0
        provider = self.providers.get(provider_name)
        if hasattr(provider, "cooldown_until"):
            provider.cooldown_until = 0.0

    def report_provider_failure(self, provider_name: str, error: Exception, is_quota: bool = False):
        if not self._is_recoverable_error(error):
            # Non-recoverable errors (e.g. invalid requests or programming bugs) do not trigger cooldowns
            return

        is_auth = isinstance(error, ProviderAuthError)
        cooldown = self.provider_quota_cooldown if (is_quota or is_auth) else self.provider_short_cooldown

        if is_auth:
            self.provider_cooldown[provider_name] = time.time() + cooldown
            self.provider_health[provider_name] = HealthStatus.AUTH_ERROR
        elif is_quota:
            self.provider_cooldown[provider_name] = time.time() + cooldown
            self.provider_health[provider_name] = HealthStatus.QUOTA_EXHAUSTED
        elif provider_name != "gemini":
            self.provider_cooldown[provider_name] = time.time() + cooldown
            self.provider_health[provider_name] = HealthStatus.TEMPORARILY_UNAVAILABLE
        else:
            self.provider_health[provider_name] = HealthStatus.TEMPORARILY_UNAVAILABLE

        provider = self.providers.get(provider_name)
        if hasattr(provider, "cooldown_until"):
            provider.cooldown_until = time.time() + cooldown

    def _is_recoverable_error(self, error: Exception) -> bool:
        """
        Classifies whether an error is an explicitly recognized recoverable error
        (qualifying for multi-provider fallback) or a non-recoverable error.
        Unexpected application and programming exceptions always return False.
        """
        if isinstance(error, ProviderNonRecoverableError) or error.__class__.__name__ == "ProviderNonRecoverableError":
            return False
        if isinstance(error, ValidationError) or error.__class__.__name__ == "ValidationError":
            return False

        # Explicitly recognized multi-provider error types
        if isinstance(error, (ProviderRecoverableError, ProviderAuthError)) or error.__class__.__name__ in ("ProviderRecoverableError", "ProviderAuthError"):
            return True

        from google.genai.errors import APIError
        if isinstance(error, APIError):
            if error.code in [401, 403]:
                return True
            if error.code in [429, 500, 502, 503, 504]:
                return True
            if error.code in [400, 404, 422]:
                return False
            if error.code is not None and 400 <= error.code < 500:
                return False
            if error.code is None:
                err_str = str(error).lower()
                if any(k in err_str for k in ["400", "404", "422", "bad request", "invalid request", "invalid argument", "not found"]):
                    return False
                if any(k in err_str for k in ["quota", "rate limit", "unavailable", "503", "429"]):
                    return True

        import httpx
        if isinstance(error, httpx.HTTPStatusError):
            code = error.response.status_code
            if code in [401, 403]:
                return True
            if 400 <= code < 500 and code != 429:
                return False
            if code in [429, 500, 502, 503, 504]:
                return True

        if isinstance(error, (httpx.TimeoutException, httpx.NetworkError, httpx.ConnectError, TimeoutError, ConnectionError)):
            return True

        # JSON parsing failures, unterminated strings, or empty responses are recoverable model generation failures
        if isinstance(error, json.JSONDecodeError):
            return True

        if isinstance(error, ValueError):
            err_msg = str(error).lower()
            if any(k in err_msg for k in [
                "empty generation", "json", "malformed", "unterminated string",
                "expecting value", "expecting ',' delimiter", "expecting ':' delimiter",
                "invalid control character", "line ", "char "
            ]):
                return True
            return False

        # GeminiProvider failure when all internal model attempts failed
        if isinstance(error, AIProviderError) or "AIProviderError" in error.__class__.__name__:
            err_str = str(error).lower()
            if any(k in err_str for k in ["400", "404", "422", "bad request", "invalid request", "invalid argument", "not found", "non-recoverable", "client error"]):
                return False
            if any(k in err_str for k in [
                "quota", "rate limit", "429", "timeout", "timed out",
                "503", "502", "504", "500", "high demand", "unavailable",
                "connection", "network", "fallback attempts failed",
                "service error"
            ]):
                return True

        # All other exceptions (TypeError, KeyError, AttributeError, RuntimeError, custom exceptions, etc.)
        # are unexpected and non-recoverable
        return False

    def count_tokens(self, messages: List[Dict[str, str]]) -> int:
        """Counts or estimates tokens."""
        # Always safe to call gemini count_tokens (has fast fallback)
        return self.gemini_provider.count_tokens(messages)

    def embed_text(self, contents: List[str]) -> List[List[float]]:
        """
        Generates embeddings with multi-tier resilience:
        1. Gemini embeddings (batched) when healthy
        2. Cloudflare Workers AI (@cf/baai/bge-base-en-v1.5) if configured
        3. Deterministic local hashed n-gram vector fallback so RAG never crashes
        """
        if not contents:
            return []

        # Keep vector space consistent within a cooldown window if Gemini recently failed
        gemini_ready = (
            hasattr(self.gemini_provider, "is_configured")
            and self.gemini_provider.is_configured()
            and not self.is_provider_cooling_down("gemini")
        )
        if gemini_ready:
            try:
                return self.gemini_provider.embed_text(contents)
            except Exception as e:
                logger.warning(f"Gemini embedding failed, trying fallback embedder: {sanitize_secret(e)}")

        cf_ready = (
            hasattr(self.cloudflare_provider, "is_configured")
            and self.cloudflare_provider.is_configured()
            and hasattr(self.cloudflare_provider, "embed_text")
            and not self.is_provider_cooling_down("cloudflare")
        )
        if cf_ready:
            try:
                return self.cloudflare_provider.embed_text(contents)
            except Exception as e:
                logger.warning(f"Cloudflare embedding failed, falling back to local vector embedder: {sanitize_secret(e)}")

        return self._local_embed_text(contents)

    def _local_embed_text(self, contents: List[str], dim: int = 768) -> List[List[float]]:
        """Deterministic, zero-dependency hashed word + bigram embedding fallback."""
        import hashlib
        import math
        from .nlp_utils import tokenize_words

        vectors: List[List[float]] = []
        for text in contents:
            vec = [0.0] * dim
            tokens = tokenize_words(text or "", remove_stopwords=True)
            features = list(tokens) + [f"{tokens[i]}_{tokens[i+1]}" for i in range(len(tokens) - 1)]
            for feat in features:
                h = int(hashlib.blake2b(feat.encode("utf-8"), digest_size=4).hexdigest(), 16)
                idx = h % dim
                sign = 1.0 if ((h >> 31) & 1) == 0 else -1.0
                vec[idx] += sign
            norm = math.sqrt(sum(v * v for v in vec)) or 1.0
            vectors.append([v / norm for v in vec])
        return vectors

    def generate_text(
        self,
        messages: List[Dict[str, str]],
        task_type: str = "heavy",
        response_format: Optional[str] = None
    ) -> str:
        """
        Attempts text generation across configured providers in fallback order.
        """
        order = self.get_fallback_order()
        attempts_log = []
        configured_count = 0

        for provider_name in order:
            provider = self.providers.get(provider_name)
            if not provider:
                logger.warning(f"Unknown provider '{provider_name}' in fallback order. Skipping.")
                continue

            # Check configuration
            if hasattr(provider, "is_configured") and not provider.is_configured():
                logger.info(f"Provider '{provider_name}' is not configured (missing credentials). Skipping.")
                attempts_log.append(f"{provider_name}: unconfigured")
                continue

            configured_count += 1

            # Check cooldown
            if self.is_provider_cooling_down(provider_name):
                remaining = max(0, int(self.provider_cooldown.get(provider_name, 0.0) - time.time()))
                logger.warning(f"Provider '{provider_name}' is in cooldown for {remaining}s. Skipping.")
                attempts_log.append(f"{provider_name}: cooling down ({remaining}s remaining)")
                continue

            try:
                logger.info(f"Calling provider '{provider_name}' for task '{task_type}'")
                result = provider.generate_text(
                    messages=messages,
                    task_type=task_type,
                    response_format=response_format
                )

                self.report_provider_success(provider_name)
                logger.info(f"Provider '{provider_name}' successfully completed task '{task_type}'")
                return result

            except ProviderNonRecoverableError as e:
                sanitized_msg = sanitize_secret(str(e))
                logger.error(f"Provider '{provider_name}' encountered non-recoverable error: {sanitized_msg}. Halting fallback.")
                raise

            except Exception as e:
                sanitized_msg = sanitize_secret(str(e))
                if not self._is_recoverable_error(e):
                    logger.error(f"Provider '{provider_name}' failed with non-recoverable error: {sanitized_msg}. Halting fallback.")
                    raise

                is_quota = "quota" in sanitized_msg.lower() or "429" in sanitized_msg.lower()
                self.report_provider_failure(provider_name, e, is_quota=is_quota)
                attempts_log.append(f"{provider_name}: {sanitized_msg}")
                logger.warning(f"Provider '{provider_name}' failed with recoverable error: {sanitized_msg}. Triggering fallback.")
                continue

        # If all providers failed
        summary = "; ".join(attempts_log) if attempts_log else "No providers available or configured."
        sanitized_summary = sanitize_secret(summary)
        raise AIProviderError(f"All configured AI providers ({', '.join(order)}) failed for task '{task_type}'. Summary: {sanitized_summary}")

    def generate_json(
        self,
        messages: List[Dict[str, str]],
        task_type: str = "requirement_extraction"
    ) -> str:
        """
        Generates structured JSON output with multi-provider fallback,
        calling provider.generate_json directly.
        """
        order = self.get_fallback_order()
        attempts_log = []

        for provider_name in order:
            provider = self.providers.get(provider_name)
            if not provider:
                continue

            if hasattr(provider, "is_configured") and not provider.is_configured():
                logger.info(f"Provider '{provider_name}' is not configured (missing credentials). Skipping.")
                attempts_log.append(f"{provider_name}: unconfigured")
                continue

            if self.is_provider_cooling_down(provider_name):
                remaining = max(0, int(self.provider_cooldown.get(provider_name, 0.0) - time.time()))
                logger.warning(f"Provider '{provider_name}' is in cooldown for {remaining}s. Skipping.")
                attempts_log.append(f"{provider_name}: cooling down ({remaining}s remaining)")
                continue

            try:
                logger.info(f"Calling provider '{provider_name}' generate_json for task '{task_type}'")
                if hasattr(provider, "generate_json"):
                    result = provider.generate_json(messages=messages, task_type=task_type)
                else:
                    result = provider.generate_text(messages=messages, task_type=task_type, response_format="json_object")

                # Validate JSON syntax and strip markdown fences so malformed JSON cannot pass silently
                validated_json = extract_and_validate_json(result)

                self.report_provider_success(provider_name)
                logger.info(f"Provider '{provider_name}' successfully completed generate_json for task '{task_type}'")
                return validated_json

            except ProviderNonRecoverableError as e:
                sanitized_msg = sanitize_secret(str(e))
                logger.error(f"Provider '{provider_name}' non-recoverable error in generate_json: {sanitized_msg}. Halting fallback.")
                raise

            except Exception as e:
                sanitized_msg = sanitize_secret(str(e))
                if not self._is_recoverable_error(e):
                    logger.error(f"Provider '{provider_name}' failed with non-recoverable error in generate_json: {sanitized_msg}. Halting fallback.")
                    raise

                is_quota = "quota" in sanitized_msg.lower() or "429" in sanitized_msg.lower()
                self.report_provider_failure(provider_name, e, is_quota=is_quota)
                attempts_log.append(f"{provider_name}: {sanitized_msg}")
                logger.warning(f"Provider '{provider_name}' failed in generate_json with recoverable error: {sanitized_msg}. Triggering fallback.")
                continue

        summary = "; ".join(attempts_log) if attempts_log else "No providers available or configured."
        sanitized_summary = sanitize_secret(summary)
        raise AIProviderError(f"All configured AI providers ({', '.join(order)}) failed for task '{task_type}'. Summary: {sanitized_summary}")

    def stream_text(
        self,
        messages: List[Dict[str, str]],
        task_type: str = "heavy"
    ):
        """
        Streams text from the first healthy configured provider.
        If a failure occurs after the first chunk has already been yielded to the caller,
        fails clearly rather than silently restarting from the next provider to prevent
        duplicate or corrupted concatenated responses.
        """
        order = self.get_fallback_order()
        for provider_name in order:
            provider = self.providers.get(provider_name)
            if not provider or (hasattr(provider, "is_configured") and not provider.is_configured()):
                continue
            if self.is_provider_cooling_down(provider_name):
                continue

            yielded_any = False
            try:
                for chunk in provider.stream_text(messages, task_type=task_type):
                    yielded_any = True
                    yield chunk
                self.report_provider_success(provider_name)
                return
            except ProviderNonRecoverableError as e:
                sanitized_msg = sanitize_secret(str(e))
                logger.error(f"Streaming on provider '{provider_name}' encountered non-recoverable error: {sanitized_msg}. Halting fallback.")
                raise
            except Exception as e:
                sanitized = sanitize_secret(str(e))
                if yielded_any:
                    logger.error(
                        f"Streaming on provider '{provider_name}' failed after yielding partial response: {sanitized}. "
                        "Halting stream to prevent duplicate or corrupted output."
                    )
                    raise AIProviderError(
                        f"Streaming failed after partial response from provider '{provider_name}': {sanitized}"
                    ) from e

                # Programming errors and non-recoverable errors must propagate immediately without fallback
                if not self._is_recoverable_error(e):
                    logger.error(f"Streaming on provider '{provider_name}' failed with non-recoverable error: {sanitized}. Halting fallback.")
                    raise

                self.report_provider_failure(provider_name, e)
                logger.warning(f"Streaming on provider '{provider_name}' failed before yielding: {sanitized}. Falling back.")
                continue

        raise AIProviderError("Streaming failed across all configured AI providers.")

    def get_status(self, probe: bool = False) -> Dict[str, Any]:
        """Return provider configuration, health, cooldowns, session usage, and live rate limits."""
        order = self.get_fallback_order()
        now = time.time()
        providers_out: List[Dict[str, Any]] = []

        for name in order:
            prov = self.providers.get(name)
            if not prov:
                continue
            configured = bool(hasattr(prov, "is_configured") and prov.is_configured())
            cooling = self.is_provider_cooling_down(name) if configured else False
            cooldown_rem = 0
            if cooling:
                cd_until = max(
                    float(self.provider_cooldown.get(name, 0.0) or 0.0),
                    float(getattr(prov, "cooldown_until", 0.0) or 0.0),
                )
                cooldown_rem = max(0, int(cd_until - now))

            health_enum = self.provider_health.get(name, HealthStatus.HEALTHY)
            if not configured:
                status_label = "Unconfigured"
                healthy = False
            elif cooling:
                status_label = f"Cooldown ({cooldown_rem}s)"
                healthy = False
            elif health_enum == HealthStatus.QUOTA_EXHAUSTED:
                status_label = "Quota Exhausted"
                healthy = False
            elif health_enum == HealthStatus.AUTH_ERROR:
                status_label = "Auth Error"
                healthy = False
            else:
                status_label = "Operational"
                healthy = True

            if probe and configured:
                if name == "groq" and hasattr(prov, "probe_rate_limits"):
                    prov.probe_rate_limits()
                elif hasattr(prov, "probe_status"):
                    prov.probe_status()

            entry: Dict[str, Any] = {
                "provider": name,
                "name": {
                    "gemini": "Google Gemini",
                    "groq": "Groq",
                    "cloudflare": "Cloudflare Workers AI",
                }.get(name, name.title()),
                "configured": configured,
                "healthy": healthy,
                "status": status_label,
                "cooldown_seconds": cooldown_rem,
                "session_usage": dict(getattr(prov, "session_usage", {}) or {}),
                "rate_limits": None,
                "models": [],
                "quota_note": "",
            }

            if name == "gemini":
                reg = getattr(prov, "registry", None)
                if reg and hasattr(reg, "pools"):
                    seen_g = []
                    for mlist in reg.pools.values():
                        for m in mlist:
                            if m not in seen_g:
                                seen_g.append(m)
                    entry["models"] = seen_g[:4]
                probe_data = getattr(prov, "last_probe", None)
                if probe_data:
                    entry["probe"] = probe_data
                    if not probe_data.get("ok"):
                        entry["healthy"] = False
                        entry["status"] = f"Key Error ({probe_data.get('error', 'Failed')})"
                entry["quota_note"] = (
                    "Google AI API keys do not expose remaining RPM/TPM quota via REST; "
                    "live key status and session tokens are tracked here."
                )
            elif name == "groq":
                pools = getattr(prov, "pools", {}) or {}
                seen_m = []
                for mlist in pools.values():
                    for m in mlist:
                        if m not in seen_m:
                            seen_m.append(m)
                entry["models"] = seen_m[:4]
                entry["rate_limits"] = getattr(prov, "last_rate_limits", None)
                entry["quota_note"] = (
                    "Live remaining requests & tokens read directly from Groq HTTP x-ratelimit headers."
                )
            elif name == "cloudflare":
                pools = getattr(prov, "pools", {}) or {}
                seen_m = []
                for mlist in pools.values():
                    for m in mlist:
                        if m not in seen_m:
                            seen_m.append(m)
                entry["models"] = seen_m[:4]
                probe_data = getattr(prov, "last_probe", None)
                if probe_data:
                    entry["probe"] = probe_data
                    if not probe_data.get("ok"):
                        entry["healthy"] = False
                        entry["status"] = f"Auth/API Error ({probe_data.get('error', 'Failed')})"
                    elif probe_data.get("neurons_used_today") is not None:
                        used = probe_data["neurons_used_today"]
                        limit = probe_data.get("daily_neuron_limit", 10000)
                        entry["rate_limits"] = {
                            "limit_neurons": limit,
                            "used_neurons": used,
                            "remaining_neurons": max(0, limit - used),
                        }
                entry["quota_note"] = (
                    "Free tier gives 10,000 Neurons/day. Exact remaining Neurons requires Analytics Read token permission."
                )

            providers_out.append(entry)

        return {"fallback_order": order, "providers": providers_out}
