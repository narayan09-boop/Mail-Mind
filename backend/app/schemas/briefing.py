from datetime import date, datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel


class BriefingMetric(BaseModel):
    label: str
    value: str
    note: str
    tone: str  # critical, high, medium, low


class DailyBriefingResponse(BaseModel):
    id: str
    date: date
    title: str
    executive_summary: str
    critical_items: List[Dict[str, Any]] = []
    action_items: List[Dict[str, Any]] = []
    upcoming_deadlines: List[Dict[str, Any]] = []
    waiting_on_responses: List[Dict[str, Any]] = []
    metrics: List[BriefingMetric] = []
    created_at: datetime

    model_config = {"from_attributes": True}


class DashboardOverviewResponse(BaseModel):
    greeting_name: str
    date_display: str
    critical_count: int
    unread_important_count: int
    pending_tasks_count: int
    deadlines_count: int
    top_priorities: List[Dict[str, Any]]
    briefing_snippet: Dict[str, Any]
    recent_emails: List[Dict[str, Any]]


class AnalyticsResponse(BaseModel):
    total_emails_processed: int
    emails_by_category: Dict[str, int]
    emails_by_priority: Dict[str, int]
    tasks_completion_rate: float
    total_tasks_created: int
    total_tasks_completed: int
    avg_ai_latency_ms: float
    estimated_time_saved_minutes: int
