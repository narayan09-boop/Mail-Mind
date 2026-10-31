import uuid
from sqlalchemy import String, Boolean, ForeignKey, Text, Integer, Float
from sqlalchemy.orm import Mapped, mapped_column, relationship
from backend.app.core.database import Base, TimestampMixin


class AIProcessingLog(Base, TimestampMixin):
    __tablename__ = "ai_processing_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email_id: Mapped[str] = mapped_column(String(36), ForeignKey("emails.id", ondelete="CASCADE"), nullable=False, index=True)
    
    stage: Mapped[str] = mapped_column(String(50), nullable=False)  # classification, extraction, priority, summarization, reply
    model_used: Mapped[str] = mapped_column(String(100), default="gemini-1.5-flash")
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    cost_estimate_usd: Mapped[float] = mapped_column(Float, default=0.0)
    
    is_success: Mapped[bool] = mapped_column(Boolean, default=True)
    error_message: Mapped[str] = mapped_column(Text, nullable=True)

    # Relationships
    email = relationship("Email", back_populates="processing_logs")
