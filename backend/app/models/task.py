import uuid
from datetime import datetime
from sqlalchemy import String, Boolean, DateTime, ForeignKey, Text, Float
from sqlalchemy.orm import Mapped, mapped_column, relationship
from backend.app.core.database import Base, TimestampMixin


class Task(Base, TimestampMixin):
    __tablename__ = "tasks"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    source_email_id: Mapped[str] = mapped_column(String(36), ForeignKey("emails.id", ondelete="CASCADE"), nullable=True, index=True)
    source_thread_id: Mapped[str] = mapped_column(String(100), nullable=True, index=True)

    title: Mapped[str] = mapped_column(String(500), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    source_label: Mapped[str] = mapped_column(String(255), default="")  # e.g. "From Sarah Connor"
    
    due_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=True, index=True)
    due_date_str: Mapped[str] = mapped_column(String(100), default="")  # friendly display string, e.g. "Today 2:00 PM"
    is_inferred_due: Mapped[bool] = mapped_column(Boolean, default=False)
    is_manual_due: Mapped[bool] = mapped_column(Boolean, default=False)
    
    priority: Mapped[str] = mapped_column(String(20), default="medium", index=True)  # critical, high, medium, low
    status: Mapped[str] = mapped_column(String(30), default="pending", index=True)  # pending, in_progress, completed, dismissed
    completed: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    
    confidence_score: Mapped[float] = mapped_column(Float, default=1.0)
    extraction_status: Mapped[str] = mapped_column(String(50), default="valid")

    # Relationships
    user = relationship("User", back_populates="tasks")
    email = relationship("Email", back_populates="tasks")


class Deadline(Base, TimestampMixin):
    __tablename__ = "deadlines"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    source_email_id: Mapped[str] = mapped_column(String(36), ForeignKey("emails.id", ondelete="CASCADE"), nullable=False, index=True)
    source_thread_id: Mapped[str] = mapped_column(String(100), nullable=True, index=True)

    title: Mapped[str] = mapped_column(String(500), nullable=False)
    deadline_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, index=True)
    is_explicit: Mapped[bool] = mapped_column(Boolean, default=True)
    confidence: Mapped[float] = mapped_column(Float, default=1.0)

    # Relationships
    email = relationship("Email", back_populates="deadlines")
