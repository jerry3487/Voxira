"""Groq Cloud LLM integration.

Groq is an LLM inference provider ONLY. It is used for optional text refinement
before speech synthesis — it does NOT provide text-to-speech. The API key is
read from the server environment and never exposed to the frontend.
"""

from typing import Any, Dict, Optional

import httpx

from backend import config
from backend.services.ollama_service import ENHANCEMENT_PROMPTS

_GROQ_TIMEOUT_SECONDS = 60.0


def _headers() -> Dict[str, str]:
    return {
        "Authorization": f"Bearer {config.GROQ_API_KEY}",
        "Content-Type": "application/json",
    }


async def check_groq_status() -> Dict[str, Any]:
    """Report whether Groq is configured (no API call is made)."""
    if not config.GROQ_API_KEY:
        return {
            "available": False,
            "model": config.GROQ_MODEL,
            "error": "GROQ_API_KEY is not configured on the server.",
        }
    return {"available": True, "model": config.GROQ_MODEL, "error": None}


async def enhance_text_with_groq(
    text: str, mode: str, model_override: Optional[str] = None
) -> Dict[str, Any]:
    if mode not in ENHANCEMENT_PROMPTS:
        raise ValueError(f"Unsupported enhancement mode: {mode}")
    instruction = ENHANCEMENT_PROMPTS[mode]
    if instruction is None:
        return {"enhanced_text": text, "mode": mode, "model_used": None, "provider": "groq"}

    if not config.GROQ_API_KEY:
        raise RuntimeError(
            "Groq API key is not configured. Set GROQ_API_KEY, or use LLM_PROVIDER=local. "
            "Speech generation is unaffected."
        )

    model = (model_override or config.GROQ_MODEL).strip()
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": instruction},
            {"role": "user", "content": text},
        ],
        "temperature": 0.35,
        "stream": False,
    }

    async with httpx.AsyncClient(timeout=_GROQ_TIMEOUT_SECONDS) as client:
        try:
            resp = await client.post(
                f"{config.GROQ_BASE_URL}/chat/completions",
                headers=_headers(),
                json=payload,
            )
        except httpx.TimeoutException as exc:
            raise ConnectionError("Groq request timed out. Please try again.") from exc
        except httpx.HTTPError as exc:
            raise ConnectionError(f"Could not reach Groq Cloud: {exc}") from exc

    if resp.status_code == 401:
        raise RuntimeError("Groq rejected the API key (401). Check GROQ_API_KEY.")
    if resp.status_code == 429:
        raise ConnectionError("Groq rate limit reached (429). Please retry shortly.")
    if resp.status_code >= 500:
        raise ConnectionError(f"Groq is temporarily unavailable (HTTP {resp.status_code}).")
    if resp.status_code != 200:
        raise RuntimeError(f"Groq returned status {resp.status_code}.")

    data = resp.json()
    try:
        output = (data["choices"][0]["message"]["content"] or "").strip()
    except (KeyError, IndexError, TypeError) as exc:
        raise RuntimeError("Groq returned an unexpected response shape.") from exc
    if not output:
        raise RuntimeError("Groq returned an empty response.")
    return {"enhanced_text": output, "mode": mode, "model_used": model, "provider": "groq"}
