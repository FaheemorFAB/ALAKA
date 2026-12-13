# Aegis Atlas — Tourist Safety & Smart Surveillance System

A full-stack spatial intelligence platform built with **FastAPI**, **SQLite (WAL mode)**, **Next.js (App Router + TypeScript)**, **Three.js**, and **GSAP**. It fuses real-time hyperlocal news, severe weather telemetry, seismic alerts, smart surveillance node telemetry, geofencing, and emergency SOS beacons.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system design, Mermaid diagrams, SQLite schema, and API contracts.

---

## 5 External APIs Used (Max 5)

| # | External API | Purpose | Secret Required? |
| :--- | :--- | :--- | :--- |
| 1 | **OpenStreetMap Nominatim** | Forward & reverse geocoding (`lat/lon` ↔ city/region) | No (`NOMINATIM_USER_AGENT` recommended) |
| 2 | **Google News RSS** | Real-time hyperlocal safety news & claim corroboration | No |
| 3 | **Open-Meteo Forecast API** | Hyperlocal weather hazards (wind gusts, storms, rainfall) | No |
| 4 | **USGS Earthquake Hazards API** | Real-time seismic alerts within 250 km radius | No |
| 5 | **Google Gemini API** | Optional AI risk classification & claim verification (falls back to deterministic rules when unset) | Optional (`GEMINI_API_KEY`) |

---

## Secrets & Environment Variables

### Backend (`backend/.env`)
Copy `backend/.env.example` to `backend/.env`:
- `APP_SECRET_KEY`: Random 64-char secret for backend signing.
- `ADMIN_API_KEY`: Bearer token required for Authority Command routes (`POST /api/v1/surveillance/telemetry`, `POST /api/v1/geofences`, `PATCH /api/v1/sos/{id}`).
- `GEMINI_API_KEY` *(optional)*: Enables Gemini AI classification and verification. Without it, the deterministic risk engine runs automatically.

### Frontend (`frontend/.env.local`)
Copy `frontend/.env.example` to `frontend/.env.local`:
- `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000`
- `NEXT_PUBLIC_WS_BASE_URL=ws://localhost:8000`

---

## Local Development

### 1. Backend (FastAPI + SQLite)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

Run tests:
```bash
cd backend
.venv/bin/pytest -v
```

### 2. Frontend (Next.js + Three.js + GSAP)
```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.
