import uuid
from sqlalchemy import String, Boolean
from sqlalchemy.orm import Mapped, mapped_column, relationship
from backend.app.core.database import Base, TimestampMixin


class User(Base, TimestampMixin):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=True)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=True)
    avatar_url: Mapped[str] = mapped_column(String(1024), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_superuser: Mapped[bool] = mapped_column(Boolean, default=False)

    # Relationships
    accounts = relationship("ConnectedAccount", back_populates="user", cascade="all, delete-orphan")
    emails = relationship("Email", back_populates="user", cascade="all, delete-orphan")
    threads = relationship("EmailThread", back_populates="user", cascade="all, delete-orphan")
    tasks = relationship("Task", back_populates="user", cascade="all, delete-orphan")
    drafts = relationship("ReplyDraft", back_populates="user", cascade="all, delete-orphan")
    briefings = relationship("DailyBriefing", back_populates="user", cascade="all, delete-orphan")
    calendar_events = relationship("CalendarEventRecord", back_populates="user", cascade="all, delete-orphan")
    preferences = relationship("UserPreference", back_populates="user", uselist=False, cascade="all, delete-orphan")
    agent_messages = relationship("AgentMessage", back_populates="user", cascade="all, delete-orphan")
    email_rules = relationship("EmailRule", back_populates="user", cascade="all, delete-orphan")
    vip_contacts = relationship("VipContact", back_populates="user", cascade="all, delete-orphan")
    memories = relationship("UserMemory", back_populates="user", cascade="all, delete-orphan")
    conversation_memories = relationship("ConversationMemoryState", back_populates="user", cascade="all, delete-orphan")
