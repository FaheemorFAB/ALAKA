export type RiskLevel = "Safe" | "Caution" | "Elevated" | "Critical";
export type ZoneRiskLevel = "Safe" | "Moderate" | "High" | "Unknown";
export type HazardLevel = "low" | "moderate" | "high" | "severe";
export type ZoneType = "safe" | "caution" | "restricted";
export type NodeStatus = "online" | "alert" | "offline";
export type IncidentLifecycle = "reported" | "under_review" | "verified" | "responding" | "resolved";

export interface GeoPoint {
  lat: number;
  lon: number;
  city: string;
  display_name: string;
  country_code: string;
}

export interface WeatherSnapshot {
  temperature_c: number | null;
  wind_speed_kmh: number | null;
  wind_gusts_kmh: number | null;
  precipitation_mm: number | null;
  weather_code: number | null;
  condition_label: string;
  hazard_level: HazardLevel;
  advisory: string;
}

export interface Incident {
  id: string;
  source_type: string;
  source_name: string;
  title: string;
  summary: string;
  url: string;
  city: string;
  lat: number;
  lon: number;
  distance_km: number | null;
  category: string;
  severity: number;
  credibility: string;
  tourist_action: string;
  published_at: string;
}

export interface GeofenceZone {
  id: string;
  name: string;
  city: string;
  zone_type: ZoneType;
  center_lat: number;
  center_lon: number;
  radius_km: number;
  advisory: string;
  active: boolean;
  distance_km: number | null;
  is_inside: boolean;
}

export interface SurveillanceNode {
  id: string;
  code: string;
  name: string;
  node_type: string;
  city: string;
  lat: number;
  lon: number;
  status: NodeStatus;
  crowd_density: number;
  last_event: string;
  updated_at: string;
  distance_km: number | null;
}

export interface SafeZone {
  id: string;
  name: string;
  facility_type: string;
  city: string;
  lat: number;
  lon: number;
  phone: string;
  distance_km: number | null;
}

export interface SosEvent {
  id: string;
  tourist_alias: string;
  city: string;
  lat: number;
  lon: number;
  message: string;
  status: "active" | "dispatched" | "resolved";
  created_at: string;
  distance_km?: number | null;
}

export interface SafetyOverview {
  location: GeoPoint;
  safety_score: number;
  risk_level: RiskLevel;
  ai_brief: string;
  active_sources: string[];
  weather: WeatherSnapshot;
  incidents: Incident[];
  geofences: GeofenceZone[];
  surveillance_nodes: SurveillanceNode[];
  safe_zones: SafeZone[];
  active_sos_count: number;
  synced_at: string;
}

export interface DestinationProfile {
  id: string;
  name: string;
  country: string;
  country_code: string;
  destination_type: string;
  center_lat: number;
  center_lon: number;
  emergency_contacts: Record<string, string>;
  risk_weights: Record<string, number>;
  enabled_modules: string[];
}

export interface PrdSafetyZone {
  id: string;
  destination_id: string;
  name: string;
  zone_type: "safe" | "moderate" | "restricted";
  center_lat: number;
  center_lon: number;
  radius_km: number;
  boundary: number[][];
  risk_score: number;
  risk_level: ZoneRiskLevel;
  explanation: string;
  factor_breakdown: Record<string, number>;
  manual_override_reason: string;
  advisory: string;
  active: boolean;
  updated_at: string;
}

export interface CameraFeed {
  id: string;
  destination_id: string;
  zone_id: string;
  code: string;
  name: string;
  mode: string;
  stream_uri_reference: string;
  lat: number;
  lon: number;
  status: NodeStatus;
  people_count: number;
  crowd_density: number;
  crowd_threshold: number;
  last_event: string;
  last_heartbeat: string;
}

export interface RoadCondition {
  id: string;
  destination_id: string;
  zone_id: string | null;
  road_name: string;
  status: "open" | "congested" | "closed" | "restricted";
  reason: string;
  source: string;
  path: number[][];
  updated_at: string;
}

export interface ManagedIncident {
  id: string;
  destination_id: string;
  zone_id: string | null;
  category: string;
  title: string;
  description: string;
  reporting_source: string;
  lat: number;
  lon: number;
  severity: number;
  verification_status: string;
  status: IncidentLifecycle;
  assigned_responder: string;
  created_at: string;
  updated_at: string;
}

export interface LiveMapBundle {
  destination: DestinationProfile | null;
  zones: PrdSafetyZone[];
  cameras: CameraFeed[];
  road_conditions: RoadCondition[];
  managed_incidents: ManagedIncident[];
}

export interface AuditLogItem {
  id: string;
  actor_role: string;
  action: string;
  resource_type: string;
  resource_id: string;
  details_json: string;
  timestamp: string;
}

export interface VerifyHeadlineRef {
  title: string;
  source: string;
  url: string;
  published_at: string;
}

export interface VerifyClaimResponse {
  verdict: "VERIFIED" | "UNVERIFIED" | "MISLEADING" | "CAUTION";
  confidence: number;
  provider: "gemini" | "deterministic";
  summary: string;
  recommended_action: string;
  evidence: VerifyHeadlineRef[];
}

export interface LiveAlertMessage {
  type: "incident" | "sos" | "sos_update" | "telemetry" | "geofence" | "risk_update" | "camera_status" | "incident_update" | "road_update";
  payload: Record<string, unknown>;
}
