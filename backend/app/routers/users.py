from __future__ import annotations

import json
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import (
    Achievement,
    Friendship,
    Game,
    Notification,
    Rating,
    User,
    UserAchievement,
    UserReport,
)
from app.schemas import FriendRequestCreate, FriendRespondRequest, UserReportCreateRequest
from app.services.auth import get_current_user, get_optional_user
from app.services.glicko2 import CATEGORIES, ensure_user_ratings
from app.services.redis_coord import coordinator
from app.ws.game_hub import serialize_game_state

router = APIRouter(prefix="/api", tags=["users"])


@router.get("/leaderboard/{category}")
def get_leaderboard(category: str, limit: int = 50, db: Session = Depends(get_db)):
    cat = category.lower().strip()
    if cat not in CATEGORIES:
        cat = "blitz"

    rows = (
        db.query(Rating, User)
        .join(User, Rating.user_id == User.id)
        .filter(Rating.category == cat, User.is_banned == False, User.is_active == True)  # noqa: E712
        .order_by(Rating.rating.desc())
        .limit(min(100, max(1, limit)))
        .all()
    )
    entries = []
    for idx, (r, u) in enumerate(rows, start=1):
        prof = u.profile
        total = r.games_played
        win_rate = round((r.wins / total) * 100.0, 1) if total > 0 else 0.0
        entries.append(
            {
                "rank": idx,
                "user_id": u.id,
                "username": u.username,
                "display_name": prof.display_name if prof else u.username,
                "title": prof.title if prof else None,
                "country_code": prof.country_code if prof else "IN",
                "rating": round(r.rating, 1),
                "rd": round(r.rd, 1),
                "peak_rating": round(r.peak_rating, 1),
                "games_played": total,
                "wins": r.wins,
                "losses": r.losses,
                "draws": r.draws,
                "win_rate": win_rate,
            }
        )
    return {"category": cat, "entries": entries}


@router.get("/users/me/friends")
async def my_friends(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(Friendship)
        .filter(or_(Friendship.requester_id == user.id, Friendship.addressee_id == user.id))
        .order_by(Friendship.updated_at.desc())
        .all()
    )
    friends = []
    incoming = []
    outgoing = []
    for f in rows:
        other = f.addressee if f.requester_id == user.id else f.requester
        if not other:
            continue
        ratings = ensure_user_ratings(db, other.id)
        online = await coordinator.is_online(other.id)
        info = {
            "friendship_id": f.id,
            "user_id": other.id,
            "username": other.username,
            "display_name": other.profile.display_name if other.profile else other.username,
            "title": other.profile.title if other.profile else None,
            "blitz_rating": round(ratings["blitz"].rating, 1),
            "online": online,
            "status": f.status,
        }
        if f.status == "ACCEPTED":
            friends.append(info)
        elif f.status == "PENDING":
            if f.addressee_id == user.id:
                incoming.append(info)
            else:
                outgoing.append(info)
    return {"friends": friends, "incoming": incoming, "outgoing": outgoing}


@router.post("/users/friends/request")
def send_friend_request(
    payload: FriendRequestCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.username.ilike(payload.username.strip())).first()
    if not target or target.id == user.id:
        raise HTTPException(status_code=404, detail="Player not found.")

    existing = (
        db.query(Friendship)
        .filter(
            or_(
                (Friendship.requester_id == user.id) & (Friendship.addressee_id == target.id),
                (Friendship.requester_id == target.id) & (Friendship.addressee_id == user.id),
            )
        )
        .first()
    )
    if existing:
        if existing.status == "ACCEPTED":
            return {"ok": True, "status": "ALREADY_FRIENDS"}
        return {"ok": True, "status": existing.status}

    fr = Friendship(requester_id=user.id, addressee_id=target.id, status="PENDING")
    db.add(fr)
    db.add(
        Notification(
            user_id=target.id,
            type="FRIEND_REQUEST",
            title=f"{user.username} sent you a friend request",
            body="Accept to challenge each other directly in Grandmaster Arena.",
            action_url="/notifications",
        )
    )
    db.commit()
    return {"ok": True, "status": "PENDING"}


@router.post("/users/friends/{friendship_id}/respond")
def respond_friend_request(
    friendship_id: int,
    payload: FriendRespondRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    fr = db.query(Friendship).filter(Friendship.id == friendship_id, Friendship.addressee_id == user.id).first()
    if not fr:
        raise HTTPException(status_code=404, detail="Friend request not found.")
    if payload.action == "ACCEPT":
        fr.status = "ACCEPTED"
        db.add(
            Notification(
                user_id=fr.requester_id,
                type="FRIEND_REQUEST",
                title=f"{user.username} accepted your friend request",
                body="You can now send live chess challenges anytime.",
                action_url=f"/profile/{user.username}",
            )
        )
    else:
        db.delete(fr)
    db.commit()
    return {"ok": True}


@router.get("/users/me/notifications")
def list_notifications(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(Notification)
        .filter(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(40)
        .all()
    )
    return {
        "notifications": [
            {
                "id": n.id,
                "type": n.type,
                "title": n.title,
                "body": n.body,
                "action_url": n.action_url,
                "is_read": n.is_read,
                "created_at": n.created_at.isoformat() if n.created_at else None,
            }
            for n in rows
        ]
    }


@router.post("/users/me/notifications/read")
def mark_notifications_read(
    notification_id: int | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(Notification).filter(Notification.user_id == user.id, Notification.is_read == False)  # noqa: E712
    if notification_id is not None:
        q = q.filter(Notification.id == notification_id)
    q.update({"is_read": True})
    db.commit()
    return {"ok": True}


@router.post("/users/reports")
def create_user_report(
    payload: UserReportCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.username.ilike(payload.reported_username.strip())).first()
    if not target or target.id == user.id:
        raise HTTPException(status_code=404, detail="Reported player not found.")
    rep = UserReport(
        reporter_id=user.id,
        reported_user_id=target.id,
        game_id=payload.game_id,
        reason=payload.reason.strip(),
        details=payload.details.strip(),
    )
    db.add(rep)
    db.commit()
    return {"ok": True, "report_id": rep.id}


@router.get("/users/{username}")
def get_public_profile(
    username: str,
    viewer: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.username.ilike(username.strip())).first()
    if not target:
        raise HTTPException(status_code=404, detail="Player not found.")

    ratings = ensure_user_ratings(db, target.id)
    prof = target.profile
    all_achievements = db.query(Achievement).order_by(Achievement.xp_points.asc()).all()
    unlocked_map = {
        ua.achievement_id: ua.unlocked_at.isoformat() if ua.unlocked_at else None
        for ua in db.query(UserAchievement).filter(UserAchievement.user_id == target.id).all()
    }

    recent_games = (
        db.query(Game)
        .filter(or_(Game.white_user_id == target.id, Game.black_user_id == target.id))
        .order_by(Game.created_at.desc())
        .limit(15)
        .all()
    )

    friendship_status = None
    if viewer and viewer.id != target.id:
        fr = (
            db.query(Friendship)
            .filter(
                or_(
                    (Friendship.requester_id == viewer.id) & (Friendship.addressee_id == target.id),
                    (Friendship.requester_id == target.id) & (Friendship.addressee_id == viewer.id),
                )
            )
            .first()
        )
        friendship_status = fr.status if fr else "NONE"

    return {
        "user": {
            "id": target.id,
            "username": target.username,
            "role": target.role,
            "joined_at": target.created_at.isoformat() if target.created_at else None,
            "friendship_status": friendship_status,
            "profile": {
                "display_name": prof.display_name if prof else target.username,
                "bio": prof.bio if prof else "",
                "country_code": prof.country_code if prof else "IN",
                "title": prof.title if prof else None,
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
            "achievements": [
                {
                    "code": a.code,
                    "name": a.name,
                    "description": a.description,
                    "icon": a.icon,
                    "xp_points": a.xp_points,
                    "unlocked": a.id in unlocked_map,
                    "unlocked_at": unlocked_map.get(a.id),
                }
                for a in all_achievements
            ],
            "recent_games": [serialize_game_state(db, g) for g in recent_games],
        }
    }
