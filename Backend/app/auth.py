"""
auth.py — Authentication utilities for the VoyageIQ API.

Provides:
  - Argon2 password hashing and verification via pwdlib.
  - JWT creation and decoding via python-jose.
  - SECRET_KEY, ALGORITHM, and token expiry are read from the environment
    so that no sensitive value is hard-coded in source.
"""

import logging
import os
import secrets
from datetime import datetime, timedelta, timezone

from jose import ExpiredSignatureError, JWTError, jwt
from pwdlib import PasswordHash

# ---------------------------------------------------------------------------
# Module logger
# ---------------------------------------------------------------------------
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Configuration — read from environment; fall back to a safe default that
# works for local development but must be overridden in production.
# ---------------------------------------------------------------------------
SECRET_KEY: str = os.getenv("SECRET_KEY", "voyageiq-development-secret-key")
ALGORITHM: str = "HS256"
# 5 days (7,200 minutes) default so active sessions stay logged in smoothly
ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "7200"))

# ---------------------------------------------------------------------------
# Password hashing
# ---------------------------------------------------------------------------
password_hash = PasswordHash.recommended()


def hash_password(password: str) -> str:
    """
    Hash a plain-text password using Argon2 (the recommended algorithm).

    Parameters
    ----------
    password : str
        The plain-text password supplied by the user.

    Returns
    -------
    str
        The Argon2 hash of the password, suitable for storing in the database.
    """
    return password_hash.hash(password)


def verify_password(password: str, hashed_password: str) -> bool:
    """
    Verify a plain-text password against a stored Argon2 hash.

    Parameters
    ----------
    password : str
        The plain-text password to verify.
    hashed_password : str
        The stored Argon2 hash retrieved from the database.

    Returns
    -------
    bool
        True if the password matches the hash, False otherwise.
    """
    return password_hash.verify(password, hashed_password)


# ---------------------------------------------------------------------------
# Token helpers
# ---------------------------------------------------------------------------

def generate_secure_token(length: int = 32) -> str:
    """
    Generate a secure random string for use as a token (e.g. password reset).
    """
    return secrets.token_urlsafe(length)


# ---------------------------------------------------------------------------
# JWT helpers
# ---------------------------------------------------------------------------

def create_access_token(user_id: int) -> str:
    """
    Create a signed JWT access token for the given user.

    The token payload contains:
      - ``sub``: the string representation of ``user_id``.
      - ``exp``: a UTC expiry timestamp ``ACCESS_TOKEN_EXPIRE_MINUTES`` in the future.

    Parameters
    ----------
    user_id : int
        The primary key of the authenticated user.

    Returns
    -------
    str
        A signed HS256 JWT string.
    """
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)

    payload = {
        "sub": str(user_id),
        "exp": expire,
    }

    token = jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)
    logger.debug("Access token created for user_id=%d", user_id)
    return token


def create_admin_token(username: str) -> str:
    """Create a signed JWT token scoped exclusively for the isolated Admin portal."""
    expire = datetime.now(timezone.utc) + timedelta(hours=12)
    payload = {
        "sub": username,
        "scope": "admin",
        "exp": expire,
    }
    return jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict:
    """
    Decode and validate a JWT access token.

    Verifies:
      - The token signature against ``SECRET_KEY``.
      - The ``exp`` claim (raises ``ExpiredSignatureError`` if expired).
      - That the payload contains a valid ``sub`` claim.

    Parameters
    ----------
    token : str
        The raw JWT string extracted from the ``Authorization`` header.

    Returns
    -------
    dict
        The decoded token payload, e.g. ``{"sub": "42", "exp": ...}``.

    Raises
    ------
    ValueError
        If the token is expired, the signature is invalid, the token is
        malformed, or the ``sub`` claim is missing/empty.  A ``ValueError``
        is used here so that the caller (the FastAPI dependency) can convert
        it to an appropriate ``HTTPException`` without leaking JWT internals
        to the client.
    """
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except ExpiredSignatureError:
        logger.warning("JWT validation failed: token has expired")
        raise ValueError("Token has expired")
    except JWTError as exc:
        # Log the sanitised reason but never the token itself.
        logger.warning("JWT validation failed: %s", type(exc).__name__)
        raise ValueError("Token is invalid or malformed")

    sub: str | None = payload.get("sub")
    if not sub:
        logger.warning("JWT validation failed: missing 'sub' claim")
        raise ValueError("Token payload is missing required claims")

    return payload
