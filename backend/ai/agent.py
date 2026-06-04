"""
AI Kubernetes Agent.

Consumes the raw investigation payload produced by the investigation layer,
sends it to the LLM via OpenRouter, and returns a structured diagnosis.
"""

import json
import re

from loguru import logger

from ai.prompt_builder import build_messages
from ai.llm_client import call_llm

# Returned when the LLM is unavailable or returns unparseable output
_FALLBACK_DIAGNOSIS = {
    "root_cause": "Unable to determine root cause",
    "explanation": (
        "The AI agent could not produce a diagnosis. "
        "Check that OPENROUTER_API_KEY is set and the model is available."
    ),
    "fix": "Review the raw investigation data in the 'investigation' field manually.",
    "kubectl_commands": [],
    "prevention": "Ensure the AI agent is correctly configured.",
    "confidence": 0,
}


def _extract_json(text: str) -> str:
    """
    Pull JSON out of a response that may be wrapped in markdown code fences.
    Some models ignore response_format and wrap output like:
        ```json
        { ... }
        ```
    """
    match = re.search(r"```(?:json)?\s*([\s\S]+?)\s*```", text)
    if match:
        return match.group(1)
    return text.strip()


async def analyze_cluster_state(investigation: dict) -> dict:
    """
    Main entry point for the AI reasoning layer.

    1. Builds a structured prompt from the investigation evidence
    2. Calls the LLM via OpenRouter
    3. Parses and validates the JSON response
    4. Returns a diagnosis dict with root_cause, explanation, fix,
       kubectl_commands, prevention, and confidence
    """
    logger.info("Building prompt from investigation evidence")
    messages = build_messages(investigation)

    logger.info("Sending evidence to AI agent for reasoning")
    try:
        raw = await call_llm(messages)
    except Exception as e:
        logger.error(f"LLM call failed: {e}")
        return {**_FALLBACK_DIAGNOSIS, "explanation": str(e)}

    try:
        cleaned = _extract_json(raw)
        diagnosis = json.loads(cleaned)
    except json.JSONDecodeError as e:
        logger.error(f"LLM response is not valid JSON: {e}\nRaw (first 500 chars): {raw[:500]}")
        return {
            **_FALLBACK_DIAGNOSIS,
            "explanation": f"JSON parse error: {e}. Raw response: {raw[:300]}",
        }

    # Normalise confidence to int, clamp to 0–100
    try:
        diagnosis["confidence"] = max(0, min(100, int(diagnosis.get("confidence", 0))))
    except (TypeError, ValueError):
        diagnosis["confidence"] = 0

    # Ensure kubectl_commands is always a list
    if not isinstance(diagnosis.get("kubectl_commands"), list):
        diagnosis["kubectl_commands"] = []

    logger.info(f"Diagnosis ready — confidence={diagnosis['confidence']}%")
    return diagnosis


async def suggest_fix(diagnosis: dict) -> str:
    """Kept for backwards compatibility. Fix is now part of the diagnosis dict."""
    return diagnosis.get("fix", "No fix available.")
