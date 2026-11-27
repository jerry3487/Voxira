from typing import Any, Dict, List
import httpx

from backend.database import get_settings

ENHANCEMENT_PROMPTS = {
    "Original Text": None,
    "Natural Conversation": (
        "Rewrite the text so it sounds warm, spontaneous, and conversational when spoken aloud. "
        "Expand abbreviations into full spoken words, smooth abrupt phrasing, fix grammar and punctuation, "
        "and keep the exact meaning. Return only the revised spoken script with no commentary."
    ),
    "Professional Narration": (
        "Polish the text into crisp, authoritative professional narration suitable for a documentary or "
        "product briefing. Expand abbreviations, refine sentence flow, add clean paragraph breaks, and "
        "correct grammar and punctuation. Return only the revised script."
    ),
    "Storytelling": (
        "Adapt the text for expressive audiobook storytelling. Enhance pacing with natural pauses and "
        "vivid cadence, expand abbreviations, fix grammar, and keep the original facts intact. "
        "Return only the revised script."
    ),
    "Educational Explanation": (
        "Rewrite the text as a clear, structured educational explanation meant to be listened to. "
        "Simplify overly dense clauses, expand abbreviations, improve transitions between ideas, and "
        "add helpful paragraph breaks. Return only the revised script."
    ),
    "News Reading": (
        "Format and rewrite the text in concise, objective broadcast news cadence. Ensure numbers, "
        "acronyms, and abbreviations read naturally aloud with accurate punctuation. Return only the revised script."
    ),
    "Podcast Script": (
        "Transform the text into an engaging solo podcast host monologue with natural spoken transitions, "
        "conversational rhythm, expanded abbreviations, and clean paragraph breaks. Return only the revised script."
    ),
}


async def check_ollama_status(base_url: str | None = None) -> Dict[str, Any]:
    settings = get_settings()
    url = (base_url or settings.get("ollama_url") or "http://127.0.0.1:11434").rstrip("/")
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            resp = await client.get(f"{url}/api/tags")
            if resp.status_code != 200:
                return {"available": False, "url": url, "models": [], "error": f"HTTP {resp.status_code}"}
            payload = resp.json()
            models: List[str] = [m.get("name", "") for m in payload.get("models", []) if m.get("name")]
            return {"available": True, "url": url, "models": models, "error": None}
    except Exception:
        return {
            "available": False,
            "url": url,
            "models": [],
            "error": "Local Ollama server is not running on this machine.",
        }


async def enhance_text_with_ollama(text: str, mode: str, model_override: str | None = None) -> Dict[str, Any]:
    if mode not in ENHANCEMENT_PROMPTS:
        raise ValueError(f"Unsupported enhancement mode: {mode}")
    instruction = ENHANCEMENT_PROMPTS[mode]
    if instruction is None:
        return {"enhanced_text": text, "mode": mode, "model_used": None}

    settings = get_settings()
    base_url = (settings.get("ollama_url") or "http://127.0.0.1:11434").rstrip("/")
    model = (model_override or settings.get("ollama_model") or "llama3.2:3b").strip()

    status = await check_ollama_status(base_url)
    if not status["available"]:
        raise ConnectionError(
            "Ollama is not reachable locally. Core speech generation remains fully available without text enhancement."
        )

    available_models = status.get("models", [])
    if available_models and model not in available_models:
        model = available_models[0]

    prompt = f"{instruction}\n\nTEXT TO PREPARE FOR SPEECH:\n{text}"
    async with httpx.AsyncClient(timeout=90.0) as client:
        resp = await client.post(
            f"{base_url}/api/generate",
            json={
                "model": model,
                "prompt": prompt,
                "stream": False,
                "options": {"temperature": 0.35},
            },
        )
        if resp.status_code != 200:
            raise RuntimeError(f"Ollama returned status {resp.status_code}.")
        data = resp.json()
        output = (data.get("response") or "").strip()
        if not output:
            raise RuntimeError("Ollama returned an empty response.")
        return {"enhanced_text": output, "mode": mode, "model_used": model}
