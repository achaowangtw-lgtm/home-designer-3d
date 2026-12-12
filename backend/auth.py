import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any, Dict, Optional

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from backend.database import UserModel, get_db

JWT_SECRET = os.environ.get("HOMEDESIGNER_JWT_SECRET", "homedesigner-local-dev-secret-key-2026")
JWT_EXPIRES_SECONDS = 60 * 60 * 24 * 14  # 14 days

security_optional = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"pbkdf2_sha256${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        _, salt, expected_hex = stored_hash.split("$", 2)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(val: str) -> bytes:
    pad = "=" * ((4 - len(val) % 4) % 4)
    return base64.urlsafe_b64decode(val + pad)


def create_access_token(user_id: str, email: str, name: str) -> str:
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode("utf-8"))
    payload_obj = {
        "sub": user_id,
        "email": email,
        "name": name,
        "exp": int(time.time()) + JWT_EXPIRES_SECONDS,
    }
    payload = _b64url_encode(json.dumps(payload_obj).encode("utf-8"))
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = hmac.new(JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> Optional[Dict[str, Any]]:
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header, payload, sig_b64 = parts
        signing_input = f"{header}.{payload}".encode("ascii")
        expected_sig = hmac.new(JWT_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
        if not hmac.compare_digest(_b64url_encode(expected_sig), sig_b64):
            return None
        payload_obj = json.loads(_b64url_decode(payload).decode("utf-8"))
        if int(payload_obj.get("exp", 0)) < int(time.time()):
            return None
        return payload_obj
    except Exception:
        return None


def get_optional_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security_optional),
    db: Session = Depends(get_db),
) -> Optional[UserModel]:
    if not credentials or not credentials.credentials:
        return None
    payload = decode_access_token(credentials.credentials)
    if not payload or not payload.get("sub"):
        return None
    return db.query(UserModel).filter(UserModel.id == payload["sub"]).first()


def require_current_user(
    user: Optional[UserModel] = Depends(get_optional_current_user),
) -> UserModel:
    if not user:
        raise HTTPException(status_code=401, detail="請先登入帳號後再執行此操作")
    return user
