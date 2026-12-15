"""
schemas.py — Pydantic request and response schemas for the VoyageIQ API.

Request schemas validate incoming JSON bodies.
Response schemas define what the API returns, ensuring that sensitive fields
(e.g. ``password_hash``) are never serialised into responses.
"""

from __future__ import annotations
from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator



# ===========================================================================
# Auth — request schemas (existing, unchanged)
# ===========================================================================

class RegisterRequest(BaseModel):
    """
    Payload accepted by ``POST /register``.

    Attributes
    ----------
    name : str
        The user's full display name.
    email : EmailStr
        A valid e-mail address (validated by Pydantic).
    password : str
        The plain-text password chosen by the user.
    """

    name: str
    email: EmailStr
    password: str


class LoginRequest(BaseModel):
    """
    Payload accepted by ``POST /login``.

    Attributes
    ----------
    email : EmailStr
        The user's registered e-mail address.
    password : str
        The user's plain-text password.
    """

    email: EmailStr
    password: str


class ForgotPasswordRequest(BaseModel):
    """
    Payload for requesting a password reset token.
    """
    email: EmailStr


class ForgotPasswordResponse(BaseModel):
    """
    Response when a password reset token is generated.
    """
    message: str
    reset_token: Optional[str] = None


class ResetPasswordRequest(BaseModel):
    """
    Payload for resetting a password using a token.
    """
    token: str
    new_password: str


class ResetPasswordResponse(BaseModel):
    """
    Response when a password is successfully reset.
    """
    message: str


# ===========================================================================
# User — response / update schemas
# ===========================================================================

class UserOut(BaseModel):
    """
    Safe public representation of an authenticated user.

    Returned by ``GET /users/me`` and ``PUT /users/me``.
    Explicitly excludes ``password_hash`` so that the credential digest is
    never sent over the wire.

    Attributes
    ----------
    id : int
        The user's primary key.
    name : str
        The user's full display name.
    email : str
        The user's e-mail address.
    created_at : datetime
        UTC timestamp of account creation.
    """

    id: int
    name: str
    email: str
    role: str = "traveler"
    created_at: datetime

    model_config = {"from_attributes": True}


class UserUpdate(BaseModel):
    """
    Fields that the authenticated user may update on their own profile.

    All fields are optional so that partial updates work correctly.
    ``id``, ``email``, and ``password_hash`` are not included here and
    therefore cannot be modified via this schema.

    Attributes
    ----------
    name : Optional[str]
        New display name for the user.
    password : Optional[str]
        New plain-text password.  The route handler hashes it before storage.
    """

    name: Optional[str] = None
    password: Optional[str] = None


# ===========================================================================
# Client — create / update / response schemas
# ===========================================================================

class ClientCreate(BaseModel):
    name: str
    email: EmailStr
    phone: Optional[str] = None

class ClientUpdate(BaseModel):
    name: Optional[str] = None
    email: Optional[EmailStr] = None
    phone: Optional[str] = None

class ClientOut(BaseModel):
    id: int
    agency_id: int
    agent_id: Optional[int] = None
    name: str
    email: str
    phone: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


# ===========================================================================
# UserPreference — create / update / response schemas
# ===========================================================================

class PreferenceCreate(BaseModel):
    """
    Payload for creating a user's travel preferences.

    Attributes
    ----------
    budget : Optional[int]
        Monthly or per-trip travel budget in the user's currency.
    preferred_activities : Optional[str]
        Free-text description of preferred activities (e.g. ``"hiking, museums"``).
    preferred_destination_types : Optional[str]
        Free-text preferred destination categories (e.g. ``"beach, mountains"``).
    travel_style : Optional[str]
        High-level travel style label (e.g. ``"budget"``, ``"luxury"``).
    """

    budget: Optional[int] = None
    preferred_activities: Optional[str] = None
    preferred_destination_types: Optional[str] = None
    travel_style: Optional[str] = None
    home_location: Optional[str] = None
    home_currency: Optional[str] = None


class PreferenceUpdate(BaseModel):
    """
    Payload for updating a user's existing travel preferences.

    All fields are optional to allow partial updates.

    Attributes
    ----------
    budget : Optional[int]
        Updated travel budget.
    preferred_activities : Optional[str]
        Updated preferred activities.
    preferred_destination_types : Optional[str]
        Updated preferred destination types.
    travel_style : Optional[str]
        Updated travel style.
    """

    budget: Optional[int] = None
    preferred_activities: Optional[str] = None
    preferred_destination_types: Optional[str] = None
    travel_style: Optional[str] = None
    home_location: Optional[str] = None
    home_currency: Optional[str] = None


class PreferenceOut(BaseModel):
    """
    Response representation of a user's travel preferences.

    Attributes
    ----------
    id : int
        Preference record primary key.
    user_id : int
        ID of the owning user.
    budget : Optional[int]
        Travel budget.
    preferred_activities : Optional[str]
        Preferred activities string.
    preferred_destination_types : Optional[str]
        Preferred destination types string.
    travel_style : Optional[str]
        Travel style label.
    """

    id: int
    agent_id: int
    budget: Optional[int] = None
    preferred_activities: Optional[str] = None
    preferred_destination_types: Optional[str] = None
    travel_style: Optional[str] = None
    home_location: Optional[str] = None
    home_currency: Optional[str] = None

    model_config = {"from_attributes": True}


# ===========================================================================
# SavedTour / Wishlist — schemas
# ===========================================================================

class SavedTourBase(BaseModel):
    tour_id: str
    name: str
    location: Optional[str] = None
    price: Optional[str] = None
    image: Optional[str] = None
    rating: Optional[float] = 4.9
    reviews_count: Optional[int] = 0
    category: Optional[str] = None
    score: Optional[int] = 90
    collaborative_signal: Optional[str] = None
    voyageiq_review: Optional[str] = None


class SavedTourCreate(SavedTourBase):
    pass


class SavedTourOut(SavedTourBase):
    id: int
    user_id: int
    created_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class SavedTourToggleResponse(BaseModel):
    saved: bool
    tour_id: str
    count: int = 0
    tours: list[SavedTourOut]


# ===========================================================================
# Trip — create / update / response schemas
# ===========================================================================

class TripCreate(BaseModel):
    """
    Payload for creating a new trip.

    Attributes
    ----------
    client_id : int
        The client for whom the trip is being created.
    destination : str
        Human-readable destination name.
    start_date : Optional[date]
        Trip start date.
    end_date : Optional[date]
        Trip end date.
    budget : Optional[int]
        Trip budget.
    status : str
        Trip status label; defaults to ``"planned"``.
    """

    client_id: Optional[int] = None
    destination: str
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    budget: Optional[int] = None
    status: str = "draft"
    is_public: Optional[bool] = True
    cover_image: Optional[str] = None
    selected_stay: Optional[dict] = None
    quote_details: Optional[dict] = None
    client_today: Optional[date] = None

    @model_validator(mode="after")
    def validate_dates(self):
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("End date cannot be earlier than start date.")
        if self.start_date and self.status not in ("completed", "past"):
            from ai.date_utils import resolve_reference_today
            ref_today = resolve_reference_today(self.client_today)
            if self.start_date < ref_today:
                raise ValueError("Start date cannot be in the past for an upcoming or planned trip.")
        return self


class TripUpdate(BaseModel):
    """
    Payload for partially updating an existing trip.

    All fields are optional so the client only needs to send changed values.

    Attributes
    ----------
    destination : Optional[str]
        Updated destination.
    start_date : Optional[date]
        Updated start date.
    end_date : Optional[date]
        Updated end date.
    budget : Optional[int]
        Updated budget.
    status : Optional[str]
        Updated status.
    """

    destination: Optional[str] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    budget: Optional[int] = None
    status: Optional[str] = None
    is_public: Optional[bool] = None
    cover_image: Optional[str] = None
    selected_stay: Optional[dict] = None
    quote_details: Optional[dict] = None

    @model_validator(mode="after")
    def validate_dates(self):
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("End date cannot be earlier than start date.")
        return self


class TripOut(BaseModel):
    """
    Response representation of a trip.

    Attributes
    ----------
    id : int
        Trip primary key.
    client_id : int
        ID of the client for this trip.
    agent_id : int
        ID of the agent managing this trip.
    destination : str
        Destination name.
    start_date : Optional[date]
        Trip start date.
    end_date : Optional[date]
        Trip end date.
    budget : Optional[int]
        Trip budget.
    status : str
        Trip status.
    is_public : bool
        Whether the plan is shared with the community.
    quotes : list[QuoteOut]
        List of attached quotes and proposals for this trip.
    """

    id: int
    client_id: int
    agent_id: int
    destination: str
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    budget: Optional[int] = None
    status: str
    is_public: Optional[bool] = True
    cover_image: Optional[str] = None
    selected_stay: Optional[dict] = None
    quote_details: Optional[dict] = None
    quotes: list[QuoteOut] = Field(default_factory=list)

    @field_validator("selected_stay", "quote_details", mode="before")
    @classmethod
    def _parse_json_dict(cls, v):
        if v is None or isinstance(v, dict):
            return v
        if isinstance(v, str):
            import json
            try:
                parsed = json.loads(v)
                return parsed if isinstance(parsed, dict) else None
            except Exception:
                return None
        return None

    model_config = {"from_attributes": True}


class CommunityItineraryDayOut(BaseModel):
    day_number: int
    title: Optional[str] = None
    description: Optional[str] = None

    model_config = {"from_attributes": True}


class CommunityPlanOut(BaseModel):
    id: int
    destination: str
    duration_days: int
    budget: Optional[int] = None
    currency: str = "USD"
    status: str
    traveler_name: str
    is_mine: bool = False
    days: list[CommunityItineraryDayOut] = Field(default_factory=list)



# ===========================================================================
# ItineraryVersion — create / update / response schemas
# ===========================================================================

class ItineraryVersionCreate(BaseModel):
    version_number: int
    revision_reason: Optional[str] = None
    is_active: bool = True

class ItineraryVersionOut(BaseModel):
    id: int
    trip_id: int
    version_number: int
    is_active: bool
    created_at: datetime
    created_by: Optional[int] = None
    revision_reason: Optional[str] = None

    model_config = {"from_attributes": True}


# ===========================================================================
# Itinerary — create / update / response schemas
# ===========================================================================

class ItineraryCreate(BaseModel):
    """
    Payload for creating a new itinerary day within a trip.

    Attributes
    ----------
    day_number : int
        The chronological day number within the trip (must be >= 1).
    title : Optional[str]
        Short label for the day's plan.
    description : Optional[str]
        Detailed description of the day's activities.
    """

    day_number: int = Field(..., ge=1, description="Day number within the trip (>= 1)")
    title: Optional[str] = None
    description: Optional[str] = None
    version_id: Optional[int] = None


class ItineraryUpdate(BaseModel):
    """
    Payload for partially updating an existing itinerary day.

    Attributes
    ----------
    day_number : Optional[int]
        Updated day number (must be >= 1 if supplied).
    title : Optional[str]
        Updated title.
    description : Optional[str]
        Updated description.
    """

    day_number: Optional[int] = Field(None, ge=1)
    title: Optional[str] = None
    description: Optional[str] = None


class ItineraryOut(BaseModel):
    """
    Response representation of an itinerary day.

    Attributes
    ----------
    id : int
        Itinerary record primary key.
    trip_id : int
        ID of the parent trip.
    day_number : int
        Day number within the trip.
    title : Optional[str]
        Day title.
    description : Optional[str]
        Day description.
    """

    id: int
    trip_id: int
    version_id: Optional[int] = None
    day_number: int
    title: Optional[str] = None
    description: Optional[str] = None

    model_config = {"from_attributes": True}


# ===========================================================================
# Review — create / update / response schemas
# ===========================================================================

class ReviewCreate(BaseModel):
    """
    Payload for creating a new review.

    Attributes
    ----------
    client_id : int
        ID of the client writing the review.
    destination : str
        Name of the destination being reviewed.
    rating : int
        Integer rating from 1 to 5 (inclusive).
    review_text : Optional[str]
        Free-text review body.
    trip_id : Optional[int]
        Optional reference to the trip associated with this review.
    """

    client_id: Optional[int] = None
    destination: str
    rating: int = Field(..., ge=1, le=5, description="Rating from 1 (worst) to 5 (best)")
    review_text: Optional[str] = None
    trip_id: Optional[int] = None


class ReviewUpdate(BaseModel):
    """
    Payload for partially updating an existing review.

    Attributes
    ----------
    destination : Optional[str]
        Updated destination name.
    rating : Optional[int]
        Updated rating (1–5).
    review_text : Optional[str]
        Updated review body.
    """

    destination: Optional[str] = None
    rating: Optional[int] = Field(None, ge=1, le=5)
    review_text: Optional[str] = None


class ReviewOut(BaseModel):
    """
    Response representation of a review.
    """

    id: int
    client_id: int
    trip_id: Optional[int] = None
    destination: str
    rating: Optional[int] = None
    review_text: Optional[str] = None
    created_at: datetime
    author_name: Optional[str] = None
    is_mine: bool = False

    model_config = {"from_attributes": True}


# ===========================================================================
# Places — response schemas
# ===========================================================================

class CandidatePlace(BaseModel):
    """
    A single normalised candidate place retrieved from the Google Places API
    (New).

    Fields correspond to the ``_FIELD_MASK`` requested by
    ``services/places.py``.  All optional fields may be ``None`` if the
    upstream API did not return them for a particular place.

    Attributes
    ----------
    id : str
        The stable unique identifier assigned by Google Places
        (e.g. ``"ChIJN1t_tDeuEmsRUsoyG83frY4"``).
    name : str
        The localised display name of the place.
    address : Optional[str]
        The human-readable formatted address, or ``None`` if not available.
    latitude : Optional[float]
        WGS-84 latitude of the place, or ``None`` if not available.
    longitude : Optional[float]
        WGS-84 longitude of the place, or ``None`` if not available.
    rating : Optional[float]
        Average user rating on a scale of 1.0 to 5.0, or ``None`` if
        the place has no ratings yet.
    primary_type : Optional[str]
        The primary Google Place type of the place
        (e.g. ``"restaurant"``, ``"museum"``), or ``None`` if not returned.
    """

    id: str
    name: str
    address: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    rating: Optional[float] = None
    primary_type: Optional[str] = None
    country: Optional[str] = None
    state: Optional[str] = None
    city: Optional[str] = None
    timezone: Optional[str] = None
    price_level: Optional[str] = None
    user_rating_count: Optional[int] = None
    editorial_summary: Optional[str] = None
    reviews_sample: Optional[list[dict]] = None
    cover_image: Optional[str] = None


class PlaceSearchResponse(BaseModel):
    """
    Response envelope returned by ``GET /places/search``.

    Attributes
    ----------
    places : list[CandidatePlace]
        Ordered list of candidate places matching the search query.
        May be empty if no results were found.
    count : int
        Number of candidate places in ``places``.  Provided as a
        convenience so clients do not need to count the list themselves.
    """

    places: list[CandidatePlace]
    count: int


# ===========================================================================
# Routes — response schemas
# ===========================================================================

class RouteData(BaseModel):
    """
    Structured route response containing normalized distance and duration.
    """
    origin_id: Optional[str] = None
    origin_location: Optional[list[float]] = None # [lat, lng]
    destination_id: Optional[str] = None
    destination_location: Optional[list[float]] = None # [lat, lng]
    travel_mode: str
    distance_meters: Optional[int] = None
    duration_seconds: Optional[int] = None
    duration_text: Optional[str] = None
    fetched_at: datetime
    source: str = "google_routes"
    warnings: list[str] = Field(default_factory=list)

# ===========================================================================
# Weather — response schemas
# ===========================================================================

class WeatherFact(BaseModel):
    """
    Normalized weather data for a specific date or current conditions.
    """
    destination: str
    forecast_date: Optional[str] = None  # 'YYYY-MM-DD' or 'current'
    condition: str
    temperature_c: str
    precipitation_prob: Optional[str] = None
    wind_kmph: Optional[str] = None
    source: str = "wttr.in"
    fetched_at: datetime
    expires_at: datetime

# ===========================================================================
# Recommendations — response schemas
# ===========================================================================

class RankedCandidatePlace(CandidatePlace):
    """
    A CandidatePlace with an associated recommendation score and multi-source transparency signals.

    Attributes
    ----------
    score : float
        The composite compatibility score (0.0 to 100.0) calculated from content matching,
        Google Places ratings, collaborative filtering from similar travelers, and VoyageIQ community reviews.
    google_places_rating : Optional[float]
        Rating from Google Places API (e.g. 4.8).
    google_reviews_count : Optional[int]
        Number of reviews on Google Places.
    google_reviews_sample : Optional[list[dict]]
        Sample user reviews fetched directly through the Google Places API.
    collaborative_signal : Optional[str]
        Insight on similar travelers who planned trips to this destination.
    similar_trips_count : Optional[int]
        Count of trips planned by travelers with similar preferences.
    voyageiq_review_rating : Optional[float]
        Average rating from completed VoyageIQ traveler reviews.
    voyageiq_review_count : Optional[int]
        Number of VoyageIQ completed trip reviews for this destination.
    voyageiq_sample_review : Optional[str]
        Quote from an actual VoyageIQ traveler review.
    match_reasons : Optional[list[str]]
        Transparent list of reasons explaining why this place was recommended.
    """
    score: float
    google_places_rating: Optional[float] = None
    google_reviews_count: Optional[int] = None
    google_reviews_sample: Optional[list[dict]] = None
    collaborative_signal: Optional[str] = None
    similar_trips_count: Optional[int] = 0
    voyageiq_review_rating: Optional[float] = None
    voyageiq_review_count: Optional[int] = 0
    voyageiq_sample_review: Optional[str] = None
    match_reasons: Optional[list[str]] = None
    seasonal_badge: Optional[str] = None
    seasonal_suitability: Optional[str] = None
    seasonal_advisory: Optional[str] = None


class RecommendationResponse(BaseModel):
    """
    Response envelope returned by ``GET /recommendations``.

    Attributes
    ----------
    places : list[RankedCandidatePlace]
        Ordered list of candidate places matching the user's preferences,
        sorted descending by score.
    count : int
        Number of ranked candidate places.
    collaborative_insights : Optional[dict]
        Summary of collaborative filtering signals detected.
    community_reviews_count : Optional[int]
        Total VoyageIQ completed reviews analyzed.
    """

    places: list[RankedCandidatePlace]
    count: int
    collaborative_insights: Optional[dict] = None
    community_reviews_count: Optional[int] = 0
    user_home_location: Optional[str] = None
    user_home_currency: Optional[str] = None
    target_month: Optional[int] = None
    target_month_label: Optional[str] = None


# ===========================================================================
# AI Planner — request / response schemas
# ===========================================================================

class PlannerExtractRequest(BaseModel):
    """
    Payload for requesting travel preference extraction from a free-text prompt.
    """
    prompt: str
    current_destination: Optional[str] = None


class PlannerExtractResponse(BaseModel):
    """
    Response containing extracted travel preferences.
    """
    destination: Optional[str] = None
    duration_days: Optional[int] = None
    time_window: Optional[str] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    date_error: Optional[str] = None
    travel_month: Optional[str] = None
    travel_season: Optional[str] = None
    trip_type: Optional[str] = None
    budget_amount: Optional[int] = None
    budget_currency: Optional[str] = None
    budget_flexibility: Optional[str] = None
    client_budget: Optional[int] = None
    target_margin: Optional[float] = None
    travel_style: Optional[str] = None
    group_size: Optional[int] = None
    number_of_travelers: Optional[int] = None
    age_group: Optional[str] = None
    room_configuration: Optional[str] = None
    interests: list[str] = Field(default_factory=list)
    accommodation_type: Optional[str] = None
    needs_stay: Optional[bool] = None
    is_question: bool = False
    food_preferences: list[str] = Field(default_factory=list)
    transport_preference: Optional[str] = None
    pace: Optional[str] = None
    weather_preference: Optional[str] = None
    avoid_weather: list[str] = Field(default_factory=list)
    must_visit_places: list[str] = Field(default_factory=list)
    avoid_places: list[str] = Field(default_factory=list)
    must_do_activities: list[str] = Field(default_factory=list)
    special_requirements: list[str] = Field(default_factory=list)
    calendar_system: Optional[str] = None
    calendar_event: Optional[str] = None
    raw_user_prompt: str = ""
    did_you_mean: Optional[str] = None
    destination_suggestions: list[str] = Field(default_factory=list)
    is_destination_typo: bool = False
    assumptions: list[str] = Field(default_factory=list)
    confidence_notes: list[str] = Field(default_factory=list)
    follow_up_questions: list[str] = Field(default_factory=list)


class DestinationResolveResponse(BaseModel):
    """
    Response schema for destination spellcheck and fuzzy resolution.
    """
    canonical: Optional[str] = None
    did_you_mean: Optional[str] = None
    suggestions: list[str] = Field(default_factory=list)
    is_typo: bool = False
    confidence: float = 0.0
    original_query: str = ""


class PlannerEvaluateRequest(BaseModel):
    """
    Payload for the Planner Requirement Readiness & Validation Agent.
    """
    user_message: str
    current_state: dict = Field(default_factory=dict)
    pending_step: Optional[str] = None
    pending_destination_options: list[str] = Field(default_factory=list)
    chat_history: list[dict] = Field(default_factory=list)
    client_today: Optional[str] = None
    home_location: Optional[str] = None
    home_currency: Optional[str] = None
    origin_location: Optional[str] = None


class PlannerEvaluateResponse(BaseModel):
    """
    Structured decision from the Requirement Readiness & Validation Agent.
    """
    status: str  # needs_input | needs_confirmation | validation_error | rag_answer | ready
    ready_to_plan: bool = False
    next_step: Optional[str] = None
    assistant_message: str
    options: list[str] = Field(default_factory=list)
    show_date_picker: bool = False
    show_budget_input: bool = False
    show_origin_input: bool = False
    needs_home_location_cta: bool = False
    origin_travel: Optional[dict] = None
    updated_state: dict = Field(default_factory=dict)
    validation_errors: list[str] = Field(default_factory=list)


# ===========================================================================
# RAG Document Builder — request / response schemas
# ===========================================================================

class RAGDocumentRequest(BaseModel):
    """
    Payload for requesting the generation of a destination RAG document.
    """
    destination: str


class RAGDocumentResponse(BaseModel):
    """
    Response containing the generated destination document and its sources.
    """
    destination: str
    metadata: dict = Field(default_factory=dict)
    overview: str = ""
    history: str = ""
    weather: list[dict] | dict = Field(default_factory=list)
    attractions: list[dict] = Field(default_factory=list)
    restaurants: list[dict] = Field(default_factory=list)
    hotels: list[dict] = Field(default_factory=list)
    transport: dict = Field(default_factory=dict)
    traveler_insights: list[str] = Field(default_factory=list)
    travel_tips: list[str] = Field(default_factory=list)
    sources_used: list[str] = Field(default_factory=list)


# ===========================================================================
# Chatbot RAG — request / response schemas
# ===========================================================================

class ChatbotRequest(BaseModel):
    """
    Payload for requesting a chatbot response using the RAG pipeline.
    """
    destination: str
    question: str
    chat_history: list[dict] = Field(default_factory=list, description="List of previous messages in format [{'role': 'user', 'content': '...'}, ...]")
    current_itinerary: Optional[list[dict]] = Field(default=None, description="Optional current day-by-day itinerary so follow-ups can regenerate meals/stops live.")
    home_location: Optional[str] = None
    origin_location: Optional[str] = None


class RetrievedChunkInfo(BaseModel):
    """
    Debugging info for a retrieved RAG chunk.
    """
    title: str
    section: str


class ChatbotResponse(BaseModel):
    """
    Response containing the grounded RAG answer and debugging info.
    """
    chatbot_answer: str
    destination: str
    retrieved_chunks: list[RetrievedChunkInfo] = Field(default_factory=list)
    clear_selected_stay: Optional[bool] = None
    enable_stays: Optional[bool] = None
    selected_hotel_name: Optional[str] = None
    updated_itinerary: Optional[list[dict]] = None
    food_spots: Optional[dict] = None
    updated_map_data: Optional[dict] = None


# ===========================================================================
# Trip Planner Orchestrator — request / response schemas
# ===========================================================================

class PlanTripRequest(BaseModel):
    """
    Payload for initiating a full agentic trip plan.
    """
    prompt: str
    group_size: int = 1
    markup_percentage: float = 10.0
    start_date: Optional[str] = None
    client_id: Optional[int] = None
    trip_id: Optional[int] = None
    client_today: Optional[str] = None
    home_location: Optional[str] = None
    home_currency: Optional[str] = None
    origin_location: Optional[str] = None


class DayItinerary(BaseModel):
    """
    A single day's plan in the final itinerary.
    """
    day: int
    date: Optional[str] = None
    title: str
    activities: list[str]
    locations: list[str] = Field(default_factory=list)
    route_facts: list[RouteData] = Field(default_factory=list)
    weather_fact: Optional[WeatherFact] = None


class ValidationResult(BaseModel):
    is_valid: bool
    violations: list[str] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    checked_constraints: list[str] = Field(default_factory=list)
    grounding_score: Optional[float] = None
    constraint_summary: dict = Field(default_factory=dict)


class PlanTripResponse(BaseModel):
    """
    Response containing the complete AI-generated travel plan.
    """
    extracted_requirements: dict
    recommendations: list[str]
    itinerary: list[DayItinerary]
    travel_chat_context: str
    quote: dict
    validation: Optional[ValidationResult] = None
    revision_attempts: int = 0
    original_versions: list[dict] = Field(default_factory=list)
    final_version_number: Optional[int] = None
    hotel_options: list[dict] = Field(default_factory=list)
    weather_summary: Optional[dict] = None
    seasonal_info: Optional[dict] = None
    origin_travel: Optional[dict] = None
    destination_overview: Optional[str] = ""
    needs_stay: Optional[bool] = None
    food_spots: Optional[dict] = None
    map_data: Optional[dict] = None
    cover_image: Optional[str] = None


# ===========================================================================
# Quote — create / update / response schemas
# ===========================================================================

class QuoteCreate(BaseModel):
    """
    Payload for creating a new price quote.

    Attributes
    ----------
    client_id : int
        The client this quote is for.
    trip_id : Optional[int]
        Optional trip associated with this quote.
    total_price : float
        Total client price including markup.
    base_cost : Optional[float]
        Supplier base cost before markup.
    markup_percentage : Optional[float]
        Agent markup percentage applied.
    currency : str
        Currency code (e.g. USD).
    status : str
        Quote status; defaults to ``"draft"``.
    details : Optional[str]
        JSON-encoded pricing breakdown or notes.
    """

    client_id: int
    trip_id: Optional[int] = None
    total_price: float
    base_cost: Optional[float] = None
    markup_percentage: Optional[float] = None
    currency: str = "USD"
    status: str = "draft"
    details: Optional[str] = None


class QuoteUpdate(BaseModel):
    """
    Payload for partially updating an existing quote.
    """

    total_price: Optional[float] = None
    base_cost: Optional[float] = None
    markup_percentage: Optional[float] = None
    currency: Optional[str] = None
    status: Optional[str] = None
    details: Optional[str] = None


class QuoteOut(BaseModel):
    """
    Response representation of a quote.
    """

    id: int
    agency_id: int
    agent_id: int
    client_id: int
    trip_id: Optional[int] = None
    total_price: float
    base_cost: Optional[float] = None
    markup_percentage: Optional[float] = None
    currency: str = "USD"
    status: str
    details: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


# ===========================================================================
# Concierge Review Analytics schema
# ===========================================================================

class ReviewAnalyticsOut(BaseModel):
    """
    Aggregated metrics for the Travel Concierge Quality & Improvement Hub.
    """
    average_rating: float
    total_reviews: int
    ratings_breakdown: dict[str, int] = Field(default_factory=dict)
    vibe_distribution: dict[str, int] = Field(default_factory=dict)
    recent_reviews: list[ReviewOut] = Field(default_factory=list)


# Resolve deferred references
TripOut.model_rebuild()

