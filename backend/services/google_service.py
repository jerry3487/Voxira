"""Google Gemini LLM integration.

Gemini is an LLM inference provider ONLY. It is used for optional text
refinement before speech synthesis — it does NOT provide the speech synthesis
itself (that stays with the local Kokoro-82M / Piper engines). The API key is
read from the server environment and is never exposed to the frontend.
"""

from typing import Any, Dict, Optional

import httpx

from backend import config
from backend.services.ollama_service import ENHANCEMENT_PROMPTS

_GOOGLE_TIMEOUT_SECONDS = 60.0


async def check_google_status() -> Dict[str, Any]:
    """Report whether Gemini is configured (no API call is made)."""
    if not config.GOOGLE_API_KEY:
        return {
            "available": False,
            "model": config.GOOGLE_MODEL,
            "error": "GOOGLE_API_KEY is not configured on the server.",
        }
    return {"available": True, "model": config.GOOGLE_MODEL, "error": None}


def _extract_text(data: Dict[str, Any]) -> str:
    """Join the non-thought text parts of the first candidate."""
    candidates = data.get("candidates") or []
    if not candidates:
        feedback = data.get("promptFeedback") or {}
        reason = feedback.get("blockReason")
        if reason:
            raise RuntimeError(f"Gemini blocked the request ({reason}).")
        raise RuntimeError("Gemini returned no candidates.")

    parts = ((candidates[0].get("content") or {}).get("parts")) or []
    chunks = [
        part.get("text", "")
        for part in parts
        if isinstance(part, dict) and part.get("text") and not part.get("thought")
    ]
    return "".join(chunks).strip()


async def enhance_text_with_google(
    text: str, mode: str, model_override: Optional[str] = None
) -> Dict[str, Any]:
    if mode not in ENHANCEMENT_PROMPTS:
        raise ValueError(f"Unsupported enhancement mode: {mode}")
    instruction = ENHANCEMENT_PROMPTS[mode]
    if instruction is None:
        return {"enhanced_text": text, "mode": mode, "model_used": None, "provider": "google"}

    if not config.GOOGLE_API_KEY:
        raise RuntimeError(
            "Google API key is not configured. Set GOOGLE_API_KEY, or use a different "
            "LLM_PROVIDER. Speech generation is unaffected."
        )

    model = (model_override or config.GOOGLE_MODEL).strip()
    url = f"{config.GOOGLE_BASE_URL}/models/{model}:generateContent"
    payload = {
        "systemInstruction": {"parts": [{"text": instruction}]},
        "contents": [{"role": "user", "parts": [{"text": text}]}],
        "generationConfig": {"temperature": 0.35},
    }

    async with httpx.AsyncClient(timeout=_GOOGLE_TIMEOUT_SECONDS) as client:
        try:
            resp = await client.post(
                url,
                params={"key": config.GOOGLE_API_KEY},
                headers={"Content-Type": "application/json"},
                json=payload,
            )
        except httpx.TimeoutException as exc:
            raise ConnectionError("Google Gemini request timed out. Please try again.") from exc
        except httpx.HTTPError as exc:
            raise ConnectionError(f"Could not reach Google Gemini: {exc}") from exc

    if resp.status_code in (400, 401, 403):
        raise RuntimeError(
            f"Google rejected the credentials (HTTP {resp.status_code}). Check GOOGLE_API_KEY "
            "and that the Generative Language API is enabled."
        )
    if resp.status_code == 404:
        raise RuntimeError(
            f"Google model '{model}' is not available for this key. "
            "Set GOOGLE_MODEL to an available model (e.g. gemini-flash-lite-latest)."
        )
    if resp.status_code == 429:
        raise ConnectionError("Google Gemini rate limit reached (429). Please retry shortly.")
    if resp.status_code >= 500:
        raise ConnectionError(f"Google Gemini is temporarily unavailable (HTTP {resp.status_code}).")
    if resp.status_code != 200:
        raise RuntimeError(f"Google Gemini returned status {resp.status_code}.")

    output = _extract_text(resp.json())
    if not output:
        raise RuntimeError("Google Gemini returned an empty response.")
    return {"enhanced_text": output, "mode": mode, "model_used": model, "provider": "google"}
