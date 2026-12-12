import logging
from sqlalchemy.orm import Session
import models

logger = logging.getLogger(__name__)

class PersonalizationContext:
    def __init__(self, agent_id: int, client_id: int = None, context_str: str = "", highly_rated_destinations: list = None, past_destinations: list = None, home_location: str = None, home_currency: str = None):
        self.agent_id = agent_id
        self.client_id = client_id
        self.context_str = context_str
        self.highly_rated_destinations = highly_rated_destinations or []
        self.past_destinations = past_destinations or []
        self.home_location = home_location
        self.home_currency = home_currency

class PersonalizationService:
    """
    Service for building personalized context strings based on user and client history.
    """

    def build_context(self, db: Session, agent_id: int, client_id: int = None) -> PersonalizationContext:
        """
        Collects available signals and creates a deterministic personalization context.
        """
        logger.info(f"Building personalization context for agent_id={agent_id}, client_id={client_id}")
        context_parts = []

        # 1. Fetch Agent Preference
        preferences = db.query(models.AgentPreference).filter(
            models.AgentPreference.agent_id == agent_id
        ).first()

        home_loc = None
        home_curr = None
        if preferences:
            parts = []
            if preferences.travel_style: parts.append(f"Style: {preferences.travel_style}")
            if preferences.preferred_activities: parts.append(f"Activities: {preferences.preferred_activities}")
            if preferences.preferred_destination_types: parts.append(f"Destinations: {preferences.preferred_destination_types}")
            if getattr(preferences, "home_location", None):
                home_loc = preferences.home_location
                home_curr = getattr(preferences, "home_currency", None)
                parts.append(f"Home Location: {home_loc}")
            if parts:
                context_parts.append("Agent Baseline Preferences: " + ", ".join(parts))

        highly_rated = []
        past_dests = []

        # 2. Fetch Client specific history if client_id provided
        if client_id:
            client = db.query(models.Client).filter(
                models.Client.id == client_id,
                models.Client.agent_id == agent_id
            ).first()
            if client:
                # History Trips
                trips = db.query(models.Trip).filter(
                    models.Trip.client_id == client_id,
                    models.Trip.status.ilike('completed')
                ).all()
                if trips:
                    past_dests = [t.destination for t in trips]
                    context_parts.append("Past Completed Trips: " + ", ".join(past_dests))

                # Reviews
                reviews = db.query(models.Review).filter(
                    models.Review.client_id == client_id,
                    models.Review.rating >= 4
                ).all()
                if reviews:
                    highly_rated = [r.destination for r in reviews]
                    context_parts.append("Highly Rated Past Destinations: " + ", ".join(highly_rated))

        context_str = " | ".join(context_parts)
        return PersonalizationContext(
            agent_id=agent_id,
            client_id=client_id,
            context_str=context_str,
            highly_rated_destinations=highly_rated,
            past_destinations=past_dests,
            home_location=home_loc,
            home_currency=home_curr,
        )

personalization_service = PersonalizationService()
