import pytest
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))

from unittest.mock import patch, AsyncMock
from app.services.weather import weather_service, WeatherAPIError
from app.schemas import WeatherFact
from datetime import datetime, timezone

@pytest.fixture
def mock_weather_response():
    return {
        "current_condition": [
            {
                "temp_C": "25",
                "weatherDesc": [{"value": "Sunny"}],
                "windspeedKmph": "10",
                "precipMM": "0.0"
            }
        ],
        "weather": [
            {
                "date": "2026-10-02",
                "maxtempC": "28",
                "hourly": [
                    {
                        "time": "1200",
                        "weatherDesc": [{"value": "Partly cloudy"}],
                        "chanceofrain": "10",
                        "windspeedKmph": "15"
                    }
                ]
            }
        ]
    }

@pytest.mark.asyncio
async def test_weather_success(mock_weather_response):
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.return_value.status_code = 200
        mock_get.return_value.json = lambda: mock_weather_response

        # Ensure cache is clear
        weather_service._cache.clear()

        facts = await weather_service.get_weather("Milan")

        assert len(facts) == 2

        # Check current
        assert facts[0].forecast_date == "current"
        assert facts[0].temperature_c == "25"
        assert facts[0].condition == "Sunny"
        assert facts[0].wind_kmph == "10"
        assert facts[0].precipitation_prob == "0.0mm"

        # Check forecast
        assert facts[1].forecast_date == "2026-10-02"
        assert facts[1].temperature_c == "28"
        assert facts[1].condition == "Partly cloudy"
        assert facts[1].wind_kmph == "15"
        assert facts[1].precipitation_prob == "10%"

@pytest.mark.asyncio
async def test_weather_cache(mock_weather_response):
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.return_value.status_code = 200
        mock_get.return_value.json = lambda: mock_weather_response

        weather_service._cache.clear()

        # First call hits API
        await weather_service.get_weather("Rome")
        assert mock_get.call_count == 1

        # Second call hits cache
        await weather_service.get_weather("Rome")
        assert mock_get.call_count == 1

        # Third call to a DIFFERENT location hits API
        await weather_service.get_weather("Paris")
        assert mock_get.call_count == 2

@pytest.mark.asyncio
async def test_weather_api_error():
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.return_value.status_code = 500

        weather_service._cache.clear()

        with pytest.raises(WeatherAPIError):
            await weather_service.get_weather("London")

@pytest.mark.asyncio
async def test_weather_malformed_response():
    with patch("httpx.AsyncClient.get", new_callable=AsyncMock) as mock_get:
        mock_get.return_value.status_code = 200
        mock_get.return_value.json = lambda: {"invalid": "data"}

        weather_service._cache.clear()

        facts = await weather_service.get_weather("Berlin")
        assert len(facts) == 0 # Should safely return empty if no recognizable data
