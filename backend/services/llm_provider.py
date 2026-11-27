"""LLM provider abstraction.

Keeps text-generation (LLM) providers separate from text-to-speech providers.
Supported LLM providers:
  - local  : Ollama running on this machine (http API)
  - groq   : Groq Cloud (OpenAI-compatible chat completions)
  - google : Google Gemini (Generative Language API)

Neither Groq nor Google provides the speech synthesis itself; they are only
used for optional text refinement before synthesis.
"""

from typing import Any, Dict, Optional

from backend import config
from backend.services.google_service import check_google_status, enhance_text_with_google
from backend.services.groq_service import check_groq_status, enhance_text_with_groq
from backend.services.ollama_service import (
    ENHANCEMENT_PROMPTS,
    check_ollama_status,
    enhance_text_with_ollama,
)

_VALID_PROVIDERS = {"local", "groq", "google"}


def active_provider() -> str:
    return config.LLM_PROVIDER if config.LLM_PROVIDER in _VALID_PROVIDERS else "local"


async def provider_status() -> Dict[str, Any]:
    """Return availability for the active provider and every alternate."""
    provider = active_provider()
    ollama = await check_ollama_status()
    groq = await check_groq_status()
    google = await check_google_status()
    by_provider = {"local": ollama, "groq": groq, "google": google}
    return {
        "provider": provider,
        "local": ollama,
        "groq": groq,
        "google": google,
        "available": by_provider.get(provider, ollama)["available"],
    }


async def enhance_text(
    text: str,
    mode: str,
    model: Optional[str] = None,
    provider: Optional[str] = None,
) -> Dict[str, Any]:
    if mode not in ENHANCEMENT_PROMPTS:
        raise ValueError(f"Unsupported enhancement mode: {mode}")

    selected = (provider or active_provider()).lower()
    if selected not in _VALID_PROVIDERS:
        selected = active_provider()

    if ENHANCEMENT_PROMPTS[mode] is None:
        return {
            "enhanced_text": text,
            "mode": mode,
            "model_used": None,
            "provider": selected,
        }

    if selected == "groq":
        return await enhance_text_with_groq(text, mode, model)
    if selected == "google":
        return await enhance_text_with_google(text, mode, model)
    return await enhance_text_with_ollama(text, mode, model)


def enhancement_modes() -> Dict[str, Any]:
    return {"modes": list(ENHANCEMENT_PROMPTS.keys())}
