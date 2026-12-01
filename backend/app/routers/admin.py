from __future__ import annotations

import json
import chess
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.database import get_db
from app.middleware.observability import metrics
from app.models import AuditLog, Game, GameMove, Profile, Puzzle, Tournament, User, UserReport
from app.schemas import AdminPuzzleCreateRequest, AdminReportPatchRequest, AdminUserPatchRequest
from app.services.auth import record_audit, require_admin
from app.services.glicko2 import ensure_user_ratings
from app.services.redis_coord import coordinator
from app.ws.game_hub import finalize_completed_game, game_hub, serialize_game_state

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.get("/overview")
async def admin_overview(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    total_users = db.query(User).count()
    banned_users = db.query(User).filter(User.is_banned == True).count()  # noqa: E712
    total_games = db.query(Game).count()
    active_games = db.query(Game).filter(Game.status == "ACTIVE").count()
    total_puzzles = db.query(Puzzle).count()
    active_tournaments = db.query(Tournament).filter(Tournament.status.in_(["REGISTRATION", "ACTIVE"])).count()
    open_reports = db.query(UserReport).filter(UserReport.status == "OPEN").count()
    high_risk_games = db.query(Game).filter(Game.cheat_risk_score >= 45.0).order_by(Game.cheat_risk_score.desc()).limit(10).all()

    return {
        "stats": {
            "total_users": total_users,
            "banned_users": banned_users,
            "online_users": await coordinator.online_count(),
            "total_games": total_games,
            "active_games": active_games,
            "total_puzzles": total_puzzles,
            "active_tournaments": active_tournaments,
            "open_reports": open_reports,
        },
        "health": metrics.snapshot(),
        "anticheat_alerts": [
            {
                "game_id": g.id,
                "cheat_risk_score": g.cheat_risk_score,
                "mode": g.mode,
                "result": g.result,
                "created_at": g.created_at.isoformat() if g.created_at else None,
            }
            for g in high_risk_games
        ],
    }


@router.get("/users")
def admin_list_users(q: str | None = None, _admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    query = db.query(User)
    if q:
        needle = f"%{q.strip()}%"
        query = query.filter((User.username.ilike(needle)) | (User.email.ilike(needle)))
    users = query.order_by(User.created_at.desc()).limit(100).all()
    out = []
    for u in users:
        ratings = ensure_user_ratings(db, u.id)
        out.append(
            {
                "id": u.id,
                "username": u.username,
                "email": u.email,
                "role": u.role,
                "is_banned": u.is_banned,
                "title": u.profile.title if u.profile else None,
                "blitz_rating": round(ratings["blitz"].rating, 1),
                "total_games": u.profile.total_games if u.profile else 0,
                "created_at": u.created_at.isoformat() if u.created_at else None,
            }
        )
    return {"users": out}


@router.patch("/users/{user_id}")
def admin_patch_user(
    user_id: str,
    payload: AdminUserPatchRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if payload.role is not None:
        target.role = payload.role
    if payload.is_banned is not None:
        if target.id == admin.id and payload.is_banned:
            raise HTTPException(status_code=400, detail="You cannot ban your own admin account.")
        target.is_banned = payload.is_banned
    if payload.title is not None:
        prof = db.query(Profile).filter(Profile.user_id == target.id).first()
        if prof:
            prof.title = payload.title.strip() or None

    record_audit(
        db,
        actor_user_id=admin.id,
        action="ADMIN_UPDATE_USER",
        target_type="user",
        target_id=target.id,
        ip_address=request.client.host if request.client else None,
        metadata=payload.model_dump(exclude_none=True),
    )
    db.commit()
    return {"ok": True}


@router.get("/games/active")
def admin_active_games(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.query(Game).filter(Game.status.in_(["ACTIVE", "WAITING"])).order_by(Game.created_at.desc()).limit(50).all()
    return {"games": [serialize_game_state(db, g, game_hub.connected_users(g.id)) for g in rows]}


@router.post("/games/{game_id}/abort")
async def admin_abort_game(
    game_id: str,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    game = db.query(Game).filter(Game.id == game_id).first()
    if not game:
        raise HTTPException(status_code=404, detail="Game not found.")
    moves = db.query(GameMove).filter(GameMove.game_id == game.id).all()
    finalize_completed_game(db, game, moves, "*", "ADMIN_ABORTED")
    record_audit(
        db,
        actor_user_id=admin.id,
        action="ADMIN_ABORT_GAME",
        target_type="game",
        target_id=game.id,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    state = serialize_game_state(db, game, game_hub.connected_users(game_id))
    await game_hub.broadcast(game_id, {"type": "GAME_OVER", "game": state})
    return {"ok": True, "game": state}


@router.post("/puzzles")
def admin_create_puzzle(
    payload: AdminPuzzleCreateRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        board = chess.Board(payload.fen)
        tokens = [t.strip().lower() for t in payload.moves_uci.split() if t.strip()]
        if not tokens:
            raise ValueError("Empty solution")
        for tok in tokens:
            mv = chess.Move.from_uci(tok)
            if mv not in board.legal_moves:
                raise ValueError(f"Illegal solution move: {tok}")
            board.push(mv)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Puzzle validation failed: {exc}")

    p = Puzzle(
        title=payload.title.strip(),
        fen=payload.fen.strip(),
        moves_uci=" ".join(tokens),
        rating=payload.rating,
        difficulty=payload.difficulty,
        themes_csv=payload.themes_csv.strip().lower(),
        is_daily=payload.is_daily,
    )
    db.add(p)
    db.flush()
    record_audit(
        db,
        actor_user_id=admin.id,
        action="ADMIN_CREATE_PUZZLE",
        target_type="puzzle",
        target_id=str(p.id),
        ip_address=request.client.host if request.client else None,
    )
    db.commit()
    return {"ok": True, "puzzle_id": p.id}


@router.get("/reports")
def admin_list_reports(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.query(UserReport).order_by(UserReport.created_at.desc()).limit(50).all()
    return {
        "reports": [
            {
                "id": r.id,
                "reporter": r.reporter.username if r.reporter else r.reporter_id,
                "reported_user": r.reported_user.username if r.reported_user else r.reported_user_id,
                "reported_user_id": r.reported_user_id,
                "game_id": r.game_id,
                "reason": r.reason,
                "details": r.details,
                "status": r.status,
                "admin_notes": r.admin_notes,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.patch("/reports/{report_id}")
def admin_resolve_report(
    report_id: int,
    payload: AdminReportPatchRequest,
    request: Request,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    rep = db.query(UserReport).filter(UserReport.id == report_id).first()
    if not rep:
        raise HTTPException(status_code=404, detail="Report not found.")
    rep.status = payload.status
    rep.admin_notes = payload.admin_notes.strip()
    if payload.ban_reported_user and rep.reported_user_id != admin.id:
        u = db.query(User).filter(User.id == rep.reported_user_id).first()
        if u:
            u.is_banned = True

    record_audit(
        db,
        actor_user_id=admin.id,
        action="ADMIN_RESOLVE_REPORT",
        target_type="report",
        target_id=str(rep.id),
        ip_address=request.client.host if request.client else None,
        metadata={"status": payload.status, "banned": payload.ban_reported_user},
    )
    db.commit()
    return {"ok": True}


@router.get("/audit-logs")
def admin_audit_logs(_admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(80).all()
    return {
        "logs": [
            {
                "id": r.id,
                "actor_user_id": r.actor_user_id,
                "action": r.action,
                "target_type": r.target_type,
                "target_id": r.target_id,
                "ip_address": r.ip_address,
                "metadata": json.loads(r.metadata_json or "{}"),
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }
