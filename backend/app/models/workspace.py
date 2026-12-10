import uuid
from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import String, Boolean, DateTime, ForeignKey, Text, JSON, Integer, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from backend.app.core.database import Base, TimestampMixin


class CalendarEventRecord(Base, TimestampMixin):
    __tablename__ = "calendar_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    google_event_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    start_time: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    end_time: Mapped[str] = mapped_column(String(100), nullable=False)
    location: Mapped[str] = mapped_column(String(500), default="")
    hangout_link: Mapped[str] = mapped_column(String(1024), default="")
    attendees: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(50), default="confirmed")
    html_link: Mapped[str] = mapped_column(String(1024), default="")
    source: Mapped[str] = mapped_column(String(50), default="local")  # google | local

    user = relationship("User", back_populates="calendar_events")


class UserPreference(Base, TimestampMixin):
    __tablename__ = "user_preferences"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    sync_window_days: Mapped[int] = mapped_column(Integer, default=14)
    max_batch_size: Mapped[int] = mapped_column(Integer, default=50)
    ai_model: Mapped[str] = mapped_column(String(100), default="gemini-2.5-flash")
    notifications_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    auto_sync_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    confirm_before_send: Mapped[bool] = mapped_column(Boolean, default=True)
    include_source_links: Mapped[bool] = mapped_column(Boolean, default=True)
    heuristic_fallback: Mapped[bool] = mapped_column(Boolean, default=True)
    draft_mode_default: Mapped[bool] = mapped_column(Boolean, default=True)
    theme: Mapped[str] = mapped_column(String(20), default="light")

    user = relationship("User", back_populates="preferences")


class AgentMessage(Base, TimestampMixin):
    __tablename__ = "agent_messages"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    session_id: Mapped[str] = mapped_column(String(64), default="default", index=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False)  # user | assistant
    content: Mapped[str] = mapped_column(Text, nullable=False)
    tool_calls: Mapped[list] = mapped_column(JSON, default=list)
    mutated_resources: Mapped[list] = mapped_column(JSON, default=list)
    pending_actions: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        server_default=func.now(),
        nullable=False,
    )

    user = relationship("User", back_populates="agent_messages")


class PendingAgentAction(Base, TimestampMixin):
    """An agent action (send / forward / delete) waiting for the user's explicit confirmation.

    The payload is stored on the server; the confirm endpoint only accepts this row's id,
    so neither the AI nor the client can change what gets executed.
    """

    __tablename__ = "pending_agent_actions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    action_type: Mapped[str] = mapped_column(String(50), nullable=False)
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(20), default="pending", index=True)  # pending | executed
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    executed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class EmailRule(Base, TimestampMixin):
    __tablename__ = "email_rules"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    match_field: Mapped[str] = mapped_column(String(30), default="sender")  # sender | domain | subject | body
    match_value: Mapped[str] = mapped_column(String(255), nullable=False)
    action_category: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)
    action_priority: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    action_archive: Mapped[bool] = mapped_column(Boolean, default=False)
    action_star: Mapped[bool] = mapped_column(Boolean, default=False)
    action_mark_read: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    matches_count: Mapped[int] = mapped_column(Integer, default=0)

    user = relationship("User", back_populates="email_rules")


class VipContact(Base, TimestampMixin):
    __tablename__ = "vip_contacts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    auto_priority: Mapped[str] = mapped_column(String(20), default="high")

    user = relationship("User", back_populates="vip_contacts")
