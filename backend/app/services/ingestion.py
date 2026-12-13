import asyncio
from datetime import datetime, timedelta, timezone
import logging
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.config import get_settings
from app.repositories.safety_repo import (
    cleanup_expired_incidents,
    compute_dedup_hash,
    get_sync_cache,
    set_sync_cache,
    upsert_incidents,
)
from app.schemas.safety import GeoPoint, WeatherSnapshot
from app.services.external.gemini import classify_news_with_gemini
from app.services.external.google_news import fetch_local_safety_news
from app.services.external.open_meteo import fetch_weather_hazard
from app.services.external.usgs import fetch_recent_earthquakes
from app.services.risk_engine import classify_headline_deterministic
from app.services.seed import ensure_city_infrastructure
from app.services.ws_manager import ws_manager

logger = logging.getLogger(__name__)


async def sync_location_intelligence(
    db: AsyncSession,
    location: GeoPoint,
    force_refresh: bool = False,
) -> tuple[WeatherSnapshot, list[str]]:
    """
    Sync external real-time feeds (Google News RSS, Open-Meteo, USGS, Gemini)
    into SQLite for the target location, respecting TTL cache.
    """
    settings = get_settings()
    await ensure_city_infrastructure(db, location.city, location.lat, location.lon)
    await cleanup_expired_incidents(db)

    cache_key = f"sync:{location.city.lower()}:{round(location.lat, 2)}:{round(location.lon, 2)}"
    if not force_refresh:
        cached = await get_sync_cache(db, cache_key, settings.sync_ttl_seconds)
        if cached:
            return WeatherSnapshot(**cached["weather"]), cached.get("active_sources", [])

    # Concurrent external API sync (4 feeds in parallel; Nominatim already resolved GeoPoint)
    news_task = fetch_local_safety_news(
        city=location.city,
        country_code=location.country_code or "US",
        when="2d",
        limit=10,
        safety_focused=True,
    )
    weather_task = fetch_weather_hazard(location.lat, location.lon)
    usgs_task = fetch_recent_earthquakes(location.lat, location.lon, radius_km=250.0, days=7)

    news_raw, weather, quakes_raw = await asyncio.gather(news_task, weather_task, usgs_task)

    # Fallback broader news query if safety-filtered query returned zero hits
    if not news_raw and location.city:
        news_raw = await fetch_local_safety_news(
            city=location.city,
            country_code=location.country_code or "US",
            when="3d",
            limit=8,
            safety_focused=False,
        )

    active_sources: list[str] = ["OpenStreetMap Nominatim"]
    if weather.condition_label != "Unavailable":
        active_sources.append("Open-Meteo Weather")
    if news_raw:
        active_sources.append("Google News RSS")
    if quakes_raw:
        active_sources.append("USGS Seismic")

    # Optional 5th API: Gemini AI batch classification
    ai_map: dict[int, dict] = {}
    if news_raw and settings.gemini_api_key:
        ai_rows = await classify_news_with_gemini(location.city, news_raw)
        if ai_rows:
            active_sources.append("Google Gemini AI")
            for row in ai_rows:
                if isinstance(row, dict) and isinstance(row.get("idx"), int):
                    ai_map[row["idx"]] = row

    now = datetime.now(timezone.utc)
    incident_rows: list[dict] = []

    # Build news incidents with tiny radial jitter around city center if article has no point coords
    for idx, item in enumerate(news_raw):
        ai = ai_map.get(idx)
        if ai:
            category = str(ai.get("category") or "advisory")
            severity = max(1, min(10, int(ai.get("severity") or 3)))
            action = str(ai.get("tourist_action") or "Monitor local updates.")[:310]
        else:
            category, severity, action = classify_headline_deterministic(item["title"], item.get("summary", ""))

        # Deterministic tiny offset so pins spread visibly around city hub on the 2D/3D radar
        angle = (idx * 1.15) % 6.28
        offset_lat = 0.012 * ((idx % 3) + 1) * (0.5 if idx % 2 == 0 else -0.5)
        offset_lon = 0.014 * ((idx % 3) + 1) * (0.6 if (idx + 1) % 2 == 0 else -0.6)
        if angle > 3.14:
            offset_lat *= -1

        incident_rows.append(
            {
                "dedup_hash": compute_dedup_hash("news", item["title"], location.city),
                "source_type": "news",
                "source_name": item["source_name"],
                "title": item["title"],
                "summary": item.get("summary") or item["title"],
                "url": item.get("url") or "",
                "city": location.city,
                "lat": location.lat + offset_lat,
                "lon": location.lon + offset_lon,
                "category": category,
                "severity": severity,
                "credibility": "corroborated",
                "tourist_action": action,
                "published_at": item["published_at"],
                "expires_at": now + timedelta(hours=36),
            }
        )

    # Weather severe/high hazard incident
    if weather.hazard_level in ("high", "severe"):
        sev = 8 if weather.hazard_level == "severe" else 6
        title = f"Weather Alert ({location.city}): {weather.condition_label}"
        incident_rows.append(
            {
                "dedup_hash": compute_dedup_hash("weather", title, location.city),
                "source_type": "weather",
                "source_name": "Open-Meteo Hazard Telemetry",
                "title": title,
                "summary": weather.advisory,
                "url": "https://open-meteo.com/",
                "city": location.city,
                "lat": location.lat,
                "lon": location.lon,
                "category": "weather",
                "severity": sev,
                "credibility": "verified",
                "tourist_action": weather.advisory[:310],
                "published_at": now,
                "expires_at": now + timedelta(hours=6),
            }
        )

    # USGS Earthquakes
    for q in quakes_raw:
        incident_rows.append(
            {
                "dedup_hash": compute_dedup_hash("seismic", q["title"], location.city),
                "source_type": "seismic",
                "source_name": q["source_name"],
                "title": q["title"],
                "summary": q["summary"],
                "url": q["url"],
                "city": location.city,
                "lat": q["lat"],
                "lon": q["lon"],
                "category": "seismic",
                "severity": q["severity"],
                "credibility": "verified",
                "tourist_action": "Review local seismic shelter points and inspect transit routes.",
                "published_at": q["published_at"],
                "expires_at": now + timedelta(hours=48),
            }
        )

    if incident_rows:
        saved = await upsert_incidents(db, incident_rows)
        high_sev = [r for r in saved if r.severity >= 7]
        if high_sev:
            await ws_manager.broadcast(
                "incident",
                {
                    "city": location.city,
                    "count": len(high_sev),
                    "top_title": high_sev[0].title,
                    "severity": high_sev[0].severity,
                },
            )

    await set_sync_cache(
        db,
        cache_key,
        {"weather": weather.model_dump(), "active_sources": active_sources},
    )
    return weather, active_sources
