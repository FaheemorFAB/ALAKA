from datetime import datetime, timedelta, timezone
import hashlib
import json
import math
from typing import Iterable, Optional
from sqlalchemy import and_, delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from app.db.models import (
    GeofenceZone,
    Incident,
    SafeZone,
    SosEvent,
    SurveillanceNode,
    SyncCache,
)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 2)


def bounding_box(lat: float, lon: float, radius_km: float) -> tuple[float, float, float, float]:
    d_lat = radius_km / 111.0
    cos_lat = max(0.1, abs(math.cos(math.radians(lat))))
    d_lon = radius_km / (111.0 * cos_lat)
    return lat - d_lat, lat + d_lat, lon - d_lon, lon + d_lon


def compute_dedup_hash(source_type: str, title: str, city: str) -> str:
    normalized = f"{source_type}|{city.lower().strip()}|{title.lower().strip()}"
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


async def upsert_incidents(db: AsyncSession, items: Iterable[dict]) -> list[Incident]:
    created_or_existing: list[Incident] = []
    for item in items:
        d_hash = item["dedup_hash"]
        res = await db.execute(select(Incident).where(Incident.dedup_hash == d_hash))
        existing = res.scalar_one_or_none()
        if existing:
            existing.severity = max(existing.severity, int(item["severity"]))
            existing.expires_at = item["expires_at"]
            created_or_existing.append(existing)
        else:
            row = Incident(**item)
            db.add(row)
            created_or_existing.append(row)
    await db.commit()
    return created_or_existing


async def cleanup_expired_incidents(db: AsyncSession) -> None:
    now = datetime.now(timezone.utc)
    await db.execute(delete(Incident).where(Incident.expires_at < now))
    await db.commit()


async def list_nearby_incidents(
    db: AsyncSession, lat: float, lon: float, radius_km: float = 50.0, limit: int = 30
) -> list[tuple[Incident, float]]:
    min_lat, max_lat, min_lon, max_lon = bounding_box(lat, lon, radius_km)
    now = datetime.now(timezone.utc)
    stmt = (
        select(Incident)
        .where(
            and_(
                Incident.lat >= min_lat,
                Incident.lat <= max_lat,
                Incident.lon >= min_lon,
                Incident.lon <= max_lon,
                Incident.expires_at >= now,
            )
        )
        .order_by(Incident.severity.desc(), Incident.published_at.desc())
        .limit(120)
    )
    rows = (await db.execute(stmt)).scalars().all()
    with_dist: list[tuple[Incident, float]] = []
    for r in rows:
        dist = haversine_km(lat, lon, r.lat, r.lon)
        if dist <= radius_km:
            with_dist.append((r, dist))
    with_dist.sort(key=lambda pair: (-(pair[0].severity), pair[1]))
    return with_dist[:limit]


async def list_nearby_geofences(
    db: AsyncSession, lat: float, lon: float, radius_km: float = 60.0
) -> list[tuple[GeofenceZone, float, bool]]:
    min_lat, max_lat, min_lon, max_lon = bounding_box(lat, lon, radius_km)
    stmt = select(GeofenceZone).where(
        and_(
            GeofenceZone.active.is_(True),
            GeofenceZone.center_lat >= min_lat,
            GeofenceZone.center_lat <= max_lat,
            GeofenceZone.center_lon >= min_lon,
            GeofenceZone.center_lon <= max_lon,
        )
    )
    rows = (await db.execute(stmt)).scalars().all()
    results: list[tuple[GeofenceZone, float, bool]] = []
    for z in rows:
        dist = haversine_km(lat, lon, z.center_lat, z.center_lon)
        if dist <= radius_km + z.radius_km:
            results.append((z, dist, dist <= z.radius_km))
    results.sort(key=lambda x: x[1])
    return results


async def list_nearby_nodes(
    db: AsyncSession, lat: float, lon: float, radius_km: float = 60.0
) -> list[tuple[SurveillanceNode, float]]:
    min_lat, max_lat, min_lon, max_lon = bounding_box(lat, lon, radius_km)
    stmt = select(SurveillanceNode).where(
        and_(
            SurveillanceNode.lat >= min_lat,
            SurveillanceNode.lat <= max_lat,
            SurveillanceNode.lon >= min_lon,
            SurveillanceNode.lon <= max_lon,
        )
    )
    rows = (await db.execute(stmt)).scalars().all()
    results = []
    for n in rows:
        dist = haversine_km(lat, lon, n.lat, n.lon)
        if dist <= radius_km:
            results.append((n, dist))
    results.sort(key=lambda x: x[1])
    return results


async def list_nearby_safe_zones(
    db: AsyncSession, lat: float, lon: float, radius_km: float = 60.0
) -> list[tuple[SafeZone, float]]:
    min_lat, max_lat, min_lon, max_lon = bounding_box(lat, lon, radius_km)
    stmt = select(SafeZone).where(
        and_(
            SafeZone.lat >= min_lat,
            SafeZone.lat <= max_lat,
            SafeZone.lon >= min_lon,
            SafeZone.lon <= max_lon,
        )
    )
    rows = (await db.execute(stmt)).scalars().all()
    results = []
    for s in rows:
        dist = haversine_km(lat, lon, s.lat, s.lon)
        if dist <= radius_km:
            results.append((s, dist))
    results.sort(key=lambda x: x[1])
    return results


async def get_sync_cache(db: AsyncSession, cache_key: str, ttl_seconds: int) -> Optional[dict]:
    res = await db.execute(select(SyncCache).where(SyncCache.cache_key == cache_key))
    row = res.scalar_one_or_none()
    if not row:
        return None
    synced = row.synced_at
    if synced.tzinfo is None:
        synced = synced.replace(tzinfo=timezone.utc)
    if (datetime.now(timezone.utc) - synced) > timedelta(seconds=ttl_seconds):
        return None
    try:
        return json.loads(row.payload_json)
    except json.JSONDecodeError:
        return None


async def set_sync_cache(db: AsyncSession, cache_key: str, payload: dict) -> None:
    res = await db.execute(select(SyncCache).where(SyncCache.cache_key == cache_key))
    row = res.scalar_one_or_none()
    serialized = json.dumps(payload)
    now = datetime.now(timezone.utc)
    if row:
        row.payload_json = serialized
        row.synced_at = now
    else:
        db.add(SyncCache(cache_key=cache_key, payload_json=serialized, synced_at=now))
    await db.commit()


async def create_sos_event(db: AsyncSession, data: dict) -> SosEvent:
    row = SosEvent(**data)
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return row


async def list_sos_events(db: AsyncSession, active_only: bool = False) -> list[SosEvent]:
    stmt = select(SosEvent).order_by(SosEvent.created_at.desc()).limit(50)
    if active_only:
        stmt = select(SosEvent).where(SosEvent.status != "resolved").order_by(SosEvent.created_at.desc())
    return list((await db.execute(stmt)).scalars().all())
