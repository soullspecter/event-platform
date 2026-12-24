"""Cloud.ru Foundation Models, OpenAI-compatible structured output client."""
from copy import deepcopy
import os
import time
from urllib.parse import urlparse

from event_extraction.extraction.json_parser import parse_json_response


DEFAULT_BASE_URL = "https://foundation-models.api.cloud.ru/v1"
DEFAULT_MODEL = "GigaChat/GigaChat-4-708B-A41"


def _strict_schema(schema: dict) -> dict:
    """Close each object in the response schema; never mutate shared schemas."""
    result = deepcopy(schema)

    def visit(node):
        if not isinstance(node, dict):
            return
        kind = node.get("type")
        if kind == "object" or (isinstance(kind, list) and "object" in kind):
            node["additionalProperties"] = False
        for child in node.get("properties", {}).values():
            visit(child)
        visit(node.get("items"))
        for keyword in ("anyOf", "allOf", "oneOf"):
            for child in node.get(keyword, []):
                visit(child)
        for keyword in ("$defs", "definitions"):
            for child in node.get(keyword, {}).values():
                visit(child)

    visit(result)
    return result


def _new_client(api_key, base_url, timeout):
    # Import lazily so schema tests do not require the SDK or a live API key.
    from openai import OpenAI
    return OpenAI(api_key=api_key, base_url=base_url, timeout=timeout, max_retries=0)


def _settings():
    api_key = os.getenv("CLOUDRU_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("Не задан CLOUDRU_API_KEY в .env")
    base_url = os.getenv("CLOUDRU_BASE_URL", DEFAULT_BASE_URL).strip().rstrip("/")
    parsed = urlparse(base_url)
    # This client must never accidentally send credentials to a different provider.
    if (parsed.scheme != "https" or parsed.netloc != "foundation-models.api.cloud.ru"
            or parsed.path != "/v1" or parsed.query or parsed.fragment):
        raise RuntimeError("CLOUDRU_BASE_URL должен быть https://foundation-models.api.cloud.ru/v1")
    model = os.getenv("CLOUDRU_MODEL", DEFAULT_MODEL).strip()
    if not model:
        raise RuntimeError("Не задан CLOUDRU_MODEL")
    timeout = int(os.getenv("CLOUDRU_TIMEOUT", "240"))
    max_tokens = int(os.getenv("CLOUDRU_MAX_TOKENS", "4096"))
    temperature = float(os.getenv("CLOUDRU_TEMPERATURE", "0"))
    if timeout <= 0 or max_tokens <= 0 or not 0 <= temperature <= 2:
        raise ValueError("Некорректные CLOUDRU_TIMEOUT, CLOUDRU_MAX_TOKENS или CLOUDRU_TEMPERATURE")
    return api_key, base_url, model, timeout, max_tokens, temperature


def _is_retryable(exc):
    status = getattr(exc, "status_code", None)
    if status is not None:
        return status in (408, 409, 429) or 500 <= status < 600
    # OpenAI SDK exposes these types; avoid importing it in offline tests.
    return exc.__class__.__name__ in ("APIConnectionError", "APITimeoutError")


def _retry_delay(exc, attempt):
    delay = min(2 ** (attempt - 1), 16)
    response = getattr(exc, "response", None)
    if response is not None:
        raw = response.headers.get("retry-after")
        try:
            if raw is not None:
                delay = min(max(delay, float(raw)), 60)
        except (ValueError, TypeError):
            pass
    return delay


def ask_cloudru(prompt: str, markdown: str, schema: dict, max_retries: int = 5, *, model: str | None = None) -> dict:
    """Preserve the previous extractor call contract: prompt, context, JSON schema -> dict."""
    if max_retries < 1:
        raise ValueError("max_retries должен быть положительным")
    api_key, base_url, default_model, timeout, max_tokens, temperature = _settings()
    model = (model or default_model).strip()
    if not model:
        raise ValueError("Не задана модель LLM")
    response_format = {
        "type": "json_schema",
        "json_schema": {
            "name": "event_extraction",
            "strict": True,
            "schema": _strict_schema(schema),
        },
    }

    with _new_client(api_key, base_url, timeout) as client:
        for attempt in range(1, max_retries + 1):
            try:
                response = client.chat.completions.create(
                    model=model,
                    messages=[
                        {"role": "system", "content": prompt},
                        {"role": "user", "content": markdown},
                    ],
                    max_tokens=max_tokens,
                    temperature=temperature,
                    response_format=response_format,
                )
            except Exception as exc:
                status = getattr(exc, "status_code", None)
                if _is_retryable(exc) and attempt < max_retries:
                    print(f"[Cloud.ru] временная ошибка {status or type(exc).__name__}; повтор {attempt + 1}/{max_retries}")
                    time.sleep(_retry_delay(exc, attempt))
                    continue
                # Do not log request/response body, credentials or full document text.
                raise RuntimeError(f"Cloud.ru API: ошибка {status or type(exc).__name__}; модель {model}") from None

            usage = getattr(response, "usage", None)
            if usage is not None:
                print(f"[Cloud.ru:{model}] токены: "
                      f"input={getattr(usage, 'prompt_tokens', None)}, "
                      f"output={getattr(usage, 'completion_tokens', None)}, "
                      f"total={getattr(usage, 'total_tokens', None)}")

                details = getattr(usage, "completion_tokens_details", None)
                reasoning_tokens = getattr(details, "reasoning_tokens", None)
                if reasoning_tokens is not None:
                    print(f"[Cloud.ru] reasoning_tokens={reasoning_tokens}")

            if not response.choices:
                raise RuntimeError("Cloud.ru: ответ не содержит choices")
            choice = response.choices[0]
            finish = getattr(choice, "finish_reason", None)
            if finish == "length":
                raise RuntimeError("Cloud.ru: ответ усечён; увеличьте CLOUDRU_MAX_TOKENS или уменьшите объём запроса")
            if finish not in (None, "stop"):
                raise RuntimeError(f"Cloud.ru: запрос не завершён обычным ответом ({finish})")

            content = getattr(choice.message, "content", None)
            try:
                if not isinstance(content, str) or not content.strip():
                    raise ValueError("Пустой ответ модели")
                result = parse_json_response(content)
                if not isinstance(result, dict):
                    raise ValueError("Expected a JSON object")
                print(f"[Cloud.ru] JSON: {len(content)} символов")
                return result
            except (TypeError, ValueError):
                if attempt < max_retries:
                    print(f"[Cloud.ru] некорректный JSON; повтор {attempt + 1}/{max_retries}")
                    time.sleep(2)
                    continue
                raise RuntimeError("Cloud.ru: невалидный JSON после всех попыток") from None

    raise RuntimeError("Cloud.ru: запрос завершился без результата")
