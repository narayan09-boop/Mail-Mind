import base64
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional, Union
from cryptography.fernet import Fernet
from jose import JWTError, jwt
from passlib.context import CryptContext
from backend.app.core.config import settings

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# Fernet encryption suite for tokens stored at rest
_fernet: Optional[Fernet] = None


def get_fernet() -> Fernet:
    global _fernet
    if _fernet is None:
        try:
            # Ensure key is 32 url-safe base64-encoded bytes
            key = settings.ENCRYPTION_KEY.encode()
            _fernet = Fernet(key)
        except Exception:
            # If invalid or default not properly padded, generate consistent key
            raw_key = (settings.SECRET_KEY * 4)[:32].encode()
            b64_key = base64.urlsafe_b64encode(raw_key)
            _fernet = Fernet(b64_key)
    return _fernet


def encrypt_token(plain_token: Optional[str]) -> Optional[str]:
    """Encrypt sensitive OAuth tokens before storing at rest."""
    if not plain_token:
        return None
    fernet = get_fernet()
    return fernet.encrypt(plain_token.encode()).decode()


def decrypt_token(encrypted_token: Optional[str]) -> Optional[str]:
    """Decrypt sensitive OAuth tokens retrieved from the database."""
    if not encrypted_token:
        return None
    try:
        fernet = get_fernet()
        return fernet.decrypt(encrypted_token.encode()).decode()
    except Exception:
        return None


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)


def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)


def create_access_token(
    subject: Union[str, Any],
    expires_delta: Optional[timedelta] = None,
    extra_claims: Optional[Dict[str, Any]] = None
) -> str:
    now = datetime.now(timezone.utc)
    if expires_delta:
        expire = now + expires_delta
    else:
        expire = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    
    to_encode: Dict[str, Any] = {
        "sub": str(subject),
        "exp": expire,
        "iat": now,
        "nbf": now
    }
    if extra_claims:
        to_encode.update(extra_claims)
        
    encoded_jwt = jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    return encoded_jwt


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        return payload
    except JWTError:
        return None
