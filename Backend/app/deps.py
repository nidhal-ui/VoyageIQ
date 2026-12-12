"""
deps.py — Shared FastAPI dependencies for the VoyageIQ API.

Centralises ``get_db`` and ``get_current_user`` so that every router module
can import them from a single location without circular imports.
"""

import logging
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

import models
from auth import decode_access_token
from database import SessionLocal

logger = logging.getLogger(__name__)

# HTTPBearer extracts the raw JWT string from "Authorization: Bearer <token>"
_bearer_scheme = HTTPBearer()
_optional_bearer_scheme = HTTPBearer(auto_error=False)


# ---------------------------------------------------------------------------
# Database session dependency
# ---------------------------------------------------------------------------

def get_db():
    """
    Yield a SQLAlchemy database session and guarantee it is closed afterwards.

    Intended for use as a FastAPI dependency via ``Depends(get_db)``.

    Yields
    ------
    Session
        An active SQLAlchemy ORM session bound to the configured engine.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ---------------------------------------------------------------------------
# Authentication dependency
# ---------------------------------------------------------------------------

def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> models.Agent:
    """
    FastAPI dependency that authenticates the current request.

    Extracts the Bearer token from the ``Authorization`` header, decodes and
    validates the JWT, resolves the embedded user ID against the database, and
    returns the ``Agent`` ORM object.

    Parameters
    ----------
    credentials : HTTPAuthorizationCredentials
        Injected by FastAPI's ``HTTPBearer`` scheme; provides the raw token.
    db : Session
        Injected database session from ``get_db``.

    Returns
    -------
    models.Agent
        The authenticated user loaded from the database.

    Raises
    ------
    HTTPException
        401 if the token is missing, expired, invalid, or references a
        nonexistent user.
    """
    _unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        payload = decode_access_token(credentials.credentials)
    except ValueError as exc:
        logger.info("Authentication rejected: %s", exc)
        raise _unauthorized

    user_id_str: str = payload.get("sub", "")
    if not user_id_str:
        logger.warning("Token payload missing 'sub' claim after decode")
        raise _unauthorized

    try:
        user_id = int(user_id_str)
    except ValueError:
        logger.warning("Token 'sub' claim is not a valid integer: %s", user_id_str)
        raise _unauthorized

    user: models.Agent | None = (
        db.query(models.Agent).filter(models.Agent.id == user_id).first()
    )

    if user is None:
        logger.warning("Token references nonexistent user_id=%d", user_id)
        raise _unauthorized

    logger.info("Authenticated user_id=%d", user.id)
    return user


def get_optional_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_optional_bearer_scheme),
    db: Session = Depends(get_db),
) -> Optional[models.Agent]:
    """
    Optional authentication dependency.
    Returns the authenticated Agent if a valid Bearer token is provided,
    otherwise returns None without raising an HTTPException.
    """
    if credentials is None or not credentials.credentials:
        return None

    try:
        payload = decode_access_token(credentials.credentials)
    except Exception:
        return None

    user_id_str: str = payload.get("sub", "")
    if not user_id_str:
        return None

    try:
        user_id = int(user_id_str)
    except ValueError:
        return None

    return db.query(models.Agent).filter(models.Agent.id == user_id).first()


def get_admin_user(
    credentials: HTTPAuthorizationCredentials = Depends(_bearer_scheme),
) -> str:
    """
    Validate an isolated Admin JWT token (``scope == 'admin'``).
    Completely independent of Traveler / Curator ``Agent`` accounts.
    """
    import os
    _unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Admin authentication required.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = decode_access_token(credentials.credentials)
    except ValueError:
        raise _unauthorized

    if payload.get("scope") != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator token required.",
        )

    configured_user = (os.getenv("ADMIN_USERNAME") or "").strip()
    if not configured_user or payload.get("sub") != configured_user:
        raise _unauthorized
    return configured_user
