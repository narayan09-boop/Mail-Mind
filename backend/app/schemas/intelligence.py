from datetime import datetime
from typing import Optional, List, Dict, Any, Literal
from pydantic import BaseModel, Field

CategoryType = Literal[
    "Work",
    "Education",
    "Personal",
    "Finance",
    "Promotions",
    "Social",
    "Meetings",
    "Applications",
    "Other"
]

PriorityLevel = Literal["critical", "high", "medium", "low"]


class ExtractedTaskItem(BaseModel):
    title: str = Field(description="Clear, actionable task title")
    description: Optional[str] = Field(default="", description="Detailed context of the task")
    due_date: Optional[str] = Field(default=None, description="ISO formatted deadline if present (YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS)")
    due_date_description: Optional[str] = Field(default="", description="Text mention like 'by Friday 5pm' or 'tomorrow morning'")
    is_inferred: bool = Field(default=False, description="True if date is inferred rather than explicitly stated")
    confidence: float = Field(default=0.9, ge=0.0, le=1.0)
    assignee_or_contact: Optional[str] = Field(default=None)


class ExtractedEntities(BaseModel):
    people: List[str] = Field(default_factory=list)
    organizations: List[str] = Field(default_factory=list)
    dates_and_times: List[str] = Field(default_factory=list)
    action_items: List[str] = Field(default_factory=list)
    links_or_references: List[str] = Field(default_factory=list)


class EmailIntelligenceOutput(BaseModel):
    """Unified structured output for email intelligence analysis."""
    category: CategoryType = Field(default="Other", description="Email category")
    priority: PriorityLevel = Field(default="medium", description="Priority level")
    priority_reason: str = Field(description="Transparent explanation of the assigned priority")
    summary: str = Field(description="Contextual 1-3 sentence summary of the email")
    key_information: List[str] = Field(default_factory=list, description="Key bullet points extracted from the email")
    tasks: List[ExtractedTaskItem] = Field(default_factory=list, description="Extracted actionable tasks")
    entities: ExtractedEntities = Field(default_factory=ExtractedEntities)
    requires_response: bool = Field(default=False, description="Whether this email expects a reply from the user")


class ThreadSummaryOutput(BaseModel):
    """Structured output for email thread conversation summarization."""
    main_topic: str = Field(description="Primary topic or project of the thread")
    overview: str = Field(description="Concise synthesis of the entire conversation")
    decisions_made: List[str] = Field(default_factory=list, description="Decisions agreed upon in the thread")
    unresolved_questions: List[str] = Field(default_factory=list, description="Open questions that remain unanswered")
    pending_actions: List[str] = Field(default_factory=list, description="Specific actions awaiting execution")
    who_needs_to_respond: Optional[str] = Field(default=None, description="Person or role expected to reply next")
    latest_update: str = Field(description="Summary of the most recent message")


class GenerateReplyRequest(BaseModel):
    style: Literal["professional", "concise", "friendly", "follow_up", "custom"] = "professional"
    custom_instructions: Optional[str] = Field(None, max_length=4000)


class GeneratedReplyResponse(BaseModel):
    draft_id: Optional[str] = None
    email_id: str
    recipient: str
    subject: str
    content: str
    style: str
    is_sent: bool = False
    warning: Optional[str] = None
