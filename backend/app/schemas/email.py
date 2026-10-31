from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field


class EmailBase(BaseModel):
    subject: str
    sender_name: str
    sender_email: str
    recipient_emails: List[str] = []
    cc_emails: List[str] = []
    snippet: str
    received_at: datetime
    is_unread: bool = True
    is_starred: bool = False
    is_archived: bool = False


class EmailResponse(EmailBase):
    id: str
    user_id: str
    thread_id: Optional[str] = None
    gmail_message_id: str
    gmail_thread_id: str
    
    body_text: str = ""
    body_html: str = ""
    
    category: str = "Other"
    priority: str = "medium"
    priority_reason: str = ""
    ai_summary: str = ""
    key_information: List[str] = []
    entities: Dict[str, Any] = {}
    
    ai_processed: bool = False
    ai_processed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class EmailThreadResponse(BaseModel):
    id: str
    gmail_thread_id: str
    subject: str
    message_count: int
    last_message_at: Optional[datetime] = None
    is_unread: bool = False
    snippet: str = ""
    emails: List[EmailResponse] = []
    summary: Optional[Dict[str, Any]] = None

    model_config = {"from_attributes": True}


class PaginatedEmailsResponse(BaseModel):
    items: List[EmailResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
    has_more: bool


class EmailSyncRequest(BaseModel):
    account_id: Optional[str] = None
    max_emails: int = Field(default=50, ge=1, le=200)
    full_sync: bool = False


class EmailSyncResponse(BaseModel):
    status: str
    synced_count: int
    new_emails_count: int
    last_history_id: Optional[str] = None
    message: str
