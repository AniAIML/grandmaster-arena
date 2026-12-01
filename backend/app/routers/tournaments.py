from __future__ import annotations

import json
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Tournament, TournamentPlayer, User
from app.schemas import TournamentCreateRequest
from app.services.auth import get_current_user, get_optional_user
from app.services.chess_rules import parse_time_control
from app.services.glicko2 import ensure_user_ratings
from app.services.tournaments import generate_next_round, recompute_standings

router = APIRouter(prefix="/api/tournaments", tags=["tournaments"])


def _serialize_tournament(db: Session, t: Tournament, viewer_id: str | None = None) -> dict:
    ranked = recompute_standings(db, t)
    standings = [
        {
            "rank": p.final_rank or idx + 1,
            "user_id": p.user_id,
            "username": p.user.username if p.user else p.user_id,
            "title": p.user.profile.title if (p.user and p.user.profile) else None,
            "seed_rating": round(p.seed_rating, 1),
            "score": p.score,
            "buchholz": p.buchholz,
            "wins": p.wins,
            "draws": p.draws,
            "losses": p.losses,
            "eliminated": p.eliminated,
        }
        for idx, p in enumerate(ranked)
    ]
    return {
        "id": t.id,
        "name": t.name,
        "description": t.description,
        "format": t.format,
        "category": t.category,
        "time_control": t.time_control,
        "max_players": t.max_players,
        "player_count": len(standings),
        "total_rounds": t.total_rounds,
        "current_round": t.current_round,
        "status": t.status,
        "created_by": t.created_by,
        "is_registered": any(s["user_id"] == viewer_id for s in standings) if viewer_id else False,
        "standings": standings,
        "rounds": json.loads(t.pairings_json or "[]"),
        "starts_at": t.starts_at.isoformat() if t.starts_at else None,
        "ended_at": t.ended_at.isoformat() if t.ended_at else None,
    }


@router.get("")
def list_tournaments(
    viewer: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    rows = db.query(Tournament).order_by(Tournament.created_at.desc()).limit(30).all()
    out = [_serialize_tournament(db, t, viewer.id if viewer else None) for t in rows]
    db.commit()
    return {"tournaments": out}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_tournament(
    payload: TournamentCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    category, initial_ms, inc_ms = parse_time_control(payload.time_control)
    t = Tournament(
        name=payload.name.strip(),
        description=payload.description.strip(),
        format=payload.format,
        category=category,
        time_control=payload.time_control,
        initial_time_ms=initial_ms,
        increment_ms=inc_ms,
        max_players=payload.max_players,
        total_rounds=payload.total_rounds,
        status="REGISTRATION",
        created_by=user.id,
    )
    db.add(t)
    db.flush()

    # Creator auto-joins as first entrant
    seed_r = ensure_user_ratings(db, user.id)[category].rating
    db.add(TournamentPlayer(tournament_id=t.id, user_id=user.id, seed_rating=seed_r))
    db.commit()
    db.refresh(t)
    return {"tournament": _serialize_tournament(db, t, user.id)}


@router.get("/{tournament_id}")
def get_tournament(
    tournament_id: str,
    viewer: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    t = db.query(Tournament).filter(Tournament.id == tournament_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tournament not found.")
    data = _serialize_tournament(db, t, viewer.id if viewer else None)
    db.commit()
    return {"tournament": data}


@router.post("/{tournament_id}/register")
def register_for_tournament(
    tournament_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    t = db.query(Tournament).filter(Tournament.id == tournament_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tournament not found.")
    if t.status != "REGISTRATION":
        raise HTTPException(status_code=409, detail="Registration is closed for this tournament.")

    existing = (
        db.query(TournamentPlayer)
        .filter(TournamentPlayer.tournament_id == t.id, TournamentPlayer.user_id == user.id)
        .first()
    )
    if existing:
        return {"tournament": _serialize_tournament(db, t, user.id)}

    count = db.query(TournamentPlayer).filter(TournamentPlayer.tournament_id == t.id).count()
    if count >= t.max_players:
        raise HTTPException(status_code=409, detail="Tournament has reached its player limit.")

    seed_r = ensure_user_ratings(db, user.id)[t.category].rating
    db.add(TournamentPlayer(tournament_id=t.id, user_id=user.id, seed_rating=seed_r))
    db.commit()
    db.refresh(t)
    return {"tournament": _serialize_tournament(db, t, user.id)}


@router.post("/{tournament_id}/advance")
def start_or_advance_tournament(
    tournament_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    t = db.query(Tournament).filter(Tournament.id == tournament_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Tournament not found.")
    if user.role != "ADMIN" and t.created_by != user.id:
        raise HTTPException(status_code=403, detail="Only the tournament organizer or an admin can pair rounds.")

    try:
        generate_next_round(db, t)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    db.commit()
    db.refresh(t)
    return {"tournament": _serialize_tournament(db, t, user.id)}
