"""A tiny in-process sliding-window rate limiter.

Suitable for a single-instance deployment to protect expensive endpoints
(speech generation, LLM enhancement) from abuse or duplicate submissions.
For multi-instance production deploys, back this with a shared store (e.g. Redis).
"""

import threading
import time
from collections import defaultdict, deque
from typing import Deque, Dict


class SlidingWindowLimiter:
    def __init__(self, max_events: int, window_seconds: float) -> None:
        self.max_events = max_events
        self.window_seconds = window_seconds
        self._events: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        """Record an event for `key`; return True if within the limit."""
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            events = self._events[key]
            while events and events[0] < cutoff:
                events.popleft()
            if len(events) >= self.max_events:
                return False
            events.append(now)
            return True

    def retry_after(self, key: str) -> int:
        with self._lock:
            events = self._events.get(key)
            if not events:
                return 0
            return max(1, int(self.window_seconds - (time.monotonic() - events[0])))


# Generation: 30 requests per 10 minutes per user.
generation_limiter = SlidingWindowLimiter(max_events=30, window_seconds=600)
# LLM enhancement: 60 requests per 10 minutes per user.
enhancement_limiter = SlidingWindowLimiter(max_events=60, window_seconds=600)
