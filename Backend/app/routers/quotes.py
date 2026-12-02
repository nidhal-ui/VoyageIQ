"""
routers/quotes.py — Quote management routes for the VoyageIQ API.

Routes
------
POST   /quotes          — Create a new quote.
GET    /quotes          — List all quotes for the authenticated agent.
GET    /quotes/{id}     — Get a single quote by ID.
PUT    /quotes/{id}     — Update a quote.
DELETE /quotes/{id}     — Delete a quote.
"""

import logging

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

import crud
import models
import schemas
from deps import get_current_user, get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/quotes", tags=["quotes"])


@router.post(
    "",
    response_model=schemas.QuoteOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new quote",
)
def create_quote(
    data: schemas.QuoteCreate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a new price quote for a client."""
    return crud.create_quote(db, current_user.id, data)


@router.get(
    "",
    response_model=list[schemas.QuoteOut],
    summary="List all quotes",
)
def list_quotes(
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return all quotes belonging to the authenticated agent."""
    return crud.get_quotes(db, current_user.id)


@router.get(
    "/{quote_id}",
    response_model=schemas.QuoteOut,
    summary="Get a quote by ID",
)
def get_quote(
    quote_id: int,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve a single quote, enforcing ownership."""
    return crud.get_quote(db, quote_id, current_user.id)


@router.put(
    "/{quote_id}",
    response_model=schemas.QuoteOut,
    summary="Update a quote",
)
def update_quote(
    quote_id: int,
    data: schemas.QuoteUpdate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Apply partial updates to an existing quote."""
    quote = crud.get_quote(db, quote_id, current_user.id)
    return crud.update_quote(db, quote, data)


@router.delete(
    "/{quote_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a quote",
)
def delete_quote(
    quote_id: int,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete a quote."""
    quote = crud.get_quote(db, quote_id, current_user.id)
    crud.delete_quote(db, quote)
