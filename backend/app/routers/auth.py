from __future__ import annotations

import json
import secrets
from datetime import datetime, timezone
from urllib.parse import urlencode
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import Notification, Profile, User
from app.schemas import (
    GoogleCallbackRequest,
    LoginRequest,
    PasswordResetConfirmRequest,
    PasswordResetRequest,
    ProfileUpdateRequest,
    RegisterRequest,
)
from app.services.auth import (
    clear_auth_cookies,
    create_session_token,
    create_user_with_profile,
    create_ws_ticket,
    generate_reset_token,
    get_current_user,
    hash_password,
    record_audit,
    set_auth_cookies,
    verify_password,
    verify_reset_token,
)
from app.services.glicko2 import ensure_user_ratings

router = APIRouter(prefix="/api/auth", tags=["auth"])


def serialize_me(db: Session, user: User) -> dict:
    ratings = ensure_user_ratings(db, user.id)
    prof = user.profile
    unread = (
        db.query(Notification)
        .filter(Notification.user_id == user.id, Notification.is_read == False)  # noqa: E712
        .count()
    )
    return {
        "id": user.id,
        "email": user.email,
        "username": user.username,
        "role": user.role,
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "unread_notifications": unread,
        "profile": {
            "display_name": prof.display_name if prof else user.username,
            "bio": prof.bio if prof else "",
            "country_code": prof.country_code if prof else "IN",
            "avatar_url": prof.avatar_url if prof else None,
            "title": prof.title if prof else None,
            "board_theme": prof.board_theme if prof else "royal_gold",
            "piece_theme": prof.piece_theme if prof else "neo_crown",
            "preferred_time_control": prof.preferred_time_control if prof else "3+2",
            "streak_days": prof.streak_days if prof else 0,
            "total_games": prof.total_games if prof else 0,
            "wins": prof.wins if prof else 0,
            "losses": prof.losses if prof else 0,
            "draws": prof.draws if prof else 0,
        },
        "ratings": {
            cat: {
                "rating": round(r.rating, 1),
                "rd": round(r.rd, 1),
                "peak_rating": round(r.peak_rating, 1),
                "games_played": r.games_played,
                "wins": r.wins,
                "losses": r.losses,
                "draws": r.draws,
                "history": json.loads(r.rating_history_json or "[]"),
            }
            for cat, r in ratings.items()
        },
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email_clean = payload.email.strip().lower()
    username_clean = payload.username.strip()

    existing = (
        db.query(User)
        .filter(or_(User.email == email_clean, User.username.ilike(username_clean)))
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="Email or username is already registered.")

    user = create_user_with_profile(
        db,
        email=email_clean,
        username=username_clean,
        password=payload.password,
        display_name=payload.display_name,
    )
    db.add(
        Notification(
            user_id=user.id,
            type="SYSTEM",
            title="Welcome to Grandmaster Arena",
            body="Your account is active! Challenge Stockfish, enter rated matchmaking, or solve today's Daily Puzzle.",
            action_url="/puzzles",
        )
    )
    record_audit(
        db,
        actor_user_id=user.id,
        action="USER_REGISTER",
        target_type="user",
        target_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(user)

    token = create_session_token(user.id, user.role)
    csrf = set_auth_cookies(response, token)
    return {"user": serialize_me(db, user), "token": token, "csrf_token": csrf}


@router.post("/login")
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    ident = payload.identifier.strip()
    user = (
        db.query(User)
        .filter(or_(User.email == ident.lower(), User.username.ilike(ident)))
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email/username or password.")
    if user.is_banned or not user.is_active:
        raise HTTPException(status_code=403, detail="This account has been suspended by moderation.")

    user.last_login_at = datetime.now(timezone.utc)
    record_audit(
        db,
        actor_user_id=user.id,
        action="USER_LOGIN",
        target_type="user",
        target_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(user)

    token = create_session_token(user.id, user.role)
    csrf = set_auth_cookies(response, token)
    return {"user": serialize_me(db, user), "token": token, "csrf_token": csrf}


@router.post("/logout")
def logout(response: Response):
    clear_auth_cookies(response)
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return {"user": serialize_me(db, user)}


@router.post("/ws-ticket")
def issue_ws_ticket(user: User = Depends(get_current_user)):
    return {"ticket": create_ws_ticket(user.id, user.username)}


@router.patch("/profile")
def update_profile(payload: ProfileUpdateRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    prof = db.query(Profile).filter(Profile.user_id == user.id).first()
    if not prof:
        prof = Profile(user_id=user.id, display_name=user.username)
        db.add(prof)
    for field in ("display_name", "bio", "country_code", "board_theme", "piece_theme", "preferred_time_control"):
        val = getattr(payload, field)
        if val is not None:
            setattr(prof, field, val.strip())
    db.commit()
    db.refresh(user)
    return {"user": serialize_me(db, user)}


@router.get("/google/url")
def google_oauth_url():
    if not settings.google_client_id:
        return {
            "configured": False,
            "url": None,
            "message": "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend .env to enable live Google OAuth redirect.",
        }
    params = urlencode(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": settings.google_redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "access_type": "offline",
            "prompt": "select_account",
        }
    )
    return {"configured": True, "url": f"https://accounts.google.com/o/oauth2/v2/auth?{params}"}


@router.post("/google/callback")
async def google_oauth_callback(
    payload: GoogleCallbackRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    if not settings.google_client_id or not settings.google_client_secret:
        raise HTTPException(status_code=503, detail="Google OAuth credentials are not configured on this server.")
    if not payload.code:
        raise HTTPException(status_code=400, detail="Authorization code is required.")

    async with httpx.AsyncClient(timeout=15.0) as client:
        tok_resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": payload.code,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "redirect_uri": settings.google_redirect_uri,
                "grant_type": "authorization_code",
            },
        )
        if tok_resp.status_code != 200:
            raise HTTPException(status_code=401, detail="Google token exchange failed.")
        tokens = tok_resp.json()
        info_resp = await client.get(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            headers={"Authorization": f"Bearer {tokens.get('access_token', '')}"},
        )
        if info_resp.status_code != 200:
            raise HTTPException(status_code=401, detail="Failed to fetch Google user profile.")
        ginfo = info_resp.json()

    email = str(ginfo.get("email") or "").lower().strip()
    google_sub = str(ginfo.get("sub") or "").strip()
    if not email or not google_sub:
        raise HTTPException(status_code=400, detail="Google account did not supply verified email.")

    user = db.query(User).filter(or_(User.google_sub == google_sub, User.email == email)).first()
    if not user:
        base_uname = "".join(ch for ch in email.split("@")[0] if ch.isalnum() or ch == "_")[:24] or "Grandmaster"
        uname = base_uname
        while db.query(User).filter(User.username.ilike(uname)).first():
            uname = f"{base_uname}_{secrets.randbelow(9000) + 1000}"
        user = create_user_with_profile(
            db,
            email=email,
            username=uname,
            password=None,
            display_name=ginfo.get("name") or uname,
            google_sub=google_sub,
        )
    else:
        user.google_sub = google_sub
        user.last_login_at = datetime.now(timezone.utc)

    if user.is_banned:
        raise HTTPException(status_code=403, detail="This account has been suspended.")

    record_audit(
        db,
        actor_user_id=user.id,
        action="USER_GOOGLE_LOGIN",
        target_type="user",
        target_id=user.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    db.refresh(user)

    token = create_session_token(user.id, user.role)
    csrf = set_auth_cookies(response, token)
    return {"user": serialize_me(db, user), "token": token, "csrf_token": csrf}


@router.post("/password-reset/request")
def request_password_reset(payload: PasswordResetRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.strip().lower()).first()
    dev_token = None
    if user:
        raw = generate_reset_token(db, user)
        db.commit()
        if settings.environment != "production":
            dev_token = raw
    return {
        "ok": True,
        "message": "If that email exists, a 30-minute recovery token has been generated.",
        "recovery_token": dev_token,
    }


@router.post("/password-reset/confirm")
def confirm_password_reset(payload: PasswordResetConfirmRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.strip().lower()).first()
    if not user or not verify_reset_token(user, payload.token.strip()):
        raise HTTPException(status_code=400, detail="Invalid or expired password reset token.")
    user.password_hash = hash_password(payload.new_password)
    user.reset_token_hash = None
    user.reset_expires_at = None
    record_audit(db, actor_user_id=user.id, action="PASSWORD_RESET", target_type="user", target_id=user.id)
    db.commit()
    return {"ok": True, "message": "Password updated successfully. You may now sign in."}
