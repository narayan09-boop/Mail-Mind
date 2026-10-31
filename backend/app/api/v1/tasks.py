from typing import Optional, List
from fastapi import APIRouter, Depends, Query, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.models.user import User
from backend.app.schemas.task import TaskResponse, TaskCreate, TaskUpdate
from backend.app.repositories.task_repository import TaskRepository
from backend.app.services.auth_service import get_current_user

router = APIRouter(prefix="/tasks", tags=["Tasks"])


@router.get("", response_model=List[TaskResponse], summary="List tasks with filtering")
async def list_tasks(
    status_filter: Optional[str] = Query(None, alias="status", description="Filter by status (pending, in_progress, completed, dismissed)"),
    priority: Optional[str] = Query(None, description="Filter by priority (critical, high, medium, low)"),
    include_dismissed: bool = Query(False, description="Include dismissed tasks"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = TaskRepository(db)
    tasks = await repo.list_tasks(
        user_id=current_user.id,
        status=status_filter,
        priority=priority,
        include_dismissed=include_dismissed,
    )
    return [TaskResponse.model_validate(t) for t in tasks]


@router.post("", response_model=TaskResponse, status_code=status.HTTP_201_CREATED, summary="Create a new task")
async def create_task(
    payload: TaskCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = TaskRepository(db)
    task = await repo.create(user_id=current_user.id, task_in=payload)
    return TaskResponse.model_validate(task)


@router.patch("/{task_id}", response_model=TaskResponse, summary="Update task status, due date, or priority")
async def update_task(
    task_id: str,
    payload: TaskUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = TaskRepository(db)
    task = await repo.get_by_id(task_id=task_id, user_id=current_user.id)
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")
    
    updated = await repo.update(task=task, task_in=payload)
    return TaskResponse.model_validate(updated)


@router.delete("/{task_id}", summary="Delete or dismiss a task")
async def delete_task(
    task_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = TaskRepository(db)
    task = await repo.get_by_id(task_id=task_id, user_id=current_user.id)
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found.")
    
    await repo.delete(task)
    return {"message": "Task deleted successfully", "id": task_id}
