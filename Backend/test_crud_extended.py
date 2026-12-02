import pytest
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))
from fastapi import HTTPException
from sqlalchemy.exc import SQLAlchemyError
from unittest.mock import MagicMock
from app.crud import (
    validate_trip_transition,
    validate_quote_transition,
    _db_commit
)

def test_validate_trip_transition_invalid_state():
    with pytest.raises(HTTPException) as exc:
        validate_trip_transition("draft", "invalid")
    assert "Invalid trip status" in str(exc.value.detail)

def test_validate_trip_transition_cancelled_to_planning():
    with pytest.raises(HTTPException) as exc:
        validate_trip_transition("cancelled", "planning")
    assert "Cannot transition from cancelled" in str(exc.value.detail)

def test_validate_quote_transition_invalid_state():
    with pytest.raises(HTTPException) as exc:
        validate_quote_transition("draft", "invalid")
    assert "Invalid quote status" in str(exc.value.detail)

def test_validate_quote_transition_rejected_to_accepted():
    with pytest.raises(HTTPException) as exc:
        validate_quote_transition("rejected", "accepted")
    assert "Cannot transition from rejected" in str(exc.value.detail)

def test_validate_quote_transition_accepted_to_draft():
    with pytest.raises(HTTPException) as exc:
        validate_quote_transition("accepted", "draft")
    assert "Cannot transition from accepted" in str(exc.value.detail)

def test_validate_quote_transition_expired_to_draft():
    with pytest.raises(HTTPException) as exc:
        validate_quote_transition("expired", "draft")
    assert "Cannot transition from expired" in str(exc.value.detail)

def test_db_commit_exception():
    mock_db = MagicMock()
    mock_db.commit.side_effect = SQLAlchemyError("DB failure")

    with pytest.raises(HTTPException) as exc:
        _db_commit(mock_db, "test_context")
    assert exc.value.status_code == 500
    assert mock_db.rollback.call_count == 1
