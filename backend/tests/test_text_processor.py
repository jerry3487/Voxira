import unittest

from backend.services.text_processor import (
    clean_for_speech,
    split_into_paragraph_chunks,
    validate_text,
)


class TestTextProcessor(unittest.TestCase):
    def test_clean_for_speech_strips_markdown_headings_and_bullets(self):
        raw = "# Chapter One\n\n- **First** item\n- Second item"
        cleaned = clean_for_speech(raw)
        self.assertNotIn("#", cleaned)
        self.assertNotIn("**", cleaned)
        self.assertIn("Chapter One", cleaned)
        self.assertIn("First item", cleaned)

    def test_validate_text_rejects_empty(self):
        with self.assertRaises(ValueError):
            validate_text("   \n  ")

    def test_split_into_paragraph_chunks_marks_paragraph_boundaries(self):
        text = "First paragraph sentence one.\n\nSecond paragraph sentence one. Second paragraph sentence two."
        chunks = split_into_paragraph_chunks(text, max_chars=45)
        self.assertGreaterEqual(len(chunks), 3)
        self.assertTrue(chunks[0][1], "First paragraph end should be flagged")
        self.assertFalse(chunks[-1][1], "Final chunk should not add trailing paragraph pause")


if __name__ == "__main__":
    unittest.main()
