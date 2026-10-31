import uuid
from sqlalchemy import String, Boolean, ForeignKey, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from backend.app.core.database import Base, TimestampMixin


class ReplyDraft(Base, TimestampMixin):
    __tablename__ = "reply_drafts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    email_id: Mapped[str] = mapped_column(String(36), ForeignKey("emails.id", ondelete="CASCADE"), nullable=False, index=True)
    gmail_thread_id: Mapped[str] = mapped_column(String(100), nullable=False, index=True)

    style: Mapped[str] = mapped_column(String(50), default="professional")  # professional, concise, friendly, follow_up, custom
    recipient: Mapped[str] = mapped_column(String(255), default="")
    subject: Mapped[str] = mapped_column(String(500), default="")
    content: Mapped[str] = mapped_column(Text, nullable=False)
    user_instructions: Mapped[str] = mapped_column(Text, default="")
    
    is_sent: Mapped[bool] = mapped_column(Boolean, default=False)
    gmail_draft_id: Mapped[str] = mapped_column(String(100), nullable=True)

    # Relationships
    user = relationship("User", back_populates="drafts")
    email = relationship("Email", back_populates="drafts")
