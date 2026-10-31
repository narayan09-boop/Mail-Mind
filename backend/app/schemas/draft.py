from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel


class ReplyDraftBase(BaseModel):
    email_id: str
    recipient: str
    subject: str
    content: str
    style: str = "professional"
    user_instructions: Optional[str] = ""


class ReplyDraftCreate(ReplyDraftBase):
    pass


class ReplyDraftUpdate(BaseModel):
    content: Optional[str] = None
    subject: Optional[str] = None
    style: Optional[str] = None


class ReplyDraftResponse(ReplyDraftBase):
    id: str
    user_id: str
    gmail_thread_id: str
    is_sent: bool = False
    gmail_draft_id: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
