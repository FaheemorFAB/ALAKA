from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, Field


DestinationType = Literal["urban", "mountain", "coastal", "forest", "pilgrimage", "historical"]
ZoneRiskLevel = Literal["Safe", "Moderate", "High", "Unknown"]
IncidentLifecycle = Literal["reported", "under_review", "verified", "responding", "resolved"]


class DestinationCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=140)
    country: str = Field(default="India", max_length=80)
    country_code: str = Field(default="IN", max_length=8)
    destination_type: DestinationType = "urban"
    center_lat: float = Field(..., ge=-90.0, le=90.0)
    center_lon: float = Field(..., ge=-180.0, le=180.0)
    emergency_contacts: dict[str, str] = Field(default_factory=lambda: {"police": "112", "ambulance": "108"})
    enabled_modules: list[str] = Field(default_factory=lambda: ["weather", "cv_crowd", "geofence", "roads", "sos"])


class DestinationOut(BaseModel):
    id: str
    name: str
    country: str
    country_code: str
    destination_type: DestinationType
    center_lat: float
    center_lon: float
    emergency_contacts: dict[str, str]
    risk_weights: dict[str, float]
    enabled_modules: list[str]


class SafetyZoneCreate(BaseModel):
    destination_id: str
    name: str = Field(..., min_length=2, max_length=160)
    zone_type: Literal["safe", "moderate", "restricted"]
    center_lat: float = Field(..., ge=-90.0, le=90.0)
    center_lon: float = Field(..., ge=-180.0, le=180.0)
    radius_km: float = Field(default=1.2, gt=0.05, le=50.0)
    boundary: list[list[float]] = Field(default_factory=list)
    advisory: str = Field(default="Standard destination monitoring active.")


class SafetyZoneOut(BaseModel):
    id: str
    destination_id: str
    name: str
    zone_type: Literal["safe", "moderate", "restricted"]
    center_lat: float
    center_lon: float
    radius_km: float
    boundary: list[list[float]]
    risk_score: int
    risk_level: ZoneRiskLevel
    explanation: str
    factor_breakdown: dict[str, float]
    manual_override_reason: str
    advisory: str
    active: bool
    updated_at: datetime


class ZoneOverrideIn(BaseModel):
    risk_level: ZoneRiskLevel
    risk_score: int = Field(..., ge=0, le=100)
    reason: str = Field(..., min_length=4, max_length=300)


class CameraCreate(BaseModel):
    destination_id: str
    zone_id: str
    code: str = Field(..., min_length=2, max_length=48)
    name: str = Field(..., min_length=2, max_length=160)
    mode: Literal["recorded_video", "rtsp_stream"] = "recorded_video"
    stream_uri_reference: str = Field(default="sample://bengaluru_feed.mp4", max_length=260)
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    crowd_threshold: int = Field(default=80, ge=5, le=5000)


class CameraAnalyzeIn(BaseModel):
    people_count: int = Field(..., ge=0, le=10000)
    restricted_intrusion: bool = False
    confidence: float = Field(default=0.89, ge=0.0, le=1.0)
    sample_label: str = Field(default="Recorded Video Frame Batch #12", max_length=140)


class CameraOut(BaseModel):
    id: str
    destination_id: str
    zone_id: str
    code: str
    name: str
    mode: str
    stream_uri_reference: str
    lat: float
    lon: float
    status: Literal["online", "alert", "offline"]
    people_count: int
    crowd_density: float
    crowd_threshold: int
    last_event: str
    last_heartbeat: datetime


class RoadConditionCreate(BaseModel):
    destination_id: str
    zone_id: Optional[str] = None
    road_name: str = Field(..., min_length=2, max_length=180)
    status: Literal["open", "congested", "closed", "restricted"]
    reason: str = Field(..., min_length=3, max_length=320)
    source: str = Field(default="Traffic Control", max_length=80)
    path: list[list[float]] = Field(default_factory=list)


class RoadConditionOut(BaseModel):
    id: str
    destination_id: str
    zone_id: Optional[str]
    road_name: str
    status: Literal["open", "congested", "closed", "restricted"]
    reason: str
    source: str
    path: list[list[float]]
    updated_at: datetime


class ManagedIncidentCreate(BaseModel):
    destination_id: str
    zone_id: Optional[str] = None
    category: Literal[
        "road_accident",
        "medical",
        "fire",
        "tourist_distress",
        "missing_tourist",
        "crowd_emergency",
        "natural_hazard",
        "other",
    ]
    title: str = Field(..., min_length=4, max_length=240)
    description: str = Field(default="", max_length=1200)
    reporting_source: str = Field(default="tourist", max_length=80)
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    severity: int = Field(default=5, ge=1, le=10)


class ManagedIncidentUpdate(BaseModel):
    status: IncidentLifecycle
    verification_status: Optional[Literal["unverified", "under_review", "verified"]] = None
    assigned_responder: Optional[str] = Field(default=None, max_length=120)


class ManagedIncidentOut(BaseModel):
    id: str
    destination_id: str
    zone_id: Optional[str]
    category: str
    title: str
    description: str
    reporting_source: str
    lat: float
    lon: float
    severity: int
    verification_status: str
    status: str
    assigned_responder: str
    created_at: datetime
    updated_at: datetime


class AuditLogOut(BaseModel):
    id: str
    actor_role: str
    action: str
    resource_type: str
    resource_id: str
    details_json: str
    timestamp: datetime
