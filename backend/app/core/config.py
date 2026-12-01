import os
import secrets
from typing import List
from pydantic_settings import BaseSettings
from pydantic import Field, field_validator


class Settings(BaseSettings):
    PROJECT_NAME: str = "MailMind"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api"

    # Environment
    ENVIRONMENT: str = Field(default="development", description="development, staging, or production")
    DEBUG: bool = Field(default=True)

    @field_validator("DEBUG", mode="before")
    @classmethod
    def parse_debug(cls, v):
        if isinstance(v, bool):
            return v
        if isinstance(v, str):
            return v.strip().lower() in ("true", "1", "t", "yes", "y", "debug", "dev")
        return bool(v)

    # Security & Tokens
    SECRET_KEY: str = Field(default_factory=lambda: secrets.token_hex(32))
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days

    # Token Encryption at Rest (Fernet 32-byte base64 key)
    # Default provided for immediate out-of-the-box local development
    ENCRYPTION_KEY: str = Field(
        default="e7Uj8N7Hq4RkWgJ8vM9Q3T5XyZaBcDeFgHiJkLmNoPq=",
        description="Base64 32-byte key for AES-Fernet token encryption"
    )

    # Database: Supports SQLite (aiosqlite) for zero-setup local dev/test, and PostgreSQL (asyncpg) for production/docker
    DATABASE_URL: str = Field(
        default="sqlite+aiosqlite:///./mailmind.db",
        description="Async database connection string"
    )
    DATABASE_SYNC_URL: str = Field(
        default="sqlite:///./mailmind.db",
        description="Sync database connection string for Alembic"
    )

    # MongoDB Configuration
    MONGODB_URI: str = Field(
        default="",
        description="MongoDB connection URI (e.g. mongodb+srv://<user>:<password>@cluster.mongodb.net or mongodb://localhost:27017)"
    )
    MONGODB_DB_NAME: str = Field(
        default="mailmind",
        description="MongoDB target database name"
    )

    # Redis for caching & background jobs
    REDIS_URL: str = Field(default="redis://localhost:6379/0")

    # Google OAuth & Gmail API
    GOOGLE_CLIENT_ID: str = Field(default="")
    GOOGLE_CLIENT_SECRET: str = Field(default="")
    GOOGLE_REDIRECT_URI: str = Field(default="http://localhost:8000/api/auth/callback")
    FRONTEND_URL: str = Field(default="http://localhost:8443")
    GMAIL_SCOPES: List[str] = [
        "openid",
        "https://www.googleapis.com/auth/userinfo.email",
        "https://www.googleapis.com/auth/userinfo.profile",
        "https://www.googleapis.com/auth/gmail.modify",
        "https://www.googleapis.com/auth/gmail.compose",
        "https://www.googleapis.com/auth/gmail.send",
        "https://www.googleapis.com/auth/calendar.readonly",
        "https://www.googleapis.com/auth/calendar.events",
    ]
    # Upgraded scope when user explicitly authorizes drafting/sending
    GMAIL_COMPOSE_SCOPE: str = "https://www.googleapis.com/auth/gmail.compose"
    GMAIL_SEND_SCOPE: str = "https://www.googleapis.com/auth/gmail.send"
    GMAIL_MODIFY_SCOPE: str = "https://www.googleapis.com/auth/gmail.modify"

    # Google Gemini AI Layer
    GEMINI_API_KEY: str = Field(default="")
    GEMINI_MODEL: str = Field(default="gemini-2.5-flash")
    GEMINI_FALLBACK_TO_HEURISTICS: bool = Field(
        default=True,
        description="Gracefully degrade to heuristic extraction if Gemini API is unreachable or unconfigured"
    )

    # Email Sync Configuration
    SYNC_MAX_EMAILS_PER_BATCH: int = Field(default=50)
    SYNC_INITIAL_WINDOW_DAYS: int = Field(default=14)

    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://localhost:8443",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:8443",
        "http://localhost:3000",
    ]

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "case_sensitive": True,
        "extra": "ignore"
    }


settings = Settings()
