"""Authentication dependencies for VOXIRA.

User identity is provided by Clerk. Browser API calls send a Clerk session JWT
in the `Authorization: Bearer` header, which `get_current_user` verifies and maps
onto a local user record.

Because `<audio>` elements cannot attach an Authorization header, the frontend
also receives a short-lived signed httpOnly "media" cookie (set on `/api/auth/sync`)
so audio streaming requests can be authenticated too.
"""

from typing import Any, Dict, Optional

from fastapi import HTTPException, Request, Response, status

from backend import config
from backend.clerk_auth import (
    ClerkAuthError,
    ClerkUnavailableError,
    resolve_local_user,
    verify_session_token,
)
from backend.database import get_user_by_id
from backend.security import (
    create_session_token,
    decode_session_token,
    session_max_age_seconds,
)


def _unauthorized(detail: str = "Not authenticated") -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail)


def _bearer_token(request: Request) -> Optional[str]:
    header = request.headers.get("authorization") or ""
    if header.lower().startswith("bearer "):
        token = header[7:].strip()
        return token or None
    return None


def _request_origin(request: Request) -> Optional[str]:
    host = (
        request.headers.get("x-forwarded-host")
        or request.headers.get("host")
        or ""
    ).split(",")[0].strip()
    if not host:
        return None
    proto = (
        request.headers.get("x-forwarded-proto")
        or request.url.scheme
        or "http"
    ).split(",")[0].strip()
    return f"{proto}://{host}".rstrip("/")


def _user_from_clerk(request: Request) -> Optional[Dict[str, Any]]:
    token = _bearer_token(request)
    if not token:
        return None
    try:
        claims = verify_session_token(token, request_origin=_request_origin(request))
    except ClerkAuthError as exc:
        raise _unauthorized(str(exc)) from exc
    except ClerkUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    return resolve_local_user(claims)


def _user_from_media_cookie(request: Request) -> Optional[Dict[str, Any]]:
    token = request.cookies.get(config.SESSION_COOKIE_NAME)
    user_id = decode_session_token(token) if token else None
    if not user_id:
        return None
    return get_user_by_id(user_id)


def get_current_user(request: Request) -> Dict[str, Any]:
    """Resolve the authenticated user from a Clerk token or media cookie, else 401."""
    user = _user_from_clerk(request)
    if user:
        return user
    user = _user_from_media_cookie(request)
    if user:
        return user
    raise _unauthorized()


def get_optional_user(request: Request) -> Optional[Dict[str, Any]]:
    """Return the current user if authenticated, otherwise None (no exception)."""
    try:
        user = _user_from_clerk(request)
    except HTTPException:
        user = None
    return user or _user_from_media_cookie(request)


def set_media_cookie(response: Response, user_id: str) -> None:
    """Issue the short-lived signed cookie used to authenticate media requests."""
    response.set_cookie(
        key=config.SESSION_COOKIE_NAME,
        value=create_session_token(user_id),
        max_age=session_max_age_seconds(),
        httponly=True,
        secure=config.COOKIE_SECURE,
        samesite="lax",
        path="/",
    )


def clear_media_cookie(response: Response) -> None:
    response.delete_cookie(
        key=config.SESSION_COOKIE_NAME,
        httponly=True,
        secure=config.COOKIE_SECURE,
        samesite="lax",
        path="/",
    )
