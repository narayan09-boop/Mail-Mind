from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field, field_validator
from backend.app.utils.email_security import has_line_break

MAX_SUBJECT_LENGTH = 2100
MAX_BODY_LENGTH = 200_000


def _reject_line_breaks(value: Optional[str], field: str) -> Optional[str]:
    if value is not None and has_line_break(value):
        raise ValueError(f"{field} must not contain line breaks or control characters.")
    return value


class ReplyDraftBase(BaseModel):
    email_id: str
    recipient: str
    subject: str
    content: str
    style: str = "professional"
    user_instructions: Optional[str] = ""


class ReplyDraftCreate(ReplyDraftBase):
    email_id: str = Field(..., max_length=64)
    recipient: str = Field(..., max_length=2000)
    subject: str = Field(..., max_length=MAX_SUBJECT_LENGTH)
    content: str = Field(..., max_length=MAX_BODY_LENGTH)
    style: str = Field("professional", max_length=50)
    user_instructions: Optional[str] = Field("", max_length=4000)

    @field_validator("recipient")
    @classmethod
    def _recipient_single_line(cls, v: str) -> str:
        return _reject_line_breaks(v, "Recipient")


class ReplyDraftUpdate(BaseModel):
    content: Optional[str] = Field(None, max_length=MAX_BODY_LENGTH)
    subject: Optional[str] = Field(None, max_length=MAX_SUBJECT_LENGTH)
    style: Optional[str] = Field(None, max_length=50)

    @field_validator("subject")
    @classmethod
    def _subject_single_line(cls, v: Optional[str]) -> Optional[str]:
        return _reject_line_breaks(v, "Subject")


class ReplyDraftResponse(ReplyDraftBase):
    id: str
    user_id: str
    gmail_thread_id: str
    is_sent: bool = False
    gmail_draft_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
