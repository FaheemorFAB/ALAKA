from datetime import datetime, timedelta, timezone
import json
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.security import require_admin
from app.db.database import get_db
from app.db.models import (
    AuditLog,
    CameraFeed,
    Destination,
    ManagedIncident,
    RoadCondition,
    SafetyZone,
)
from app.repositories.safety_repo import compute_dedup_hash, upsert_incidents
from app.schemas.travelguard import (
    AuditLogOut,
    CameraAnalyzeIn,
    CameraCreate,
    CameraOut,
    DestinationCreate,
    DestinationOut,
    ManagedIncidentCreate,
    ManagedIncidentOut,
    ManagedIncidentUpdate,
    RoadConditionCreate,
    RoadConditionOut,
    SafetyZoneCreate,
    SafetyZoneOut,
    ZoneOverrideIn,
)
from app.services.risk_engine import DEFAULT_WEIGHTS, evaluate_zone_risk
from app.services.ws_manager import ws_manager

router = APIRouter(prefix="/api/v1", tags=["TravelGuard PRD Core"])


def _dest_to_out(d: Destination) -> DestinationOut:
    return DestinationOut(
        id=d.id,
        name=d.name,
        country=d.country,
        country_code=d.country_code,
        destination_type=d.destination_type,  # type: ignore[arg-type]
        center_lat=d.center_lat,
        center_lon=d.center_lon,
        emergency_contacts=json.loads(d.emergency_contacts_json or "{}"),
        risk_weights=json.loads(d.risk_weights_json or "{}") or DEFAULT_WEIGHTS,
        enabled_modules=json.loads(d.enabled_modules_json or "[]"),
    )


def _zone_to_out(z: SafetyZone) -> SafetyZoneOut:
    return SafetyZoneOut(
        id=z.id,
        destination_id=z.destination_id,
        name=z.name,
        zone_type=z.zone_type,  # type: ignore[arg-type]
        center_lat=z.center_lat,
        center_lon=z.center_lon,
        radius_km=z.radius_km,
        boundary=json.loads(z.boundary_geojson or "[]"),
        risk_score=z.risk_score,
        risk_level=z.risk_level,  # type: ignore[arg-type]
        explanation=z.explanation,
        factor_breakdown=json.loads(z.factor_breakdown_json or "{}"),
        manual_override_reason=z.manual_override_reason,
        advisory=z.advisory,
        active=z.active,
        updated_at=z.updated_at,
    )


def _cam_to_out(c: CameraFeed) -> CameraOut:
    return CameraOut(
        id=c.id,
        destination_id=c.destination_id,
        zone_id=c.zone_id,
        code=c.code,
        name=c.name,
        mode=c.mode,
        stream_uri_reference=c.stream_uri_reference,
        lat=c.lat,
        lon=c.lon,
        status=c.status,  # type: ignore[arg-type]
        people_count=c.people_count,
        crowd_density=c.crowd_density,
        crowd_threshold=c.crowd_threshold,
        last_event=c.last_event,
        last_heartbeat=c.last_heartbeat,
    )


def _road_to_out(r: RoadCondition) -> RoadConditionOut:
    return RoadConditionOut(
        id=r.id,
        destination_id=r.destination_id,
        zone_id=r.zone_id,
        road_name=r.road_name,
        status=r.status,  # type: ignore[arg-type]
        reason=r.reason,
        source=r.source,
        path=json.loads(r.path_geojson or "[]"),
        updated_at=r.updated_at,
    )


def _incident_to_out(i: ManagedIncident) -> ManagedIncidentOut:
    return ManagedIncidentOut(
        id=i.id,
        destination_id=i.destination_id,
        zone_id=i.zone_id,
        category=i.category,
        title=i.title,
        description=i.description,
        reporting_source=i.reporting_source,
        lat=i.lat,
        lon=i.lon,
        severity=i.severity,
        verification_status=i.verification_status,
        status=i.status,
        assigned_responder=i.assigned_responder,
        created_at=i.created_at,
        updated_at=i.updated_at,
    )


async def _record_audit(
    db: AsyncSession, actor_role: str, action: str, resource_type: str, resource_id: str, details: dict
) -> None:
    db.add(
        AuditLog(
            actor_role=actor_role,
            action=action,
            resource_type=resource_type,
            resource_id=resource_id,
            details_json=json.dumps(details),
        )
    )
    await db.commit()


@router.get("/destinations", response_model=list[DestinationOut])
async def list_destinations(db: AsyncSession = Depends(get_db)) -> list[DestinationOut]:
    rows = (await db.execute(select(Destination).order_by(Destination.name))).scalars().all()
    return [_dest_to_out(d) for d in rows]


@router.post("/destinations", response_model=DestinationOut, status_code=201, dependencies=[Depends(require_admin)])
async def create_destination(body: DestinationCreate, db: AsyncSession = Depends(get_db)) -> DestinationOut:
    existing = (await db.execute(select(Destination).where(Destination.name == body.name))).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="Destination already exists.")
    dest = Destination(
        name=body.name,
        country=body.country,
        country_code=body.country_code,
        destination_type=body.destination_type,
        center_lat=body.center_lat,
        center_lon=body.center_lon,
        emergency_contacts_json=json.dumps(body.emergency_contacts),
        risk_weights_json=json.dumps(DEFAULT_WEIGHTS),
        enabled_modules_json=json.dumps(body.enabled_modules),
    )
    db.add(dest)
    await db.commit()
    await db.refresh(dest)
    await _record_audit(db, "admin", "create_destination", "destination", dest.id, {"name": dest.name})
    return _dest_to_out(dest)


@router.get("/destinations/{destination_id}/zones", response_model=list[SafetyZoneOut])
async def get_destination_zones(destination_id: str, db: AsyncSession = Depends(get_db)) -> list[SafetyZoneOut]:
    rows = (
        await db.execute(select(SafetyZone).where(SafetyZone.destination_id == destination_id))
    ).scalars().all()
    return [_zone_to_out(z) for z in rows]


@router.post("/zones", response_model=SafetyZoneOut, status_code=201, dependencies=[Depends(require_admin)])
async def create_safety_zone(body: SafetyZoneCreate, db: AsyncSession = Depends(get_db)) -> SafetyZoneOut:
    dest = (await db.execute(select(Destination).where(Destination.id == body.destination_id))).scalar_one_or_none()
    if not dest:
        raise HTTPException(status_code=404, detail="Destination not found.")
    score, level, breakdown, explanation = evaluate_zone_risk(
        crowd_density=0.25 if body.zone_type == "safe" else 0.55,
        weather_hazard_level="low",
        road_status="open" if body.zone_type == "safe" else "congested",
        active_incident_severity=1 if body.zone_type == "safe" else 4,
        is_restricted_zone=(body.zone_type == "restricted"),
    )
    zone = SafetyZone(
        destination_id=body.destination_id,
        name=body.name,
        zone_type=body.zone_type,
        center_lat=body.center_lat,
        center_lon=body.center_lon,
        radius_km=body.radius_km,
        boundary_geojson=json.dumps(body.boundary),
        risk_score=score,
        risk_level=level,
        explanation=explanation,
        factor_breakdown_json=json.dumps(breakdown),
        advisory=body.advisory,
        active=True,
    )
    db.add(zone)
    await db.commit()
    await db.refresh(zone)
    await _record_audit(db, "admin", "create_zone", "safety_zone", zone.id, {"name": zone.name})
    out = _zone_to_out(zone)
    await ws_manager.broadcast("risk_update", out.model_dump())
    return out


@router.get("/risk/zones", response_model=list[SafetyZoneOut])
async def list_risk_zones(
    city: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> list[SafetyZoneOut]:
    if city:
        dest = (await db.execute(select(Destination).where(Destination.name.ilike(city.strip())))).scalar_one_or_none()
        if not dest:
            return []
        rows = (await db.execute(select(SafetyZone).where(SafetyZone.destination_id == dest.id))).scalars().all()
    else:
        rows = (await db.execute(select(SafetyZone))).scalars().all()
    return [_zone_to_out(z) for z in rows]


@router.patch("/risk/zones/{zone_id}/override", response_model=SafetyZoneOut, dependencies=[Depends(require_admin)])
async def override_zone_risk(
    zone_id: str,
    body: ZoneOverrideIn,
    db: AsyncSession = Depends(get_db),
) -> SafetyZoneOut:
    zone = (await db.execute(select(SafetyZone).where(SafetyZone.id == zone_id))).scalar_one_or_none()
    if not zone:
        raise HTTPException(status_code=404, detail="Safety zone not found.")
    zone.risk_level = body.risk_level
    zone.risk_score = body.risk_score
    zone.manual_override_reason = body.reason
    zone.explanation = f"Manual authority override ({body.risk_level}, {body.risk_score}/100): {body.reason}"
    zone.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(zone)
    await _record_audit(db, "admin", "override_zone_risk", "safety_zone", zone.id, body.model_dump())
    out = _zone_to_out(zone)
    await ws_manager.broadcast("risk_update", out.model_dump())
    return out


@router.get("/map/live")
async def get_live_map_bundle(
    city: str = Query(default="Bengaluru"),
    db: AsyncSession = Depends(get_db),
) -> dict:
    dest = (await db.execute(select(Destination).where(Destination.name.ilike(city.strip())))).scalar_one_or_none()
    if not dest:
        return {
            "destination": None,
            "zones": [],
            "cameras": [],
            "road_conditions": [],
            "managed_incidents": [],
        }
    zones = (await db.execute(select(SafetyZone).where(SafetyZone.destination_id == dest.id))).scalars().all()
    cams = (await db.execute(select(CameraFeed).where(CameraFeed.destination_id == dest.id))).scalars().all()
    roads = (await db.execute(select(RoadCondition).where(RoadCondition.destination_id == dest.id))).scalars().all()
    incidents = (
        await db.execute(
            select(ManagedIncident)
            .where(ManagedIncident.destination_id == dest.id)
            .order_by(ManagedIncident.created_at.desc())
            .limit(40)
        )
    ).scalars().all()
    return {
        "destination": _dest_to_out(dest).model_dump(),
        "zones": [_zone_to_out(z).model_dump() for z in zones],
        "cameras": [_cam_to_out(c).model_dump() for c in cams],
        "road_conditions": [_road_to_out(r).model_dump() for r in roads],
        "managed_incidents": [_incident_to_out(i).model_dump() for i in incidents],
    }


@router.get("/incidents", response_model=list[ManagedIncidentOut])
async def list_managed_incidents(
    destination_id: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> list[ManagedIncidentOut]:
    stmt = select(ManagedIncident).order_by(ManagedIncident.created_at.desc()).limit(60)
    if destination_id:
        stmt = stmt.where(ManagedIncident.destination_id == destination_id)
    rows = (await db.execute(stmt)).scalars().all()
    return [_incident_to_out(r) for r in rows]


@router.post("/incidents", response_model=ManagedIncidentOut, status_code=201)
async def create_managed_incident(
    body: ManagedIncidentCreate,
    db: AsyncSession = Depends(get_db),
) -> ManagedIncidentOut:
    now = datetime.now(timezone.utc)
    inc = ManagedIncident(
        destination_id=body.destination_id,
        zone_id=body.zone_id,
        category=body.category,
        title=body.title,
        description=body.description,
        reporting_source=body.reporting_source,
        lat=body.lat,
        lon=body.lon,
        severity=body.severity,
        verification_status="unverified",
        status="reported",
        created_at=now,
        updated_at=now,
    )
    db.add(inc)
    await db.commit()
    await db.refresh(inc)
    out = _incident_to_out(inc)
    await ws_manager.broadcast("incident_update", out.model_dump())
    return out


@router.patch("/incidents/{incident_id}", response_model=ManagedIncidentOut, dependencies=[Depends(require_admin)])
async def update_managed_incident(
    incident_id: str,
    body: ManagedIncidentUpdate,
    db: AsyncSession = Depends(get_db),
) -> ManagedIncidentOut:
    inc = (await db.execute(select(ManagedIncident).where(ManagedIncident.id == incident_id))).scalar_one_or_none()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found.")
    inc.status = body.status
    if body.verification_status:
        inc.verification_status = body.verification_status
    elif body.status in ("verified", "responding", "resolved"):
        inc.verification_status = "verified"
    if body.assigned_responder is not None:
        inc.assigned_responder = body.assigned_responder
    inc.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(inc)
    await _record_audit(db, "operator", "update_incident", "incident", inc.id, body.model_dump())
    out = _incident_to_out(inc)
    await ws_manager.broadcast("incident_update", out.model_dump())
    return out


@router.post("/road-conditions", response_model=RoadConditionOut, status_code=201, dependencies=[Depends(require_admin)])
async def create_road_condition(
    body: RoadConditionCreate,
    db: AsyncSession = Depends(get_db),
) -> RoadConditionOut:
    road = RoadCondition(
        destination_id=body.destination_id,
        zone_id=body.zone_id,
        road_name=body.road_name,
        status=body.status,
        reason=body.reason,
        source=body.source,
        path_geojson=json.dumps(body.path),
    )
    db.add(road)
    await db.commit()
    await db.refresh(road)
    if body.zone_id:
        zone = (await db.execute(select(SafetyZone).where(SafetyZone.id == body.zone_id))).scalar_one_or_none()
        if zone:
            score, level, breakdown, explanation = evaluate_zone_risk(
                crowd_density=0.45,
                weather_hazard_level="low",
                road_status=body.status,
                active_incident_severity=6 if body.status in ("closed", "restricted") else 3,
                is_restricted_zone=(zone.zone_type == "restricted"),
            )
            zone.risk_score = score
            zone.risk_level = level
            zone.factor_breakdown_json = json.dumps(breakdown)
            zone.explanation = explanation
            zone.updated_at = datetime.now(timezone.utc)
            await db.commit()
    await _record_audit(db, "operator", "report_road_condition", "road_condition", road.id, {"road_name": road.road_name, "status": road.status})
    out = _road_to_out(road)
    await ws_manager.broadcast("road_update", out.model_dump())
    return out


@router.post("/cameras", response_model=CameraOut, status_code=201, dependencies=[Depends(require_admin)])
async def register_camera(body: CameraCreate, db: AsyncSession = Depends(get_db)) -> CameraOut:
    cam = CameraFeed(
        destination_id=body.destination_id,
        zone_id=body.zone_id,
        code=body.code,
        name=body.name,
        mode=body.mode,
        stream_uri_reference=body.stream_uri_reference,
        lat=body.lat,
        lon=body.lon,
        crowd_threshold=body.crowd_threshold,
    )
    db.add(cam)
    await db.commit()
    await db.refresh(cam)
    await _record_audit(db, "admin", "register_camera", "camera", cam.id, {"code": cam.code})
    return _cam_to_out(cam)


@router.get("/cameras/{camera_id}/status", response_model=CameraOut)
async def get_camera_status(camera_id: str, db: AsyncSession = Depends(get_db)) -> CameraOut:
    cam = (await db.execute(select(CameraFeed).where(CameraFeed.id == camera_id))).scalar_one_or_none()
    if not cam:
        raise HTTPException(status_code=404, detail="Camera not found.")
    return _cam_to_out(cam)


@router.post("/cameras/{camera_id}/analyze", response_model=CameraOut, dependencies=[Depends(require_admin)])
async def analyze_camera_batch(
    camera_id: str,
    body: CameraAnalyzeIn,
    db: AsyncSession = Depends(get_db),
) -> CameraOut:
    """Mode A/B CV detection endpoint: evaluates YOLO/ByteTrack people count & polygon intrusion."""
    cam = (await db.execute(select(CameraFeed).where(CameraFeed.id == camera_id))).scalar_one_or_none()
    if not cam:
        raise HTTPException(status_code=404, detail="Camera not found.")

    now = datetime.now(timezone.utc)
    density = min(1.0, round(body.people_count / max(1, cam.crowd_threshold), 2))
    threshold_breach = body.people_count >= cam.crowd_threshold
    is_alert = threshold_breach or body.restricted_intrusion

    cam.people_count = body.people_count
    cam.crowd_density = density
    cam.status = "alert" if is_alert else "online"
    cam.last_heartbeat = now
    event_desc = (
        f"Restricted polygon intrusion + {body.people_count} persons ({int(body.confidence * 100)}% conf)"
        if body.restricted_intrusion
        else f"{body.sample_label}: {body.people_count} persons detected (threshold {cam.crowd_threshold})"
    )
    cam.last_event = event_desc
    await db.commit()
    await db.refresh(cam)

    zone = (await db.execute(select(SafetyZone).where(SafetyZone.id == cam.zone_id))).scalar_one_or_none()
    if zone:
        score, level, breakdown, explanation = evaluate_zone_risk(
            crowd_density=density,
            weather_hazard_level="low",
            road_status="congested" if threshold_breach else "open",
            active_incident_severity=8 if body.restricted_intrusion else (6 if threshold_breach else 2),
            is_restricted_zone=(zone.zone_type == "restricted" or body.restricted_intrusion),
        )
        zone.risk_score = score
        zone.risk_level = level
        zone.factor_breakdown_json = json.dumps(breakdown)
        zone.explanation = explanation
        zone.updated_at = now
        await db.commit()

    if is_alert:
        dest = (await db.execute(select(Destination).where(Destination.id == cam.destination_id))).scalar_one_or_none()
        city_name = dest.name if dest else "Bengaluru"
        inc = ManagedIncident(
            destination_id=cam.destination_id,
            zone_id=cam.zone_id,
            category="crowd_emergency" if threshold_breach else "other",
            title=f"CV Alert [{cam.code}]: {'Restricted Intrusion' if body.restricted_intrusion else 'Crowd Threshold Exceeded'}",
            description=event_desc + " (AI-observed; awaiting human verification)",
            reporting_source="cv_yolo",
            lat=cam.lat,
            lon=cam.lon,
            severity=8 if body.restricted_intrusion else 6,
            verification_status="under_review",
            status="under_review",
            created_at=now,
            updated_at=now,
        )
        db.add(inc)
        await upsert_incidents(
            db,
            [
                {
                    "dedup_hash": compute_dedup_hash("surveillance", inc.title, city_name),
                    "source_type": "surveillance",
                    "source_name": f"CV Node {cam.code}",
                    "title": inc.title[:310],
                    "summary": event_desc,
                    "url": "",
                    "city": city_name,
                    "lat": cam.lat,
                    "lon": cam.lon,
                    "category": "unrest" if threshold_breach else "advisory",
                    "severity": inc.severity,
                    "credibility": "corroborated",
                    "tourist_action": "Follow crowd diversion signs and avoid congested sector.",
                    "published_at": now,
                    "expires_at": now + timedelta(hours=8),
                }
            ],
        )

    await _record_audit(db, "operator", "cv_analyze", "camera", cam.id, {"people_count": body.people_count, "alert": is_alert})
    out = _cam_to_out(cam)
    await ws_manager.broadcast("camera_status", out.model_dump())
    return out


@router.get("/audit-logs", response_model=list[AuditLogOut], dependencies=[Depends(require_admin)])
async def get_audit_logs(db: AsyncSession = Depends(get_db)) -> list[AuditLogOut]:
    rows = (await db.execute(select(AuditLog).order_by(AuditLog.timestamp.desc()).limit(50))).scalars().all()
    return [
        AuditLogOut(
            id=r.id,
            actor_role=r.actor_role,
            action=r.action,
            resource_type=r.resource_type,
            resource_id=r.resource_id,
            details_json=r.details_json,
            timestamp=r.timestamp,
        )
        for r in rows
    ]
