import secrets
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5434/domain_healthcare"
    DEFAULT_NO_SHOW_PENALTY: float = 500.0
    DB_ECHO: bool = False

    JWT_SECRET_KEY: str = ""
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    CORS_ORIGINS: list[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    @field_validator("JWT_SECRET_KEY", mode="before")
    @classmethod
    def resolve_jwt_secret_key(cls, value: object) -> str:
        if isinstance(value, str) and value.strip():
            return value.strip()
        # Generates an ephemeral key if unset so local dev still boots;
        # always set a fixed JWT_SECRET_KEY in .env and on Render so tokens survive restarts.
        return secrets.token_urlsafe(32)

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value: object) -> object:
        if isinstance(value, str):
            return [origin.strip().rstrip("/") for origin in value.split(",") if origin.strip()]
        if isinstance(value, list):
            return [str(origin).strip().rstrip("/") for origin in value if str(origin).strip()]
        return value


settings = Settings()