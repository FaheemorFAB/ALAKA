# TravelGuard — Implementation-Ready Technical Specification (v1.0)

> **Product:** TravelGuard — AI-Powered Universal Tourist Safety & Real-Time Surveillance Platform  
> **Initial Pilot:** Bengaluru, India (Extensible to Kashmir, Goa, Manali, Varanasi, Ooty)  
> **Architecture:** Modular Monolith (FastAPI + SQLite/PostGIS-compatible spatial layer + Next.js/React + Leaflet + Three.js + GSAP)

---

## 1. Unified Event Intelligence & System Architecture

Rather than building seven isolated features, TravelGuard normalizes every signal—weather hazards, CCTV/crowd analytics, GPS geofence entries, road closures, local news, and tourist SOS—into a **standardized Geographical Event** (`live_events`) evaluated by a single deterministic, explainable **Risk Engine** (`risk_assessments`).

```mermaid
flowchart TB
    subgraph Clients ["Client Layer (Next.js App Router + TypeScript)"]
        TA["Tourist Safety App\n(Map-First Google-Maps UX, SOS, Route Advisories)"]
        AD["Authority Monitoring Dashboard\n(Live Map, Incident Lifecycle, Cameras, Audit Logs)"]
    end

    subgraph API ["FastAPI Application Layer (/api/v1 & /ws/monitoring)"]
        AUTH["JWT / Bearer RBAC\n(Tourist, Operator, Responder, Admin)"]
        ROUTES["REST Routers\nDestinations · Zones · Map · Events · Incidents · Cameras · SOS"]
        WS["WebSocket Broadcast Hub (/ws/monitoring)"]
    end

    subgraph Intelligence ["Core Intelligence & Ingestion"]
        RE["Deterministic Explainable Risk Engine\nRz = Σ(wi * si) · 0-29 Safe · 30-59 Moderate · 60-100 High"]
        CV["Video Analytics Worker (Mode A & B)\nYOLO + ByteTrack + OpenCV + Supervision"]
        EXT["External Feeds (Max 5 APIs)\nNominatim · Google News RSS · Open-Meteo · USGS · Gemini (Opt)"]
    end

    subgraph Storage ["Persistence Layer (SQLite WAL / PostGIS Ready)"]
        DB[("travelguard.db\ndestinations, safety_zones, cameras,\nlive_events, risk_assessments, incidents,\nroad_conditions, sos_events, audit_logs")]
    end

    TA <-->|HTTPS / JSON| ROUTES
    AD <-->|HTTPS / JSON| ROUTES
    TA <-->|WS| WS
    AD <-->|WS| WS
    ROUTES --> AUTH
    ROUTES --> RE
    CV -->|Standardized Event| RE
    EXT -->|Standardized Event| RE
    RE -->|Update Zone Score & Explain| DB
    RE -->|Broadcast < 5s| WS
```

---

## 2. Database ER Diagram (SQLite WAL / PostGIS-Compatible)

All spatial polygons (`boundary_geojson`) are stored as GeoJSON polygon strings in SQLite with bounding-box + Haversine/ray-casting point-in-polygon evaluation, structured so migrating to PostgreSQL + PostGIS `GEOMETRY(Polygon, 4326)` requires only column-type mapping.

```mermaid
erDiagram
    USERS ||--o{ AUDIT_LOGS : performs
    DESTINATIONS ||--|{ SAFETY_ZONES : contains
    DESTINATIONS ||--o{ INCIDENTS : scopes
    SAFETY_ZONES ||--o{ CAMERAS : monitors
    SAFETY_ZONES ||--o{ LIVE_EVENTS : receives
    SAFETY_ZONES ||--o{ RISK_ASSESSMENTS : evaluates
    SAFETY_ZONES ||--o{ WEATHER_OBSERVATIONS : tracks
    SAFETY_ZONES ||--o{ ROAD_CONDITIONS : affects
    INCIDENTS ||--o{ INCIDENT_UPDATES : logs
    USERS ||--o{ TOURIST_SESSIONS : consents
    TOURIST_SESSIONS ||--o{ LOCATION_UPDATES : emits

    USERS {
        string id PK
        string email UK
        string password_hash
        string role "tourist|operator|responder|admin"
        string assigned_destination_id FK
        string status "active|disabled"
    }
    DESTINATIONS {
        string id PK
        string name
        string destination_type "urban|mountain|coastal|forest|pilgrimage|historical"
        float center_lat
        float center_lon
        text boundary_geojson
        text emergency_contacts_json
        text risk_weights_json
        text enabled_modules_json
    }
    SAFETY_ZONES {
        string id PK
        string destination_id FK
        string name
        string zone_type "safe|moderate|restricted"
        float center_lat
        float center_lon
        float radius_km
        text boundary_geojson
        int risk_score "0 to 100"
        string risk_level "Safe|Moderate|High|Unknown"
        string manual_override_reason
        boolean active
    }
    CAMERAS {
        string id PK
        string zone_id FK
        string code UK
        string name
        string mode "recorded_video|rtsp_stream"
        string stream_uri_reference
        float lat
        float lon
        string status "online|alert|offline"
        int people_count
        float crowd_density "0.0 to 1.0"
        int crowd_threshold
        datetime last_heartbeat
    }
    LIVE_EVENTS {
        string id PK
        string zone_id FK
        string event_type "crowd|intrusion|weather|seismic|news|road|sos"
        string source "cv_yolo|open_meteo|usgs|google_news|gps_geofence|operator"
        string observation_tier "ai_observed|external_reported|human_verified"
        float confidence "0.0 to 1.0"
        int severity "0 to 100"
        text payload_json
        datetime observed_at
        datetime expires_at
    }
    RISK_ASSESSMENTS {
        string id PK
        string zone_id FK
        int score "0 to 100"
        string risk_level "Safe|Moderate|High|Unknown"
        text explanation
        text factor_breakdown_json
        float uncertainty "0.0 to 1.0"
        datetime computed_at
    }
    INCIDENTS {
        string id PK
        string destination_id FK
        string zone_id FK
        string category "road_accident|medical|fire|tourist_distress|missing_tourist|crowd_emergency|natural_hazard|other"
        string title
        text description
        string reporting_source
        float lat
        float lon
        int severity "1 to 10"
        string verification_status "unverified|under_review|verified"
        string status "reported|under_review|verified|responding|resolved"
        string assigned_responder
        datetime created_at
    }
    ROAD_CONDITIONS {
        string id PK
        string zone_id FK
        string road_name
        string status "open|congested|closed|restricted"
        string reason
        string source
        text path_geojson
        datetime updated_at
    }
    AUDIT_LOGS {
        string id PK
        string actor_id
        string actor_role
        string action
        string resource_type
        string resource_id
        text details_json
        datetime timestamp
    }
```

---

## 3. Standardized Geographical Event Schema & Risk Formula

### Standardized Event Contract (`live_events`)
Every ingestion source emits this normalized JSON envelope:
```json
{
  "event_id": "uuid",
  "destination_id": "dest-bengaluru",
  "zone_id": "zone-blr-mgroad",
  "event_type": "crowd | intrusion | weather | seismic | news | road | sos",
  "source": "cv_yolo | open_meteo | usgs | google_news | gps_geofence | operator",
  "observation_tier": "ai_observed | external_reported | human_verified",
  "title": "Crowd threshold exceeded at MG Road Metro Plaza",
  "lat": 12.9756,
  "lon": 77.6066,
  "confidence": 0.87,
  "severity": 68,
  "ttl_minutes": 120,
  "recommended_action": "Use Church Street parallel pedestrian corridor; avoid main metro concourse."
}
```

### Explainable Risk Formula
$$R_z = \sum_{i=1}^{n} w_i s_i$$
- $R_z \in [0, 100]$ is the composite risk score for zone $z$:
  - `0–29`: **Safe** (Green)
  - `30–59`: **Moderate** (Yellow)
  - `60–100`: **High** (Red)
  - No fresh indicators within retention window: **Unknown** (Grey) or baseline uncertainty indicator.
- Default Urban Pilot Weights (Bengaluru):
  - `crowd_congestion`: `0.25`
  - `weather_hazards`: `0.20`
  - `road_hazards`: `0.15`
  - `verified_incidents`: `0.25`
  - `restricted_area_conditions`: `0.15`
- Every assessment retains `factor_breakdown_json`, `uncertainty`, and `explanation`, distinguishing *AI-observed*, *external-reported*, and *human-verified* signals.

---

## 4. API Contracts (`/api/v1` & `/ws/monitoring`)

| Method | Endpoint | Purpose | Role / Auth |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | Issue role-scoped JWT/session token | Public |
| `GET` | `/api/v1/destinations` | List configured destinations (Bengaluru, Kashmir, Goa, etc.) | Public |
| `POST` | `/api/v1/destinations` | Create a new destination profile & monitoring rules | Admin |
| `GET` | `/api/v1/destinations/{id}/zones` | Retrieve geographical safety zones for destination | Public |
| `POST` | `/api/v1/zones` | Create safety/restricted zone polygon & thresholds | Admin |
| `GET` | `/api/v1/map/live` | Unified map payload: destination, zones, cameras, events, incidents, roads, weather | Public |
| `GET` | `/api/v1/events` | Retrieve standardized live events filtered by destination/type | Public |
| `POST` | `/api/v1/incidents` | Submit tourist or operator incident (`reported`) | Public / Operator |
| `PATCH` | `/api/v1/incidents/{id}` | Advance incident lifecycle (`under_review` → `verified` → `responding` → `resolved`) | Operator / Responder |
| `POST` | `/api/v1/sos` | Submit tourist SOS with voluntary GPS & message | Public (rate-limited) |
| `GET` | `/api/v1/alerts` | Retrieve active safety alerts & notification history | Public |
| `POST` | `/api/v1/cameras` | Register camera (`recorded_video` or `rtsp_stream`) & crowd threshold | Admin |
| `GET` | `/api/v1/cameras/{id}/status` | Retrieve camera health, people count & density | Operator / Admin |
| `POST` | `/api/v1/cameras/{id}/analyze` | Run Mode A video/frame crowd & intrusion detection event | Operator / Admin |
| `GET` | `/api/v1/risk/zones` | Retrieve zone risk scores, factor breakdowns & explanations | Public |
| `PATCH` | `/api/v1/risk/zones/{id}/override` | Manual authority override of zone risk classification | Operator / Admin |
| `WS` | `/ws/monitoring` | Real-time stream: `event`, `risk_update`, `camera_status`, `incident_update`, `sos` | Public |

---

## 5. Backend Folder Structure

```text
backend/
├── app/
│   ├── main.py                     # FastAPI lifespan, CORS, /ws/monitoring, health
│   ├── core/
│   │   ├── config.py               # Pydantic settings (.env validation)
│   │   └── security.py             # RBAC, password hashing, token auth, rate limiters
│   ├── db/
│   │   ├── database.py             # SQLite WAL engine & async session factory
│   │   └── models.py               # PRD entities (destinations, zones, cameras, events, incidents, audit_logs)
│   ├── schemas/                    # Pydantic v2 request/response & event schemas
│   ├── repositories/               # SQLite geospatial queries (Haversine + GeoJSON point-in-polygon)
│   ├── services/
│   │   ├── external/               # <= 5 external APIs (Nominatim, Google News, Open-Meteo, USGS, Gemini)
│   │   ├── risk_engine.py          # Explainable Rz = Σ(wi*si) + expiry + override rules
│   │   ├── cv_pipeline.py          # Mode A recorded-video / frame crowd & intrusion processor
│   │   ├── ingestion.py            # Unified geographical event normalizer
│   │   ├── seed.py                 # Bengaluru pilot + multi-destination profiles
│   │   └── ws_manager.py           # /ws/monitoring & /ws/alerts fan-out
│   └── routers/
│       ├── travelguard.py          # PRD v1 endpoints (destinations, zones, map/live, incidents, cameras, risk)
│       ├── safety.py               # Geocoding, overview & claim verification
│       └── surveillance.py         # Telemetry, geofences & SOS dispatch
└── tests/
    └── test_api.py                 # Automated test cases mapped to TC-01..TC-12
```

---

## 6. Frontend Page Hierarchy (Google Maps-Inspired Graphic Design)

```text
frontend/src/app/
├── page.tsx                        # Unified Map-First Shell (Tourist App <-> Authority Dashboard switcher)
└── components/
    ├── GoogleStyleMap.tsx          # Interactive Leaflet map with custom Google Maps-style dark/street/satellite
    │                               # tiles, polygonal Safe/Moderate/High zones, custom SVG pins, road overlays,
    │                               # floating search capsule, map-layer switcher & locate-me FAB
    ├── HeroGlobe.tsx               # Optional 3D Global Surveillance / Multi-Destination View (Three.js + GSAP)
    ├── TouristSideSheet.tsx        # Google Maps-style left floating drawer: destination risk summary,
    │                               # nearby hazard warnings, safer route guidance, emergency contacts, SOS
    ├── AuthorityPanel.tsx          # Operator workspace: zone risk breakdown (Rz), manual overrides,
    │                               # Mode A camera crowd simulator, incident lifecycle board & audit log
    ├── IncidentFeed.tsx            # Filterable event & incident timeline with verification badges
    ├── AiVerifierDrawer.tsx        # Claim & rumor verification against live Google News + Gemini
    └── SosBeaconModal.tsx          # Voluntary GPS SOS submission & responder dispatch
```

---

## 7. GitHub Repository Integration Plan

| Component | Upstream Repository | Integration Strategy |
| :--- | :--- | :--- |
| Object Detection | `ultralytics/ultralytics` (YOLOv8n / YOLO11n) | Isolate in dedicated `worker/` process; sample video frames at 1–2 FPS (`recorded_video` Mode A first, then RTSP Mode B); emit standardized `live_events` JSON via internal HTTP/queue. |
| Multi-Object Tracking | `FoundationVision/ByteTrack` | Pair with YOLO detections to maintain persistent person IDs across frames and compute directional crowd ingress/egress counts. |
| Detection & Zone Utilities | `roboflow/supervision` | Use `sv.PolygonZone` for camera-calibrated restricted-area intrusion and `sv.Detections` annotators for bounding-box inspection snapshots. |
| Video Processing | `opencv/opencv` + FFmpeg | Handle MP4/RTSP decoding in the worker; never stream raw frames through the FastAPI web server. |
| Backend & Geospatial | `fastapi/fastapi` + `Leaflet/Leaflet` | Core REST/WebSocket API + interactive polygonal safety mapping; SQLite WAL for MVP portability, upgrading seamlessly to `postgres/postgres` + PostGIS for multi-region scale. |
