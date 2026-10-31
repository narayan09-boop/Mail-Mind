from datetime import datetime, timezone
from typing import Optional, List, Tuple
from sqlalchemy import select, update, desc, and_
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.models.task import Task, Deadline
from backend.app.schemas.task import TaskCreate, TaskUpdate


class TaskRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_id(self, task_id: str, user_id: str) -> Optional[Task]:
        stmt = select(Task).where(Task.id == task_id, Task.user_id == user_id)
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def create(self, user_id: str, task_in: TaskCreate) -> Task:
        task = Task(
            user_id=user_id,
            source_email_id=task_in.source_email_id,
            source_thread_id=task_in.source_thread_id,
            source_label=task_in.source_label or "",
            title=task_in.title,
            description=task_in.description or "",
            due_date=task_in.due_date,
            due_date_str=task_in.due_date_str or "",
            is_inferred_due=task_in.is_inferred_due,
            priority=task_in.priority,
            status=task_in.status,
            completed=task_in.completed,
            confidence_score=task_in.confidence_score,
        )
        self.db.add(task)
        await self.db.flush()
        await self.db.refresh(task)
        return task

    async def update(self, task: Task, task_in: TaskUpdate) -> Task:
        data = task_in.model_dump(exclude_unset=True)
        if "due_date" in data and data["due_date"] is not None:
            task.is_manual_due = True
        if "completed" in data:
            task.status = "completed" if data["completed"] else "pending"

        for k, v in data.items():
            setattr(task, k, v)

        await self.db.flush()
        await self.db.refresh(task)
        return task

    async def delete(self, task: Task) -> None:
        await self.db.delete(task)
        await self.db.flush()

    async def list_tasks(
        self,
        user_id: str,
        status: Optional[str] = None,
        priority: Optional[str] = None,
        include_dismissed: bool = False,
    ) -> List[Task]:
        stmt = select(Task).where(Task.user_id == user_id)
        
        if not include_dismissed and status != "dismissed":
            stmt = stmt.where(Task.status != "dismissed")
        if status:
            stmt = stmt.where(Task.status == status)
        if priority:
            stmt = stmt.where(Task.priority == priority)

        # Order by priority weight and due date
        stmt = stmt.order_by(Task.completed, desc(Task.priority == "critical"), desc(Task.priority == "high"), Task.due_date.nulls_last())
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def save_extracted_deadline(
        self,
        source_email_id: str,
        source_thread_id: Optional[str],
        title: str,
        deadline_date: datetime,
        is_explicit: bool = True,
        confidence: float = 1.0,
    ) -> Deadline:
        deadline = Deadline(
            source_email_id=source_email_id,
            source_thread_id=source_thread_id,
            title=title,
            deadline_date=deadline_date,
            is_explicit=is_explicit,
            confidence=confidence,
        )
        self.db.add(deadline)
        await self.db.flush()
        await self.db.refresh(deadline)
        return deadline
