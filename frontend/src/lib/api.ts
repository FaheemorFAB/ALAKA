import type {
  AuditLogItem,
  CameraFeed,
  DestinationProfile,
  IncidentLifecycle,
  LiveMapBundle,
  ManagedIncident,
  PrdSafetyZone,
  RoadCondition,
  SafetyOverview,
  SosEvent,
  SurveillanceNode,
  VerifyClaimResponse,
  ZoneRiskLevel,
} from "./types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export function getWsUrl(): string {
  if (process.env.NEXT_PUBLIC_WS_BASE_URL) {
    return `${process.env.NEXT_PUBLIC_WS_BASE_URL}/ws/monitoring`;
  }
  if (typeof window !== "undefined") {
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    return `${proto}://localhost:8000/ws/monitoring`;
  }
  return "ws://localhost:8000/ws/monitoring";
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.detail || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export async function fetchSafetyOverview(params: {
  city?: string;
  lat?: number;
  lon?: number;
  radius_km?: number;
  refresh?: boolean;
}): Promise<SafetyOverview> {
  const qs = new URLSearchParams();
  if (params.lat !== undefined && params.lon !== undefined) {
    qs.set("lat", String(params.lat));
    qs.set("lon", String(params.lon));
  }
  if (params.city) qs.set("city", params.city);
  if (params.radius_km) qs.set("radius_km", String(params.radius_km));
  if (params.refresh) qs.set("refresh", "true");
  return requestJson<SafetyOverview>(`/api/v1/safety/overview?${qs.toString()}`);
}

export async function fetchDestinations(): Promise<DestinationProfile[]> {
  return requestJson<DestinationProfile[]>("/api/v1/destinations");
}

export async function fetchLiveMapBundle(city: string): Promise<LiveMapBundle> {
  return requestJson<LiveMapBundle>(`/api/v1/map/live?city=${encodeURIComponent(city)}`);
}

export async function createManagedIncident(payload: {
  destination_id: string;
  zone_id?: string | null;
  category: string;
  title: string;
  description: string;
  reporting_source: string;
  lat: number;
  lon: number;
  severity: number;
}): Promise<ManagedIncident> {
  return requestJson<ManagedIncident>("/api/v1/incidents", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateManagedIncident(
  id: string,
  payload: { status: IncidentLifecycle; assigned_responder?: string },
  adminKey: string
): Promise<ManagedIncident> {
  return requestJson<ManagedIncident>(`/api/v1/incidents/${id}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${adminKey}` },
    body: JSON.stringify(payload),
  });
}

export async function analyzeCameraBatch(
  cameraId: string,
  payload: { people_count: number; restricted_intrusion: boolean; confidence: number; sample_label: string },
  adminKey: string
): Promise<CameraFeed> {
  return requestJson<CameraFeed>(`/api/v1/cameras/${cameraId}/analyze`, {
    method: "POST",
    headers: { Authorization: `Bearer ${adminKey}` },
    body: JSON.stringify(payload),
  });
}

export async function overrideZoneRisk(
  zoneId: string,
  payload: { risk_level: ZoneRiskLevel; risk_score: number; reason: string },
  adminKey: string
): Promise<PrdSafetyZone> {
  return requestJson<PrdSafetyZone>(`/api/v1/risk/zones/${zoneId}/override`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${adminKey}` },
    body: JSON.stringify(payload),
  });
}

export async function createRoadCondition(
  payload: {
    destination_id: string;
    zone_id?: string | null;
    road_name: string;
    status: "open" | "congested" | "closed" | "restricted";
    reason: string;
    source: string;
    path: number[][];
  },
  adminKey: string
): Promise<RoadCondition> {
  return requestJson<RoadCondition>("/api/v1/road-conditions", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminKey}` },
    body: JSON.stringify(payload),
  });
}

export async function fetchAuditLogs(adminKey: string): Promise<AuditLogItem[]> {
  return requestJson<AuditLogItem[]>("/api/v1/audit-logs", {
    headers: { Authorization: `Bearer ${adminKey}` },
  });
}

export async function verifySafetyClaim(payload: {
  claim: string;
  city?: string;
  lat?: number;
  lon?: number;
}): Promise<VerifyClaimResponse> {
  return requestJson<VerifyClaimResponse>("/api/v1/safety/verify", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function triggerSosBeacon(payload: {
  tourist_alias: string;
  city: string;
  lat: number;
  lon: number;
  message: string;
}): Promise<SosEvent> {
  return requestJson<SosEvent>("/api/v1/sos", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchSosList(lat?: number, lon?: number): Promise<SosEvent[]> {
  const qs = new URLSearchParams();
  if (lat !== undefined && lon !== undefined) {
    qs.set("lat", String(lat));
    qs.set("lon", String(lon));
  }
  return requestJson<SosEvent[]>(`/api/v1/sos?${qs.toString()}`);
}

export async function updateSosStatus(
  id: string,
  status: "active" | "dispatched" | "resolved",
  adminKey: string
): Promise<SosEvent> {
  return requestJson<SosEvent>(`/api/v1/sos/${id}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${adminKey}` },
    body: JSON.stringify({ status }),
  });
}

export async function pushTelemetryEvent(
  payload: {
    code: string;
    name?: string;
    node_type: "cctv_ai" | "road_beacon" | "weather_iot" | "crowd_sensor";
    city: string;
    lat: number;
    lon: number;
    status: "online" | "alert" | "offline";
    crowd_density: number;
    last_event: string;
    create_incident: boolean;
    incident_severity: number;
  },
  adminKey: string
): Promise<SurveillanceNode> {
  return requestJson<SurveillanceNode>("/api/v1/surveillance/telemetry", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminKey}` },
    body: JSON.stringify(payload),
  });
}
