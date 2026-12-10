import base64
import binascii
import hashlib
import logging
import secrets
from typing import List
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from pydantic_settings import BaseSettings
from pydantic import Field, field_validator, model_validator

_config_logger = logging.getLogger("mailmind.config")

# Key that used to ship as a hard-coded default in this repository. It is public,
# so it must never protect real data.
PUBLIC_LEGACY_ENCRYPTION_KEY = "e7Uj8N7Hq4RkWgJ8vM9Q3T5XyZaBcDeFgHiJkLmNoPq="

DEVELOPMENT_ENVIRONMENTS = {"development", "dev", "local", "test", "testing"}


def _is_valid_fernet_key(key: str) -> bool:
    try:
        from cryptography.fernet import Fernet
        decoded = base64.urlsafe_b64decode(key.encode())
        if len(decoded) != 32:
            return False
        Fernet(key.encode())
        return True
    except (binascii.Error, ValueError):
        return False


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
    # No defaults: production refuses to start without them (see validate_security_settings).
    SECRET_KEY: str = Field(default="", description="JWT / OAuth-state signing key (at least 32 characters)")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 1 day

    # Token Encryption at Rest. Either a Fernet key (urlsafe base64 of 32 bytes) or
    # any random secret of at least 32 characters (a Fernet key is derived from it).
    ENCRYPTION_KEY: str = Field(default="", description="Key for encrypting Google OAuth tokens at rest")

    # Demo / mock Google mode (fake login, fake inbox). Only honoured in development.
    ALLOW_DEMO_MODE: bool = Field(default=False)

    # Per-user rate limiting for expensive endpoints (AI, sync, send).
    RATE_LIMIT_ENABLED: bool = Field(default=True)

    # Database: Supports SQLite (aiosqlite) for zero-setup local dev/test, and PostgreSQL (asyncpg) for production/Render
    DATABASE_URL: str = Field(
        default="sqlite+aiosqlite:///./mailmind.db",
        description="Async database connection string"
    )
    DATABASE_SYNC_URL: str = Field(
        default="sqlite:///./mailmind.db",
        description="Sync database connection string for Alembic"
    )
    DATABASE_SSL: bool = Field(default=False)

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
    CORS_ORIGIN_REGEX: str = Field(
        default=r"^https://mail-mind[a-z0-9-]*\.vercel\.app$",
        description="Optional regex for allowed CORS origins (this project's Vercel production & preview domains)"
    )

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v):
        if isinstance(v, str):
            raw = v.strip()
            if raw.startswith("["):
                import json
                return json.loads(raw)
            return [item.strip().rstrip("/") for item in raw.split(",") if item.strip()]
        return v

    @model_validator(mode="after")
    def normalize_production_settings(self):
        # 1. Ensure FRONTEND_URL has no trailing slash and is allowed in CORS_ORIGINS
        if self.FRONTEND_URL:
            self.FRONTEND_URL = self.FRONTEND_URL.strip().rstrip("/")
            if self.FRONTEND_URL and self.FRONTEND_URL not in self.CORS_ORIGINS:
                self.CORS_ORIGINS = [*self.CORS_ORIGINS, self.FRONTEND_URL]

        # 2. Normalize Render / cloud postgres:// or postgresql:// URLs for SQLAlchemy asyncpg
        db_url = (self.DATABASE_URL or "").strip()
        if db_url.startswith("postgres://") or db_url.startswith("postgresql://"):
            if db_url.startswith("postgres://"):
                db_url = "postgresql+asyncpg://" + db_url[len("postgres://"):]
            elif db_url.startswith("postgresql://") and "+asyncpg" not in db_url:
                db_url = "postgresql+asyncpg://" + db_url[len("postgresql://"):]

            parsed = urlparse(db_url)
            q_params = parse_qsl(parsed.query, keep_blank_values=True)
            filtered_params = []
            for k, val in q_params:
                if k.lower() == "sslmode":
                    if val.lower() in ("require", "verify-ca", "verify-full"):
                        self.DATABASE_SSL = True
                else:
                    filtered_params.append((k, val))
            if parsed.hostname and parsed.hostname.endswith(".render.com"):
                self.DATABASE_SSL = True
            self.DATABASE_URL = urlunparse(parsed._replace(query=urlencode(filtered_params)))

        return self

    @model_validator(mode="after")
    def validate_security_settings(self):
        """Refuse insecure secrets outside development; generate throwaway ones in development."""
        problems: List[str] = []
        secret = (self.SECRET_KEY or "").strip()
        enc_key = (self.ENCRYPTION_KEY or "").strip()

        if self.is_development:
            if not secret:
                self.SECRET_KEY = secrets.token_hex(32)
                _config_logger.warning(
                    "SECRET_KEY is not set; using a temporary key. Sessions will end when the server restarts."
                )
            if not enc_key:
                enc_key = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode()
                _config_logger.warning(
                    "ENCRYPTION_KEY is not set; using a temporary key. Stored Google tokens will need "
                    "reconnecting after a restart. Set ENCRYPTION_KEY in .env to keep them."
                )
            elif enc_key == PUBLIC_LEGACY_ENCRYPTION_KEY:
                _config_logger.warning(
                    "ENCRYPTION_KEY is the old public default key. Generate your own before storing real data."
                )
            if self.ALLOW_DEMO_MODE:
                _config_logger.warning("ALLOW_DEMO_MODE is on: mock Google login and demo inbox are enabled.")
        else:
            if len(secret) < 32:
                problems.append("SECRET_KEY must be set to a random value of at least 32 characters.")
            if not enc_key:
                problems.append("ENCRYPTION_KEY must be set.")
            elif enc_key == PUBLIC_LEGACY_ENCRYPTION_KEY:
                problems.append("ENCRYPTION_KEY is the public default key from the repository; generate a new one.")
            elif not _is_valid_fernet_key(enc_key) and len(enc_key) < 32:
                problems.append("ENCRYPTION_KEY must be a Fernet key or a random value of at least 32 characters.")
            if not (self.GOOGLE_CLIENT_ID and self.GOOGLE_CLIENT_SECRET):
                problems.append("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set.")
            if self.ALLOW_DEMO_MODE:
                _config_logger.warning("ALLOW_DEMO_MODE is ignored outside development.")

        if problems:
            raise ValueError(
                f"Insecure configuration for ENVIRONMENT={self.ENVIRONMENT!r}: " + " ".join(problems)
            )

        # Normalise to a valid Fernet key. A non-Fernet secret is stretched with SHA-256.
        if enc_key and not _is_valid_fernet_key(enc_key):
            enc_key = base64.urlsafe_b64encode(hashlib.sha256(enc_key.encode()).digest()).decode()
        self.ENCRYPTION_KEY = enc_key
        return self

    @property
    def is_development(self) -> bool:
        return (self.ENVIRONMENT or "").strip().lower() in DEVELOPMENT_ENVIRONMENTS

    @property
    def demo_mode_enabled(self) -> bool:
        """Mock Google login / demo inbox are allowed only in development with an explicit opt-in."""
        return self.is_development and self.ALLOW_DEMO_MODE

    model_config = {
        "env_file": ".env",
        "env_file_encoding": "utf-8",
        "case_sensitive": True,
        "extra": "ignore",
        # A startup ValidationError must never print the environment (it holds secrets).
        "hide_input_in_errors": True,
    }


settings = Settings()
