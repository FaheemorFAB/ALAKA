# Aegis Atlas — Tourist Safety & Smart Surveillance System Architecture

## 1. Requirements Analysis

### Functional Requirements
- **Location-Aware Safety Intelligence:** Automatically detect tourist coordinates via browser GPS (`navigator.geolocation`) or manual city/region search, reverse-geocode via OpenStreetMap Nominatim, and compute a real-time Safety Score (`0–100`) and threat level (`Safe`, `Caution`, `Elevated`, `Critical`).
- **Multi-Source Real-Time Ingestion (≤ 5 External APIs):**
  1. **Google News RSS** (`news.google.com/rss/search`) — hyperlocal breaking news & incident headlines.
  2. **Open-Meteo Forecast & Weather Code API** (`api.open-meteo.com/v1/forecast`) — real-time temperature, wind gusts, precipitation, and severe weather hazard codes by `(lat, lon)`.
  3. **USGS Earthquake Hazards API** (`earthquake.usgs.gov/fdsnws/event/1/query`) — real-time seismic activity within radius `R` km.
  4. **OpenStreetMap Nominatim API** (`nominatim.openstreetmap.org`) — forward/reverse geocoding between `(lat, lon)` and city/region names.
  5. **Google Gemini API** (`generativelanguage.googleapis.com`) — optional structured NLP threat classification, claim verification, and tourist advisory summarization (with deterministic rule-based fallback when `GEMINI_API_KEY` is omitted).
- **Smart Surveillance & Geofencing:** Monitor spatial geofence zones (`safe`, `caution`, `restricted`) and edge-telemetry surveillance nodes (CCTV anomaly detectors, road beacons, environmental sensors) stored in SQLite.
- **SOS Emergency Beacon:** One-tap tourist SOS submission capturing coordinates, severity note, and nearest safe zones, immediately broadcast over WebSockets to the Command Center.
- **Live Streaming Updates:** Real-time WebSocket (`/ws/alerts`) pushing new incidents, geofence warnings, and SOS dispatches to connected clients.

### Non-Functional Requirements & Estimates
- **Target Scale:** Single-region or multi-hub tourist deployment serving ~500–2,000 concurrent tourists and 10–50 command-center operators.
- **Latency:** Cached `/api/v1/safety/overview` response `< 50 ms` from SQLite; external API sync executes asynchronously with `8–12 s` per-upstream timeouts and fallback to cached DB rows.
- **Storage:** SQLite in WAL (Write-Ahead Logging) mode handles thousands of concurrent reads/sec with ~10–100 MB typical footprint (`incidents` expire via TTL cleanup).
- **Availability & Graceful Degradation:** If any external API times out or `GEMINI_API_KEY` is absent, the Risk Engine degrades gracefully to cached SQLite incidents and deterministic keyword classification.

---

## 2. Architecture Design

A **Modular Monolith** (Next.js frontend + FastAPI backend + SQLite) is chosen deliberately over microservices/Kafka/multi-DB setups:
- Zero operational overhead while maintaining strict domain boundaries (`routers -> services -> repositories -> db`).
- SQLite with `WAL` mode + `PRAGMA synchronous=NORMAL` provides ACID transactions, single-file portability, and fast spatial bounding-box + Haversine queries.

```mermaid
flowchart LR
    subgraph Client ["Next.js 16 (App Router) + Three.js + GSAP"]
        UI["Safety Dashboard & 3D Globe"]
        Radar["Spatial Radar & Geofence Canvas"]
        SOS["SOS Beacon & AI Verifier"]
    end

    subgraph Backend ["FastAPI Modular Monolith"]
        API["REST Routers (/api/v1/*)"]
        WS["WebSocket Hub (/ws/alerts)"]
        Ingest["Async Ingestion & Deduplication"]
        Risk["AI & Deterministic Risk Engine"]
        Repo["SQLite Repositories (Haversine Geo)"]
    end

    subgraph Storage ["SQLite (WAL Mode)"]
        DB[("aegis.db\nincidents, geofences,\nsurveillance_nodes, sos_events,\nsafe_zones, sync_cache")]
    end

    subgraph External ["5 External APIs (Max)"]
        E1["1. OSM Nominatim"]
        E2["2. Google News RSS"]
        E3["3. Open-Meteo"]
        E4["4. USGS Earthquakes"]
        E5["5. Google Gemini (Optional)"]
    end

    UI <-->|JSON / HTTPS| API
    UI <-->|Live Alerts| WS
    SOS -->|POST /sos| API
    API --> Risk
    API --> Repo
    Ingest --> External
    Ingest --> Risk
    Risk --> Repo
    Repo <--> DB
    Ingest -->|Broadcast| WS
```

---

## 3. Database Schema (SQLite ER Diagram)

```mermaid
erDiagram
    INCIDENTS {
        string id PK
        string dedup_hash UK
        string source_type "news|weather|seismic|surveillance|manual"
        string source_name
        string title
        string summary
        string url
        string city
        float lat
        float lon
        string category "weather|seismic|unrest|crime|traffic|health|advisory"
        int severity "1 to 10"
        string credibility "verified|corroborated|unverified"
        datetime published_at
        datetime expires_at
    }
    GEOFENCE_ZONES {
        string id PK
        string name
        string city
        string zone_type "safe|caution|restricted"
        float center_lat
        float center_lon
        float radius_km
        string advisory
        boolean active
    }
    SURVEILLANCE_NODES {
        string id PK
        string code UK
        string name
        string node_type "cctv_ai|road_beacon|weather_iot|crowd_sensor"
        string city
        float lat
        float lon
        string status "online|alert|offline"
        float crowd_density "0.0 to 1.0"
        string last_event
        datetime updated_at
    }
    SAFE_ZONES {
        string id PK
        string name
        string facility_type "hospital|police|embassy|tourist_desk|shelter"
        string city
        float lat
        float lon
        string phone
    }
    SOS_EVENTS {
        string id PK
        string tourist_alias
        string city
        float lat
        float lon
        string message
        string status "active|dispatched|resolved"
        datetime created_at
    }
```

### Spatial Indexing Strategy in SQLite
- Composite B-tree indexes on `(lat, lon)` allow fast rectangular bounding-box pre-filtering in SQL before applying exact Haversine distance (`km`) in Python/SQL.
- `dedup_hash` (`UNIQUE`) prevents duplicate news/seismic/weather alerts across polling cycles.

---

## 4. API Contracts (`/api/v1`)

| Method | Endpoint | Purpose | Auth |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Service, SQLite, and external API readiness | Public |
| `GET` | `/api/v1/safety/overview?lat=&lon=&city=&radius_km=&refresh=` | Aggregated safety score, weather, nearby incidents, geofences, nodes, safe zones | Public |
| `GET` | `/api/v1/safety/geocode?q=` / `?lat=&lon=` | Forward or reverse geocoding via Nominatim (cached in SQLite) | Public |
| `POST` | `/api/v1/safety/verify` | Verify a rumor/claim or safety question against live news + Gemini/rules | Public (rate-limited) |
| `GET` | `/api/v1/surveillance/nodes?city=&lat=&lon=` | List smart surveillance nodes & telemetry | Public |
| `POST` | `/api/v1/surveillance/telemetry` | Ingest edge CCTV/IoT anomaly telemetry event & broadcast via WS | Admin Key |
| `GET` | `/api/v1/geofences` / `POST /api/v1/geofences` | Query or create geofence zones | Public GET / Admin POST |
| `GET` | `/api/v1/sos` / `POST /api/v1/sos` | List active SOS alerts (Admin) / Trigger tourist SOS beacon (Public) | Public POST / Admin GET |
| `PATCH` | `/api/v1/sos/{id}` | Dispatch or resolve an SOS event | Admin Key |
| `WS` | `/ws/alerts` | Real-time broadcast stream (`incident`, `sos`, `telemetry`, `geofence`) | Public |

---

## 5. Security, Failure Scenarios & Mitigation
- **Secrets Management:** `GEMINI_API_KEY`, `ADMIN_API_KEY`, and `APP_SECRET_KEY` are loaded exclusively via environment variables (`pydantic-settings`). Never committed or exposed to the Next.js client bundle.
- **Rate Limiting & Input Validation:** Strict Pydantic v2 validation on coordinates (`-90..90`, `-180..180`), string lengths, and sliding-window IP rate limiting on `/verify` and `/sos`.
- **Upstream Failure Mitigation:** Every external HTTP call uses `httpx.AsyncClient` with explicit connect/read timeouts (`6–10s`), `User-Agent` compliance (Nominatim), and cache fallback in SQLite (`sync_cache` + `incidents`) so the UI never fails if an external API is down.
