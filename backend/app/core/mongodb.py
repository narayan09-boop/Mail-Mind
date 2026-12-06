from typing import Optional, Dict, Any
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from backend.app.core.config import settings
from backend.app.core.logging import logger

_mongo_client: Optional[AsyncIOMotorClient] = None
_mongo_db: Optional[AsyncIOMotorDatabase] = None


async def init_mongo() -> Optional[AsyncIOMotorDatabase]:
    """Initializes async connection to MongoDB cluster or local instance."""
    global _mongo_client, _mongo_db
    uri = settings.MONGODB_URI
    if not uri:
        logger.info("MONGODB_URI not provided; MongoDB layer in standby mode (using SQLite/PostgreSQL default).")
        return None

    try:
        _mongo_client = AsyncIOMotorClient(uri, serverSelectionTimeoutMS=5000)
        _mongo_db = _mongo_client[settings.MONGODB_DB_NAME]
        # Verify connectivity
        await _mongo_client.admin.command("ping")
        logger.info(f"Successfully connected to MongoDB database '{settings.MONGODB_DB_NAME}'.")

        # Ensure index on emails and tasks
        await _mongo_db.emails.create_index("user_id")
        await _mongo_db.emails.create_index("gmail_message_id", unique=True)
        await _mongo_db.tasks.create_index("user_id")
        await _mongo_db.users.create_index("email", unique=True)
        return _mongo_db
    except Exception as e:
        # Never log the URI (or the raw error, which can repeat it): it may contain credentials.
        logger.warning(
            f"Could not connect to MongoDB ({type(e).__name__}). Falling back to relational storage."
        )
        _mongo_client = None
        _mongo_db = None
        return None


def get_mongo_db() -> Optional[AsyncIOMotorDatabase]:
    """Returns the initialized MongoDB database instance, or None if unconfigured."""
    return _mongo_db


async def close_mongo():
    """Closes active MongoDB client connection."""
    global _mongo_client, _mongo_db
    if _mongo_client:
        _mongo_client.close()
        _mongo_client = None
        _mongo_db = None
        logger.info("MongoDB connection closed.")

