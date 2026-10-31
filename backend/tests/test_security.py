import pytest
from backend.app.core.security import encrypt_token, decrypt_token, create_access_token, decode_access_token


def test_token_encryption_at_rest():
    raw_token = "ya29.a0AfH6SMB_secret_oauth_token_12345"
    encrypted = encrypt_token(raw_token)

    assert encrypted is not None
    assert encrypted != raw_token
    assert not encrypted.startswith("ya29")

    decrypted = decrypt_token(encrypted)
    assert decrypted == raw_token


def test_empty_token_encryption():
    assert encrypt_token(None) is None
    assert decrypt_token(None) is None


def test_jwt_token_creation_and_decoding():
    user_id = "test_user_uuid_456"
    token = create_access_token(subject=user_id, extra_claims={"role": "admin"})

    payload = decode_access_token(token)
    assert payload is not None
    assert payload["sub"] == user_id
    assert payload["role"] == "admin"
