import asyncio
import os

# Test settings must be in place before the app (and its Settings object) is imported.
# Demo mode lets the fixtures use mock Google tokens; no real Google/Gemini call is made.
os.environ["ENVIRONMENT"] = "test"
os.environ["ALLOW_DEMO_MODE"] = "true"
os.environ["RATE_LIMIT_ENABLED"] = "false"
os.environ["SECRET_KEY"] = "test-secret-key-for-pytest-only-0123456789abcdef"
os.environ["ENCRYPTION_KEY"] = "pXo2ZCxj0p0sQ0r3uE0F3o8kq0m6P7mJbH1o2kYpZ1c="
os.environ["GEMINI_API_KEY"] = ""
os.environ["GOOGLE_CLIENT_ID"] = ""
os.environ["GOOGLE_CLIENT_SECRET"] = ""
os.environ["MONGODB_URI"] = ""

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from backend.app.core.database import Base, get_db
from backend.app.core.config import settings
from backend.app.core.security import create_access_token
from backend.app.main import app
from backend.app.models.user import User
from backend.app.models.account import ConnectedAccount

# In-memory SQLite async test database
TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"

test_engine = create_async_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
)

TestingSessionLocal = async_sessionmaker(
    bind=test_engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


@pytest_asyncio.fixture(scope="session")
def event_loop():
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest_asyncio.fixture(scope="function")
async def db_session():
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with TestingSessionLocal() as session:
        # Preseed test user
        user = User(
            id="test_user_id_123",
            email="alex@northstar.co",
            full_name="Alex Kim",
            avatar_url="https://images.unsplash.com/photo-1534528741775-53994a69daeb",
        )
        session.add(user)
        account = ConnectedAccount(
            id="test_account_id_123",
            user_id=user.id,
            account_email=user.email,
            provider="google",
            scopes=" ".join(settings.GMAIL_SCOPES),
        )
        account.access_token = "mock_test_token"
        account.refresh_token = "mock_refresh_token"
        session.add(account)
        await session.commit()

        yield session

    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest_asyncio.fixture(scope="function")
async def client(db_session: AsyncSession):
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    token = create_access_token(subject="test_user_id_123", extra_claims={"email": "alex@northstar.co"})
    transport = ASGITransport(app=app)
    async with AsyncClient(
        transport=transport,
        base_url="http://test",
        headers={"Authorization": f"Bearer {token}"},
    ) as ac:
        yield ac
    app.dependency_overrides.clear()
