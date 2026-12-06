from typing import List
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.api.deps import AI_LIMIT, SEND_LIMIT
from backend.app.core.database import get_db
from backend.app.models.user import User
from backend.app.schemas.draft import ReplyDraftResponse, ReplyDraftCreate, ReplyDraftUpdate
from backend.app.repositories.draft_repository import DraftRepository
from backend.app.repositories.email_repository import EmailRepository
from backend.app.services.auth_service import get_current_user
from backend.app.services.gemini_service import gemini_service
from backend.app.services.reply_service import ReplyService

router = APIRouter(prefix="/drafts", tags=["Drafts"])


class SendDraftRequest(BaseModel):
    save_only: bool = False


class PolishTextRequest(BaseModel):
    text: str = Field(..., max_length=20_000)
    instruction: str = Field("Make it crisp, clear, and executive-ready", max_length=1000)


@router.post("/polish", summary="Polish or rewrite email/draft text with Gemini", dependencies=[Depends(AI_LIMIT)])
async def polish_text(
    payload: PolishTextRequest,
    current_user: User = Depends(get_current_user),
):
    polished = await gemini_service.polish_email_text(payload.text, payload.instruction)
    return {"content": polished}


@router.get("", response_model=List[ReplyDraftResponse], summary="List saved reply drafts")
async def list_drafts(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = DraftRepository(db)
    drafts = await repo.list_drafts(user_id=current_user.id)
    return [ReplyDraftResponse.model_validate(d) for d in drafts]


@router.post("", response_model=ReplyDraftResponse, status_code=status.HTTP_201_CREATED, summary="Create a new draft")
async def create_draft(
    payload: ReplyDraftCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    email_repo = EmailRepository(db)
    email_obj = await email_repo.get_by_id(payload.email_id, current_user.id)
    thread_id = email_obj.gmail_thread_id if email_obj else "th_default"

    repo = DraftRepository(db)
    draft = await repo.create(
        user_id=current_user.id,
        gmail_thread_id=thread_id,
        draft_in=payload,
    )
    return ReplyDraftResponse.model_validate(draft)


@router.patch("/{draft_id}", response_model=ReplyDraftResponse, summary="Update draft content or subject")
async def update_draft(
    draft_id: str,
    payload: ReplyDraftUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = DraftRepository(db)
    draft = await repo.get_by_id(draft_id=draft_id, user_id=current_user.id)
    if not draft:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Draft not found.")

    updated = await repo.update(draft=draft, draft_in=payload)
    return ReplyDraftResponse.model_validate(updated)


@router.delete("/{draft_id}", summary="Delete a saved draft")
async def delete_draft(
    draft_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = DraftRepository(db)
    draft = await repo.get_by_id(draft_id=draft_id, user_id=current_user.id)
    if not draft:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Draft not found.")
    await repo.delete(draft)
    return {"status": "deleted", "id": draft_id}


@router.post(
    "/{draft_id}/send",
    summary="Explicitly confirm and send draft (or save to Gmail Drafts)",
    dependencies=[Depends(SEND_LIMIT)],
)
async def send_draft(
    draft_id: str,
    payload: SendDraftRequest = SendDraftRequest(),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    reply_service = ReplyService(db)
    return await reply_service.send_draft(draft_id=draft_id, user=current_user, save_only=payload.save_only)
