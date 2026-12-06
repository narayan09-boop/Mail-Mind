from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.api.deps import AI_LIMIT
from backend.app.core.database import get_db
from backend.app.models.user import User
from backend.app.schemas.briefing import DailyBriefingResponse, DashboardOverviewResponse, AnalyticsResponse
from backend.app.services.auth_service import get_current_user
from backend.app.services.briefing_service import BriefingService

router = APIRouter(tags=["Dashboard"])


@router.get("/dashboard/overview", response_model=DashboardOverviewResponse, summary="Get dashboard home overview metrics and priorities")
async def get_overview(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = BriefingService(db)
    return await service.get_dashboard_overview(current_user)


@router.get("/dashboard/briefing", response_model=DailyBriefingResponse, summary="Get current daily executive briefing")
async def get_daily_briefing(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = BriefingService(db)
    return await service.get_or_generate_briefing(current_user, force_refresh=False)


@router.post(
    "/dashboard/briefing/refresh",
    response_model=DailyBriefingResponse,
    summary="Force regenerate fresh daily briefing",
    dependencies=[Depends(AI_LIMIT)],
)
async def refresh_daily_briefing(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = BriefingService(db)
    return await service.get_or_generate_briefing(current_user, force_refresh=True)


@router.get("/analytics", response_model=AnalyticsResponse, summary="Get email and AI productivity analytics")
async def get_analytics(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = BriefingService(db)
    return await service.get_analytics(current_user)
