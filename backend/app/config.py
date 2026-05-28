from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "sqlite+aiosqlite:///./dev.db"
    anthropic_api_key: str = ""
    google_api_key: str = ""
    groq_api_key: str = ""
    tick_interval: int = 5  # minutes
    cors_origins: list[str] = ["http://localhost:5173", "http://localhost:3000"]


settings = Settings()
