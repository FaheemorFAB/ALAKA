from datetime import datetime, timezone
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.database import create_engine_and_session, get_db, init_db
from app.main import app
from app.schemas.safety import GeoPoint, WeatherSnapshot
from app.services.seed import seed_initial_data


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_aegis.db"
    test_url = f"sqlite+aiosqlite:///{db_file}"
    monkeypatch.setenv("DATABASE_URL", test_url)
    monkeypatch.setenv("ADMIN_API_KEY", "test-admin-secret")
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()

    test_engine, test_session_factory = create_engine_and_session(test_url)

    import asyncio

    async def setup_db():
        await init_db(test_engine)
        async with test_session_factory() as s:
            await seed_initial_data(s)

    asyncio.run(setup_db())

    async def override_get_db():
        async with test_session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db

    # Mock external APIs in ingestion/safety routers so tests run offline deterministically
    async def fake_reverse(lat: float, lon: float) -> GeoPoint:
        return GeoPoint(lat=lat, lon=lon, city="Srinagar", display_name="Srinagar, J&K", country_code="IN")

    async def fake_news(**_kwargs):
        return [
            {
                "title": "NH-44 traffic advisory issued near Ramban due to rainfall",
                "summary": "Travelers advised to check highway status before departing.",
                "url": "https://example.com/news/1",
                "source_name": "Regional Dispatch",
                "published_at": datetime.now(timezone.utc),
            }
        ]

    async def fake_weather(_lat: float, _lon: float) -> WeatherSnapshot:
        return WeatherSnapshot(
            temperature_c=18.5,
            wind_speed_kmh=14.0,
            wind_gusts_kmh=22.0,
            precipitation_mm=0.0,
            weather_code=1,
            condition_label="Mainly clear",
            hazard_level="low",
            advisory="Weather conditions are stable for travel.",
        )

    async def fake_quakes(*_args, **_kwargs):
        return []

    monkeypatch.setattr("app.routers.safety.reverse_geocode", fake_reverse)
    monkeypatch.setattr("app.routers.safety.fetch_local_safety_news", fake_news)
    monkeypatch.setattr("app.services.ingestion.fetch_local_safety_news", fake_news)
    monkeypatch.setattr("app.services.ingestion.fetch_weather_hazard", fake_weather)
    monkeypatch.setattr("app.services.ingestion.fetch_recent_earthquakes", fake_quakes)

    with TestClient(app) as tc:
        yield tc

    app.dependency_overrides.clear()
    get_settings.cache_clear()


def test_health_endpoint(client: TestClient):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database"] == "sqlite_wal"
    assert len(body["external_apis"]) == 5


def test_safety_overview_for_srinagar(client: TestClient):
    res = client.get("/api/v1/safety/overview", params={"city": "Srinagar"})
    assert res.status_code == 200
    body = res.json()
    assert body["location"]["city"] == "Srinagar"
    assert 0 <= body["safety_score"] <= 100
    assert len(body["incidents"]) >= 1
    assert len(body["geofences"]) >= 1
    assert len(body["surveillance_nodes"]) >= 1
    assert len(body["safe_zones"]) >= 1


def test_claim_verification_deterministic(client: TestClient):
    res = client.post(
        "/api/v1/safety/verify",
        json={"claim": "NH-44 traffic advisory due to rainfall near Ramban", "city": "Srinagar"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["provider"] == "deterministic"
    assert body["verdict"] in ("VERIFIED", "CAUTION", "UNVERIFIED", "MISLEADING")
    assert len(body["evidence"]) == 1


def test_sos_and_admin_telemetry_flow(client: TestClient):
    # Public SOS creation
    sos_res = client.post(
        "/api/v1/sos",
        json={
            "tourist_alias": "Traveler-01",
            "city": "Srinagar",
            "lat": 34.09,
            "lon": 74.83,
            "message": "Stranded near Dal Lake gate due to sudden road block.",
        },
    )
    assert sos_res.status_code == 201
    sos_id = sos_res.json()["id"]

    # Admin auth required for updating SOS status
    unauth = client.patch(f"/api/v1/sos/{sos_id}", json={"status": "dispatched"})
    assert unauth.status_code == 401

    auth_res = client.patch(
        f"/api/v1/sos/{sos_id}",
        json={"status": "dispatched"},
        headers={"Authorization": "Bearer test-admin-secret"},
    )
    assert auth_res.status_code == 200
    assert auth_res.json()["status"] == "dispatched"

    # Admin telemetry ingestion
    tel_res = client.post(
        "/api/v1/surveillance/telemetry",
        json={
            "code": "SRN-CAM-01",
            "city": "Srinagar",
            "lat": 34.0952,
            "lon": 74.8364,
            "status": "alert",
            "crowd_density": 0.88,
            "last_event": "Dense crowd bottleneck detected",
            "create_incident": True,
            "incident_severity": 7,
        },
        headers={"Authorization": "Bearer test-admin-secret"},
    )
    assert tel_res.status_code == 200
    assert tel_res.json()["status"] == "alert"


def test_travelguard_bengaluru_prd_flows(client: TestClient):
    # Destinations & Bengaluru live map bundle
    dests = client.get("/api/v1/destinations")
    assert dests.status_code == 200
    names = [d["name"] for d in dests.json()]
    assert "Bengaluru" in names

    live = client.get("/api/v1/map/live", params={"city": "Bengaluru"})
    assert live.status_code == 200
    bundle = live.json()
    assert bundle["destination"]["name"] == "Bengaluru"
    assert len(bundle["zones"]) >= 3
    assert len(bundle["cameras"]) >= 3
    assert len(bundle["road_conditions"]) >= 2

    # TC-04 & TC-05: Mode A CV camera analysis triggering crowd alert & recalculating zone Rz
    cam_id = bundle["cameras"][0]["id"]
    cv_res = client.post(
        f"/api/v1/cameras/{cam_id}/analyze",
        json={"people_count": 96, "restricted_intrusion": False, "confidence": 0.91, "sample_label": "MG Road MP4"},
        headers={"Authorization": "Bearer test-admin-secret"},
    )
    assert cv_res.status_code == 200
    assert cv_res.json()["status"] == "alert"

    # TC-09: Manual authority zone override & audit log
    zone_id = bundle["zones"][0]["id"]
    ov_res = client.patch(
        f"/api/v1/risk/zones/{zone_id}/override",
        json={"risk_level": "Moderate", "risk_score": 45, "reason": "Scheduled VIP parade diversion"},
        headers={"Authorization": "Bearer test-admin-secret"},
    )
    assert ov_res.status_code == 200
    assert ov_res.json()["risk_level"] == "Moderate"
    assert ov_res.json()["risk_score"] == 45

    logs = client.get("/api/v1/audit-logs", headers={"Authorization": "Bearer test-admin-secret"})
    assert logs.status_code == 200
    assert len(logs.json()) >= 2

