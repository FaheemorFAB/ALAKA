from contextlib import asynccontextmanager
import logging
from fastapi import Depends, FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.config import Settings, get_settings
from app.db.database import AsyncSessionLocal, get_db, init_db
from app.routers import safety, surveillance, travelguard
from app.services.seed import seed_initial_data
from app.services.ws_manager import ws_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    async with AsyncSessionLocal() as session:
        await seed_initial_data(session)
    yield


settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    version="2.0.0",
    description="Tourist Safety & Smart Surveillance System (SQLite + 5 Max External APIs)",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(safety.router)
app.include_router(surveillance.router)
app.include_router(travelguard.router)


@app.get("/api/v1/health", tags=["System"])
async def health_check(
    db: AsyncSession = Depends(get_db),
    cfg: Settings = Depends(get_settings),
) -> dict:
    await db.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "database": "sqlite_wal",
        "gemini_ai_configured": bool(cfg.gemini_api_key),
        "external_apis": [
            "OpenStreetMap Nominatim",
            "Google News RSS",
            "Open-Meteo Weather",
            "USGS Earthquake Hazards",
            "Google Gemini API (optional)",
        ],
    }


@app.websocket("/ws/alerts")
@app.websocket("/ws/monitoring")
async def alerts_websocket(websocket: WebSocket) -> None:
    await ws_manager.connect(websocket)
    try:
        while True:
            # Keep connection alive; ignore client ping text
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)
