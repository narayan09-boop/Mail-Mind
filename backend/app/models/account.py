import uuid
from datetime import datetime
from sqlalchemy import String, Boolean, DateTime, ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from backend.app.core.database import Base, TimestampMixin
from backend.app.core.security import encrypt_token, decrypt_token


class ConnectedAccount(Base, TimestampMixin):
    __tablename__ = "connected_accounts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    provider: Mapped[str] = mapped_column(String(50), default="google", nullable=False)
    account_email: Mapped[str] = mapped_column(String(255), nullable=False)
    
    # Encrypted tokens at rest
    _encrypted_access_token: Mapped[str] = mapped_column("encrypted_access_token", Text, nullable=False)
    _encrypted_refresh_token: Mapped[str] = mapped_column("encrypted_refresh_token", Text, nullable=True)
    
    token_expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=True)
    scopes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    
    # Incremental sync tracking
    last_history_id: Mapped[str] = mapped_column(String(100), nullable=True)
    last_synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=True)

    # Relationships
    user = relationship("User", back_populates="accounts")
    sync_states = relationship("SyncState", back_populates="account", cascade="all, delete-orphan")

    @property
    def access_token(self) -> str:
        return decrypt_token(self._encrypted_access_token) or ""

    @access_token.setter
    def access_token(self, value: str):
        self._encrypted_access_token = encrypt_token(value) or ""

    @property
    def refresh_token(self) -> str:
        return decrypt_token(self._encrypted_refresh_token) or ""

    @refresh_token.setter
    def refresh_token(self, value: str):
        self._encrypted_refresh_token = encrypt_token(value) or ""


class SyncState(Base, TimestampMixin):
    __tablename__ = "sync_states"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    account_id: Mapped[str] = mapped_column(String(36), ForeignKey("connected_accounts.id", ondelete="CASCADE"), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(50), default="idle")  # idle, syncing, completed, failed
    last_history_id: Mapped[str] = mapped_column(String(100), nullable=True)
    emails_synced_count: Mapped[int] = mapped_column(default=0)
    error_message: Mapped[str] = mapped_column(Text, nullable=True)

    # Relationships
    account = relationship("ConnectedAccount", back_populates="sync_states")
