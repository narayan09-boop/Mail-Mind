from datetime import datetime
from typing import Optional, List, Literal
from pydantic import BaseModel, Field

PriorityType = Literal["critical", "high", "medium", "low"]
TaskStatusType = Literal["pending", "in_progress", "completed", "dismissed"]


class TaskBase(BaseModel):
    title: str
    description: Optional[str] = ""
    due_date: Optional[datetime] = None
    due_date_str: Optional[str] = ""
    priority: PriorityType = "medium"
    status: TaskStatusType = "pending"
    completed: bool = False


class TaskCreate(TaskBase):
    source_email_id: Optional[str] = None
    source_thread_id: Optional[str] = None
    source_label: Optional[str] = ""
    is_inferred_due: bool = False
    confidence_score: float = 1.0


class TaskUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    due_date: Optional[datetime] = None
    due_date_str: Optional[str] = None
    priority: Optional[PriorityType] = None
    status: Optional[TaskStatusType] = None
    completed: Optional[bool] = None


class TaskResponse(TaskBase):
    id: str
    user_id: str
    source_email_id: Optional[str] = None
    source_thread_id: Optional[str] = None
    source_label: str = ""
    is_inferred_due: bool = False
    is_manual_due: bool = False
    confidence_score: float = 1.0
    extraction_status: str = "valid"
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class DeadlineResponse(BaseModel):
    id: str
    source_email_id: str
    source_thread_id: Optional[str] = None
    title: str
    deadline_date: datetime
    is_explicit: bool
    confidence: float
    created_at: datetime

    model_config = {"from_attributes": True}
