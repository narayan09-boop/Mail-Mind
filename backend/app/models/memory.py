import uuid
from datetime import datetime
from typing import Optional
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from backend.app.core.database import Base, TimestampMixin


class UserMemory(Base, TimestampMixin):
    """Long-term persistent semantic/preference memory for a user across all chat sessions."""

    __tablename__ = "user_memories"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    category: Mapped[str] = mapped_column(String(40), default="preference", index=True)
    fact: Mapped[str] = mapped_column(Text, nullable=False)
    keywords: Mapped[list] = mapped_column(JSON, default=list)
    importance: Mapped[float] = mapped_column(Float, default=0.7)
    confidence: Mapped[float] = mapped_column(Float, default=0.85)
    access_count: Mapped[int] = mapped_column(Integer, default=1)
    source: Mapped[str] = mapped_column(String(30), default="auto")  # explicit | auto | manual
    source_session_id: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    last_accessed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    user = relationship("User", back_populates="memories")


class ConversationMemoryState(Base, TimestampMixin):
    """Session-level working memory, rolling compacted summary, and active entity/offer state."""

    __tablename__ = "conversation_memories"
    __table_args__ = (UniqueConstraint("user_id", "session_id", name="uq_conv_memory_user_session"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    session_id: Mapped[str] = mapped_column(String(100), default="default", nullable=False, index=True)
    title: Mapped[str] = mapped_column(String(160), default="New Conversation")
    rolling_summary: Mapped[str] = mapped_column(Text, default="")
    summarized_up_to_count: Mapped[int] = mapped_column(Integer, default=0)
    last_topic: Mapped[str] = mapped_column(String(160), default="")
    pending_offer: Mapped[str] = mapped_column(Text, default="")
    pending_offer_action: Mapped[dict] = mapped_column(JSON, default=dict)
    active_entities: Mapped[dict] = mapped_column(JSON, default=dict)

    user = relationship("User", back_populates="conversation_memories")
