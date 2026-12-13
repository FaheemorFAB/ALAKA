import logging
from typing import Optional
import httpx
from app.core.config import get_settings
from app.schemas.safety import GeoPoint

logger = logging.getLogger(__name__)

NOMINATIM_BASE = "https://nominatim.openstreetmap.org"


def _extract_city(address: dict, fallback: str = "") -> str:
    for key in ("city", "town", "village", "municipality", "state_district", "county", "state"):
        val = (address.get(key) or "").strip()
        if val:
            return val
    return fallback


async def reverse_geocode(lat: float, lon: float) -> GeoPoint:
    settings = get_settings()
    headers = {"User-Agent": settings.nominatim_user_agent, "Accept-Language": "en"}
    params = {"lat": f"{lat:.6f}", "lon": f"{lon:.6f}", "format": "jsonv2", "addressdetails": 1}
    try:
        async with httpx.AsyncClient(timeout=settings.http_timeout_seconds) as client:
            resp = await client.get(f"{NOMINATIM_BASE}/reverse", params=params, headers=headers)
            resp.raise_for_status()
            data = resp.json()
        addr = data.get("address") or {}
        city = _extract_city(addr, fallback=f"{lat:.2f}, {lon:.2f}")
        return GeoPoint(
            lat=lat,
            lon=lon,
            city=city,
            display_name=data.get("display_name") or city,
            country_code=(addr.get("country_code") or "").upper(),
        )
    except Exception as exc:
        logger.warning("Nominatim reverse geocode failed: %s", exc)
        return GeoPoint(lat=lat, lon=lon, city="Current Area", display_name=f"{lat:.4f}, {lon:.4f}")


async def forward_geocode(query: str) -> Optional[GeoPoint]:
    settings = get_settings()
    q = query.strip()
    if not q:
        return None
    headers = {"User-Agent": settings.nominatim_user_agent, "Accept-Language": "en"}
    params = {"q": q, "format": "jsonv2", "limit": 1, "addressdetails": 1}
    try:
        async with httpx.AsyncClient(timeout=settings.http_timeout_seconds) as client:
            resp = await client.get(f"{NOMINATIM_BASE}/search", params=params, headers=headers)
            resp.raise_for_status()
            rows = resp.json()
        if not rows:
            return None
        top = rows[0]
        addr = top.get("address") or {}
        lat = float(top["lat"])
        lon = float(top["lon"])
        city = _extract_city(addr, fallback=q)
        return GeoPoint(
            lat=lat,
            lon=lon,
            city=city,
            display_name=top.get("display_name") or city,
            country_code=(addr.get("country_code") or "").upper(),
        )
    except Exception as exc:
        logger.warning("Nominatim forward geocode failed for %r: %s", q, exc)
        return None
