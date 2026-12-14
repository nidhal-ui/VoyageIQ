import os
import json
import time
import logging
from typing import List, Dict, Any, Optional
from enum import Enum, auto
from dataclasses import dataclass
from google import genai
from google.genai import types
from google.genai.errors import APIError
import httpx

logger = logging.getLogger(__name__)

class HealthStatus(Enum):
    HEALTHY = auto()
    RATE_LIMITED = auto()
    QUOTA_EXHAUSTED = auto()
    TEMPORARILY_UNAVAILABLE = auto()
    CONFIGURATION_ERROR = auto()
    UNSUPPORTED = auto()
    AUTH_ERROR = auto()
    DISABLED = auto()

class FailureCategory(Enum):
    DAILY_QUOTA = auto()
    RATE_LIMIT = auto()
    HIGH_DEMAND = auto()
    SERVER_ERROR = auto()
    INVALID_REQUEST = auto()
    AUTH_ERROR = auto()
    GENERATION_FAILURE = auto()

@dataclass
class ModelEntry:
    model_name: str
    family: str
    generation_tier: str
    stable_or_preview: str
    supports_text_generation: bool = True
    supports_structured_json: bool = True
    supports_rag: bool = True
    supports_chat: bool = True
    supports_planner: bool = True
    supports_evaluation: bool = True
    free_tier_status: str = "unknown"
    enabled: bool = True
    priority: int = 1
    health_status: Dict[str, HealthStatus] = None
    cooldown_until: Dict[str, float] = None
    last_error: Dict[str, Optional[str]] = None
    failure_category: Dict[str, Optional[FailureCategory]] = None
    last_success_at: Dict[str, float] = None
    last_failure_at: Dict[str, float] = None

    def __post_init__(self):
        if self.health_status is None:
            self.health_status = {"text": HealthStatus.HEALTHY, "json": HealthStatus.HEALTHY}
        if self.cooldown_until is None:
            self.cooldown_until = {"text": 0.0, "json": 0.0}
        if self.last_error is None:
            self.last_error = {"text": None, "json": None}
        if self.failure_category is None:
            self.failure_category = {"text": None, "json": None}
        if self.last_success_at is None:
            self.last_success_at = {"text": 0.0, "json": 0.0}
        if self.last_failure_at is None:
            self.last_failure_at = {"text": 0.0, "json": 0.0}

class AIProviderError(Exception):
    pass
class EmbeddingError(AIProviderError):
    pass
class RetrievalError(AIProviderError):
    pass
class PlannerError(AIProviderError):
    pass
class TimeoutError(AIProviderError):
    pass
class ValidationError(AIProviderError):
    pass

class ModelRegistry:
    def __init__(self):
        self.models: Dict[str, ModelEntry] = {}
        self.short_cooldown = int(os.getenv("SHORT_MODEL_COOLDOWN_SECONDS", "60"))
        self.quota_cooldown = int(os.getenv("QUOTA_MODEL_COOLDOWN_SECONDS", "86400"))
        self.max_attempts = int(os.getenv("MAX_MODEL_ATTEMPTS", "3"))

        self._initialize_default_registry()
        self._load_env_pools()

    def _initialize_default_registry(self):
        default_models = [
            ("gemini-3.6-flash", "flash", "smart", "stable"),
            ("gemini-3.5-flash", "flash", "smart", "stable"),
            ("gemini-3.1-flash-lite", "flash-lite", "fast", "stable"),
            ("gemini-3.5-flash-lite", "flash-lite", "fast", "stable"),
            ("gemini-3.8-flash", "flash", "smart", "stable"),
            ("gemini-3.7-flash", "flash", "smart", "stable")
        ]
        for name, family, tier, status in default_models:
            self.models[name] = ModelEntry(
                model_name=name,
                family=family,
                generation_tier=tier,
                stable_or_preview=status
            )

    def _load_env_pools(self):
        self.pools = {
            "rag_grounded_answer": self._parse_pool(os.getenv("RAG_MODEL_POOL"), ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.7-flash"]),
            "planner": self._parse_pool(os.getenv("SMART_MODEL_POOL"), ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.7-flash"]),
            "requirement_extraction": self._parse_pool(os.getenv("JSON_MODEL_POOL"), ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.1-flash-lite"]),
            "fast": self._parse_pool(os.getenv("FAST_MODEL_POOL"), ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-3.6-flash"]),
            "heavy": self._parse_pool(os.getenv("SMART_MODEL_POOL"), ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.7-flash"]),
            "evaluation": self._parse_pool(os.getenv("EVALUATION_MODEL_POOL"), ["gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.1-flash-lite"]),
            "chat": self._parse_pool(os.getenv("CHAT_MODEL_POOL"), ["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash"]),
        }

    def _parse_pool(self, env_val: Optional[str], default: List[str]) -> List[str]:
        if env_val:
            return [m.strip() for m in env_val.split(",") if m.strip()]
        return default

    def get_candidates(self, task_type: str, require_json: bool = False) -> List[str]:
        pool = self.pools.get(task_type, self.pools["heavy"])
        candidates = []
        cap = "json" if require_json else "text"
        for model_name in pool:
            if model_name not in self.models:
                self.models[model_name] = ModelEntry(
                    model_name=model_name,
                    family="unknown",
                    generation_tier="unknown",
                    stable_or_preview="stable"
                )
            entry = self.models[model_name]
            if not entry.enabled:
                continue
            if require_json and not entry.supports_structured_json:
                continue
            if entry.cooldown_until[cap] > time.time():
                continue
            if entry.health_status[cap] in [HealthStatus.QUOTA_EXHAUSTED, HealthStatus.AUTH_ERROR, HealthStatus.CONFIGURATION_ERROR, HealthStatus.UNSUPPORTED]:
                if entry.cooldown_until[cap] <= time.time():
                    entry.health_status[cap] = HealthStatus.HEALTHY
                else:
                    continue
            candidates.append(model_name)
        if not candidates and pool:
            for model_name in pool:
                entry = self.models.get(model_name)
                if entry and entry.enabled:
                    candidates.append(model_name)
        return candidates

    def report_success(self, model_name: str, require_json: bool = False):
        cap = "json" if require_json else "text"
        if model_name in self.models:
            entry = self.models[model_name]
            entry.health_status[cap] = HealthStatus.HEALTHY
            entry.last_success_at[cap] = time.time()
            entry.cooldown_until[cap] = 0

    def report_failure(self, model_name: str, error: Exception, require_json: bool = False, extra_secrets: Optional[List[Optional[str]]] = None):
        cap = "json" if require_json else "text"
        if model_name not in self.models:
            return
        entry = self.models[model_name]
        entry.last_failure_at[cap] = time.time()
        try:
            try:
                from app.ai.multi_provider import sanitize_secret
            except ImportError:
                from ai.multi_provider import sanitize_secret
            entry.last_error[cap] = sanitize_secret(str(error), extra_secrets=extra_secrets)
        except Exception:
            entry.last_error[cap] = "[Error details redacted: sanitization failed]"

        if isinstance(error, APIError):
            if error.code == 429:
                if "quota" in str(error).lower() or "free_tier" in str(error).lower():
                    entry.failure_category[cap] = FailureCategory.DAILY_QUOTA
                    entry.health_status[cap] = HealthStatus.QUOTA_EXHAUSTED
                    entry.cooldown_until[cap] = time.time() + self.quota_cooldown
                else:
                    entry.failure_category[cap] = FailureCategory.RATE_LIMIT
                    entry.health_status[cap] = HealthStatus.RATE_LIMITED
                    entry.cooldown_until[cap] = time.time() + self.short_cooldown
            elif error.code == 503:
                entry.failure_category[cap] = FailureCategory.HIGH_DEMAND
                entry.health_status[cap] = HealthStatus.TEMPORARILY_UNAVAILABLE
                entry.cooldown_until[cap] = time.time() + self.short_cooldown
            elif error.code in [500, 502, 504]:
                entry.failure_category[cap] = FailureCategory.SERVER_ERROR
                entry.health_status[cap] = HealthStatus.TEMPORARILY_UNAVAILABLE
                entry.cooldown_until[cap] = time.time() + self.short_cooldown
            elif error.code in [400, 422]:
                entry.failure_category[cap] = FailureCategory.INVALID_REQUEST
                entry.health_status[cap] = HealthStatus.HEALTHY
                entry.cooldown_until[cap] = 0.0
            elif error.code in [401, 403]:
                entry.failure_category[cap] = FailureCategory.AUTH_ERROR
                entry.health_status[cap] = HealthStatus.AUTH_ERROR
                entry.cooldown_until[cap] = time.time() + self.quota_cooldown
            elif error.code == 404:
                entry.failure_category[cap] = FailureCategory.INVALID_REQUEST
                entry.health_status[cap] = HealthStatus.UNSUPPORTED
                entry.cooldown_until[cap] = time.time() + self.quota_cooldown
            elif error.code is not None and 400 <= error.code < 500:
                entry.failure_category[cap] = FailureCategory.INVALID_REQUEST
                entry.health_status[cap] = HealthStatus.HEALTHY
                entry.cooldown_until[cap] = 0.0
            else:
                entry.failure_category[cap] = FailureCategory.SERVER_ERROR
                entry.health_status[cap] = HealthStatus.TEMPORARILY_UNAVAILABLE
                entry.cooldown_until[cap] = time.time() + self.short_cooldown
        else:
            entry.failure_category[cap] = FailureCategory.GENERATION_FAILURE
            entry.health_status[cap] = HealthStatus.TEMPORARILY_UNAVAILABLE
            entry.cooldown_until[cap] = time.time() + self.short_cooldown


class GeminiProvider:
    def __init__(self, api_key: Optional[str] = None):
        from dotenv import load_dotenv
        load_dotenv()

        self.name = "gemini"
        self.api_key = api_key or os.getenv("GEMINI_API_KEY")
        if not self.is_configured():
            logger.warning("GEMINI_API_KEY is not set or is default. Gemini provider will be skipped in multi-provider fallback.")
            self.client = None
        else:
            timeout_ms = int(os.getenv("GEMINI_TIMEOUT_MS", "25000"))
            self.client = genai.Client(
                api_key=self.api_key,
                http_options=types.HttpOptions(
                    timeout=timeout_ms,
                    retry_options=types.HttpRetryOptions(attempts=1),
                ),
            )
        self.registry = ModelRegistry()

        self.embedding_model = os.getenv("EMBEDDING_MODEL", "text-embedding-004")
        self.temperature = float(os.getenv("AI_TEMPERATURE", "0.7"))
        # 0 = let Gemini use each model's full native output limit (no artificial truncation)
        self.max_tokens = int(os.getenv("AI_MAX_TOKENS", "0"))
        self.session_usage: Dict[str, int] = {
            "requests": 0,
            "prompt_tokens": 0,
            "output_tokens": 0,
            "total_tokens": 0,
        }
        self.last_probe: Optional[Dict[str, Any]] = None

    def probe_status(self) -> Dict[str, Any]:
        """Verify Gemini API key and fetch configured model token limits (0 generation tokens)."""
        if not self.is_configured():
            return {"ok": False, "error": "GEMINI_API_KEY not configured"}
        try:
            url = f"https://generativelanguage.googleapis.com/v1beta/models?key={self.api_key}"
            with httpx.Client(timeout=10.0) as client:
                resp = client.get(url)
            if resp.status_code != 200:
                self.last_probe = {"ok": False, "error": f"HTTP {resp.status_code}", "checked_at": time.time()}
                return self.last_probe
            models_list = resp.json().get("models", [])
            model_limits = {}
            configured_names = set(self.registry.models.keys())
            for pool_models in self.registry.pools.values():
                configured_names.update(pool_models)
            for m in models_list:
                short_name = (m.get("name") or "").replace("models/", "")
                if short_name in configured_names:
                    model_limits[short_name] = {
                        "input_token_limit": m.get("inputTokenLimit"),
                        "output_token_limit": m.get("outputTokenLimit"),
                    }
            self.last_probe = {
                "ok": True,
                "available_models_count": len(models_list),
                "model_limits": model_limits,
                "checked_at": time.time(),
            }
            return self.last_probe
        except Exception as e:
            self.last_probe = {"ok": False, "error": self._sanitize(e), "checked_at": time.time()}
            return self.last_probe

    def is_configured(self) -> bool:
        if not self.api_key:
            return False
        key = self.api_key.strip()
        return bool(key and key not in ["your-gemini-key", "placeholder"])

    def _sanitize(self, text: Any) -> str:
        try:
            try:
                from app.ai.multi_provider import sanitize_secret
            except ImportError:
                from ai.multi_provider import sanitize_secret
            return sanitize_secret(text, [self.api_key])
        except Exception:
            return "[Error details redacted: sanitization failed]"

    def count_tokens(self, messages: List[Dict[str, str]]) -> int:
        # Fast, zero-latency local token estimate (avoids extra network call on every chat turn)
        text = " ".join([m.get("content", "") for m in messages])
        return max(1, len(text) // 4)

    def _convert_messages(self, messages: List[Dict[str, str]]) -> List[types.Content]:
        contents = []
        for msg in messages:
            role = msg.get("role", "user")
            content_str = msg.get("content", "")
            if role == "system":
                contents.append(types.Content(role="user", parts=[types.Part.from_text(text=f"System Instruction: {content_str}")]))
            elif role == "user":
                contents.append(types.Content(role="user", parts=[types.Part.from_text(text=content_str)]))
            elif role == "assistant" or role == "ai":
                contents.append(types.Content(role="model", parts=[types.Part.from_text(text=content_str)]))

        merged_contents = []
        for content in contents:
            if not merged_contents:
                merged_contents.append(content)
            elif merged_contents[-1].role == content.role:
                merged_contents[-1].parts.extend(content.parts)
            else:
                merged_contents.append(content)

        return merged_contents

    def generate_text(self, messages: List[Dict[str, str]], task_type: str = "heavy", response_format: Optional[str] = None) -> str:
        require_json = (response_format == "json_object")
        candidates = self.registry.get_candidates(task_type, require_json=require_json)

        if not candidates:
            raise AIProviderError(f"No available healthy models in pool for task: {task_type}")

        gemini_contents = self._convert_messages(messages)

        config_kwargs = {
            "temperature": self.temperature,
        }
        if self.max_tokens and self.max_tokens > 0:
            config_kwargs["max_output_tokens"] = self.max_tokens
        if require_json:
            config_kwargs["response_mime_type"] = "application/json"

        config = types.GenerateContentConfig(**config_kwargs)

        attempts = 0
        max_attempts = self.registry.max_attempts
        last_error = None

        for current_model in candidates:
            if attempts >= max_attempts:
                break

            attempts += 1
            start_time = time.time()

            logger.info(f"task={task_type} model={current_model} attempt={attempts} status=started")

            try:
                response = self.client.models.generate_content(
                    model=current_model,
                    contents=gemini_contents,
                    config=config
                )

                if not response.text:
                    raise ValueError(f"Empty generation from {current_model}. finish_reason may be MAX_TOKENS or SAFETY.")

                result_text = response.text
                if require_json:
                    from .multi_provider import extract_and_validate_json
                    result_text = extract_and_validate_json(result_text)

                latency = time.time() - start_time
                self.registry.report_success(current_model, require_json=require_json)
                self.session_usage["requests"] += 1
                um = getattr(response, "usage_metadata", None)
                if um is not None:
                    self.session_usage["prompt_tokens"] += int(getattr(um, "prompt_token_count", 0) or 0)
                    self.session_usage["output_tokens"] += int(getattr(um, "candidates_token_count", 0) or 0)
                    self.session_usage["total_tokens"] += int(getattr(um, "total_token_count", 0) or 0)
                logger.info(f"task={task_type} model={current_model} attempt={attempts} status=success runtime={latency:.2f}s")
                return result_text

            except (APIError, httpx.TimeoutException, httpx.NetworkError, httpx.ConnectError, TimeoutError, ConnectionError) as e:
                last_error = e
                latency = time.time() - start_time
                self.registry.report_failure(current_model, e, require_json=require_json, extra_secrets=[self.api_key])

                cap = "json" if require_json else "text"
                failure_cat = self.registry.models[current_model].failure_category[cap].name if current_model in self.registry.models and self.registry.models[current_model].failure_category[cap] else "UNKNOWN"

                logger.warning(self._sanitize(f"task={task_type} model={current_model} attempt={attempts} status=failed fallback_reason={failure_cat} error={e} runtime={latency:.2f}s"))

                if isinstance(e, APIError):
                    if e.code in [401, 403]:
                        from .multi_provider import ProviderAuthError
                        raise ProviderAuthError(self._sanitize(f"Auth error during generation: {e}")) from e

                    if e.code in [400, 422] or (e.code is not None and 400 <= e.code < 500 and e.code not in [404, 429]):
                        from .multi_provider import ProviderNonRecoverableError
                        raise ProviderNonRecoverableError(self._sanitize(f"Gemini request failed with permanent error ({e.code}): {e}")) from e

                continue

            except (ValueError, json.JSONDecodeError) as e:
                last_error = e
                err_str = str(e).lower()
                is_recoverable_parsing_error = (
                    isinstance(e, json.JSONDecodeError) or
                    any(k in err_str for k in [
                        "empty generation", "json", "malformed", "unterminated string",
                        "expecting value", "expecting ',' delimiter", "expecting ':' delimiter",
                        "invalid control character", "line ", "char "
                    ])
                )
                if is_recoverable_parsing_error:
                    latency = time.time() - start_time
                    self.registry.report_failure(current_model, e, require_json=require_json, extra_secrets=[self.api_key])
                    cap = "json" if require_json else "text"
                    failure_cat = self.registry.models[current_model].failure_category[cap].name if current_model in self.registry.models and self.registry.models[current_model].failure_category[cap] else "UNKNOWN"
                    logger.warning(self._sanitize(f"task={task_type} model={current_model} attempt={attempts} status=failed fallback_reason={failure_cat} error={e} runtime={latency:.2f}s"))
                    continue
                raise

        if isinstance(last_error, APIError) and (last_error.code in [400, 422] or (last_error.code is not None and 400 <= last_error.code < 500 and last_error.code != 429)):
            from .multi_provider import ProviderNonRecoverableError
            raise ProviderNonRecoverableError(self._sanitize(f"Gemini request failed with permanent error ({last_error.code}): {last_error}")) from last_error

        raise AIProviderError(f"All {min(attempts, max_attempts)} fallback attempts failed for task {task_type}. Last error: {self._sanitize(str(last_error))}")

    def stream_text(self, messages: List[Dict[str, str]], task_type: str = "heavy"):
        gemini_contents = self._convert_messages(messages)
        candidates = self.registry.get_candidates(task_type)
        if not candidates:
            raise AIProviderError(f"No available healthy models in pool for task: {task_type}")

        current_model = candidates[0]

        try:
            response_stream = self.client.models.generate_content_stream(
                model=current_model,
                contents=gemini_contents,
                config=types.GenerateContentConfig(
                    temperature=self.temperature,
                    **({"max_output_tokens": self.max_tokens} if self.max_tokens and self.max_tokens > 0 else {}),
                )
            )
            for chunk in response_stream:
                if chunk.text:
                    yield chunk.text
        except (APIError, httpx.TimeoutException, httpx.NetworkError, httpx.ConnectError, TimeoutError, ConnectionError) as e:
            if isinstance(e, APIError):
                if e.code in [401, 403]:
                    from .multi_provider import ProviderAuthError
                    raise ProviderAuthError(self._sanitize(f"Auth error during streaming on {current_model}: {e}")) from e
                if e.code in [400, 422] or (e.code is not None and 400 <= e.code < 500 and e.code != 429):
                    from .multi_provider import ProviderNonRecoverableError
                    raise ProviderNonRecoverableError(self._sanitize(f"Invalid request ({e.code}) during streaming on {current_model}: {e}")) from e
            raise AIProviderError(self._sanitize(f"Streaming failed on {current_model}: {e}")) from e

    def generate_json(self, messages: List[Dict[str, str]], task_type: str = "requirement_extraction") -> str:
        return self.generate_text(messages, task_type=task_type, response_format="json_object")

    def embed_text(self, contents: List[str]) -> List[List[float]]:
        if not contents:
            return []

        max_429_retries = 10
        current_429_retries = 0

        while current_429_retries <= max_429_retries:
            try:
                start_time = time.time()
                embeddings = []
                batch_size = 50
                for i in range(0, len(contents), batch_size):
                    batch = contents[i:i + batch_size]
                    response = self.client.models.embed_content(
                        model=self.embedding_model,
                        contents=batch if len(batch) > 1 else batch[0]
                    )
                    embeddings.extend([emb.values for emb in response.embeddings])

                latency = time.time() - start_time
                logger.info(f"[Req: Gemini] Embeddings generated for {len(contents)} chunks in {latency:.2f}s")

                return embeddings

            except APIError as e:
                if e.code == 429:
                    current_429_retries += 1
                    if current_429_retries > max_429_retries:
                        raise EmbeddingError(self._sanitize(f"Embedding failed after {max_429_retries} 429 retries")) from e
                    backoff = min(60, 2 ** current_429_retries)
                    logger.warning(self._sanitize(f"Rate limit (429) on embedding. Backing off for {backoff}s. (Retry {current_429_retries}/{max_429_retries})"))
                    time.sleep(backoff)
                    continue
                else:
                    logger.error(self._sanitize(f"Embedding failed with {self.embedding_model}: {e}"))
                    raise EmbeddingError(self._sanitize(f"Embedding failed: {e}")) from e
            except (httpx.TimeoutException, httpx.NetworkError, httpx.ConnectError, TimeoutError, ConnectionError) as e:
                logger.error(self._sanitize(f"Embedding network failure: {e}"))
                raise EmbeddingError(self._sanitize(f"Embedding network failure: {e}")) from e

# Multi-Provider imports and exports
from .groq_provider import GroqProvider
from .cloudflare_provider import CloudflareWorkersAIProvider
from .multi_provider import (
    MultiProviderAI,
    ProviderRecoverableError,
    ProviderNonRecoverableError,
    ProviderAuthError,
    sanitize_secret,
)

gemini_default_provider = GeminiProvider()
ai_provider = MultiProviderAI(gemini_provider=gemini_default_provider)
