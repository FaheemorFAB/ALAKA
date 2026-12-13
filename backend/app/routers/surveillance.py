from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.security import client_ip, require_admin, sos_limiter
from app.db.database import get_db
from app.db.models import GeofenceZone, Incident, SosEvent, SurveillanceNode
from app.repositories.safety_repo import (
    compute_dedup_hash,
    create_sos_event,
    haversine_km,
    list_nearby_geofences,
    list_nearby_nodes,
    list_sos_events,
    upsert_incidents,
)
from app.schemas.safety import (
    GeofenceCreate,
    GeofenceOut,
    SosCreate,
    SosOut,
    SosUpdate,
    SurveillanceNodeOut,
    TelemetryEventIn,
)
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/api/v1", tags=["Surveillance & SOS"])


@router.get("/surveillance/nodes", response_model=list[SurveillanceNodeOut])
async def get_surveillance_nodes(
    lat: float = Query(default=34.0837, ge=-90.0, le=90.0),
    lon: float = Query(default=74.7973, ge=-180.0, le=180.0),
    radius_km: float = Query(default=50.0, ge=1.0, le=500.0),
    db: AsyncSession = Depends(get_db),
) -> list[SurveillanceNodeOut]:
    rows = await list_nearby_nodes(db, lat, lon, radius_km=radius_km)
    return [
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
        for n, dist in rows
    ]


@router.post("/surveillance/telemetry", response_model=SurveillanceNodeOut, dependencies=[Depends(require_admin)])
async def ingest_telemetry(
    body: TelemetryEventIn,
    db: AsyncSession = Depends(get_db),
) -> SurveillanceNodeOut:
    now = datetime.now(timezone.utc)
    existing = (
        await db.execute(select(SurveillanceNode).where(SurveillanceNode.code == body.code))
    ).scalar_one_or_none()
    if existing:
        existing.status = body.status
        existing.crowd_density = body.crowd_density
        existing.last_event = body.last_event
        existing.lat = body.lat
        existing.lon = body.lon
        existing.city = body.city
        existing.updated_at = now
        node = existing
    else:
        node = SurveillanceNode(
            code=body.code,
            name=body.name or f"{body.city} Node {body.code}",
            node_type=body.node_type,
            city=body.city,
            lat=body.lat,
            lon=body.lon,
            status=body.status,
            crowd_density=body.crowd_density,
            last_event=body.last_event,
            updated_at=now,
        )
        db.add(node)
    await db.commit()
    await db.refresh(node)

    if body.create_incident or body.status == "alert":
        title = f"Surveillance Anomaly ({node.code}): {body.last_event}"
        await upsert_incidents(
            db,
            [
                {
                    "dedup_hash": compute_dedup_hash("surveillance", title, body.city),
                    "source_type": "surveillance",
                    "source_name": f"Edge Node {node.code}",
                    "title": title[:310],
                    "summary": f"Smart sensor {node.name} triggered telemetry status '{body.status}' (crowd density {int(body.crowd_density * 100)}%).",
                    "url": "",
                    "city": body.city,
                    "lat": body.lat,
                    "lon": body.lon,
                    "category": "unrest" if body.crowd_density > 0.8 else "advisory",
                    "severity": body.incident_severity,
                    "credibility": "verified",
                    "tourist_action": "Follow local marshal instructions and avoid congested sector.",
                    "published_at": now,
                    "expires_at": now + timedelta(hours=12),
                }
            ],
        )

    out = SurveillanceNodeOut(
        id=node.id,
        code=node.code,
        name=node.name,
        node_type=node.node_type,
        city=node.city,
        lat=node.lat,
        lon=node.lon,
        status=node.status,  # type: ignore[arg-type]
        crowd_density=node.crowd_density,
        last_event=node.last_event,
        updated_at=node.updated_at,
    )
    await ws_manager.broadcast("telemetry", out.model_dump())
    return out


@router.get("/geofences", response_model=list[GeofenceOut])
async def get_geofences(
    lat: float = Query(default=34.0837, ge=-90.0, le=90.0),
    lon: float = Query(default=74.7973, ge=-180.0, le=180.0),
    radius_km: float = Query(default=60.0, ge=1.0, le=500.0),
    db: AsyncSession = Depends(get_db),
) -> list[GeofenceOut]:
    rows = await list_nearby_geofences(db, lat, lon, radius_km=radius_km)
    return [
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
        for z, dist, inside in rows
    ]


@router.post("/geofences", response_model=GeofenceOut, dependencies=[Depends(require_admin)])
async def create_geofence(
    body: GeofenceCreate,
    db: AsyncSession = Depends(get_db),
) -> GeofenceOut:
    zone = GeofenceZone(
        name=body.name,
        city=body.city,
        zone_type=body.zone_type,
        center_lat=body.center_lat,
        center_lon=body.center_lon,
        radius_km=body.radius_km,
        advisory=body.advisory,
        active=True,
    )
    db.add(zone)
    await db.commit()
    await db.refresh(zone)
    out = GeofenceOut(
        id=zone.id,
        name=zone.name,
        city=zone.city,
        zone_type=zone.zone_type,  # type: ignore[arg-type]
        center_lat=zone.center_lat,
        center_lon=zone.center_lon,
        radius_km=zone.radius_km,
        advisory=zone.advisory,
        active=zone.active,
    )
    await ws_manager.broadcast("geofence", out.model_dump())
    return out


@router.get("/sos", response_model=list[SosOut])
async def get_sos_list(
    active_only: bool = Query(default=False),
    lat: Optional[float] = Query(default=None, ge=-90.0, le=90.0),
    lon: Optional[float] = Query(default=None, ge=-180.0, le=180.0),
    db: AsyncSession = Depends(get_db),
) -> list[SosOut]:
    rows = await list_sos_events(db, active_only=active_only)
    return [
        SosOut(
            id=r.id,
            tourist_alias=r.tourist_alias,
            city=r.city,
            lat=r.lat,
            lon=r.lon,
            message=r.message,
            status=r.status,
            created_at=r.created_at,
            distance_km=haversine_km(lat, lon, r.lat, r.lon) if (lat is not None and lon is not None) else None,
        )
        for r in rows
    ]


@router.post("/sos", response_model=SosOut, status_code=201)
async def trigger_sos(
    body: SosCreate,
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> SosOut:
    sos_limiter.check(client_ip(request))
    row = await create_sos_event(
        db,
        {
            "tourist_alias": body.tourist_alias.strip(),
            "city": body.city.strip() or "Field Location",
            "lat": body.lat,
            "lon": body.lon,
            "message": body.message.strip(),
            "status": "active",
        },
    )
    out = SosOut(
        id=row.id,
        tourist_alias=row.tourist_alias,
        city=row.city,
        lat=row.lat,
        lon=row.lon,
        message=row.message,
        status=row.status,
        created_at=row.created_at,
    )
    await ws_manager.broadcast("sos", out.model_dump())
    return out


@router.patch("/sos/{sos_id}", response_model=SosOut, dependencies=[Depends(require_admin)])
async def update_sos_status(
    sos_id: str,
    body: SosUpdate,
    db: AsyncSession = Depends(get_db),
) -> SosOut:
    row = (await db.execute(select(SosEvent).where(SosEvent.id == sos_id))).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="SOS event not found.")
    row.status = body.status
    await db.commit()
    await db.refresh(row)
    out = SosOut(
        id=row.id,
        tourist_alias=row.tourist_alias,
        city=row.city,
        lat=row.lat,
        lon=row.lon,
        message=row.message,
        status=row.status,
        created_at=row.created_at,
    )
    await ws_manager.broadcast("sos_update", out.model_dump())
    return out
