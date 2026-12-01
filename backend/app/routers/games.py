from __future__ import annotations

import asyncio
import random
import secrets
import string
import time
from datetime import datetime, timezone
import chess
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Response
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Game, GameMove, Notification, User
from app.schemas import (
    ComputerGameCompleteRequest,
    FriendChallengeRequest,
    MatchmakeRequest,
    MoveSubmitHttpRequest,
    PrivateGameCreateRequest,
)
from app.services.auth import get_current_user, get_optional_user
from app.services.chess_rules import parse_time_control, validate_and_apply_move
from app.services.engine_analysis import run_game_analysis_background
from app.services.glicko2 import ensure_user_ratings
from app.services.openings_book import opening_index
from app.services.redis_coord import QueueTicket, coordinator
from app.ws.game_hub import finalize_completed_game, game_hub, serialize_game_state

router = APIRouter(prefix="/api/games", tags=["games"])


def _generate_room_code(db: Session) -> str:
    alphabet = string.ascii_uppercase + string.digits
    for _ in range(20):
        code = "GMA-" + "".join(secrets.choice(alphabet) for _ in range(6))
        if not db.query(Game).filter(Game.room_code == code).first():
            return code
    return f"GMA-{secrets.token_hex(3).upper()}"


@router.post("/matchmake")
async def join_matchmaking(
    payload: MatchmakeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    category, initial_ms, inc_ms = parse_time_control(payload.time_control)
    ratings = ensure_user_ratings(db, user.id)
    user_rating = ratings[category].rating

    ticket = QueueTicket(
        user_id=user.id,
        username=user.username,
        rating=user_rating,
        time_control=payload.time_control,
        category=category,
        initial_time_ms=initial_ms,
        increment_ms=inc_ms,
        rated=payload.rated,
        joined_at=time.time(),
    )
    matched = await coordinator.enqueue_or_match(ticket)
    if matched is None:
        return {"status": "QUEUED", "game_id": None, "category": category, "time_control": payload.time_control}

    # Randomize colors fairly
    if random.random() < 0.5:
        w_id, w_r, b_id, b_r = user.id, user_rating, matched.user_id, matched.rating
    else:
        w_id, w_r, b_id, b_r = matched.user_id, matched.rating, user.id, user_rating

    now = datetime.now(timezone.utc)
    game = Game(
        mode="ONLINE",
        category=category,
        time_control=payload.time_control,
        initial_time_ms=initial_ms,
        increment_ms=inc_ms,
        rated=payload.rated,
        white_user_id=w_id,
        black_user_id=b_id,
        white_rating_before=w_r,
        black_rating_before=b_r,
        white_time_ms=initial_ms,
        black_time_ms=initial_ms,
        status="ACTIVE",
        started_at=now,
        last_move_at=now,
    )
    db.add(game)
    db.commit()
    db.refresh(game)

    await coordinator.record_match_result(user.id, matched.user_id, game.id)
    return {"status": "MATCHED", "game_id": game.id, "game": serialize_game_state(db, game)}


@router.get("/matchmake/status")
async def matchmaking_status(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    gid = await coordinator.check_matched_game(user.id)
    if gid:
        game = db.query(Game).filter(Game.id == gid).first()
        if game:
            return {"status": "MATCHED", "game_id": game.id, "game": serialize_game_state(db, game)}
    return {"status": "SEARCHING", "game_id": None}


@router.delete("/matchmake")
async def cancel_matchmaking(user: User = Depends(get_current_user)):
    await coordinator.cancel_matchmaking(user.id)
    return {"ok": True}


@router.post("/private")
def create_private_room(
    payload: PrivateGameCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    category, initial_ms, inc_ms = parse_time_control(payload.time_control)
    ratings = ensure_user_ratings(db, user.id)
    r_val = ratings[category].rating
    code = _generate_room_code(db)

    assign_white = payload.preferred_color == "w" or (payload.preferred_color == "random" and random.random() < 0.5)
    game = Game(
        mode="FRIEND",
        category=category,
        time_control=payload.time_control,
        initial_time_ms=initial_ms,
        increment_ms=inc_ms,
        rated=payload.rated,
        room_code=code,
        white_user_id=user.id if assign_white else None,
        black_user_id=None if assign_white else user.id,
        white_rating_before=r_val if assign_white else None,
        black_rating_before=None if assign_white else r_val,
        white_time_ms=initial_ms,
        black_time_ms=initial_ms,
        status="WAITING",
    )
    db.add(game)
    db.commit()
    db.refresh(game)
    return {"room_code": code, "game_id": game.id, "game": serialize_game_state(db, game)}


@router.post("/join/{room_code}")
async def join_private_room(
    room_code: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    clean_code = room_code.strip().upper()
    game = db.query(Game).filter(Game.room_code == clean_code).first()
    if not game:
        raise HTTPException(status_code=404, detail="Private room code not found.")

    if game.white_user_id == user.id or game.black_user_id == user.id:
        return {"game_id": game.id, "game": serialize_game_state(db, game, game_hub.connected_users(game.id))}

    if game.status != "WAITING":
        raise HTTPException(status_code=409, detail="This private room has already started or ended.")

    ratings = ensure_user_ratings(db, user.id)
    r_val = ratings[game.category].rating
    now = datetime.now(timezone.utc)

    if game.white_user_id is None:
        game.white_user_id = user.id
        game.white_rating_before = r_val
    elif game.black_user_id is None:
        game.black_user_id = user.id
        game.black_rating_before = r_val
    else:
        raise HTTPException(status_code=409, detail="Room is already full.")

    game.status = "ACTIVE"
    game.started_at = now
    game.last_move_at = now
    db.commit()
    db.refresh(game)

    state = serialize_game_state(db, game, game_hub.connected_users(game.id))
    await game_hub.broadcast(game.id, {"type": "GAME_STATE", "game": state})
    return {"game_id": game.id, "game": state}


@router.post("/challenge/{username}")
def challenge_friend(
    username: str,
    payload: FriendChallengeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.username.ilike(username.strip())).first()
    if not target or target.id == user.id:
        raise HTTPException(status_code=404, detail="Target player not found.")

    category, initial_ms, inc_ms = parse_time_control(payload.time_control)
    r_challenger = ensure_user_ratings(db, user.id)[category].rating
    code = _generate_room_code(db)

    game = Game(
        mode="FRIEND",
        category=category,
        time_control=payload.time_control,
        initial_time_ms=initial_ms,
        increment_ms=inc_ms,
        rated=payload.rated,
        room_code=code,
        white_user_id=user.id,
        white_rating_before=r_challenger,
        white_time_ms=initial_ms,
        black_time_ms=initial_ms,
        status="WAITING",
    )
    db.add(game)
    db.flush()

    db.add(
        Notification(
            user_id=target.id,
            type="CHALLENGE",
            title=f"{user.username} challenged you to {payload.time_control} ({category.title()})!",
            body=f"Room Code: {code} · {'Rated' if payload.rated else 'Casual'} Match",
            action_url=f"/play/online?join={code}",
        )
    )
    db.commit()
    db.refresh(game)
    return {"game_id": game.id, "room_code": code, "game": serialize_game_state(db, game)}


@router.post("/computer/complete")
def save_completed_computer_game(
    payload: ComputerGameCompleteRequest,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Validates every move of a completed Play-vs-Stockfish (or synced Offline) game on the server
    using python-chess before persisting it and queueing async Stockfish post-game analysis!
    """
    category, initial_ms, inc_ms = parse_time_control(payload.time_control)
    board = chess.Board()
    verified_moves: list[tuple[int, int, str, str, str, str]] = []

    for idx, raw_uci in enumerate(payload.moves_uci, start=1):
        try:
            mv = chess.Move.from_uci(raw_uci.strip().lower())
        except Exception:
            raise HTTPException(status_code=400, detail=f"Invalid move notation at ply {idx}: {raw_uci}")
        if mv not in board.legal_moves:
            raise HTTPException(status_code=400, detail=f"Illegal chess move at ply {idx}: {raw_uci}")
        color = "w" if board.turn == chess.WHITE else "b"
        san = board.san(mv)
        uci = mv.uci()
        board.push(mv)
        verified_moves.append((idx, (idx + 1) // 2, color, uci, san, board.fen()))

    eco, opening_name, _ = opening_index.classify_moves([x[3] for x in verified_moves])
    now = datetime.now(timezone.utc)
    user_r = ensure_user_ratings(db, user.id)[category].rating

    game = Game(
        mode="COMPUTER",
        category=category,
        time_control=payload.time_control,
        initial_time_ms=initial_ms,
        increment_ms=inc_ms,
        rated=False,
        white_user_id=user.id if payload.player_color == "w" else None,
        black_user_id=user.id if payload.player_color == "b" else None,
        white_rating_before=user_r if payload.player_color == "w" else None,
        black_rating_before=user_r if payload.player_color == "b" else None,
        bot_difficulty=payload.difficulty,
        status="ACTIVE",
        current_fen=board.fen(),
        eco_code=eco,
        opening_name=opening_name,
        active_turn="w" if board.turn == chess.WHITE else "b",
        white_time_ms=initial_ms,
        black_time_ms=initial_ms,
        started_at=now,
        last_move_at=now,
    )
    db.add(game)
    db.flush()

    move_rows: list[GameMove] = []
    for ply, mnum, col, uci, san, fen_after in verified_moves:
        gm = GameMove(
            game_id=game.id,
            ply=ply,
            move_number=mnum,
            color=col,
            uci=uci,
            san=san,
            fen_after=fen_after,
            clock_ms_remaining=initial_ms,
            move_time_ms=1500,
        )
        db.add(gm)
        move_rows.append(gm)

    finalize_completed_game(db, game, move_rows, payload.result, payload.termination_reason)
    db.commit()
    db.refresh(game)

    if len(move_rows) >= 2:
        background_tasks.add_task(run_game_analysis_background, game.id)

    return {"game_id": game.id, "game": serialize_game_state(db, game)}


@router.post("/{game_id}/move")
async def submit_move_rest_fallback(
    game_id: str,
    payload: MoveSubmitHttpRequest,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """REST move submission endpoint mirroring WebSocket authority (useful for resilient HTTP fallback & tests)."""
    async with coordinator.game_lock(game_id):
        game = db.query(Game).filter(Game.id == game_id).first()
        if not game:
            raise HTTPException(status_code=404, detail="Game not found.")
        player_color = "w" if game.white_user_id == user.id else ("b" if game.black_user_id == user.id else None)
        if not player_color:
            raise HTTPException(status_code=403, detail="You are not a player in this game.")
        if game.active_turn != player_color:
            raise HTTPException(status_code=409, detail="It is not your turn.")

        moves = db.query(GameMove).filter(GameMove.game_id == game.id).order_by(GameMove.ply.asc()).all()
        outcome = validate_and_apply_move(game, moves, payload.move, claim_draw=payload.claim_draw)
        if not outcome.ok:
            if outcome.game_over and outcome.termination_reason:
                finalize_completed_game(db, game, moves, outcome.result, outcome.termination_reason)
                db.commit()
                state = serialize_game_state(db, game, game_hub.connected_users(game_id))
                await game_hub.broadcast(game_id, {"type": "GAME_OVER", "game": state})
                return {"game": state}
            raise HTTPException(status_code=400, detail=outcome.error or "Illegal move.")

        gm = GameMove(
            game_id=game.id,
            ply=outcome.ply,
            move_number=outcome.move_number,
            color=outcome.color,
            uci=outcome.uci,
            san=outcome.san,
            fen_after=outcome.fen_after,
            clock_ms_remaining=outcome.white_time_ms if outcome.color == "w" else outcome.black_time_ms,
            move_time_ms=outcome.move_time_ms,
        )
        db.add(gm)
        moves.append(gm)
        game.current_fen = outcome.fen_after
        game.active_turn = "b" if outcome.color == "w" else "w"
        game.white_time_ms = outcome.white_time_ms
        game.black_time_ms = outcome.black_time_ms
        game.last_move_at = datetime.now(timezone.utc)
        game.eco_code = outcome.eco_code
        game.opening_name = outcome.opening_name

        if outcome.game_over and outcome.termination_reason:
            finalize_completed_game(db, game, moves, outcome.result, outcome.termination_reason)
            if len(moves) >= 2:
                background_tasks.add_task(run_game_analysis_background, game.id)

        db.commit()
        state = serialize_game_state(db, game, game_hub.connected_users(game_id))
        await game_hub.broadcast(
            game_id,
            {
                "type": "GAME_OVER" if outcome.game_over else "MOVE_APPLIED",
                "move": {"uci": outcome.uci, "san": outcome.san, "ply": outcome.ply, "color": outcome.color},
                "game": state,
            },
        )
        return {"game": state}


@router.get("")
def list_games(
    username: str | None = None,
    mode: str | None = None,
    category: str | None = None,
    status_filter: str | None = None,
    limit: int = 25,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    q = db.query(Game)
    if username:
        target = db.query(User).filter(User.username.ilike(username.strip())).first()
        if not target:
            return {"games": []}
        q = q.filter(or_(Game.white_user_id == target.id, Game.black_user_id == target.id))
    elif user:
        q = q.filter(or_(Game.white_user_id == user.id, Game.black_user_id == user.id))
    if mode:
        q = q.filter(Game.mode == mode.upper())
    if category:
        q = q.filter(Game.category == category.lower())
    if status_filter:
        q = q.filter(Game.status == status_filter.upper())

    rows = q.order_by(Game.created_at.desc()).limit(min(100, max(1, limit))).all()
    out = []
    for g in rows:
        item = serialize_game_state(db, g, game_hub.connected_users(g.id))
        item["has_analysis"] = bool(g.analysis and g.analysis.status == "COMPLETED")
        item["white_accuracy"] = g.analysis.white_accuracy if g.analysis else None
        item["black_accuracy"] = g.analysis.black_accuracy if g.analysis else None
        out.append(item)
    return {"games": out}


@router.get("/{game_id}")
def get_game(game_id: str, db: Session = Depends(get_db)):
    game = db.query(Game).filter(Game.id == game_id).first()
    if not game:
        raise HTTPException(status_code=404, detail="Game not found.")
    data = serialize_game_state(db, game, game_hub.connected_users(game.id))
    data["has_analysis"] = bool(game.analysis and game.analysis.status == "COMPLETED")
    return {"game": data}


@router.get("/{game_id}/pgn")
def download_pgn(game_id: str, db: Session = Depends(get_db)):
    game = db.query(Game).filter(Game.id == game_id).first()
    if not game:
        raise HTTPException(status_code=404, detail="Game not found.")
    return Response(
        content=game.pgn or "",
        media_type="application/x-chess-pgn",
        headers={"Content-Disposition": f'attachment; filename="grandmaster-arena-{game.id[:8]}.pgn"'},
    )
