import logging
import httpx
from app.core.config import get_settings
from app.schemas.safety import WeatherSnapshot

logger = logging.getLogger(__name__)

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"

WMO_LABELS = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    61: "Slight rain",
    63: "Moderate rain",
    65: "Heavy rain",
    71: "Slight snow",
    73: "Moderate snow",
    75: "Heavy snow",
    77: "Snow grains",
    80: "Rain showers",
    81: "Heavy rain showers",
    82: "Violent rain showers",
    85: "Snow showers",
    86: "Heavy snow showers",
    95: "Thunderstorm",
    96: "Thunderstorm with hail",
    99: "Severe thunderstorm with hail",
}


async def fetch_weather_hazard(lat: float, lon: float) -> WeatherSnapshot:
    settings = get_settings()
    params = {
        "latitude": f"{lat:.4f}",
        "longitude": f"{lon:.4f}",
        "current": "temperature_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m",
        "timezone": "UTC",
    }
    try:
        async with httpx.AsyncClient(timeout=settings.http_timeout_seconds) as client:
            resp = await client.get(OPEN_METEO_URL, params=params)
            resp.raise_for_status()
            data = resp.json()
        cur = data.get("current") or {}
        temp = cur.get("temperature_2m")
        precip = float(cur.get("precipitation") or 0.0)
        wind = float(cur.get("wind_speed_10m") or 0.0)
        gusts = float(cur.get("wind_gusts_10m") or 0.0)
        code = int(cur.get("weather_code") or 0)
        label = WMO_LABELS.get(code, "Mixed conditions")

        hazard = "low"
        advisory = "Weather conditions are stable for travel."
        if code in (95, 96, 99, 82, 75, 86) or gusts >= 65 or precip >= 15:
            hazard = "severe"
            advisory = f"Severe weather alert ({label}): avoid exposed routes and mountain/water corridors."
        elif code in (65, 81, 73, 45, 48) or gusts >= 45 or precip >= 5 or (temp is not None and (temp >= 41 or temp <= -8)):
            hazard = "high"
            advisory = f"Elevated weather risk ({label}): expect reduced visibility or slippery roads."
        elif code in (55, 61, 63, 71, 80) or wind >= 30:
            hazard = "moderate"
            advisory = f"Moderate weather ({label}): plan buffer time for outdoor transit."

        return WeatherSnapshot(
            temperature_c=temp,
            wind_speed_kmh=wind,
            wind_gusts_kmh=gusts,
            precipitation_mm=precip,
            weather_code=code,
            condition_label=label,
            hazard_level=hazard,
            advisory=advisory,
        )
    except Exception as exc:
        logger.warning("Open-Meteo fetch failed: %s", exc)
        return WeatherSnapshot()
