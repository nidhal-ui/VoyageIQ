"""
routers/clients.py — Client CRUD routes for the VoyageIQ API.
"""

import logging

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

import crud
import models
import schemas
from deps import get_current_user, get_db

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/clients", tags=["clients"])

@router.post(
    "",
    response_model=schemas.ClientOut,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new client",
)
def create_client(
    data: schemas.ClientCreate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.ClientOut:
    return crud.create_client(db, current_user, data)


@router.get(
    "",
    response_model=list[schemas.ClientOut],
    summary="List all clients for the authenticated agent",
)
def list_clients(
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[schemas.ClientOut]:
    clients = crud.get_clients(db, current_user.id)
    logger.info("Listed %d clients for agent_id=%d", len(clients), current_user.id)
    return clients


@router.get(
    "/{client_id}",
    response_model=schemas.ClientOut,
    summary="Retrieve a single client",
)
def get_client(
    client_id: int,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.ClientOut:
    client = crud.get_client(db, client_id, current_user.id)
    logger.info("Client retrieved: client_id=%d agent_id=%d", client_id, current_user.id)
    return client


@router.put(
    "/{client_id}",
    response_model=schemas.ClientOut,
    summary="Update a client",
)
def update_client(
    client_id: int,
    data: schemas.ClientUpdate,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> schemas.ClientOut:
    client = crud.get_client(db, client_id, current_user.id)
    return crud.update_client(db, client, data)


@router.delete(
    "/{client_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a client",
)
def delete_client(
    client_id: int,
    current_user: models.Agent = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    client = crud.get_client(db, client_id, current_user.id)
    crud.delete_client(db, client)
