from __future__ import annotations

import hashlib
import json
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
import jwt
from fastapi import Cookie, Depends, Header, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import AuditLog, Profile, User
from app.services.glicko2 import ensure_user_ratings

ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password: str, password_hash: str | None) -> bool:
    if not password_hash:
        return False
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_session_token(user_id: str, role: str, hours: int | None = None) -> str:
    exp_hours = hours if hours is not None else settings.session_expire_hours
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "role": role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=exp_hours)).timestamp()),
        "type": "session",
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def create_ws_ticket(user_id: str, username: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "username": username,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=30)).timestamp()),
        "type": "ws",
    }
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def decode_token(token: str) -> dict[str, Any] | None:
    try:
        return jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
    except Exception:
        return None


def set_auth_cookies(response: Response, session_token: str) -> str:
    csrf_token = secrets.token_urlsafe(24)
    max_age = settings.session_expire_hours * 3600
    secure = settings.environment == "production"
    response.set_cookie(
        key=settings.session_cookie_name,
        value=session_token,
        httponly=True,
        secure=secure,
        samesite="lax",
        max_age=max_age,
        path="/",
    )
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=csrf_token,
        httponly=False,
        secure=secure,
        samesite="lax",
        max_age=max_age,
        path="/",
    )
    return csrf_token


def clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(settings.session_cookie_name, path="/")
    response.delete_cookie(settings.csrf_cookie_name, path="/")


def extract_token_from_request(
    request: Request,
    authorization: str | None = Header(default=None),
) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip()
    cookie_tok = request.cookies.get(settings.session_cookie_name)
    if cookie_tok:
        return cookie_tok
    return None


def get_optional_user(
    request: Request,
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
) -> User | None:
    token = extract_token_from_request(request, authorization)
    if not token:
        return None
    payload = decode_token(token)
    if not payload or not payload.get("sub"):
        return None
    user = db.query(User).filter(User.id == str(payload["sub"])).first()
    if not user or not user.is_active or user.is_banned:
        return None
    return user


def get_current_user(user: User | None = Depends(get_optional_user)) -> User:
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
        )
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator privileges required.",
        )
    return user


def create_user_with_profile(
    db: Session,
    *,
    email: str,
    username: str,
    password: str | None,
    display_name: str | None = None,
    google_sub: str | None = None,
    role: str = "PLAYER",
    title: str | None = None,
    initial_rating: float = 1200.0,
) -> User:
    clean_email = email.strip().lower()
    clean_username = username.strip()
    user = User(
        email=clean_email,
        username=clean_username,
        password_hash=hash_password(password) if password else None,
        google_sub=google_sub,
        role=role,
        last_login_at=datetime.now(timezone.utc),
    )
    db.add(user)
    db.flush()

    profile = Profile(
        user_id=user.id,
        display_name=(display_name or clean_username).strip(),
        title=title,
    )
    db.add(profile)
    ratings = ensure_user_ratings(db, user.id)
    if initial_rating != 1200.0:
        for r in ratings.values():
            r.rating = initial_rating
            r.peak_rating = initial_rating
            r.rd = 95.0
            r.rating_history_json = json.dumps([{"at": datetime.now(timezone.utc).isoformat(), "rating": initial_rating}])
    db.flush()
    return user


def generate_reset_token(db: Session, user: User) -> str:
    raw = secrets.token_urlsafe(32)
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    user.reset_token_hash = digest
    user.reset_expires_at = datetime.now(timezone.utc) + timedelta(minutes=30)
    db.flush()
    return raw


def verify_reset_token(user: User, raw_token: str) -> bool:
    if not user.reset_token_hash or not user.reset_expires_at:
        return False
    exp = user.reset_expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        return False
    digest = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    return secrets.compare_digest(digest, user.reset_token_hash)


def record_audit(
    db: Session,
    *,
    actor_user_id: str | None,
    action: str,
    target_type: str,
    target_id: str | None = None,
    ip_address: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_user_id,
            action=action,
            target_type=target_type,
            target_id=target_id,
            ip_address=ip_address,
            metadata_json=json.dumps(metadata or {}),
        )
    )
