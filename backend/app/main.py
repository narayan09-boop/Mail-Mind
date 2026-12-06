import re
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from backend.app.core.config import settings
from backend.app.core.database import init_db
from backend.app.core.mongodb import init_mongo, close_mongo, get_mongo_db
from backend.app.core.logging import setup_logging, logger
from backend.app.integrations.errors import GoogleReconnectRequired
from backend.app.utils.email_security import InvalidEmailInput

# Routers
from backend.app.api.v1.auth import router as auth_router
from backend.app.api.v1.emails import router as emails_router
from backend.app.api.v1.tasks import router as tasks_router
from backend.app.api.v1.drafts import router as drafts_router
from backend.app.api.v1.intelligence import router as intelligence_router
from backend.app.api.v1.dashboard import router as dashboard_router
from backend.app.api.v1.settings import router as settings_router
from backend.app.api.v1.calendar import router as calendar_router
from backend.app.api.v1.agent import router as agent_router
from backend.app.api.v1.rules import router as rules_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    setup_logging()
    logger.info(f"Starting {settings.PROJECT_NAME} v{settings.VERSION} [{settings.ENVIRONMENT}]")
    await init_db()
    await init_mongo()
    logger.info("Database initialized successfully.")

    yield
    # Shutdown
    logger.info("Shutting down MailMind backend...")
    await close_mongo()


# Interactive API docs only in development; in production they advertise every endpoint.
_docs_enabled = settings.is_development

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="MailMind  AI-powered email intelligence and productivity assistant",
    openapi_url=f"{settings.API_V1_STR}/openapi.json" if _docs_enabled else None,
    docs_url=f"{settings.API_V1_STR}/docs" if _docs_enabled else None,
    redoc_url=f"{settings.API_V1_STR}/redoc" if _docs_enabled else None,
    lifespan=lifespan,
)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=settings.CORS_ORIGIN_REGEX or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(GoogleReconnectRequired)
async def google_reconnect_handler(request: Request, exc: GoogleReconnectRequired):
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={"error": "GoogleReconnectRequired", "message": exc.message, "detail": exc.message},
    )


@app.exception_handler(InvalidEmailInput)
async def invalid_email_input_handler(request: Request, exc: InvalidEmailInput):
    return JSONResponse(
        status_code=status.HTTP_400_BAD_REQUEST,
        content={"error": "InvalidEmailInput", "message": str(exc), "detail": str(exc)},
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    # Log the type and stack trace for debugging; never send internal details to the client.
    logger.error(f"Unhandled exception on {request.method} {request.url.path}: {type(exc).__name__}", exc_info=True)
    headers = {}
    origin = request.headers.get("origin")
    regex_ok = bool(origin and settings.CORS_ORIGIN_REGEX and re.match(settings.CORS_ORIGIN_REGEX, origin))
    if origin and (origin in settings.CORS_ORIGINS or "*" in settings.CORS_ORIGINS or regex_ok):
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
        headers["Vary"] = "Origin"
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"error": "InternalServerError", "message": "An unexpected error occurred. Please try again."},
        headers=headers,
    )


# Health checks
@app.get("/health", tags=["Health"])
@app.get(f"{settings.API_V1_STR}/health", tags=["Health"])
async def health_check():
    mongo_db = get_mongo_db()
    return {
        "status": "healthy",
        "app": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "environment": settings.ENVIRONMENT,
        "databases": {
            "sqlite_relational": "connected",
            "mongodb": "connected" if mongo_db is not None else "standby_waiting_for_uri",
        },
    }


# Include V1 API Routers
app.include_router(auth_router, prefix=settings.API_V1_STR)
app.include_router(emails_router, prefix=settings.API_V1_STR)
app.include_router(intelligence_router, prefix=settings.API_V1_STR)
app.include_router(tasks_router, prefix=settings.API_V1_STR)
app.include_router(drafts_router, prefix=settings.API_V1_STR)
app.include_router(dashboard_router, prefix=settings.API_V1_STR)
app.include_router(settings_router, prefix=settings.API_V1_STR)
app.include_router(calendar_router, prefix=settings.API_V1_STR)
app.include_router(agent_router, prefix=settings.API_V1_STR)
app.include_router(rules_router, prefix=settings.API_V1_STR)
