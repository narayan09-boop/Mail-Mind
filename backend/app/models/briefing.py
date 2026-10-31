import uuid
from datetime import date
from sqlalchemy import String, ForeignKey, Text, JSON, Date
from sqlalchemy.orm import Mapped, mapped_column, relationship
from backend.app.core.database import Base, TimestampMixin


class DailyBriefing(Base, TimestampMixin):
    __tablename__ = "daily_briefings"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    briefing_date: Mapped[date] = mapped_column(Date, default=date.today, index=True)

    title: Mapped[str] = mapped_column(String(255), default="Your day, distilled.")
    executive_summary: Mapped[str] = mapped_column(Text, nullable=False)
    
    critical_items: Mapped[list] = mapped_column(JSON, default=list)
    action_items: Mapped[list] = mapped_column(JSON, default=list)
    upcoming_deadlines: Mapped[list] = mapped_column(JSON, default=list)
    waiting_on_responses: Mapped[list] = mapped_column(JSON, default=list)
    key_metrics: Mapped[dict] = mapped_column(JSON, default=dict)
    
    raw_payload: Mapped[dict] = mapped_column(JSON, default=dict)

    # Relationships
    user = relationship("User", back_populates="briefings")
