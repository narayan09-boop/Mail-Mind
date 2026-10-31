import uuid
from datetime import datetime
from typing import List
from sqlalchemy import String, Boolean, DateTime, ForeignKey, Text, JSON, Integer
from sqlalchemy.orm import Mapped, mapped_column, relationship
from backend.app.core.database import Base, TimestampMixin


class EmailThread(Base, TimestampMixin):
    __tablename__ = "email_threads"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    gmail_thread_id: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    subject: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    message_count: Mapped[int] = mapped_column(Integer, default=1)
    last_message_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=True)
    is_unread: Mapped[bool] = mapped_column(Boolean, default=False)
    snippet: Mapped[str] = mapped_column(Text, default="")

    # Relationships
    user = relationship("User", back_populates="threads")
    emails = relationship("Email", back_populates="thread", cascade="all, delete-orphan", order_by="Email.received_at")
    summary = relationship("Summary", back_populates="thread", uselist=False, cascade="all, delete-orphan")


class Email(Base, TimestampMixin):
    __tablename__ = "emails"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    thread_id: Mapped[str] = mapped_column(String(36), ForeignKey("email_threads.id", ondelete="CASCADE"), nullable=True, index=True)
    
    gmail_message_id: Mapped[str] = mapped_column(String(100), unique=True, index=True, nullable=False)
    gmail_thread_id: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    
    sender_name: Mapped[str] = mapped_column(String(255), default="")
    sender_email: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    recipient_emails: Mapped[list] = mapped_column(JSON, default=list)
    cc_emails: Mapped[list] = mapped_column(JSON, default=list)
    
    subject: Mapped[str] = mapped_column(String(500), default="")
    snippet: Mapped[str] = mapped_column(Text, default="")
    body_text: Mapped[str] = mapped_column(Text, default="")
    body_html: Mapped[str] = mapped_column(Text, default="")
    
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, nullable=False)
    is_unread: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    is_starred: Mapped[bool] = mapped_column(Boolean, default=False)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False)

    # AI Intelligence Fields
    category: Mapped[str] = mapped_column(String(50), default="Other", index=True)
    priority: Mapped[str] = mapped_column(String(20), default="medium", index=True)  # critical, high, medium, low
    priority_reason: Mapped[str] = mapped_column(Text, default="")
    ai_summary: Mapped[str] = mapped_column(Text, default="")
    key_information: Mapped[list] = mapped_column(JSON, default=list)
    entities: Mapped[dict] = mapped_column(JSON, default=dict)
    
    ai_processed: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    ai_processed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=True)

    # Relationships
    user = relationship("User", back_populates="emails")
    thread = relationship("EmailThread", back_populates="emails")
    tasks = relationship("Task", back_populates="email", cascade="all, delete-orphan")
    deadlines = relationship("Deadline", back_populates="email", cascade="all, delete-orphan")
    drafts = relationship("ReplyDraft", back_populates="email", cascade="all, delete-orphan")
    processing_logs = relationship("AIProcessingLog", back_populates="email", cascade="all, delete-orphan")


class Category(Base, TimestampMixin):
    __tablename__ = "categories"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(50), unique=True, nullable=False)
    description: Mapped[str] = mapped_column(String(255), default="")
    color: Mapped[str] = mapped_column(String(20), default="#6366f1")
