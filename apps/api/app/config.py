"""Application configuration loaded from environment."""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "PlantTwin Enterprise"
    api_host: str = "0.0.0.0"
    api_port: int = 8000

    database_url: str = "sqlite:///./data/planttwin.db"
    cors_origins: str = "http://localhost:5173,http://localhost:3000"

    # Optional MongoDB sidecar (telemetry archive / document storage). The
    # primary store above stays SQLAlchemy; leave MONGODB_URI blank to disable.
    mongodb_uri: str = ""
    mongodb_db: str = "planttwin"
    mongodb_telemetry_enabled: bool = False
    mongodb_ttl_seconds: int = 604800

    max_upload_mb: int = 25
    upload_dir: str = "./data/uploads"
    report_dir: str = "./data/reports"

    llm_api_key: str = ""
    llm_base_url: str = "https://api.openai.com/v1"
    llm_model: str = "gpt-4o-mini"
    llm_timeout_seconds: int = 45

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def llm_enabled(self) -> bool:
        return bool(self.llm_api_key and self.llm_model)

    def ensure_dirs(self) -> None:
        for d in (self.upload_dir, self.report_dir, "./data"):
            Path(d).mkdir(parents=True, exist_ok=True)


@lru_cache
def get_settings() -> Settings:
    s = Settings()
    s.ensure_dirs()
    return s
