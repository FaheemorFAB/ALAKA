from datetime import datetime, timezone
import uuid
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.db.database import Base


def _uuid() -> str:
    return str(uuid.uuid4())


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Destination(Base):
    __tablename__ = "destinations"

    id: Mapped[str] = mapped_column(String(48), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(140), unique=True, index=True)
    country: Mapped[str] = mapped_column(String(80), default="India")
    country_code: Mapped[str] = mapped_column(String(8), default="IN")
    destination_type: Mapped[str] = mapped_column(String(32), default="urban")  # urban|mountain|coastal|forest|pilgrimage|historical
    center_lat: Mapped[float] = mapped_column(Float)
    center_lon: Mapped[float] = mapped_column(Float)
    emergency_contacts_json: Mapped[str] = mapped_column(Text, default="{}")
    risk_weights_json: Mapped[str] = mapped_column(Text, default="{}")
    enabled_modules_json: Mapped[str] = mapped_column(Text, default="[]")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class SafetyZone(Base):
    __tablename__ = "safety_zones"

    id: Mapped[str] = mapped_column(String(48), primary_key=True, default=_uuid)
    destination_id: Mapped[str] = mapped_column(String(48), ForeignKey("destinations.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    zone_type: Mapped[str] = mapped_column(String(24), default="safe")  # safe | moderate | restricted
    center_lat: Mapped[float] = mapped_column(Float)
    center_lon: Mapped[float] = mapped_column(Float)
    radius_km: Mapped[float] = mapped_column(Float, default=1.2)
    boundary_geojson: Mapped[str] = mapped_column(Text, default="[]")  # [[lat, lon], ...]
    risk_score: Mapped[int] = mapped_column(Integer, default=18)  # 0-29 Safe, 30-59 Moderate, 60-100 High
    risk_level: Mapped[str] = mapped_column(String(24), default="Safe")  # Safe | Moderate | High | Unknown
    explanation: Mapped[str] = mapped_column(Text, default="Baseline telemetry nominal.")
    factor_breakdown_json: Mapped[str] = mapped_column(Text, default="{}")
    manual_override_reason: Mapped[str] = mapped_column(String(300), default="")
    advisory: Mapped[str] = mapped_column(Text, default="")
    active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class CameraFeed(Base):
    __tablename__ = "cameras"

    id: Mapped[str] = mapped_column(String(48), primary_key=True, default=_uuid)
    destination_id: Mapped[str] = mapped_column(String(48), ForeignKey("destinations.id", ondelete="CASCADE"), index=True)
    zone_id: Mapped[str] = mapped_column(String(48), ForeignKey("safety_zones.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(48), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(160))
    mode: Mapped[str] = mapped_column(String(32), default="recorded_video")  # recorded_video | rtsp_stream
    stream_uri_reference: Mapped[str] = mapped_column(String(260), default="sample://bengaluru_mg_road.mp4")
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(24), default="online")  # online | alert | offline
    people_count: Mapped[int] = mapped_column(Integer, default=24)
    crowd_density: Mapped[float] = mapped_column(Float, default=0.32)
    crowd_threshold: Mapped[int] = mapped_column(Integer, default=80)
    last_event: Mapped[str] = mapped_column(String(260), default="YOLO/ByteTrack baseline nominal")
    last_heartbeat: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class RoadCondition(Base):
    __tablename__ = "road_conditions"

    id: Mapped[str] = mapped_column(String(48), primary_key=True, default=_uuid)
    destination_id: Mapped[str] = mapped_column(String(48), ForeignKey("destinations.id", ondelete="CASCADE"), index=True)
    zone_id: Mapped[str] = mapped_column(String(48), ForeignKey("safety_zones.id", ondelete="SET NULL"), nullable=True)
    road_name: Mapped[str] = mapped_column(String(180))
    status: Mapped[str] = mapped_column(String(24), default="open")  # open | congested | closed | restricted
    reason: Mapped[str] = mapped_column(String(320), default="")
    source: Mapped[str] = mapped_column(String(80), default="Traffic Police Feed")
    path_geojson: Mapped[str] = mapped_column(Text, default="[]")  # [[lat, lon], ...]
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class ManagedIncident(Base):
    __tablename__ = "managed_incidents"

    id: Mapped[str] = mapped_column(String(48), primary_key=True, default=_uuid)
    destination_id: Mapped[str] = mapped_column(String(48), ForeignKey("destinations.id", ondelete="CASCADE"), index=True)
    zone_id: Mapped[str] = mapped_column(String(48), ForeignKey("safety_zones.id", ondelete="SET NULL"), nullable=True)
    category: Mapped[str] = mapped_column(String(48), index=True)
    title: Mapped[str] = mapped_column(String(240))
    description: Mapped[str] = mapped_column(Text, default="")
    reporting_source: Mapped[str] = mapped_column(String(80), default="tourist")
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    severity: Mapped[int] = mapped_column(Integer, default=5)
    verification_status: Mapped[str] = mapped_column(String(32), default="unverified")  # unverified | under_review | verified
    status: Mapped[str] = mapped_column(String(32), default="reported", index=True)  # reported | under_review | verified | responding | resolved
    assigned_responder: Mapped[str] = mapped_column(String(120), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(String(48), primary_key=True, default=_uuid)
    actor_role: Mapped[str] = mapped_column(String(40))
    action: Mapped[str] = mapped_column(String(120))
    resource_type: Mapped[str] = mapped_column(String(60))
    resource_id: Mapped[str] = mapped_column(String(60))
    details_json: Mapped[str] = mapped_column(Text, default="{}")
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)


class Incident(Base):
    __tablename__ = "incidents"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    dedup_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    source_type: Mapped[str] = mapped_column(String(32), index=True)
    source_name: Mapped[str] = mapped_column(String(120))
    title: Mapped[str] = mapped_column(String(320))
    summary: Mapped[str] = mapped_column(Text, default="")
    url: Mapped[str] = mapped_column(String(600), default="")
    city: Mapped[str] = mapped_column(String(120), index=True)
    lat: Mapped[float] = mapped_column(Float, index=True)
    lon: Mapped[float] = mapped_column(Float, index=True)
    category: Mapped[str] = mapped_column(String(40), index=True)
    severity: Mapped[int] = mapped_column(Integer, default=3)
    credibility: Mapped[str] = mapped_column(String(24), default="corroborated")
    tourist_action: Mapped[str] = mapped_column(String(320), default="Monitor local conditions.")
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)

    __table_args__ = (
        Index("ix_incidents_lat_lon", "lat", "lon"),
    )


class GeofenceZone(Base):
    __tablename__ = "geofence_zones"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(140))
    city: Mapped[str] = mapped_column(String(120), index=True)
    zone_type: Mapped[str] = mapped_column(String(24))
    center_lat: Mapped[float] = mapped_column(Float)
    center_lon: Mapped[float] = mapped_column(Float)
    radius_km: Mapped[float] = mapped_column(Float, default=1.5)
    advisory: Mapped[str] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class SurveillanceNode(Base):
    __tablename__ = "surveillance_nodes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    code: Mapped[str] = mapped_column(String(48), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(140))
    node_type: Mapped[str] = mapped_column(String(32))
    city: Mapped[str] = mapped_column(String(120), index=True)
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    status: Mapped[str] = mapped_column(String(24), default="online")
    crowd_density: Mapped[float] = mapped_column(Float, default=0.25)
    last_event: Mapped[str] = mapped_column(String(240), default="Nominal telemetry")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class SafeZone(Base):
    __tablename__ = "safe_zones"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(160))
    facility_type: Mapped[str] = mapped_column(String(32))
    city: Mapped[str] = mapped_column(String(120), index=True)
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    phone: Mapped[str] = mapped_column(String(48), default="112")


class SosEvent(Base):
    __tablename__ = "sos_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid)
    tourist_alias: Mapped[str] = mapped_column(String(80), default="Anonymous Tourist")
    city: Mapped[str] = mapped_column(String(120), index=True)
    lat: Mapped[float] = mapped_column(Float)
    lon: Mapped[float] = mapped_column(Float)
    message: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(24), default="active", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)


class SyncCache(Base):
    __tablename__ = "sync_cache"

    cache_key: Mapped[str] = mapped_column(String(160), primary_key=True)
    payload_json: Mapped[str] = mapped_column(Text)
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
