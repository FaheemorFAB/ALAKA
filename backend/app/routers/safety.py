from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.config import Settings, get_settings
from app.core.security import client_ip, verify_limiter
from app.db.database import get_db
from app.repositories.safety_repo import (
    list_nearby_geofences,
    list_nearby_incidents,
    list_nearby_nodes,
    list_nearby_safe_zones,
    list_sos_events,
)
from app.schemas.safety import (
    GeoPoint,
    GeofenceOut,
    IncidentOut,
    SafeZoneOut,
    SafetyOverviewOut,
    SurveillanceNodeOut,
    VerifyClaimIn,
    VerifyClaimOut,
    VerifyHeadlineRef,
)
from app.services.external.gemini import verify_claim_with_gemini
from app.services.external.google_news import fetch_local_safety_news
from app.services.external.nominatim import forward_geocode, reverse_geocode
from app.services.ingestion import sync_location_intelligence
from app.services.risk_engine import compute_safety_score, verify_claim_deterministic
from app.services.seed import INITIAL_HUBS

router = APIRouter(prefix="/api/v1/safety", tags=["Safety Intelligence"])


def _hub_lookup(city: str) -> Optional[GeoPoint]:
    low = city.strip().lower()
    for h in INITIAL_HUBS:
        if h["city"].lower() == low:
            return GeoPoint(
                lat=h["lat"],
                lon=h["lon"],
                city=h["city"],
                display_name=f"{h['city']} Monitoring Hub",
                country_code="IN" if h["city"] in ("Srinagar", "New Delhi", "Mumbai") else "",
            )
    return None


@router.get("/geocode", response_model=GeoPoint)
async def geocode_location(
    q: Optional[str] = Query(default=None, min_length=2, max_length=120),
    lat: Optional[float] = Query(default=None, ge=-90.0, le=90.0),
    lon: Optional[float] = Query(default=None, ge=-180.0, le=180.0),
) -> GeoPoint:
    if lat is not None and lon is not None:
        return await reverse_geocode(lat, lon)
    if q:
        hub = _hub_lookup(q)
        if hub:
            return hub
        resolved = await forward_geocode(q)
        if not resolved:
            raise HTTPException(status_code=404, detail=f"Could not geocode location '{q}'.")
        return resolved
    raise HTTPException(status_code=400, detail="Provide either 'q' or both 'lat' and 'lon'.")


@router.get("/overview", response_model=SafetyOverviewOut)
async def safety_overview(
    lat: Optional[float] = Query(default=None, ge=-90.0, le=90.0),
    lon: Optional[float] = Query(default=None, ge=-180.0, le=180.0),
    city: Optional[str] = Query(default=None, max_length=120),
    radius_km: float = Query(default=45.0, ge=2.0, le=250.0),
    refresh: bool = Query(default=False),
    db: AsyncSession = Depends(get_db),
) -> SafetyOverviewOut:
    if lat is not None and lon is not None:
        geo = await reverse_geocode(lat, lon)
        if city:
            geo.city = city.strip()
    elif city:
        geo = _hub_lookup(city) or await forward_geocode(city)
        if not geo:
            raise HTTPException(status_code=404, detail=f"Location '{city}' not found.")
    else:
        geo = _hub_lookup("Bengaluru") or GeoPoint(
            lat=12.9716, lon=77.5946, city="Bengaluru", display_name="Bengaluru, Karnataka, India", country_code="IN"
        )

    weather, active_sources = await sync_location_intelligence(db, geo, force_refresh=refresh)

    inc_rows = await list_nearby_incidents(db, geo.lat, geo.lon, radius_km=radius_km, limit=25)
    gf_rows = await list_nearby_geofences(db, geo.lat, geo.lon, radius_km=radius_km)
    node_rows = await list_nearby_nodes(db, geo.lat, geo.lon, radius_km=radius_km)
    sz_rows = await list_nearby_safe_zones(db, geo.lat, geo.lon, radius_km=radius_km)
    active_sos = await list_sos_events(db, active_only=True)

    incidents = [
        IncidentOut(
            id=r.id,
            source_type=r.source_type,
            source_name=r.source_name,
            title=r.title,
            summary=r.summary,
            url=r.url,
            city=r.city,
            lat=r.lat,
            lon=r.lon,
            distance_km=dist,
            category=r.category,
            severity=r.severity,
            credibility=r.credibility,
            tourist_action=r.tourist_action,
            published_at=r.published_at,
        )
        for r, dist in inc_rows
    ]
    geofences = [
        GeofenceOut(
            id=z.id,
            name=z.name,
            city=z.city,
            zone_type=z.zone_type,  # type: ignore[arg-type]
            center_lat=z.center_lat,
            center_lon=z.center_lon,
            radius_km=z.radius_km,
            advisory=z.advisory,
            active=z.active,
            distance_km=dist,
            is_inside=inside,
        )
        for z, dist, inside in gf_rows
    ]
    nodes = [
        SurveillanceNodeOut(
            id=n.id,
            code=n.code,
            name=n.name,
            node_type=n.node_type,
            city=n.city,
            lat=n.lat,
            lon=n.lon,
            status=n.status,  # type: ignore[arg-type]
            crowd_density=n.crowd_density,
            last_event=n.last_event,
            updated_at=n.updated_at,
            distance_km=dist,
        )
        for n, dist in node_rows
    ]
    safe_zones = [
        SafeZoneOut(
            id=s.id,
            name=s.name,
            facility_type=s.facility_type,
            city=s.city,
            lat=s.lat,
            lon=s.lon,
            phone=s.phone,
            distance_km=dist,
        )
        for s, dist in sz_rows
    ]

    score, level, brief = compute_safety_score(
        weather=weather,
        incidents=incidents,
        geofences=geofences,
        nodes=nodes,
        active_sos_count=len(active_sos),
    )

    return SafetyOverviewOut(
        location=geo,
        safety_score=score,
        risk_level=level,
        ai_brief=brief,
        active_sources=active_sources,
        weather=weather,
        incidents=incidents,
        geofences=geofences,
        surveillance_nodes=nodes,
        safe_zones=safe_zones,
        active_sos_count=len(active_sos),
        synced_at=datetime.now(timezone.utc),
    )


@router.post("/verify", response_model=VerifyClaimOut)
async def verify_safety_claim(
    body: VerifyClaimIn,
    request: Request,
    settings: Settings = Depends(get_settings),
) -> VerifyClaimOut:
    verify_limiter.check(client_ip(request))
    city_ctx = body.city.strip()
    if not city_ctx and body.lat is not None and body.lon is not None:
        geo = await reverse_geocode(body.lat, body.lon)
        city_ctx = geo.city

    import re
    stop = {"the", "and", "for", "with", "that", "this", "from", "there", "today", "near", "about", "what", "when"}
    kw = [w for w in re.findall(r"[a-zA-Z0-9]{3,}", body.claim) if w.lower() not in stop][:7]
    claim_q = " ".join(kw) if kw else body.claim[:80]
    search_term = f"{city_ctx} {claim_q}".strip() if city_ctx else claim_q
    headlines = await fetch_local_safety_news(
        city=city_ctx or "World",
        country_code="IN",
        when="7d",
        limit=8,
        safety_focused=False,
        raw_query=search_term[:120],
    )

    ai_result = None
    if settings.gemini_api_key:
        ai_result = await verify_claim_with_gemini(body.claim, city_ctx or "Target Region", headlines)

    if ai_result:
        verdict = ai_result["verdict"]
        confidence = int(ai_result.get("confidence", 70))
        summary = str(ai_result.get("summary", ""))
        action = str(ai_result.get("recommended_action", "Monitor official advisories."))
        provider = "gemini"
    else:
        det = verify_claim_deterministic(body.claim, headlines)
        verdict = det["verdict"]
        confidence = det["confidence"]
        summary = det["summary"]
        action = det["recommended_action"]
        provider = "deterministic"

    evidence = [
        VerifyHeadlineRef(
            title=h["title"],
            source=h.get("source_name") or "News",
            url=h.get("url") or "",
            published_at=h["published_at"].isoformat(),
        )
        for h in headlines[:5]
    ]
    return VerifyClaimOut(
        verdict=verdict,  # type: ignore[arg-type]
        confidence=max(0, min(100, confidence)),
        provider=provider,  # type: ignore[arg-type]
        summary=summary,
        recommended_action=action,
        evidence=evidence,
    )
