from __future__ import annotations

import os
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Grandmaster Arena API"
    environment: str = "development"
    secret_key: str = "gma-prod-hmac-secret-change-in-cloud-9f8e7d6c5b4a3210"
    session_cookie_name: str = "gma_session"
    csrf_cookie_name: str = "gma_csrf"
    session_expire_hours: int = 24 * 14  # 14 days persistent session

    # PostgreSQL in Docker/AWS (e.g. postgresql+psycopg://...); SQLite WAL locally when no Postgres daemon is running
    database_url: str = f"sqlite:///{(DATA_DIR / 'grandmaster_arena.db').as_posix()}"
    redis_url: str = "redis://localhost:6379/0"

    frontend_url: str = "http://localhost:3000"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Google OAuth 2.0
    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:3000/login?oauth=google"

    # AI Coach Providers (Stockfish objective evaluation always runs first)
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    bedrock_enabled: bool = False
    bedrock_region: str = "ap-southeast-2"
    bedrock_model: str = "amazon.nova-lite-v1:0"
    coach_daily_limit: int = 50

    # Stockfish UCI Engine
    stockfish_binary_path: str = ""
    node_stockfish_script: str = str((BASE_DIR / "engine" / "stockfish_uci.mjs").resolve())
    analysis_depth: int = 12

    @property
    def cors_origin_list(self) -> list[str]:
        return [x.strip() for x in self.cors_origins.split(",") if x.strip()]


settings = Settings()
