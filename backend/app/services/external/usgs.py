from datetime import datetime, timedelta, timezone
import logging
import httpx
from app.core.config import get_settings

logger = logging.getLogger(__name__)

USGS_QUERY_URL = "https://earthquake.usgs.gov/fdsnws/event/1/query"


async def fetch_recent_earthquakes(lat: float, lon: float, radius_km: float = 250.0, days: int = 7) -> list[dict]:
    settings = get_settings()
    start_time = (datetime.now(timezone.utc) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S")
    params = {
        "format": "geojson",
        "starttime": start_time,
        "latitude": f"{lat:.4f}",
        "longitude": f"{lon:.4f}",
        "maxradiuskm": int(radius_km),
        "minmagnitude": 2.5,
        "limit": 8,
    }
    try:
        async with httpx.AsyncClient(timeout=settings.http_timeout_seconds) as client:
            resp = await client.get(USGS_QUERY_URL, params=params)
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        logger.warning("USGS Earthquake fetch failed: %s", exc)
        return []

    events: list[dict] = []
    for feat in data.get("features") or []:
        props = feat.get("properties") or {}
        coords = (feat.get("geometry") or {}).get("coordinates") or [lon, lat, 0]
        mag = float(props.get("mag") or 0.0)
        ts_ms = props.get("time") or 0
        pub_dt = (
            datetime.fromtimestamp(ts_ms / 1000.0, tz=timezone.utc)
            if ts_ms
            else datetime.now(timezone.utc)
        )
        severity = min(10, max(3, int(round(mag * 1.6))))
        place = props.get("place") or "Nearby seismic zone"
        events.append(
            {
                "title": f"M{mag:.1f} Seismic Activity — {place}",
                "summary": f"USGS recorded a magnitude {mag:.1f} earthquake at depth {coords[2]:.1f} km near {place}.",
                "url": props.get("url") or "https://earthquake.usgs.gov/",
                "source_name": "USGS Earthquake Hazards",
                "lat": float(coords[1]),
                "lon": float(coords[0]),
                "severity": severity,
                "published_at": pub_dt,
            }
        )
    return events
