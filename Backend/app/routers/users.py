"""
routers/users.py — User profile routes for the VoyageIQ API.

Routes
------
GET  /users/me   — Return the authenticated user's safe profile.
PUT  /users/me   — Partially update the authenticated user's profile.
"""

import logging
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

import crud
import models
import schemas
from auth import generate_secure_token, hash_password
from deps import get_current_user, get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/users", tags=["users"])


@router.get(
    "/me",
    response_model=schemas.UserOut,
    summary="Get the authenticated user's profile",
)
def get_me(current_user: models.Agent = Depends(get_current_user)) -> schemas.UserOut:
    """
    Return the profile of the currently authenticated user.

    The response is serialised through ``UserOut``, which explicitly omits
    ``password_hash``.

    Parameters
    ----------
    current_user : models.Agent
        Injected by the ``get_current_user`` dependency.

    Returns
    -------
    schemas.UserOut
        Safe public profile: id, name, email, created_at.
    """
    logger.info("GET /users/me user_id=%d", current_user.id)
    return current_user


@router.put(
    "/me",
    response_model=schemas.UserOut,
    summary="Update the authenticated user's profile",
)
def update_me(
    data: schemas.UserUpdate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.UserOut:
    """
    Partially update the authenticated user's own profile.

    Only ``name`` and ``password`` may be changed.  The user cannot modify
    their ``id`` or ``email`` through this endpoint.  If a new password is
    supplied it is hashed with Argon2 before storage.

    Parameters
    ----------
    data : schemas.UserUpdate
        Partial update payload.
    current_user : models.Agent
        Injected authenticated user.
    db : Session
        Injected database session.

    Returns
    -------
    schemas.UserOut
        The updated safe profile.
    """
    return crud.update_user(db, current_user, data, hash_password)


@router.delete(
    "/me",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete the authenticated user's account",
)
def delete_me(
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """
    Permanently delete the authenticated user's account and associated data.
    """
    logger.info("DELETE /users/me requested for user_id=%d", current_user.id)
    crud.delete_user(db, current_user)



@router.post(
    "/forgot-password",
    response_model=schemas.ForgotPasswordResponse,
    summary="Request a password reset token",
)
def forgot_password(
    data: schemas.ForgotPasswordRequest,
    db: Session = Depends(get_db),
):
    """
    Generate a password reset token for a given email address.

    In a real system, this would send an email. For now, it returns the token
    directly in the response for development purposes.
    """
    user = crud.get_user_by_email(db, data.email)
    if not user:
        # Do not leak that the email doesn't exist, but we can't return a token.
        return {"message": "If that email is registered, a password reset link has been generated."}

    token_str = generate_secure_token()
    expires_at = datetime.utcnow() + timedelta(minutes=15)

    crud.create_password_reset_token(db, user.id, token_str, expires_at)

    return {
        "message": "If that email is registered, a password reset link has been generated.",
        "reset_token": token_str,
    }


@router.post(
    "/reset-password",
    response_model=schemas.ResetPasswordResponse,
    summary="Reset password using a token",
)
def reset_password(
    data: schemas.ResetPasswordRequest,
    db: Session = Depends(get_db),
):
    """
    Reset a user's password using a valid reset token.
    """
    token_record = crud.get_password_reset_token(db, data.token)

    if not token_record:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired token",
        )

    if token_record.is_used:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Token has already been used",
        )

    if token_record.expires_at < datetime.utcnow():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Token has expired",
        )

    user = crud.get_user(db, token_record.agent_id)
    crud.update_user_password(db, user, data.new_password, hash_password)
    crud.mark_token_used(db, token_record)

    return {"message": "Password has been successfully reset."}
