import uuid
from sqlalchemy import String, ForeignKey, Text, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from backend.app.core.database import Base, TimestampMixin


class Summary(Base, TimestampMixin):
    __tablename__ = "summaries"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    thread_id: Mapped[str] = mapped_column(String(36), ForeignKey("email_threads.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    
    main_topic: Mapped[str] = mapped_column(String(500), nullable=False)
    overview: Mapped[str] = mapped_column(Text, nullable=False)
    decisions_made: Mapped[list] = mapped_column(JSON, default=list)
    unresolved_questions: Mapped[list] = mapped_column(JSON, default=list)
    pending_actions: Mapped[list] = mapped_column(JSON, default=list)
    who_needs_to_respond: Mapped[str] = mapped_column(String(255), default="")
    latest_communication_summary: Mapped[str] = mapped_column(Text, default="")

    # Relationships
    thread = relationship("EmailThread", back_populates="summary")
