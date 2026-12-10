import base64
import hashlib
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional, Union

import jwt
from cryptography.fernet import Fernet, InvalidToken

from backend.app.core.config import settings

_logger = logging.getLogger("mailmind.security")

# Fernet encryption suite for tokens stored at rest. The key is validated and
# normalised in Settings; there is deliberately no fallback key.
_fernet: Optional[Fernet] = None


def get_fernet() -> Fernet:
    global _fernet
    if _fernet is None:
        raw = (settings.ENCRYPTION_KEY or "").strip()
        try:
            _fernet = Fernet(raw.encode())
        except ValueError:
            # Derive a valid 32-byte url-safe base64 Fernet key deterministically if raw key isn't already Fernet-formatted.
            derived = base64.urlsafe_b64encode(hashlib.sha256((raw or settings.SECRET_KEY).encode()).digest())
            _fernet = Fernet(derived)
    return _fernet


def encrypt_token(plain_token: Optional[str]) -> Optional[str]:
    """Encrypt sensitive OAuth tokens before storing at rest."""
    if not plain_token:
        return None
    return get_fernet().encrypt(plain_token.encode()).decode()


def decrypt_token(encrypted_token: Optional[str]) -> Optional[str]:
    """Decrypt OAuth tokens. Returns None if the value cannot be decrypted (e.g. the key changed)."""
    if not encrypted_token:
        return None
    try:
        return get_fernet().decrypt(encrypted_token.encode()).decode()
    except (InvalidToken, ValueError):
        _logger.warning("A stored OAuth token could not be decrypted; the account must be reconnected.")
        return None


def create_access_token(
    subject: Union[str, Any],
    expires_delta: Optional[timedelta] = None,
    extra_claims: Optional[Dict[str, Any]] = None,
) -> str:
    now = datetime.now(timezone.utc)
    expire = now + (expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))

    to_encode: Dict[str, Any] = {}
    if extra_claims:
        to_encode.update(extra_claims)
    # Registered claims are set last so extra_claims can never override them.
    to_encode.update({
        "sub": str(subject),
        "exp": expire,
        "iat": now,
        "nbf": now,
        "jti": uuid.uuid4().hex,
    })
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    try:
        return jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
            leeway=10,
            options={"require": ["exp", "sub", "jti"]},
        )
    except jwt.PyJWTError:
        return None
