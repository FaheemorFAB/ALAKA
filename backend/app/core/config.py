from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Aegis Atlas API"
    app_env: str = "development"
    app_secret_key: str = "dev-secret-change-in-production"
    admin_api_key: str = "dev-admin-key-change-in-production"

    database_url: str = "sqlite+aiosqlite:///./data/aegis.db"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.0-flash"

    nominatim_user_agent: str = "AegisAtlasTouristSafety/1.0 (contact@aegis-atlas.local)"
    sync_ttl_seconds: int = 180
    http_timeout_seconds: float = 10.0

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    def ensure_sqlite_dir(self) -> None:
        if self.database_url.startswith("sqlite"):
            raw_path = self.database_url.split("///")[-1]
            if raw_path and raw_path != ":memory:":
                Path(raw_path).resolve().parent.mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.ensure_sqlite_dir()
    return settings
