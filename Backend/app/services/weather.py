import logging
import httpx
import os
from datetime import datetime, timezone, timedelta
from typing import Optional, List, Dict
from schemas import WeatherFact

logger = logging.getLogger(__name__)

class WeatherServiceError(Exception):
    pass

class WeatherAPIError(WeatherServiceError):
    pass

class WeatherService:
    def __init__(self):
        self._cache = {}

    def _get_ttl(self) -> int:
        return int(os.getenv("WEATHER_TTL_SECONDS", "10800")) # 3 hours default

    async def get_weather(self, destination: str) -> List[WeatherFact]:
        """
        Fetch normalized weather data for a destination using wttr.in.
        Returns a list of WeatherFact, with the first being 'current' and subsequent being forecasts.
        """
        # Cache check
        now = datetime.now(timezone.utc).timestamp()
        cache_key = destination.lower()

        if cache_key in self._cache:
            cached_data, expires_at = self._cache[cache_key]
            if now < expires_at:
                return cached_data

        facts = []
        try:
            url = f"https://wttr.in/{destination}?format=j1"
            async with httpx.AsyncClient() as client:
                response = await client.get(url, timeout=10.0)

            if response.status_code != 200:
                logger.error(f"Weather API error: {response.status_code} for {destination}")
                raise WeatherAPIError(f"Status code {response.status_code}")

            data = response.json()

            fetched_at = datetime.now(timezone.utc)
            expires_at = fetched_at + timedelta(seconds=self._get_ttl())

            # 1. Current condition
            current = data.get("current_condition", [{}])[0]
            if current:
                temp_c = current.get("temp_C", "")
                condition = current.get("weatherDesc", [{}])[0].get("value", "")
                wind = current.get("windspeedKmph", "")
                precip = current.get("precipMM", "")

                if condition:
                    facts.append(WeatherFact(
                        destination=destination,
                        forecast_date="current",
                        condition=condition,
                        temperature_c=temp_c,
                        precipitation_prob=f"{precip}mm" if precip else None,
                        wind_kmph=wind if wind else None,
                        source="wttr.in",
                        fetched_at=fetched_at,
                        expires_at=expires_at
                    ))

            # 2. Forecast days
            forecasts = data.get("weather", [])
            for day in forecasts:
                date_str = day.get("date")
                if not date_str:
                    continue

                # Use noon (or average) condition if available, or just max temp
                hourly = day.get("hourly", [])
                noon_hourly = next((h for h in hourly if h.get("time") == "1200"), hourly[0] if hourly else {})

                condition = noon_hourly.get("weatherDesc", [{}])[0].get("value", "")
                chance_rain = noon_hourly.get("chanceofrain", "")
                wind = noon_hourly.get("windspeedKmph", "")

                if condition:
                    facts.append(WeatherFact(
                        destination=destination,
                        forecast_date=date_str,
                        condition=condition,
                        temperature_c=day.get("maxtempC", ""),
                        precipitation_prob=f"{chance_rain}%" if chance_rain else None,
                        wind_kmph=wind if wind else None,
                        source="wttr.in",
                        fetched_at=fetched_at,
                        expires_at=expires_at
                    ))

            self._cache[cache_key] = (facts, expires_at.timestamp())
            return facts

        except httpx.TimeoutException:
            logger.error(f"Timeout fetching weather for {destination}")
            raise WeatherAPIError("Timeout")
        except Exception as e:
            logger.error(f"Failed to fetch weather data for {destination}: {e}")
            raise WeatherAPIError(str(e))

weather_service = WeatherService()
