"""
main.py — FastAPI application entry point for the VoyageIQ API.

Responsibilities
----------------
- Application factory and CORS configuration.
- Database table creation on startup.
- Public routes: ``GET /``, ``GET /db-test``, ``POST /register``, ``POST /login``.
- Mounting modular APIRouter instances for users, preferences, trips,
  itineraries, and reviews.

Authentication dependencies (``get_db``, ``get_current_user``) live in
``deps.py`` and are imported by each router independently.
"""

import logging
import os

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, text
from sqlalchemy.orm import Session

import models
from auth import create_access_token, hash_password, verify_password
from database import Base, engine, SessionLocal
from deps import get_db
from routers import clients, itineraries, places, preferences, quotes, recommendations, reviews, trips, users, ai, saved
from schemas import LoginRequest, RegisterRequest
from ai.provider import AIProviderError
from fastapi.responses import JSONResponse
from fastapi import Request

# ---------------------------------------------------------------------------
# Logging — configure once at application startup.
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Application
# ---------------------------------------------------------------------------
app = FastAPI(
    title="VoyageIQ API",
    description="AI-powered travel planning backend.",
    version="0.2.0",
)

allowed_origins_env = os.getenv(
    "ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174"
)
origins = [o.strip() for o in allowed_origins_env.split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from alembic import command
from alembic.config import Config

# Alembic database migration and schema management
try:
    inspector = inspect(engine)
    has_alembic = inspector.has_table('alembic_version')
    has_agencies = inspector.has_table('agencies')

    alembic_ini_path = os.path.join(os.path.dirname(__file__), "..", "alembic.ini")
    alembic_cfg = Config(alembic_ini_path)
    # Set the script_location to absolute path to avoid cwd issues
    alembic_cfg.set_main_option("script_location", os.path.join(os.path.dirname(__file__), "..", "alembic"))

    if has_agencies and not has_alembic:
        # This is an existing development DB before Alembic was introduced.
        logger.info("Found existing database without Alembic. Bridging schema and stamping baseline.")
        # Ensure version_id exists before stamping, as our baseline includes it.
        columns = [col['name'] for col in inspector.get_columns('itineraries')] if inspector.has_table('itineraries') else []
        if 'version_id' not in columns:
            logger.info("Applying legacy migration: Adding version_id to itineraries table")
            with engine.begin() as conn:
                conn.execute(text("ALTER TABLE itineraries ADD COLUMN version_id INTEGER REFERENCES itinerary_versions(id)"))
        # Stamp the database as already having the baseline schema
        command.stamp(alembic_cfg, "head")
    elif not has_agencies:
        # Fresh database or missing tables
        logger.info("Missing tables detected. Creating tables with Base.metadata and migrating with Alembic.")
        models.Base.metadata.create_all(bind=engine)
        command.stamp(alembic_cfg, "head")
    else:
        # Alembic is already managing this database
        logger.info("Running Alembic migrations to head.")
        models.Base.metadata.create_all(bind=engine)
        command.upgrade(alembic_cfg, "head")

    # Ensure incremental non-breaking columns exist on existing databases
    trip_cols = [col['name'] for col in inspector.get_columns('trips')] if inspector.has_table('trips') else []
    if trip_cols and 'is_public' not in trip_cols:
        logger.info("Applying schema guard: Adding is_public to trips table")
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE trips ADD COLUMN is_public BOOLEAN NOT NULL DEFAULT TRUE"))
    if trip_cols and 'cover_image' not in trip_cols:
        logger.info("Applying schema guard: Adding cover_image to trips table")
        with engine.begin() as conn:
            conn.execute(text("ALTER TABLE trips ADD COLUMN cover_image TEXT"))

except Exception as e:
    logger.error(f"Error checking/applying schema migrations: {e}")

# Ensure default agency exists for registrations
try:
    with SessionLocal() as db:
        agency = db.query(models.Agency).first()
        if not agency:
            agency = models.Agency(name="VoyageIQ Agency")
            db.add(agency)
            db.commit()
except Exception as e:
    logger.warning("Could not initialize default agency: %s", e)

# ---------------------------------------------------------------------------
# Routers
# ---------------------------------------------------------------------------
app.include_router(users.router)
app.include_router(preferences.router)
app.include_router(clients.router)
app.include_router(trips.router)
app.include_router(itineraries.router)
app.include_router(reviews.router)
app.include_router(quotes.router)
app.include_router(places.router)
app.include_router(recommendations.router)
app.include_router(saved.router)
app.include_router(ai.router)

@app.exception_handler(AIProviderError)
async def ai_provider_exception_handler(request: Request, exc: AIProviderError):
    logger.error(f"AI Provider error: {str(exc)}")
    return JSONResponse(
        status_code=status.HTTP_502_BAD_GATEWAY,
        content={"detail": "An external AI service error occurred. Please try again later."},
    )

# ---------------------------------------------------------------------------
# Public routes
# ---------------------------------------------------------------------------

@app.get("/", summary="Health check")
def root():
    """
    Root health-check endpoint.

    Returns
    -------
    dict
        A simple confirmation that the API is running.
    """
    return {"message": "VoyageIQ API is running"}


@app.get("/db-test", summary="Database connectivity probe")
def database_test():
    """
    Verify that the API can reach PostgreSQL.

    Executes a trivial ``SELECT 1`` query and returns the result.

    Returns
    -------
    dict
        ``{"database": "connected", "result": 1}`` on success.

    Raises
    ------
    HTTPException
        500 if the database connection fails.
    """
    with engine.connect() as connection:
        result = connection.execute(text("SELECT 1"))
        return {"database": "connected", "result": result.scalar()}


@app.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    summary="Register a new user",
)
def register(user: RegisterRequest, db: Session = Depends(get_db)):
    """
    Create a new user account.

    Validates that the e-mail address is not already registered, hashes the
    supplied password with Argon2, persists the new ``User`` row, and returns
    the new user's ID.

    Parameters
    ----------
    user : RegisterRequest
        Registration payload (name, email, password).
    db : Session
        Injected database session.

    Returns
    -------
    dict
        ``{"message": "User registered successfully", "user_id": <int>}``

    Raises
    ------
    HTTPException
        400 if the e-mail is already in use.
    """
    existing = db.query(models.Agent).filter(models.Agent.email == user.email).first()
    if existing:
        logger.info("Registration rejected: email already registered")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered",
        )

    # Create a default agency for the new agent (since it's a B2B model)
    new_agency = models.Agency(name=f"{user.name}'s Agency")
    db.add(new_agency)
    db.flush() # flush to get agency.id

    new_user = models.Agent(
        agency_id=new_agency.id,
        name=user.name,
        email=user.email,
        password_hash=hash_password(user.password),
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    logger.info("New user registered: user_id=%d", new_user.id)
    token = create_access_token(new_user.id)
    return {"access_token": token, "token_type": "bearer", "user_id": new_user.id}


@app.post("/login", summary="Authenticate and obtain a JWT")
def login(user: LoginRequest, db: Session = Depends(get_db)):
    """
    Authenticate a user and return a JWT access token.

    Parameters
    ----------
    user : LoginRequest
        Login payload (email, password).
    db : Session
        Injected database session.

    Returns
    -------
    dict
        ``{"access_token": "<jwt>", "token_type": "bearer"}``

    Raises
    ------
    HTTPException
        401 if credentials are invalid.
    """
    existing = db.query(models.Agent).filter(models.Agent.email == user.email).first()

    if not existing:
        logger.info("Login failed: email not found")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not verify_password(user.password, existing.password_hash):
        logger.info("Login failed: incorrect password for user_id=%d", existing.id)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    token = create_access_token(existing.id)
    logger.info("Login successful: user_id=%d", existing.id)
    return {"access_token": token, "token_type": "bearer"}
