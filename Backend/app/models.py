"""
models.py — SQLAlchemy ORM models for the VoyageIQ API.

Defines the core B2B entities and their relationships:

  Agency
   ├── Agent (one-to-many, cascade delete)
   │     └── PasswordResetToken (one-to-many, cascade delete)
   ├── Client (one-to-many, cascade delete)
   └── Quote (one-to-many, cascade delete)

  Client
   ├── Trip (one-to-many, cascade delete)
   │     ├── Itinerary (one-to-many, cascade delete)
   │     └── Review (one-to-many, cascade delete)
   └── Review (one-to-many, cascade delete)
"""

from datetime import datetime

from sqlalchemy import Boolean, Column, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship

from database import Base


class Agency(Base):
    """
    Represents a travel agency company.
    """
    __tablename__ = "agencies"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Deleting an agency removes all associated agents, clients, and quotes
    agents = relationship("Agent", back_populates="agency", cascade="all, delete")
    clients = relationship("Client", back_populates="agency", cascade="all, delete")
    quotes = relationship("Quote", back_populates="agency", cascade="all, delete")


class Agent(Base):
    """
    Represents a registered agent employee of a travel agency.
    """
    __tablename__ = "agents"

    id = Column(Integer, primary_key=True, index=True)
    agency_id = Column(Integer, ForeignKey("agencies.id"), nullable=False)
    name = Column(String(100), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(30), nullable=False, default="traveler")
    created_at = Column(DateTime, default=datetime.utcnow)

    agency = relationship("Agency", back_populates="agents")
    clients = relationship("Client", back_populates="agent", cascade="all, delete", passive_deletes=True)
    quotes = relationship("Quote", back_populates="agent", cascade="all, delete", passive_deletes=True)
    trips = relationship("Trip", back_populates="agent", cascade="all, delete", passive_deletes=True)

    reset_tokens = relationship(
        "PasswordResetToken",
        back_populates="agent",
        cascade="all, delete-orphan",
        passive_deletes=True
    )
    saved_tours = relationship(
        "SavedTour",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True
    )
    preferences = relationship(
        "AgentPreference",
        back_populates="agent",
        cascade="all, delete-orphan",
        uselist=False,
        passive_deletes=True
    )


class Client(Base):
    """
    Represents an end traveler managed by an agent.
    """
    __tablename__ = "clients"

    id = Column(Integer, primary_key=True, index=True)
    agency_id = Column(Integer, ForeignKey("agencies.id"), nullable=False)
    agent_id = Column(Integer, ForeignKey("agents.id", ondelete="CASCADE")) # The agent managing this client

    name = Column(String(100), nullable=False)
    email = Column(String(255), unique=True, nullable=False, index=True)
    phone = Column(String(50))
    created_at = Column(DateTime, default=datetime.utcnow)

    agency = relationship("Agency", back_populates="clients")
    agent = relationship("Agent", back_populates="clients")

    trips = relationship("Trip", back_populates="client", cascade="all, delete", passive_deletes=True)
    quotes = relationship("Quote", back_populates="client", cascade="all, delete", passive_deletes=True)
    reviews = relationship("Review", back_populates="client", cascade="all, delete", passive_deletes=True)


class Quote(Base):
    """
    Represents a price quote provided to a client.
    """
    __tablename__ = "quotes"

    id = Column(Integer, primary_key=True, index=True)
    agency_id = Column(Integer, ForeignKey("agencies.id"), nullable=False)
    agent_id = Column(Integer, ForeignKey("agents.id", ondelete="CASCADE"), nullable=False)
    client_id = Column(Integer, ForeignKey("clients.id", ondelete="CASCADE"), nullable=False)
    trip_id = Column(Integer, ForeignKey("trips.id", ondelete="CASCADE"), nullable=True)

    total_price = Column(Float, nullable=False)
    base_cost = Column(Float, nullable=True)
    markup_percentage = Column(Float, nullable=True)
    currency = Column(String(10), default="USD")
    status = Column(String(50), default="draft")
    details = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    agency = relationship("Agency", back_populates="quotes")
    agent = relationship("Agent", back_populates="quotes")
    client = relationship("Client", back_populates="quotes")
    trip = relationship("Trip", back_populates="quotes")


class Trip(Base):
    """
    Represents a planned or completed trip for a client, managed by an agent.
    """
    __tablename__ = "trips"

    id = Column(Integer, primary_key=True, index=True)
    client_id = Column(Integer, ForeignKey("clients.id", ondelete="CASCADE"), nullable=False)
    agent_id = Column(Integer, ForeignKey("agents.id", ondelete="CASCADE"), nullable=False)

    destination = Column(String(255), nullable=False)
    start_date = Column(Date)
    end_date = Column(Date)
    budget = Column(Integer)
    status = Column(String(50), default="planned")
    is_public = Column(Boolean, default=True, server_default="true", nullable=False)
    cover_image = Column(String, nullable=True)
    selected_stay = Column(Text, nullable=True)
    quote_details = Column(Text, nullable=True)

    client = relationship("Client", back_populates="trips")
    agent = relationship("Agent", back_populates="trips")

    itineraries = relationship(
        "Itinerary",
        back_populates="trip",
        cascade="all, delete"
    )

    itinerary_versions = relationship(
        "ItineraryVersion",
        back_populates="trip",
        cascade="all, delete"
    )

    reviews = relationship(
        "Review",
        back_populates="trip",
        cascade="all, delete"
    )

    quotes = relationship(
        "Quote",
        back_populates="trip",
        cascade="all, delete-orphan"
    )



class Itinerary(Base):
    """
    A single day's plan within a trip.
    """
    __tablename__ = "itineraries"

    id = Column(Integer, primary_key=True, index=True)
    trip_id = Column(Integer, ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    version_id = Column(Integer, ForeignKey("itinerary_versions.id"), nullable=True)

    day_number = Column(Integer, nullable=False)
    title = Column(String(255))
    description = Column(Text)

    trip = relationship("Trip", back_populates="itineraries")
    version = relationship("ItineraryVersion", back_populates="itineraries")

class ItineraryVersion(Base):
    """
    Represents a specific version of a trip's itinerary.
    """
    __tablename__ = "itinerary_versions"

    id = Column(Integer, primary_key=True, index=True)
    trip_id = Column(Integer, ForeignKey("trips.id", ondelete="CASCADE"), nullable=False)
    version_number = Column(Integer, nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    created_by = Column(Integer, ForeignKey("agents.id", ondelete="SET NULL"), nullable=True)
    revision_reason = Column(String(255), nullable=True)

    trip = relationship("Trip", back_populates="itinerary_versions")
    itineraries = relationship("Itinerary", back_populates="version", cascade="all, delete")


class Review(Base):
    """
    A client's review of a destination, optionally linked to a trip.
    """
    __tablename__ = "reviews"

    id = Column(Integer, primary_key=True, index=True)
    client_id = Column(Integer, ForeignKey("clients.id", ondelete="CASCADE"), nullable=False)
    trip_id = Column(Integer, ForeignKey("trips.id", ondelete="CASCADE"))

    destination = Column(String(255), nullable=False)
    rating = Column(Integer)
    review_text = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)

    client = relationship("Client", back_populates="reviews")
    trip = relationship("Trip", back_populates="reviews")


class PasswordResetToken(Base):
    """
    A secure token for resetting an agent's password.
    """
    __tablename__ = "password_reset_tokens"

    id = Column(Integer, primary_key=True, index=True)
    agent_id = Column(Integer, ForeignKey("agents.id", ondelete="CASCADE"), nullable=False)
    token = Column(String(255), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime, nullable=False)
    is_used = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    agent = relationship("Agent", back_populates="reset_tokens")

class AgentPreference(Base):
    """
    Represents travel preferences for an agent/user.
    """
    __tablename__ = "agent_preferences"

    id = Column(Integer, primary_key=True, index=True)
    agent_id = Column(Integer, ForeignKey("agents.id", ondelete="CASCADE"), nullable=False, unique=True)

    budget = Column(Integer)
    preferred_activities = Column(String(255))
    preferred_destination_types = Column(String(255))
    travel_style = Column(String(100))
    home_location = Column(String(255), nullable=True)
    home_currency = Column(String(10), nullable=True)

    agent = relationship("Agent", back_populates="preferences")


class SavedTour(Base):
    """
    Represents a tour or destination saved/bookmarked by a user in their wishlist.
    Persisted to PostgreSQL per-user so wishlists are durable and private.
    """
    __tablename__ = "saved_tours"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("agents.id", ondelete="CASCADE"), nullable=False, index=True)
    tour_id = Column(String(100), nullable=False)
    name = Column(String(255), nullable=False)
    location = Column(String(255), nullable=True)
    price = Column(String(100), nullable=True)
    image = Column(String(500), nullable=True)
    rating = Column(Float, nullable=True, default=4.9)
    reviews_count = Column(Integer, nullable=True, default=0)
    category = Column(String(100), nullable=True)
    score = Column(Integer, nullable=True, default=90)
    collaborative_signal = Column(String(255), nullable=True)
    voyageiq_review = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    __table_args__ = (
        UniqueConstraint("user_id", "tour_id", name="uq_user_saved_tour"),
    )

    user = relationship("Agent", back_populates="saved_tours")

