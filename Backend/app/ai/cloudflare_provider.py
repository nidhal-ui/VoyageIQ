"""
VoyageIQ - Cloudflare Workers AI Provider
Integration with Cloudflare's Workers AI REST API.
Endpoint: https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{model}
"""

import os
import json
import time
import logging
import re
from typing import List, Dict, Any, Optional

import httpx

logger = logging.getLogger(__name__)

class CloudflareWorkersAIProvider:
    """
    Cloudflare Workers AI Provider.
    Endpoint: https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{model}
    """

    def __init__(
        self,
        account_id: Optional[str] = None,
        api_token: Optional[str] = None,
        base_url: Optional[str] = None,
        timeout: Optional[float] = None,
    ):
        self.name = "cloudflare"
        self.account_id = account_id or os.getenv("CLOUDFLARE_ACCOUNT_ID")
        self.api_token = api_token or os.getenv("CLOUDFLARE_API_TOKEN")
        self.base_url = (base_url or os.getenv("CLOUDFLARE_BASE_URL", "https://api.cloudflare.com/client/v4")).rstrip("/")
        self.timeout = float(timeout or os.getenv("CLOUDFLARE_TIMEOUT", os.getenv("AI_TIMEOUT", "30.0")))
        self.max_retries = int(os.getenv("CLOUDFLARE_MAX_RETRIES", "2"))

        self.short_cooldown = int(os.getenv("CLOUDFLARE_SHORT_COOLDOWN_SECONDS", "60"))
        self.quota_cooldown = int(os.getenv("CLOUDFLARE_QUOTA_COOLDOWN_SECONDS", "86400"))

        self.temperature = float(os.getenv("AI_TEMPERATURE", "0.7"))
        # Cloudflare Workers AI defaults to 256 tokens if max_tokens is omitted; use 8192 by default
        env_max = int(os.getenv("AI_MAX_TOKENS", "0"))
        self.max_tokens = env_max if env_max > 0 else 8192
        self.embedding_model = os.getenv("CLOUDFLARE_EMBEDDING_MODEL", "@cf/baai/bge-base-en-v1.5")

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
        self.last_probe: Optional[Dict[str, Any]] = None

        self._load_pools()

    def _parse_pool(self, env_val: Optional[str], default: List[str]) -> List[str]:
        if env_val:
            return [m.strip() for m in env_val.split(",") if m.strip()]
        return default

    def _load_pools(self):
        self.pools = {
            "rag_grounded_answer": self._parse_pool(
                os.getenv("CLOUDFLARE_RAG_MODEL_POOL"),
                ["@cf/qwen/qwen3.8-27b", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct-fast"]
            ),
            "planner": self._parse_pool(
                os.getenv("CLOUDFLARE_SMART_MODEL_POOL"),
                ["@cf/qwen/qwen3.8-27b", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct-fast"]
            ),
            "requirement_extraction": self._parse_pool(
                os.getenv("CLOUDFLARE_JSON_MODEL_POOL"),
                ["@cf/qwen/qwen3.8-27b", "@cf/meta/llama-3.1-8b-instruct-fast"]
            ),
            "fast": self._parse_pool(
                os.getenv("CLOUDFLARE_FAST_MODEL_POOL"),
                ["@cf/meta/llama-3.1-8b-instruct-fast", "@cf/meta/llama-3.2-3b-instruct"]
            ),
            "heavy": self._parse_pool(
                os.getenv("CLOUDFLARE_SMART_MODEL_POOL"),
                ["@cf/qwen/qwen3.8-27b", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct-fast"]
            ),
            "evaluation": self._parse_pool(
                os.getenv("CLOUDFLARE_EVALUATION_MODEL_POOL"),
                ["@cf/qwen/qwen3.8-27b", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/meta/llama-3.1-8b-instruct-fast"]
            ),
            "chat": self._parse_pool(
                os.getenv("CLOUDFLARE_CHAT_MODEL_POOL"),
                ["@cf/meta/llama-3.1-8b-instruct-fast", "@cf/meta/llama-3.2-3b-instruct"]
            ),
        }

    def probe_status(self) -> Dict[str, Any]:
        """Verify Cloudflare Workers AI credentials and check today's Neurons usage if permitted."""
        if not self.is_configured():
            return {"ok": False, "error": "CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN not configured"}
        headers = {
            "Authorization": f"Bearer {self.api_key if hasattr(self, 'api_key') else self.api_token}",
            "Content-Type": "application/json",
        }
        probe_res: Dict[str, Any] = {
            "ok": False,
            "daily_neuron_limit": 10000,
            "neurons_used_today": None,
            "checked_at": time.time(),
        }
        try:
            with httpx.Client(timeout=10.0) as client:
                verify_url = f"{self.base_url}/accounts/{self.account_id}/ai/models/search?per_page=1"
                resp = client.get(verify_url, headers=headers)
                if resp.status_code == 200 and resp.json().get("success", False):
                    probe_res["ok"] = True
                else:
                    probe_res["error"] = f"HTTP {resp.status_code}"

                # Try GraphQL analytics for Neurons used today (optional permission)
                if probe_res["ok"]:
                    from datetime import datetime, timezone
                    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
                    gql_query = {
                        "query": """
                        query ($accountTag: string!, $dateStart: Date!) {
                          viewer {
                            accounts(filter: {accountTag: $accountTag}) {
                              aiInferenceAdaptiveGroups(limit: 10, filter: {date_geq: $dateStart}) {
                                sum { totalNeurons }
                              }
                            }
                          }
                        }""",
                        "variables": {"accountTag": self.account_id, "dateStart": today_str},
                    }
                    gql_resp = client.post(f"{self.base_url}/graphql", headers=headers, json=gql_query)
                    if gql_resp.status_code == 200:
                        accounts = (gql_resp.json().get("data") or {}).get("viewer", {}).get("accounts", [])
                        if accounts:
                            groups = accounts[0].get("aiInferenceAdaptiveGroups") or []
                            total_neurons = sum(int((g.get("sum") or {}).get("totalNeurons") or 0) for g in groups)
                            probe_res["neurons_used_today"] = total_neurons
        except Exception as e:
            probe_res["error"] = self._sanitize(e)

        self.last_probe = probe_res
        return probe_res

    def is_configured(self) -> bool:
        if not self.account_id or not self.api_token:
            return False
        aid = self.account_id.strip()
        tok = self.api_token.strip()
        if not aid or aid in ["your-cloudflare-account-id", "placeholder"]:
            return False
        if not tok or tok in ["your-cloudflare-api-token", "placeholder"]:
            return False
        return True

    def _sanitize(self, text: Any) -> str:
        try:
            try:
                from app.ai.multi_provider import sanitize_secret
            except ImportError:
                from ai.multi_provider import sanitize_secret
            s = sanitize_secret(text, [self.api_token, self.account_id])
            if self.api_token and len(self.api_token) > 4:
                s = s.replace(self.api_token, "[REDACTED_CF_TOKEN]")
            if self.account_id and len(self.account_id) > 4:
                s = s.replace(self.account_id, "[REDACTED_ACCOUNT]")
            return s
        except Exception:
            return "[Error details redacted: sanitization failed]"

    def is_cooling_down(self) -> bool:
        return self.cooldown_until > time.time()

    def get_candidates(self, task_type: str) -> List[str]:
        return self.pools.get(task_type, self.pools["heavy"])

    def _convert_messages(self, messages: List[Dict[str, str]], require_json: bool = False) -> List[Dict[str, str]]:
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

        if require_json:
            # Append strict JSON reminder to ensure adherence
            json_instruction = (
                "CRITICAL: Output must be strictly a valid, raw JSON object matching the requested schema. "
                "Do NOT include explanations, comments, or markdown code fences outside the JSON."
            )
            has_system = False
            for m in formatted:
                if m["role"] == "system":
                    m["content"] = m["content"] + "\n\n" + json_instruction
                    has_system = True
                    break
            if not has_system:
                formatted.insert(0, {"role": "system", "content": json_instruction})

        return formatted

    def _extract_clean_json(self, text: str) -> str:
        """Strip markdown fences (```json ... ```) or extract outer JSON brackets."""
        cleaned = text.strip()
        if cleaned.startswith("```"):
            lines = cleaned.split("\n")
            if lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].strip() == "```":
                lines = lines[:-1]
            cleaned = "\n".join(lines).strip()

        # Try to locate JSON object substring if model added preamble
        if not cleaned.startswith("{") and "{" in cleaned and "}" in cleaned:
            start = cleaned.find("{")
            end = cleaned.rfind("}") + 1
            candidate = cleaned[start:end]
            try:
                json.loads(candidate)
                return candidate
            except (json.JSONDecodeError, ValueError):
                pass

        return cleaned

    def count_tokens(self, messages: List[Dict[str, str]]) -> int:
        text = " ".join([m.get("content", "") for m in messages])
        return max(1, len(text) // 4)

    def embed_text(self, contents: List[str]) -> List[List[float]]:
        """Generate text embeddings via Cloudflare Workers AI (@cf/baai/bge-base-en-v1.5)."""
        if not contents:
            return []
        if not self.is_configured():
            raise RuntimeError("Cloudflare provider is not configured for embeddings.")

        endpoint = f"{self.base_url}/accounts/{self.account_id}/ai/run/{self.embedding_model}"
        headers = {
            "Authorization": f"Bearer {self.api_token}",
            "Content-Type": "application/json",
        }
        vectors: List[List[float]] = []
        batch_size = 50
        with httpx.Client(timeout=self.timeout) as client:
            for i in range(0, len(contents), batch_size):
                batch = contents[i:i + batch_size]
                resp = client.post(endpoint, headers=headers, json={"text": batch})
                resp.raise_for_status()
                payload = resp.json()
                data = payload.get("result", {}).get("data", [])
                if len(data) != len(batch):
                    raise ValueError("Cloudflare embedding count mismatch")
                vectors.extend(data)
        return vectors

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
            raise ProviderAuthError("Cloudflare provider is not configured. Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN.")

        if self.is_cooling_down():
            remaining = int(self.cooldown_until - time.time())
            raise ProviderRecoverableError(f"Cloudflare provider is in cooldown for another {remaining}s.")

        require_json = (response_format == "json_object")
        candidates = self.get_candidates(task_type)
        if not candidates:
            raise ProviderRecoverableError(f"No candidate models configured for Cloudflare task '{task_type}'.")

        cf_messages = self._convert_messages(messages, require_json=require_json)
        headers = {
            "Authorization": f"Bearer {self.api_token}",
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
            endpoint = f"{self.base_url}/accounts/{self.account_id}/ai/run/{current_model}"
            logger.info(f"provider=cloudflare task={task_type} model={current_model} attempt={attempt_idx}/{len(model_attempts)} status=started")

            payload: Dict[str, Any] = {
                "messages": cf_messages,
                "max_tokens": self.max_tokens,
                "temperature": self.temperature,
            }

            try:
                with httpx.Client(timeout=self.timeout) as client:
                    resp = client.post(endpoint, headers=headers, json=payload)

                if resp.status_code == 200:
                    try:
                        data = resp.json()
                    except (json.JSONDecodeError, ValueError) as json_err:
                        sanitized_err = self._sanitize(json_err)
                        logger.warning(f"provider=cloudflare model={current_model} returned invalid HTTP JSON: {sanitized_err}")
                        last_model_error = f"Invalid HTTP JSON from model {current_model}: {sanitized_err}"
                        continue

                    success = data.get("success", True)
                    if not success:
                        errors = data.get("errors", [])
                        err_str = self._sanitize("; ".join([e.get("message", str(e)) for e in errors]))
                        err_lower = err_str.lower()

                        # 1. Authentication failure in payload
                        if any(k in err_lower for k in ["auth", "unauthorized", "forbidden", "token", "permission", "10000"]):
                            self.cooldown_until = time.time() + self.quota_cooldown
                            self.last_failure_at = time.time()
                            self.last_error = f"Auth error: {err_str}"
                            raise ProviderAuthError(f"Cloudflare authentication error: {err_str}")

                        # 2. Permanent request / validation error: halt immediately without trying other models
                        if any(k in err_lower for k in [
                            "bad request", "invalid request", "malformed", "invalid json",
                            "schema", "payload too large", "invalid parameter", "invalid input"
                        ]):
                            self.last_error = f"Invalid request: {err_str}"
                            raise ProviderNonRecoverableError(f"Cloudflare invalid request: {err_str}")

                        # 3. Model-specific error (unsupported/not found model) or recoverable service error:
                        # advance to next candidate model in pool
                        logger.warning(f"provider=cloudflare model={current_model} API failure: {err_str}")
                        last_model_error = f"Cloudflare API failure on {current_model}: {err_str}"
                        continue

                    result = data.get("result", {})
                    self.session_usage["requests"] += 1
                    if isinstance(result, dict):
                        usage = result.get("usage")
                        if isinstance(usage, dict):
                            self.session_usage["prompt_tokens"] += int(usage.get("prompt_tokens") or 0)
                            self.session_usage["completion_tokens"] += int(usage.get("completion_tokens") or 0)
                            self.session_usage["total_tokens"] += int(usage.get("total_tokens") or 0)
                        content = result.get("response", "")
                    else:
                        content = str(result)

                    if isinstance(content, (dict, list)):
                        content = json.dumps(content)
                    elif not isinstance(content, str):
                        content = str(content or "")

                    if not content or not content.strip():
                        logger.warning(f"provider=cloudflare model={current_model} returned empty content")
                        last_model_error = f"Empty content from model {current_model}"
                        continue

                    if require_json:
                        try:
                            content = extract_and_validate_json(content)
                        except ValueError as val_err:
                            sanitized_val_err = self._sanitize(val_err)
                            logger.warning(f"provider=cloudflare model={current_model} returned invalid JSON: {sanitized_val_err}")
                            last_model_error = f"Invalid JSON from model {current_model}: {sanitized_val_err}"
                            continue

                    self.cooldown_until = 0.0
                    self.last_success_at = time.time()
                    latency = time.time() - start_time
                    logger.info(f"provider=cloudflare task={task_type} model={current_model} status=success runtime={latency:.2f}s")
                    return content.strip()

                # Handle HTTP error statuses
                status_code = resp.status_code
                err_text = self._sanitize(resp.text)

                if status_code in [401, 403]:
                    # Authentication failure is account-level: set long cooldown and halt immediately
                    self.cooldown_until = time.time() + self.quota_cooldown
                    self.last_failure_at = time.time()
                    self.last_error = f"Auth error ({status_code})"
                    raise ProviderAuthError(f"Cloudflare authentication error ({status_code}): {err_text}")

                elif status_code in [400, 422]:
                    # Non-recoverable malformed/invalid request: halt immediately without model retries or cooldown
                    self.last_error = f"Invalid request ({status_code}): {err_text}"
                    raise ProviderNonRecoverableError(f"Cloudflare invalid request ({status_code}): {err_text}")

                elif status_code == 404:
                    # Resource or model not found: permanent error, halt immediately without model retries or cooldown
                    self.last_error = f"Not found (404): {err_text}"
                    raise ProviderNonRecoverableError(f"Cloudflare not found (404): {err_text}")

                elif 400 <= status_code < 500 and status_code != 429:
                    # Other permanent 4xx client errors: halt immediately without model retries
                    self.last_error = f"Client error ({status_code}): {err_text}"
                    raise ProviderNonRecoverableError(f"Cloudflare client error ({status_code}): {err_text}")

                elif status_code == 429:
                    is_quota = "quota" in err_text.lower() or "limit_exceeded" in err_text.lower()
                    if is_quota:
                        self.cooldown_until = time.time() + self.quota_cooldown
                        self.last_failure_at = time.time()
                        self.last_error = f"Quota exceeded (429): {err_text}"
                        raise ProviderRecoverableError(f"Cloudflare quota exceeded (429): {err_text}")
                    else:
                        logger.warning(f"provider=cloudflare model={current_model} rate limit (429): {err_text}. Advancing to next model.")
                        last_model_error = f"Rate limit (429) on {current_model}: {err_text}"
                        continue

                elif status_code in [500, 502, 503, 504]:
                    logger.warning(f"provider=cloudflare model={current_model} service error ({status_code}): {err_text}. Advancing to next model.")
                    last_model_error = f"Service error ({status_code}) on {current_model}: {err_text}"
                    continue

                else:
                    logger.warning(f"provider=cloudflare model={current_model} server status ({status_code}): {err_text}. Advancing to next model.")
                    last_model_error = f"Server status ({status_code}) on {current_model}: {err_text}"
                    continue

            except (httpx.TimeoutException, TimeoutError) as e:
                sanitized_e = self._sanitize(e)
                logger.warning(f"provider=cloudflare model={current_model} timeout: {sanitized_e}. Advancing to next model.")
                last_model_error = f"Timeout on {current_model}: {sanitized_e}"
                continue

            except (httpx.NetworkError, httpx.ConnectError, ConnectionError) as e:
                sanitized_e = self._sanitize(e)
                logger.warning(f"provider=cloudflare model={current_model} connection error: {sanitized_e}. Advancing to next model.")
                last_model_error = f"Network error on {current_model}: {sanitized_e}"
                continue

            except httpx.HTTPError as e:
                sanitized_e = self._sanitize(e)
                logger.warning(f"provider=cloudflare model={current_model} HTTP error: {sanitized_e}. Advancing to next model.")
                last_model_error = f"HTTP error on {current_model}: {sanitized_e}"
                continue

            except (ProviderAuthError, ProviderNonRecoverableError, ProviderRecoverableError):
                raise

        # If all candidate models in Cloudflare pool were exhausted
        self.cooldown_until = time.time() + self.short_cooldown
        self.last_failure_at = time.time()
        self.last_error = f"All Cloudflare models failed for task {task_type}. Last error: {last_model_error}"
        raise ProviderRecoverableError(f"All Cloudflare models failed for task {task_type}. Last error: {self._sanitize(str(last_model_error))}")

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
            raise ProviderAuthError("Cloudflare provider is not configured.")

        candidates = self.get_candidates(task_type)
        if not candidates:
            raise ProviderRecoverableError(f"No candidate models configured for Cloudflare task '{task_type}'.")

        current_model = candidates[0]
        cf_messages = self._convert_messages(messages)
        endpoint = f"{self.base_url}/accounts/{self.account_id}/ai/run/{current_model}"
        headers = {
            "Authorization": f"Bearer {self.api_token}",
            "Content-Type": "application/json",
        }
        payload = {
            "messages": cf_messages,
            "max_tokens": self.max_tokens,
            "temperature": self.temperature,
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
                                resp_text = chunk.get("response", "")
                                if resp_text:
                                    yield resp_text
                            except json.JSONDecodeError:
                                continue
                        elif line.strip().startswith("{"):
                            try:
                                err_data = json.loads(line.strip())
                                if not err_data.get("success", True):
                                    errors = err_data.get("errors", [])
                                    err_str = self._sanitize("; ".join([e.get("message", str(e)) for e in errors]))
                                    err_lower = err_str.lower()
                                    if any(k in err_lower for k in ["auth", "unauthorized", "forbidden", "token", "permission", "10000"]):
                                        self.cooldown_until = time.time() + self.quota_cooldown
                                        raise ProviderAuthError(f"Cloudflare streaming auth error: {err_str}")
                                    if any(k in err_lower for k in ["bad request", "invalid request", "malformed", "invalid json", "schema", "invalid parameter", "invalid input"]):
                                        raise ProviderNonRecoverableError(f"Cloudflare streaming invalid request: {err_str}")
                                    raise ProviderRecoverableError(f"Cloudflare streaming error: {err_str}")
                            except (json.JSONDecodeError, ProviderAuthError, ProviderNonRecoverableError, ProviderRecoverableError):
                                raise
        except (ProviderAuthError, ProviderNonRecoverableError):
            raise
        except (httpx.TimeoutException, TimeoutError) as e:
            raise ProviderRecoverableError(f"Cloudflare streaming timeout: {self._sanitize(e)}") from e
        except (httpx.NetworkError, httpx.ConnectError, ConnectionError) as e:
            raise ProviderRecoverableError(f"Cloudflare streaming connection error: {self._sanitize(e)}") from e
        except httpx.HTTPStatusError as e:
            status = e.response.status_code
            text = self._sanitize(e.response.text)
            if status in [401, 403]:
                self.cooldown_until = time.time() + self.quota_cooldown
                raise ProviderAuthError(f"Cloudflare streaming auth error ({status}): {text}") from e
            elif status in [400, 422]:
                raise ProviderNonRecoverableError(f"Cloudflare streaming invalid request ({status}): {text}") from e
            elif status == 404:
                raise ProviderNonRecoverableError(f"Cloudflare streaming not found (404): {text}") from e
            elif 400 <= status < 500 and status != 429:
                raise ProviderNonRecoverableError(f"Cloudflare streaming client error ({status}): {text}") from e
            elif status == 429 and ("quota" in text.lower() or "limit_exceeded" in text.lower()):
                self.cooldown_until = time.time() + self.quota_cooldown
                raise ProviderRecoverableError(f"Cloudflare streaming quota exceeded (429): {text}") from e
            elif status == 429:
                self.cooldown_until = time.time() + self.short_cooldown
                raise ProviderRecoverableError(f"Cloudflare streaming rate limit (429): {text}") from e
            elif status in [500, 502, 503, 504]:
                self.cooldown_until = time.time() + self.short_cooldown
                raise ProviderRecoverableError(f"Cloudflare streaming service error ({status}): {text}") from e
            else:
                self.cooldown_until = time.time() + self.short_cooldown
                raise ProviderRecoverableError(f"Cloudflare streaming HTTP status {status}: {text}") from e
        except httpx.HTTPError as e:
            raise ProviderRecoverableError(f"Cloudflare streaming HTTP error: {self._sanitize(e)}") from e
