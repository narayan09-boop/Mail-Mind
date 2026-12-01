from typing import Optional
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.models.user import User
from backend.app.services.auth_service import get_current_user
from backend.app.services.workspace_service import WorkspaceService

router = APIRouter(tags=["Rules & Contacts"])


class RuleCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    match_field: str = Field(default="sender", description="sender | domain | subject | body")
    match_value: str = Field(..., min_length=1, max_length=255)
    action_category: Optional[str] = None
    action_priority: Optional[str] = None
    action_archive: bool = False
    action_star: bool = False
    action_mark_read: bool = False
    is_active: bool = True


class RuleUpdate(BaseModel):
    name: Optional[str] = None
    match_field: Optional[str] = None
    match_value: Optional[str] = None
    action_category: Optional[str] = None
    action_priority: Optional[str] = None
    action_archive: Optional[bool] = None
    action_star: Optional[bool] = None
    action_mark_read: Optional[bool] = None
    is_active: Optional[bool] = None


class VipContactUpsert(BaseModel):
    email: str
    name: str = ""
    notes: str = ""
    auto_priority: str = "high"


@router.get("/rules", summary="List automated email triage rules")
async def list_rules(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await WorkspaceService(db).list_rules(current_user)


@router.post("/rules", summary="Create a new automated email triage rule")
async def create_rule(
    payload: RuleCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await WorkspaceService(db).create_rule(current_user, payload.model_dump())


@router.patch("/rules/{rule_id}", summary="Update an automated email triage rule")
async def update_rule(
    rule_id: str,
    payload: RuleUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await WorkspaceService(db).update_rule(current_user, rule_id, payload.model_dump(exclude_unset=True))


@router.delete("/rules/{rule_id}", summary="Delete an automated email triage rule")
async def delete_rule(
    rule_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await WorkspaceService(db).delete_rule(current_user, rule_id)


@router.post("/rules/run", summary="Apply all active rules retroactively to existing inbox")
async def run_all_rules(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await WorkspaceService(db).run_all_rules(current_user)


@router.get("/contacts", summary="List sender intelligence & VIP contacts directory")
async def list_contacts(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await WorkspaceService(db).list_contacts_directory(current_user)


@router.post("/contacts/vip", summary="Mark or update a sender as VIP")
async def mark_vip(
    payload: VipContactUpsert,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await WorkspaceService(db).upsert_vip_contact(
        user=current_user,
        email=payload.email,
        name=payload.name,
        notes=payload.notes,
        auto_priority=payload.auto_priority,
    )


@router.delete("/contacts/vip", summary="Remove VIP status from a sender")
async def unmark_vip(
    email: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await WorkspaceService(db).remove_vip_contact(current_user, email)
