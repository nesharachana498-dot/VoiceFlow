from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg2://voiceflow:voiceflow@localhost:5432/voiceflow"
    cors_origins: str = "http://localhost:5173,http://localhost:3000"
    log_level: str = "INFO"

    @field_validator("database_url", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        if value.startswith("postgres://"):
            return value.replace(
                "postgres://", "postgresql+psycopg2://", 1
            )
        if value.startswith("postgresql://"):
            return value.replace(
                "postgresql://", "postgresql+psycopg2://", 1
            )
        return value

    # faster-whisper
    whisper_model_size: str = "base"
    whisper_device: str = "cpu"
    whisper_compute_type: str = "int8"
    whisper_model_dir: str | None = None
    whisper_beam_size: int = 1
    whisper_preload: bool = False

    # streaming
    stream_step_seconds: float = 1.0
    stream_max_window_seconds: float = 15.0
    max_sessions: int = 2
    max_session_seconds: int = 1800
    max_frame_bytes: int = 64_000

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()

