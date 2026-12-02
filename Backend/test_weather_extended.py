import pytest
import sys
import os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "app")))
from unittest.mock import patch, MagicMock
from app.services.weather import WeatherService, WeatherAPIError
import httpx

@patch("app.services.weather.httpx.AsyncClient")
@pytest.mark.asyncio
async def test_weather_timeout(mock_client_cls):
    from unittest.mock import AsyncMock
    mock_client = MagicMock()
    mock_client.get = AsyncMock(side_effect=httpx.TimeoutException("Timeout"))
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client_cls.return_value = mock_client

    service = WeatherService()

    with pytest.raises(WeatherAPIError, match="Timeout"):
        await service.get_weather("Paris")

@patch("app.services.weather.httpx.AsyncClient")
@pytest.mark.asyncio
async def test_weather_missing_date_in_forecast(mock_client_cls):
    from unittest.mock import AsyncMock
    mock_client = MagicMock()
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.json.return_value = {
        "current_condition": [{}],
        "weather": [
            {
                # date missing
                "hourly": [{"time": "1200", "weatherDesc": [{"value": "Sunny"}]}]
            }
        ]
    }
    mock_client.get = AsyncMock(return_value=mock_response)
    mock_client.__aenter__ = AsyncMock(return_value=mock_client)
    mock_client_cls.return_value = mock_client

    service = WeatherService()
    facts = await service.get_weather("Paris")

    assert len(facts) == 0 # because date was missing, it skipped the day
