"""
VoyageIQ - Groq AI Provider
Integration with Groq's OpenAI-compatible chat completions API.
"""

import os
import json
import time
import logging
from typing import List, Dict, Any, Optional

import httpx

logger = logging.getLogger(__name__)

class GroqProvider:
    """
    Groq AI Provider supporting OpenAI-compatible chat completions.
    Base URL: https://api.groq.com/openai/v1
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
        timeout: Optional[float] = None,
    ):
        self.name = "groq"
        self.api_key = api_key or os.getenv("GROQ_API_KEY")
        self.base_url = (base_url or os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1")).rstrip("/")
        self.timeout = float(timeout or os.getenv("GROQ_TIMEOUT", os.getenv("AI_TIMEOUT", "30.0")))
        self.max_retries = int(os.getenv("GROQ_MAX_RETRIES", "2"))

        self.short_cooldown = int(os.getenv("GROQ_SHORT_COOLDOWN_SECONDS", "60"))
        self.quota_cooldown = int(os.getenv("GROQ_QUOTA_COOLDOWN_SECONDS", "86400"))

        self.temperature = float(os.getenv("AI_TEMPERATURE", "0.7"))
        # 0 = let Groq use each model's full native output limit
        self.max_tokens = int(os.getenv("AI_MAX_TOKENS", "0"))

        self.cooldown_until: float = 0.0
        self.last_error: Optional[str] = None
        self.last_failure_at: float = 0.0
        self.last_success_at: float = 0.0
        self.session_usage: Dict[str, int] = {
            "requests": 0,
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "total_tokens": 0,
        }
        self.last_rate_limits: Optional[Dict[str, Any]] = None

        self._load_pools()

    def _parse_pool(self, env_val: Optional[str], default: List[str]) -> List[str]:
        if env_val:
            return [m.strip() for m in env_val.split(",") if m.strip()]
        return default

    def _load_pools(self):
        self.pools = {
            "rag_grounded_answer": self._parse_pool(
                os.getenv("GROQ_RAG_MODEL_POOL"),
                ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]
            ),
            "planner": self._parse_pool(
                os.getenv("GROQ_SMART_MODEL_POOL"),
                ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]
            ),
            "requirement_extraction": self._parse_pool(
                os.getenv("GROQ_JSON_MODEL_POOL"),
                ["qwen/qwen3.8-27b", "openai/gpt-oss-120b"]
            ),
            "fast": self._parse_pool(
                os.getenv("GROQ_FAST_MODEL_POOL"),
                ["openai/gpt-oss-20b", "qwen/qwen3.8-27b"]
            ),
            "heavy": self._parse_pool(
                os.getenv("GROQ_SMART_MODEL_POOL"),
                ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]
            ),
            "evaluation": self._parse_pool(
                os.getenv("GROQ_EVALUATION_MODEL_POOL"),
                ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]
            ),
            "chat": self._parse_pool(
                os.getenv("GROQ_CHAT_MODEL_POOL"),
                ["openai/gpt-oss-20b", "qwen/qwen3.8-27b"]
            ),
        }

    def _capture_rate_limit_headers(self, resp: httpx.Response, model: str) -> None:
        h = resp.headers
        def _to_int(val):
            try:
                return int(val) if val is not None else None
            except (TypeError, ValueError):
                return None

        req_limit = _to_int(h.get("x-ratelimit-limit-requests"))
        req_rem = _to_int(h.get("x-ratelimit-remaining-requests"))
        tok_limit = _to_int(h.get("x-ratelimit-limit-tokens"))
        tok_rem = _to_int(h.get("x-ratelimit-remaining-tokens"))
        if any(v is not None for v in (req_limit, req_rem, tok_limit, tok_rem)):
            self.last_rate_limits = {
                "model": model,
                "limit_requests": req_limit,
                "remaining_requests": req_rem,
                "reset_requests": h.get("x-ratelimit-reset-requests"),
                "limit_tokens": tok_limit,
                "remaining_tokens": tok_rem,
                "reset_tokens": h.get("x-ratelimit-reset-tokens"),
                "updated_at": time.time(),
            }

    def _capture_telemetry(self, resp: httpx.Response, data: Dict[str, Any], model: str) -> None:
        self._capture_rate_limit_headers(resp, model)
        usage = data.get("usage") if isinstance(data, dict) else None
        self.session_usage["requests"] += 1
        if isinstance(usage, dict):
            self.session_usage["prompt_tokens"] += int(usage.get("prompt_tokens") or 0)
            self.session_usage["completion_tokens"] += int(usage.get("completion_tokens") or 0)
            self.session_usage["total_tokens"] += int(usage.get("total_tokens") or 0)

    def probe_rate_limits(self) -> Dict[str, Any]:
        """Make a minimal 1-token Groq call to retrieve real-time x-ratelimit-* headers."""
        if not self.is_configured():
            return {"ok": False, "error": "GROQ_API_KEY not configured"}
        candidates = self.get_candidates("fast") or ["llama-3.1-8b-instant"]
        model = candidates[0]
        endpoint = f"{self.base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": model,
            "messages": [{"role": "user", "content": "hi"}],
            "max_tokens": 1,
            "temperature": 0,
        }
        try:
            with httpx.Client(timeout=min(10.0, self.timeout)) as client:
                resp = client.post(endpoint, headers=headers, json=payload)
            data = {}
            try:
                data = resp.json()
            except Exception:
                pass
            if resp.status_code == 200:
                self._capture_telemetry(resp, data, model)
                return {"ok": True, "rate_limits": self.last_rate_limits}
            self._capture_rate_limit_headers(resp, model)
            if resp.status_code == 429:
                return {"ok": False, "error": "Rate limit reached (429)", "rate_limits": self.last_rate_limits}
            return {"ok": False, "error": f"HTTP {resp.status_code}"}
        except Exception as e:
            return {"ok": False, "error": self._sanitize(e)}

    def is_configured(self) -> bool:
        if not self.api_key:
            return False
        key = self.api_key.strip()
        if not key or key in ["your-groq-key", "your-groq-api-key", "placeholder"]:
            return False
        return True

    def _sanitize(self, text: Any) -> str:
        try:
            try:
                from app.ai.multi_provider import sanitize_secret
            except ImportError:
                from ai.multi_provider import sanitize_secret
            return sanitize_secret(text, [self.api_key])
        except Exception:
            return "[Error details redacted: sanitization failed]"

    def is_cooling_down(self) -> bool:
        return self.cooldown_until > time.time()

    def get_candidates(self, task_type: str) -> List[str]:
        return self.pools.get(task_type, self.pools["heavy"])

    def _convert_messages(self, messages: List[Dict[str, str]]) -> List[Dict[str, str]]:
        formatted = []
        for msg in messages:
            role = msg.get("role", "user")
            content = msg.get("content", "")
            if role in ["ai", "assistant", "model"]:
                role = "assistant"
            elif role == "system":
                role = "system"
            else:
                role = "user"
            formatted.append({"role": role, "content": content})
        return formatted

    def count_tokens(self, messages: List[Dict[str, str]]) -> int:
        text = " ".join([m.get("content", "") for m in messages])
        return max(1, len(text) // 4)

    def generate_text(
        self,
        messages: List[Dict[str, str]],
        task_type: str = "heavy",
        response_format: Optional[str] = None
    ) -> str:
        from .multi_provider import (
            ProviderRecoverableError,
            ProviderNonRecoverableError,
            ProviderAuthError,
            extract_and_validate_json
        )

        if not self.is_configured():
            raise ProviderAuthError("Groq provider is not configured. Missing valid GROQ_API_KEY.")

        if self.is_cooling_down():
            remaining = int(self.cooldown_until - time.time())
            raise ProviderRecoverableError(f"Groq provider is in cooldown for another {remaining}s.")

        require_json = (response_format == "json_object")
        candidates = self.get_candidates(task_type)
        if not candidates:
            raise ProviderRecoverableError(f"No candidate models configured for Groq task '{task_type}'.")

        groq_messages = self._convert_messages(messages)
        endpoint = f"{self.base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }

        # Sequence of model attempts bounded by candidate count and configured max_retries
        max_attempts = max(1, self.max_retries + 1)
        model_attempts = []
        for i in range(max_attempts):
            if i < len(candidates):
                model_attempts.append(candidates[i])
            elif len(candidates) == 1:
                model_attempts.append(candidates[0])
            else:
                break

        last_model_error = None
        for attempt_idx, current_model in enumerate(model_attempts, start=1):
            start_time = time.time()
            logger.info(f"provider=groq task={task_type} model={current_model} attempt={attempt_idx}/{len(model_attempts)} status=started")

            payload: Dict[str, Any] = {
                "model": current_model,
                "messages": groq_messages,
                "temperature": self.temperature,
            }
            if self.max_tokens and self.max_tokens > 0:
                payload["max_tokens"] = self.max_tokens
            if require_json:
                payload["response_format"] = {"type": "json_object"}
                # For reasoning models (e.g. gpt-oss), Groq requires reasoning_format="hidden" or "parsed"
                # when json_object mode is requested to prevent 400 validation errors.
                if any(tag in current_model.lower() for tag in ["gpt-oss", "deepseek-r1", "qwq"]):
                    payload["reasoning_format"] = "hidden"

            try:
                with httpx.Client(timeout=self.timeout) as client:
                    resp = client.post(endpoint, headers=headers, json=payload)

                if resp.status_code == 200:
                    try:
                        data = resp.json()
                    except (json.JSONDecodeError, ValueError) as json_err:
                        sanitized_err = self._sanitize(json_err)
                        logger.warning(f"provider=groq model={current_model} returned invalid HTTP JSON: {sanitized_err}")
                        last_model_error = f"Invalid HTTP JSON from model {current_model}: {sanitized_err}"
                        continue

                    choices = data.get("choices", [])
                    if not choices:
                        logger.warning(f"provider=groq model={current_model} returned empty choices")
                        last_model_error = f"Empty choices for model {current_model}"
                        continue

                    content = choices[0].get("message", {}).get("content", "")
                    if not content or not content.strip():
                        logger.warning(f"provider=groq model={current_model} returned empty content")
                        last_model_error = f"Empty content for model {current_model}"
                        continue

                    if require_json:
                        try:
                            content = extract_and_validate_json(content)
                        except ValueError as val_err:
                            sanitized_val_err = self._sanitize(val_err)
                            logger.warning(f"provider=groq model={current_model} returned invalid JSON: {sanitized_val_err}")
                            last_model_error = f"Invalid JSON from model {current_model}: {sanitized_val_err}"
                            continue

                    self.cooldown_until = 0.0
                    self.last_success_at = time.time()
                    self._capture_telemetry(resp, data, current_model)
                    latency = time.time() - start_time
                    logger.info(f"provider=groq task={task_type} model={current_model} status=success runtime={latency:.2f}s")
                    return content.strip()

                # Handle HTTP error statuses
                self._capture_rate_limit_headers(resp, current_model)
                status_code = resp.status_code
                err_text = self._sanitize(resp.text)

                if status_code in [401, 403]:
                    # Authentication failure is account-level: set long cooldown and halt immediately
                    self.cooldown_until = time.time() + self.quota_cooldown
                    self.last_failure_at = time.time()
                    self.last_error = f"Auth error ({status_code})"
                    raise ProviderAuthError(f"Groq authentication error ({status_code}): {err_text}")

                elif status_code in [400, 422]:
                    # Non-recoverable malformed/invalid request: halt immediately without model retries or cooldown
                    self.last_error = f"Invalid request ({status_code}): {err_text}"
                    raise ProviderNonRecoverableError(f"Groq invalid request ({status_code}): {err_text}")

                elif status_code == 404:
                    # Resource or model not found: permanent error, halt immediately without model retries or cooldown
                    self.last_error = f"Not found (404): {err_text}"
                    raise ProviderNonRecoverableError(f"Groq not found (404): {err_text}")

                elif 400 <= status_code < 500 and status_code != 429:
                    # Other permanent 4xx client errors: halt immediately without model retries
                    self.last_error = f"Client error ({status_code}): {err_text}"
                    raise ProviderNonRecoverableError(f"Groq client error ({status_code}): {err_text}")

                elif status_code == 429:
                    is_quota = "quota" in err_text.lower() or "limit_exceeded" in err_text.lower()
                    if is_quota:
                        # Confirmed account-wide quota exhaustion: trigger immediate provider fallback
                        self.cooldown_until = time.time() + self.quota_cooldown
                        self.last_failure_at = time.time()
                        self.last_error = f"Quota exceeded (429): {err_text}"
                        raise ProviderRecoverableError(f"Groq quota exceeded (429): {err_text}")
                    else:
                        # Model-level rate limit: advance to next candidate model
                        logger.warning(f"provider=groq model={current_model} rate limit (429): {err_text}. Advancing to next model.")
                        last_model_error = f"Rate limit (429) on {current_model}: {err_text}"
                        continue

                elif status_code in [500, 502, 503, 504]:
                    # Temporary model/service error: advance to next candidate model
                    logger.warning(f"provider=groq model={current_model} service error ({status_code}): {err_text}. Advancing to next model.")
                    last_model_error = f"Service error ({status_code}) on {current_model}: {err_text}"
                    continue

                else:
                    logger.warning(f"provider=groq model={current_model} server status ({status_code}): {err_text}. Advancing to next model.")
                    last_model_error = f"Server status ({status_code}) on {current_model}: {err_text}"
                    continue

            except (httpx.TimeoutException, TimeoutError) as e:
                sanitized_e = self._sanitize(e)
                logger.warning(f"provider=groq model={current_model} timeout: {sanitized_e}. Advancing to next model.")
                last_model_error = f"Timeout on {current_model}: {sanitized_e}"
                continue

            except (httpx.NetworkError, httpx.ConnectError, ConnectionError) as e:
                sanitized_e = self._sanitize(e)
                logger.warning(f"provider=groq model={current_model} connection error: {sanitized_e}. Advancing to next model.")
                last_model_error = f"Network error on {current_model}: {sanitized_e}"
                continue

            except httpx.HTTPError as e:
                sanitized_e = self._sanitize(e)
                logger.warning(f"provider=groq model={current_model} HTTP error: {sanitized_e}. Advancing to next model.")
                last_model_error = f"HTTP error on {current_model}: {sanitized_e}"
                continue

            except (ProviderAuthError, ProviderNonRecoverableError, ProviderRecoverableError):
                raise

        # If all candidate models in Groq pool were exhausted
        self.cooldown_until = time.time() + self.short_cooldown
        self.last_failure_at = time.time()
        self.last_error = f"All Groq models failed for task {task_type}. Last error: {last_model_error}"
        raise ProviderRecoverableError(f"All Groq models failed for task {task_type}. Last error: {self._sanitize(str(last_model_error))}")

    def generate_json(
        self,
        messages: List[Dict[str, str]],
        task_type: str = "requirement_extraction"
    ) -> str:
        return self.generate_text(messages, task_type=task_type, response_format="json_object")

    def stream_text(
        self,
        messages: List[Dict[str, str]],
        task_type: str = "heavy"
    ):
        from .multi_provider import (
            ProviderAuthError,
            ProviderNonRecoverableError,
            ProviderRecoverableError
        )

        if not self.is_configured():
            raise ProviderAuthError("Groq provider is not configured.")

        candidates = self.get_candidates(task_type)
        if not candidates:
            raise ProviderRecoverableError(f"No candidate models configured for Groq task '{task_type}'.")

        current_model = candidates[0]
        groq_messages = self._convert_messages(messages)
        endpoint = f"{self.base_url}/chat/completions"
        headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": current_model,
            "messages": groq_messages,
            "temperature": self.temperature,
            "max_tokens": self.max_tokens,
            "stream": True,
        }

        try:
            with httpx.Client(timeout=self.timeout) as client:
                with client.stream("POST", endpoint, headers=headers, json=payload) as resp:
                    resp.raise_for_status()
                    for line in resp.iter_lines():
                        if isinstance(line, bytes):
                            line = line.decode("utf-8")
                        if line.startswith("data: "):
                            data_str = line[6:].strip()
                            if data_str == "[DONE]":
                                break
                            try:
                                chunk = json.loads(data_str)
                                delta = chunk.get("choices", [{}])[0].get("delta", {}).get("content", "")
                                if delta:
                                    yield delta
                            except json.JSONDecodeError:
                                continue
        except (ProviderAuthError, ProviderNonRecoverableError):
            raise
        except (httpx.TimeoutException, TimeoutError) as e:
            raise ProviderRecoverableError(f"Groq streaming timeout: {self._sanitize(e)}") from e
        except (httpx.NetworkError, httpx.ConnectError, ConnectionError) as e:
            raise ProviderRecoverableError(f"Groq streaming connection error: {self._sanitize(e)}") from e
        except httpx.HTTPStatusError as e:
            status = e.response.status_code
            text = self._sanitize(e.response.text)
            if status in [401, 403]:
                self.cooldown_until = time.time() + self.quota_cooldown
                raise ProviderAuthError(f"Groq streaming auth error ({status}): {text}") from e
            elif status in [400, 422]:
                raise ProviderNonRecoverableError(f"Groq streaming invalid request ({status}): {text}") from e
            elif status == 404:
                raise ProviderNonRecoverableError(f"Groq streaming not found (404): {text}") from e
            elif 400 <= status < 500 and status != 429:
                raise ProviderNonRecoverableError(f"Groq streaming client error ({status}): {text}") from e
            elif status == 429 and ("quota" in text.lower() or "limit_exceeded" in text.lower()):
                self.cooldown_until = time.time() + self.quota_cooldown
                raise ProviderRecoverableError(f"Groq streaming quota exceeded (429): {text}") from e
            elif status == 429:
                self.cooldown_until = time.time() + self.short_cooldown
                raise ProviderRecoverableError(f"Groq streaming rate limit (429): {text}") from e
            elif status in [500, 502, 503, 504]:
                self.cooldown_until = time.time() + self.short_cooldown
                raise ProviderRecoverableError(f"Groq streaming service error ({status}): {text}") from e
            else:
                self.cooldown_until = time.time() + self.short_cooldown
                raise ProviderRecoverableError(f"Groq streaming HTTP status {status}: {text}") from e
        except httpx.HTTPError as e:
            raise ProviderRecoverableError(f"Groq streaming HTTP error: {self._sanitize(e)}") from e
