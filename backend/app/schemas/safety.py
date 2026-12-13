from datetime import datetime
from typing import Literal, Optional
from pydantic import BaseModel, Field


class GeoPoint(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    city: str = ""
    display_name: str = ""
    country_code: str = ""


class WeatherSnapshot(BaseModel):
    temperature_c: Optional[float] = None
    wind_speed_kmh: Optional[float] = None
    wind_gusts_kmh: Optional[float] = None
    precipitation_mm: Optional[float] = None
    weather_code: Optional[int] = None
    condition_label: str = "Unavailable"
    hazard_level: Literal["low", "moderate", "high", "severe"] = "low"
    advisory: str = "Weather data nominal."


class IncidentOut(BaseModel):
    id: str
    source_type: str
    source_name: str
    title: str
    summary: str
    url: str
    city: str
    lat: float
    lon: float
    distance_km: Optional[float] = None
    category: str
    severity: int
    credibility: str
    tourist_action: str
    published_at: datetime


class GeofenceOut(BaseModel):
    id: str
    name: str
    city: str
    zone_type: Literal["safe", "caution", "restricted"]
    center_lat: float
    center_lon: float
    radius_km: float
    advisory: str
    active: bool
    distance_km: Optional[float] = None
    is_inside: bool = False


class GeofenceCreate(BaseModel):
    name: str = Field(..., min_length=3, max_length=140)
    city: str = Field(..., min_length=2, max_length=120)
    zone_type: Literal["safe", "caution", "restricted"]
    center_lat: float = Field(..., ge=-90.0, le=90.0)
    center_lon: float = Field(..., ge=-180.0, le=180.0)
    radius_km: float = Field(..., gt=0.05, le=100.0)
    advisory: str = Field(..., min_length=5, max_length=600)


class SurveillanceNodeOut(BaseModel):
    id: str
    code: str
    name: str
    node_type: str
    city: str
    lat: float
    lon: float
    status: Literal["online", "alert", "offline"]
    crowd_density: float
    last_event: str
    updated_at: datetime
    distance_km: Optional[float] = None


class TelemetryEventIn(BaseModel):
    code: str = Field(..., min_length=2, max_length=48)
    name: Optional[str] = Field(default=None, max_length=140)
    node_type: Literal["cctv_ai", "road_beacon", "weather_iot", "crowd_sensor"] = "cctv_ai"
    city: str = Field(..., min_length=2, max_length=120)
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    status: Literal["online", "alert", "offline"] = "online"
    crowd_density: float = Field(default=0.3, ge=0.0, le=1.0)
    last_event: str = Field(..., min_length=3, max_length=240)
    create_incident: bool = False
    incident_severity: int = Field(default=6, ge=1, le=10)


class SafeZoneOut(BaseModel):
    id: str
    name: str
    facility_type: str
    city: str
    lat: float
    lon: float
    phone: str
    distance_km: Optional[float] = None


class SosCreate(BaseModel):
    tourist_alias: str = Field(default="Tourist User", min_length=1, max_length=80)
    city: str = Field(default="Unknown", max_length=120)
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    message: str = Field(..., min_length=3, max_length=800)


class SosUpdate(BaseModel):
    status: Literal["active", "dispatched", "resolved"]


class SosOut(BaseModel):
    id: str
    tourist_alias: str
    city: str
    lat: float
    lon: float
    message: str
    status: str
    created_at: datetime
    distance_km: Optional[float] = None


class SafetyOverviewOut(BaseModel):
    location: GeoPoint
    safety_score: int = Field(..., ge=0, le=100)
    risk_level: Literal["Safe", "Caution", "Elevated", "Critical"]
    ai_brief: str
    active_sources: list[str]
    weather: WeatherSnapshot
    incidents: list[IncidentOut]
    geofences: list[GeofenceOut]
    surveillance_nodes: list[SurveillanceNodeOut]
    safe_zones: list[SafeZoneOut]
    active_sos_count: int
    synced_at: datetime


class VerifyClaimIn(BaseModel):
    claim: str = Field(..., min_length=4, max_length=2000)
    city: str = Field(default="", max_length=120)
    lat: Optional[float] = Field(default=None, ge=-90.0, le=90.0)
    lon: Optional[float] = Field(default=None, ge=-180.0, le=180.0)


class VerifyHeadlineRef(BaseModel):
    title: str
    source: str
    url: str
    published_at: str


class VerifyClaimOut(BaseModel):
    verdict: Literal["VERIFIED", "UNVERIFIED", "MISLEADING", "CAUTION"]
    confidence: int = Field(..., ge=0, le=100)
    provider: Literal["gemini", "deterministic"]
    summary: str
    recommended_action: str
    evidence: list[VerifyHeadlineRef]
