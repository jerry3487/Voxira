import io
import re
from typing import List, Tuple

from langdetect import DetectorFactory, detect
from pypdf import PdfReader

from backend.config import CHUNK_MAX_CHARS, MAX_TEXT_CHARS

DetectorFactory.seed = 0

LANG_CODE_MAP = {
    "en": "en-US",
    "es": "es-ES",
    "fr": "fr-FR",
    "hi": "hi-IN",
    "it": "it-IT",
    "ja": "ja-JP",
    "pt": "pt-BR",
    "ta": "ta-IN",
    "zh-cn": "zh-CN",
    "zh-tw": "zh-CN",
}


def validate_text(text: str) -> str:
    if not text or not isinstance(text, str) or not text.strip():
        raise ValueError("Text input cannot be empty.")
    cleaned = clean_for_speech(text)
    if not cleaned:
        raise ValueError("Text input contains no speakable characters.")
    if len(cleaned) > MAX_TEXT_CHARS:
        raise ValueError(
            f"Text exceeds maximum length of {MAX_TEXT_CHARS:,} characters."
        )
    return cleaned


def clean_for_speech(text: str) -> str:
    # Normalize line endings and strip noisy markdown markers without altering prose
    normalized = text.replace("\r\n", "\n").replace("\r", "\n")
    normalized = re.sub(r"[ \t]+", " ", normalized)
    normalized = re.sub(r"\n{3,}", "\n\n", normalized)
    # Remove markdown heading hashes and bullet symbols at line starts
    normalized = re.sub(r"(?m)^\s{0,3}#{1,6}\s+", "", normalized)
    normalized = re.sub(r"(?m)^\s*[-*•]\s+", "", normalized)
    # Remove markdown bold/italic wrappers cleanly
    normalized = re.sub(r"\*\*(.+?)\*\*", r"\1", normalized)
    normalized = re.sub(r"__(.+?)__", r"\1", normalized)
    return normalized.strip()


def detect_language_code(text: str) -> str:
    sample = text.strip()[:1000]
    if len(sample) < 10:
        return "en-US"
    try:
        detected = detect(sample).lower()
        return LANG_CODE_MAP.get(detected, "en-US")
    except Exception:
        return "en-US"


def split_into_paragraph_chunks(
    text: str, max_chars: int = CHUNK_MAX_CHARS
) -> List[Tuple[str, bool]]:
    """
    Split text into sentence-preserving chunks.
    Returns list of (chunk_text, is_paragraph_end) so paragraph pauses
    are only inserted between actual paragraphs, avoiding artificial gaps mid-paragraph.
    """
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text.strip()) if p.strip()]
    results: List[Tuple[str, bool]] = []

    for para_idx, para in enumerate(paragraphs):
        para_chunks: List[str] = []
        if len(para) <= max_chars:
            para_chunks.append(para)
        else:
            sentences = re.findall(r"[^.!?。！？]+[.!?。！？]*\s*", para) or [para]
            current = ""
            for sentence in sentences:
                s = sentence.strip()
                if not s:
                    continue
                candidate = f"{current} {s}".strip() if current else s
                if len(candidate) <= max_chars:
                    current = candidate
                else:
                    if current:
                        para_chunks.append(current)
                    if len(s) <= max_chars:
                        current = s
                    else:
                        words = s.split()
                        part = ""
                        for word in words:
                            cand_w = f"{part} {word}".strip() if part else word
                            if len(cand_w) <= max_chars:
                                part = cand_w
                            else:
                                if part:
                                    para_chunks.append(part)
                                part = word
                        current = part
            if current:
                para_chunks.append(current)

        is_last_para = para_idx == len(paragraphs) - 1
        for chunk_idx, chunk_text in enumerate(para_chunks):
            is_para_end = (chunk_idx == len(para_chunks) - 1) and (not is_last_para)
            results.append((chunk_text, is_para_end))

    return results


def extract_text_from_document(filename: str, content: bytes) -> str:
    lower = filename.lower()
    if lower.endswith((".txt", ".md", ".csv")):
        try:
            text = content.decode("utf-8")
        except UnicodeDecodeError:
            text = content.decode("latin-1", errors="replace")
        return clean_for_speech(text)[:MAX_TEXT_CHARS]

    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(content))
        pages = []
        for page in reader.pages:
            extracted = page.extract_text() or ""
            if extracted.strip():
                pages.append(extracted.strip())
        combined = "\n\n".join(pages)
        return clean_for_speech(combined)[:MAX_TEXT_CHARS]

    raise ValueError("Unsupported file type. Upload a .txt, .md, or .pdf document.")
