import time
import unittest

from backend.rate_limit import SlidingWindowLimiter
from backend.security import (
    create_session_token,
    decode_session_token,
    session_max_age_seconds,
)


class TestSessionTokens(unittest.TestCase):
    def test_token_roundtrip(self):
        token = create_session_token("user-123")
        self.assertEqual(decode_session_token(token), "user-123")

    def test_invalid_tokens_return_none(self):
        self.assertIsNone(decode_session_token(""))
        self.assertIsNone(decode_session_token("garbage.token.value"))

    def test_max_age_matches_positive_window(self):
        self.assertGreater(session_max_age_seconds(), 0)


class TestRateLimiter(unittest.TestCase):
    def test_allows_up_to_limit_then_blocks(self):
        limiter = SlidingWindowLimiter(max_events=3, window_seconds=60)
        self.assertTrue(limiter.allow("u"))
        self.assertTrue(limiter.allow("u"))
        self.assertTrue(limiter.allow("u"))
        self.assertFalse(limiter.allow("u"))

    def test_keys_are_isolated(self):
        limiter = SlidingWindowLimiter(max_events=1, window_seconds=60)
        self.assertTrue(limiter.allow("a"))
        self.assertTrue(limiter.allow("b"))
        self.assertFalse(limiter.allow("a"))

    def test_window_expiry_frees_slots(self):
        limiter = SlidingWindowLimiter(max_events=1, window_seconds=0.05)
        self.assertTrue(limiter.allow("u"))
        self.assertFalse(limiter.allow("u"))
        time.sleep(0.06)
        self.assertTrue(limiter.allow("u"))


if __name__ == "__main__":
    unittest.main()
