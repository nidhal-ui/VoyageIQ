# VoyageIQ

VoyageIQ is an AI-powered travel planning platform designed to serve both individual travelers and professional tour organizers. It provides intelligent, automated itinerary generation, dynamic pricing, and comprehensive B2B/B2C workflow management.

## Project Purpose
VoyageIQ bridges the gap between consumer travel planning and professional agency tools by providing a unified platform powered by state-of-the-art AI. It eliminates hours of manual research by automatically generating culturally aware, budget-conscious, and logistically sound travel itineraries.

## Workflows

### Traveler Workflow
- **Registration**: Travelers can create an account and define their travel preferences.
- **Trip Planning**: Users input their ideal journey (destination, budget, duration, travel style).
- **AI Generation**: The system builds a structured, day-by-day itinerary with specific activities and recommendations.
- **Trip History**: Travelers can view their past trips and leave reviews for destinations.

### Tour Organizer Workflow
- **CRM Management**: Organizers manage multiple clients and their distinct travel profiles.
- **Quoting & Proposals**: Organizers generate AI itineraries for clients and apply business logic (e.g., markups) to generate professional quotes.
- **Status Tracking**: Proposals can be tracked through various lifecycle states (Draft, Proposed, Accepted).
- **Version Control**: Trip itineraries support versioning, allowing organizers to iteratively refine plans based on client feedback without losing history.

## Architecture

VoyageIQ uses a modern, decoupled architecture:
- **Frontend**: React + Vite + React Router (Client-Side Rendering)
- **Backend**: FastAPI (Python 3.13) + PostgreSQL
- **Database Schema Management**: Alembic

### AI & Machine Learning Layers
- **Agent/Orchestration Layer**: Core logic that coordinates LLM calls, contextual extraction, and structured output parsing.
- **RAG Layer**: Retrieval-Augmented Generation that injects real-world facts (e.g., dynamic places, weather) into the LLM context.
- **ML Recommendation Layer**: A TF-IDF based recommendation engine that ranks destinations and activities based on user preferences and historical reviews.
- **Validator**: An automated criticism loop that verifies generated itineraries for logical consistency, travel feasibility, and budget alignment before returning them to the user.

### External Integrations
- **Google Places API**: Real-time venue discovery and factual grounding for activities.
- **Google Routes API**: (Optional fallback configuration) Logistics validation for travel times.
- **OpenWeatherMap API**: (Planned/Configurable) Weather awareness for seasonal activities.
- **Gemini (Google AI)**: The primary LLM provider driving the extraction, generation, and validation phases.

## Setup & Execution

### Prerequisites
- Docker and Docker Compose
- Node.js (for local frontend development)
- Python 3.13 (for local backend development)

### Environment Variables
Copy `.env.example` to `.env` in the root directory:
```bash
cp .env.example .env
```
Fill in your specific API keys (e.g., `GEMINI_API_KEY`, `GOOGLE_PLACES_API_KEY`). Ensure you never commit `.env` to version control.

### Docker Setup (Production/Clean Environment)
To run the full stack (PostgreSQL, Backend, Frontend) via Docker Compose:
```bash
docker-compose up --build
```
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:8000`

### Database Migration
The database schema is managed via Alembic. On startup, the backend will automatically migrate the database to the latest schema `head`.
To manually run migrations locally:
```bash
cd Backend
alembic upgrade head
```

### Authentication & Security
- Passwords are securely hashed using Argon2.
- Sessions are managed via stateless JWTs.
- Endpoints are strictly isolated by User Roles (Traveler vs. Organizer) and Data Ownership.

## Testing & Evaluation

### Regression Testing
Run the backend unit and integration tests (uses isolated SQLite DB, does NOT consume AI quota):
```bash
cd Backend
pytest -q
```

### Browser E2E Testing
Run the Playwright E2E suite to verify full browser workflows (mocks the AI Planner to prevent flakiness and quota usage):
```bash
cd Frontend
npx playwright test
```

### AI Evaluation (DeepEval & Ragas)
VoyageIQ employs rigorous offline evaluation to benchmark AI generation quality against deterministic snapshots.
- **Ragas V2 Status**: A comprehensive 31-case factual benchmark dataset (`ragas_benchmark_v2.json`) has been assembled.
- **Known Gemini Quota Limitation**: Running the full 31-case Ragas live benchmark concurrently may trigger Gemini API rate limits on standard tiers. It is intentionally excluded from standard CI runs.
- **Known Recommendation-Evaluation Limitation**: The recommendation evaluation is currently an offline offline baseline that compares local model behavior against synthetic data.

**Development vs. Evaluation Behavior**:
The core AI modules support fallback mechanisms and deterministic testing modes. Only run explicit evaluation runners (`recommendation_runner_v2.py`, etc.) when actively benchmarking AI output. Normal application usage and regression tests do not trigger evaluations.
