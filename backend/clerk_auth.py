"""Clerk session-JWT verification and local-user resolution.

Clerk issues short-lived session JWTs (RS256) to signed-in browsers. This module
verifies them against Clerk's JWKS endpoint and maps the verified identity onto a
local `users` row, linking by email so existing accounts keep their audio history.
"""

import logging
import time
from typing import Any, Dict, Optional

import httpx
import jwt
from jwt.exceptions import PyJWKClientError

from backend import config
from backend.database import (
    create_user,
    get_user_by_clerk_id,
    get_user_by_email,
    link_user_to_clerk,
)

logger = logging.getLogger("voxira.auth")

_JWKS_CACHE_SECONDS = 300
_PROFILE_CACHE_SECONDS = 300
_TIMEOUT_SECONDS = 10.0

_jwks_client: Optional[jwt.PyJWKClient] = None
_profile_cache: Dict[str, tuple] = {}


class ClerkAuthError(Exception):
    """The supplied session token is missing, malformed, or invalid (→ 401)."""


class ClerkUnavailableError(Exception):
    """Clerk could not be reached to verify the token (→ 503)."""


def _get_jwks_client() -> jwt.PyJWKClient:
    global _jwks_client
    if _jwks_client is None:
        _jwks_client = jwt.PyJWKClient(
            config.CLERK_JWKS_URL, cache_keys=True, lifespan=_JWKS_CACHE_SECONDS
        )
    return _jwks_client


def verify_session_token(token: str, request_origin: Optional[str] = None) -> Dict[str, Any]:
    """Verify a Clerk session JWT and return its claims.

    Raises ClerkAuthError for invalid/expired tokens and ClerkUnavailableError
    when the JWKS endpoint cannot be reached.
    """
    if not config.CLERK_ENABLED:
        raise ClerkUnavailableError("Clerk is not configured on the server.")
    if not token:
        raise ClerkAuthError("Missing session token.")

    try:
        signing_key = _get_jwks_client().get_signing_key_from_jwt(token)
    except PyJWKClientError as exc:
        if "signing key" in str(exc).lower():
            raise ClerkAuthError("Invalid session token.") from exc
        logger.warning("Clerk JWKS fetch failed: %s", exc)
        raise ClerkUnavailableError("Could not reach Clerk to verify the session.") from exc
    except jwt.PyJWTError as exc:  # malformed token header, etc.
        raise ClerkAuthError("Invalid session token.") from exc
    except Exception as exc:  # network failure
        logger.warning("Clerk JWKS lookup failed: %s", exc)
        raise ClerkUnavailableError("Could not reach Clerk to verify the session.") from exc

    try:
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            issuer=config.CLERK_ISSUER,
            leeway=10,
            options={"verify_aud": False},
        )
    except jwt.ExpiredSignatureError as exc:
        raise ClerkAuthError("Session token has expired.") from exc
    except jwt.PyJWTError as exc:
        raise ClerkAuthError("Invalid session token.") from exc

    # `azp` (authorized party) must match one of our known browser origins or
    # the same-origin host serving this request, preventing cross-site token replay.
    azp = claims.get("azp")
    if azp and config.CLERK_AUTHORIZED_PARTIES:
        allowed_parties = set(config.CLERK_AUTHORIZED_PARTIES)
        if request_origin:
            allowed_parties.add(request_origin.rstrip("/"))
        if azp.rstrip("/") not in allowed_parties:
            raise ClerkAuthError("Session token was issued for an untrusted origin.")

    if not claims.get("sub"):
        raise ClerkAuthError("Session token is missing a subject.")
    return claims


def fetch_clerk_profile(clerk_user_id: str) -> Dict[str, Optional[str]]:
    """Fetch the primary email and display name for a Clerk user (cached)."""
    cached = _profile_cache.get(clerk_user_id)
    if cached and (time.time() - cached[0]) < _PROFILE_CACHE_SECONDS:
        return cached[1]

    profile: Dict[str, Optional[str]] = {"email": None, "name": None}
    try:
        response = httpx.get(
            f"{config.CLERK_API_BASE_URL}/users/{clerk_user_id}",
            headers={"Authorization": f"Bearer {config.CLERK_SECRET_KEY}"},
            timeout=_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        data = response.json()
    except Exception as exc:
        logger.warning("Clerk profile lookup failed for %s: %s", clerk_user_id, exc)
        return profile

    primary_id = data.get("primary_email_address_id")
    addresses = data.get("email_addresses") or []
    email = next(
        (a.get("email_address") for a in addresses if a.get("id") == primary_id), None
    )
    if not email and addresses:
        email = addresses[0].get("email_address")

    name = " ".join(
        part for part in (data.get("first_name"), data.get("last_name")) if part
    ).strip() or data.get("username")

    profile = {"email": email, "name": name}
    _profile_cache[clerk_user_id] = (time.time(), profile)
    return profile


def resolve_local_user(claims: Dict[str, Any]) -> Dict[str, Any]:
    """Map verified Clerk claims onto a local user record (linking by email)."""
    clerk_user_id = str(claims["sub"])

    existing = get_user_by_clerk_id(clerk_user_id)
    if existing:
        return {
            "id": existing["id"],
            "name": existing.get("full_name"),
            "email": existing.get("email"),
            "created_at": existing.get("created_at"),
        }

    email = claims.get("email")
    name = claims.get("name") or claims.get("full_name")
    if not email:
        profile = fetch_clerk_profile(clerk_user_id)
        email = profile.get("email")
        name = name or profile.get("name")

    if email:
        local = get_user_by_email(email)
        if local:
            link_user_to_clerk(local["id"], clerk_user_id, name or None)
            refreshed = get_user_by_clerk_id(clerk_user_id)
            local = refreshed or local
            return {
                "id": local["id"],
                "name": local.get("full_name"),
                "email": local.get("email"),
                "created_at": local.get("created_at"),
            }

    created = create_user(
        full_name=name or (email or "VOXIRA User"),
        email=email or f"{clerk_user_id}@clerk.local",
        clerk_user_id=clerk_user_id,
    )
    return created
