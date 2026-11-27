"""Session helpers for VOXIRA.

User authentication is delegated to Clerk (see `backend.clerk_auth`). The only
token minted here is the short-lived "media" token: because `<audio>` tags cannot
send an `Authorization` header, the browser stores a signed token in an httpOnly
cookie so audio streaming requests can be authenticated too.
"""

from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt

from backend import config


def create_session_token(user_id: str) -> str:
    """Create a signed media/session JWT for the given local user id."""
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "iat": now,
        "exp": now + timedelta(hours=config.SESSION_TTL_HOURS),
    }
    return jwt.encode(payload, config.AUTH_SECRET, algorithm="HS256")


def decode_session_token(token: str) -> Optional[str]:
    """Return the user id encoded in a valid media/session token, else None."""
    if not token:
        return None
    try:
        payload = jwt.decode(token, config.AUTH_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    user_id = payload.get("sub")
    return user_id if isinstance(user_id, str) and user_id else None


def session_max_age_seconds() -> int:
    return int(config.SESSION_TTL_HOURS * 3600)
