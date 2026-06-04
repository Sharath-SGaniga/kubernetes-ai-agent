"""
Thin async client for the OpenRouter LLM API.
Uses HTTPX with timeout handling and exponential-backoff retries.
Secrets come from environment via core.config — never hardcoded here.
"""

import asyncio

import httpx
from loguru import logger

from core.config import settings

_OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
_TIMEOUT = 90          # seconds — LLM calls can be slow
_MAX_RETRIES = 5
_RETRY_BASE_WAIT = 2   # seconds; doubles on each retry (2 → 4)


async def call_llm(messages: list[dict]) -> str:
    """
    Send a list of chat messages to OpenRouter and return the assistant reply text.

    Raises:
        ValueError  — OPENROUTER_API_KEY is not configured
        RuntimeError — all retries exhausted
    """
    if not settings.openrouter_api_key:
        raise ValueError(
            "OPENROUTER_API_KEY is not set. Add it to your .env file."
        )

    headers = {
        "Authorization": f"Bearer {settings.openrouter_api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": "https://github.com/kubernetes-ai-agent",
        "X-Title": "Kubernetes AI Agent",
    }

    payload = {
        "model": settings.openrouter_model,
        "messages": messages,
        "temperature": 0.2,
    }

    last_error: Exception | None = None

    for attempt in range(1, _MAX_RETRIES + 1):
        try:
            logger.info(
                f"LLM call attempt {attempt}/{_MAX_RETRIES}  model={settings.openrouter_model}"
            )
            async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
                response = await client.post(_OPENROUTER_URL, headers=headers, json=payload)
                response.raise_for_status()

            data = response.json()
            content: str = data["choices"][0]["message"]["content"]
            logger.info("LLM call succeeded")
            return content

        except httpx.TimeoutException as e:
            last_error = e
            logger.warning(f"LLM request timed out (attempt {attempt}): {e}")

        except httpx.HTTPStatusError as e:
            last_error = e
            status = e.response.status_code
            logger.error(f"OpenRouter HTTP {status}: {e.response.text[:300]}")
            if status in (401, 403):
                raise RuntimeError(f"OpenRouter authentication failed (HTTP {status})") from e
            # Rate limited — back off exponentially
            if status == 429 and attempt < _MAX_RETRIES:
                wait = min(15 * attempt, 60)
                logger.info(f"Rate limited, waiting {wait}s before retry…")
                await asyncio.sleep(wait)
                continue

        except Exception as e:
            last_error = e
            logger.error(f"Unexpected LLM error (attempt {attempt}): {e}")

        if attempt < _MAX_RETRIES:
            wait = _RETRY_BASE_WAIT ** attempt
            logger.info(f"Retrying in {wait}s…")
            await asyncio.sleep(wait)

    raise RuntimeError(
        f"LLM call failed after {_MAX_RETRIES} attempts. Last error: {last_error}"
    )
