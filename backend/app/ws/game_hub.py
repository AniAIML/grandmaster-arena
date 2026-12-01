from __future__ import annotations

import asyncio
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any
import chess
from fastapi import WebSocket
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.middleware.observability import metrics
from app.models import Game, GameMove, Profile, Rating, Tournament, User
from app.services.chess_rules import build_pgn_string, compute_live_clocks, reconstruct_board, validate_and_apply_move
from app.services.engine_analysis import run_game_analysis_background
from app.services.glicko2 import (
    GlickoState,
    append_rating_history,
    calculate_glicko2_update,
    ensure_user_ratings,
    evaluate_and_unlock_achievements,
)
from app.services.redis_coord import coordinator
from app.services.tournaments import recompute_standings


def finalize_completed_game(
    db: Session,
    game: Game,
    moves: list[GameMove],
    result: str,
    termination_reason: str,
) -> dict[str, Any]:
    """
    Atomically finalizes a finished game, builds canonical PGN, updates Glicko-2 ratings
    ONLY if the game is rated + human-vs-human + >= 2 plies, updates profiles & tournaments,
    and unlocks earned achievements.
    """
    now = datetime.now(timezone.utc)
    game.status = "COMPLETED" if result in ("1-0", "0-1", "1/2-1/2") else "ABORTED"
    game.result = result
    game.termination_reason = termination_reason
    game.ended_at = now
    game.draw_offered_by = None

    white_user = db.query(User).filter(User.id == game.white_user_id).first() if game.white_user_id else None
    black_user = db.query(User).filter(User.id == game.black_user_id).first() if game.black_user_id else None
    w_name = white_user.username if white_user else ("Stockfish" if game.mode == "COMPUTER" else "White")
    b_name = black_user.username if black_user else ("Stockfish" if game.mode == "COMPUTER" else "Black")

    game.pgn = build_pgn_string(
        white_name=w_name,
        black_name=b_name,
        result=result,
        time_control=game.time_control,
        eco_code=game.eco_code,
        opening_name=game.opening_name,
        uci_moves=[m.uci for m in sorted(moves, key=lambda x: x.ply)],
        started_at=game.started_at,
    )

    rating_changes: dict[str, Any] = {}
    if (
        game.status == "COMPLETED"
        and game.rated
        and white_user is not None
        and black_user is not None
        and white_user.id != black_user.id
        and len(moves) >= 2
    ):
        w_ratings = ensure_user_ratings(db, white_user.id)
        b_ratings = ensure_user_ratings(db, black_user.id)
        cat = game.category if game.category in w_ratings else "blitz"
        wr: Rating = w_ratings[cat]
        br: Rating = b_ratings[cat]

        game.white_rating_before = wr.rating
        game.black_rating_before = br.rating

        w_score = 1.0 if result == "1-0" else (0.0 if result == "0-1" else 0.5)
        b_score = 1.0 - w_score

        w_state = GlickoState(wr.rating, wr.rd, wr.volatility)
        b_state = GlickoState(br.rating, br.rd, br.volatility)
        new_w = calculate_glicko2_update(w_state, b_state, w_score)
        new_b = calculate_glicko2_update(b_state, w_state, b_score)

        game.white_rating_delta = round(new_w.rating - wr.rating, 1)
        game.black_rating_delta = round(new_b.rating - br.rating, 1)

        wr.rating, wr.rd, wr.volatility = new_w.rating, new_w.rd, new_w.volatility
        br.rating, br.rd, br.volatility = new_b.rating, new_b.rd, new_b.volatility
        wr.peak_rating = max(wr.peak_rating, wr.rating)
        br.peak_rating = max(br.peak_rating, br.rating)
        wr.games_played += 1
        br.games_played += 1
        if w_score == 1.0:
            wr.wins += 1
            br.losses += 1
        elif w_score == 0.0:
            wr.losses += 1
            br.wins += 1
        else:
            wr.draws += 1
            br.draws += 1

        append_rating_history(wr, wr.rating)
        append_rating_history(br, br.rating)

        rating_changes = {
            "white": {"before": game.white_rating_before, "after": wr.rating, "delta": game.white_rating_delta},
            "black": {"before": game.black_rating_before, "after": br.rating, "delta": game.black_rating_delta},
        }

    # Update profile W/L/D counters for all completed games (including vs Computer!)
    if game.status == "COMPLETED":
        for uid, is_white in ((game.white_user_id, True), (game.black_user_id, False)):
            if not uid:
                continue
            prof = db.query(Profile).filter(Profile.user_id == uid).first()
            if prof:
                prof.total_games += 1
                if result == "1/2-1/2":
                    prof.draws += 1
                elif (result == "1-0" and is_white) or (result == "0-1" and not is_white):
                    prof.wins += 1
                else:
                    prof.losses += 1
            evaluate_and_unlock_achievements(db, uid)

    if game.tournament_id:
        tour = db.query(Tournament).filter(Tournament.id == game.tournament_id).first()
        if tour:
            recompute_standings(db, tour)

    db.flush()
    return rating_changes


def serialize_game_state(db: Session, game: Game, connected_user_ids: set[str] | None = None) -> dict[str, Any]:
    moves = db.query(GameMove).filter(GameMove.game_id == game.id).order_by(GameMove.ply.asc()).all()
    w_ms, b_ms = compute_live_clocks(game)
    w_user = db.query(User).filter(User.id == game.white_user_id).first() if game.white_user_id else None
    b_user = db.query(User).filter(User.id == game.black_user_id).first() if game.black_user_id else None
    online_ids = connected_user_ids or set()

    return {
        "id": game.id,
        "mode": game.mode,
        "category": game.category,
        "time_control": game.time_control,
        "initial_time_ms": game.initial_time_ms,
        "increment_ms": game.increment_ms,
        "rated": game.rated,
        "room_code": game.room_code,
        "status": game.status,
        "result": game.result,
        "termination_reason": game.termination_reason,
        "current_fen": game.current_fen,
        "pgn": game.pgn,
        "eco_code": game.eco_code,
        "opening_name": game.opening_name,
        "active_turn": game.active_turn,
        "white_time_ms": w_ms,
        "black_time_ms": b_ms,
        "draw_offered_by": game.draw_offered_by,
        "bot_difficulty": game.bot_difficulty,
        "white_player": {
            "id": w_user.id,
            "username": w_user.username,
            "title": w_user.profile.title if w_user.profile else None,
            "rating": game.white_rating_before or 1200.0,
            "rating_delta": game.white_rating_delta,
            "connected": w_user.id in online_ids,
        }
        if w_user
        else ({"id": "bot", "username": f"Stockfish ({game.bot_difficulty or 'Intermediate'})", "title": "BOT", "rating": 2000, "rating_delta": None, "connected": True} if game.mode == "COMPUTER" else None),
        "black_player": {
            "id": b_user.id,
            "username": b_user.username,
            "title": b_user.profile.title if b_user.profile else None,
            "rating": game.black_rating_before or 1200.0,
            "rating_delta": game.black_rating_delta,
            "connected": b_user.id in online_ids,
        }
        if b_user
        else ({"id": "bot", "username": f"Stockfish ({game.bot_difficulty or 'Intermediate'})", "title": "BOT", "rating": 2000, "rating_delta": None, "connected": True} if game.mode == "COMPUTER" else None),
        "moves": [
            {
                "ply": m.ply,
                "move_number": m.move_number,
                "color": m.color,
                "uci": m.uci,
                "san": m.san,
                "fen_after": m.fen_after,
                "clock_ms_remaining": m.clock_ms_remaining,
                "move_time_ms": m.move_time_ms,
                "eval_cp": m.eval_cp,
                "classification": m.classification,
            }
            for m in moves
        ],
        "server_time_ms": int(datetime.now(timezone.utc).timestamp() * 1000),
    }


class GameWebSocketHub:
    """
    Authoritative multiplayer WebSocket manager handling live moves, clock sweeps,
    draw offers, resignations, spectator streams, and 60s disconnect reconnection grace.
    """

    def __init__(self) -> None:
        self._rooms: dict[str, list[tuple[WebSocket, str]]] = defaultdict(list)  # game_id -> [(ws, user_id)]
        self._disconnect_since: dict[tuple[str, str], float] = {}  # (game_id, user_id) -> monotonic ts
        self._ticker_task: asyncio.Task | None = None

    def start_background_ticker(self) -> None:
        if self._ticker_task is None or self._ticker_task.done():
            self._ticker_task = asyncio.create_task(self._clock_daemon())

    def connected_users(self, game_id: str) -> set[str]:
        return {uid for _, uid in self._rooms.get(game_id, []) if uid}

    async def register(self, game_id: str, ws: WebSocket, user_id: str) -> None:
        self._rooms[game_id].append((ws, user_id))
        self._disconnect_since.pop((game_id, user_id), None)
        metrics.active_ws_connections += 1
        if user_id:
            await coordinator.mark_online(user_id)

    async def unregister(self, game_id: str, ws: WebSocket, user_id: str) -> None:
        conns = self._rooms.get(game_id, [])
        self._rooms[game_id] = [(w, u) for (w, u) in conns if w is not ws]
        metrics.active_ws_connections = max(0, metrics.active_ws_connections - 1)
        if user_id and user_id not in self.connected_users(game_id):
            import time
            self._disconnect_since[(game_id, user_id)] = time.monotonic()

    async def broadcast(self, game_id: str, event: dict[str, Any]) -> None:
        dead: list[tuple[WebSocket, str]] = []
        for ws, uid in list(self._rooms.get(game_id, [])):
            try:
                await ws.send_json(event)
            except Exception:
                dead.append((ws, uid))
        for ws, uid in dead:
            await self.unregister(game_id, ws, uid)

    async def handle_command(self, game_id: str, user_id: str, ws: WebSocket, msg: dict[str, Any]) -> None:
        cmd = str(msg.get("type") or "").upper()
        if user_id:
            await coordinator.mark_online(user_id)

        if cmd == "PING":
            await ws.send_json({"type": "PONG", "server_time_ms": int(datetime.now(timezone.utc).timestamp() * 1000)})
            return

        trigger_analysis = False
        async with coordinator.game_lock(game_id):
            db = SessionLocal()
            try:
                game = db.query(Game).filter(Game.id == game_id).first()
                if not game:
                    await ws.send_json({"type": "ERROR", "message": "Game not found."})
                    return

                player_color: str | None = None
                if user_id and game.white_user_id == user_id:
                    player_color = "w"
                elif user_id and game.black_user_id == user_id:
                    player_color = "b"

                if cmd == "SYNC":
                    await ws.send_json(
                        {"type": "GAME_STATE", "game": serialize_game_state(db, game, self.connected_users(game_id))}
                    )
                    return

                if player_color is None:
                    await ws.send_json({"type": "ERROR", "message": "Spectators cannot submit game actions."})
                    return

                moves = db.query(GameMove).filter(GameMove.game_id == game.id).order_by(GameMove.ply.asc()).all()

                if cmd == "MOVE_SUBMIT":
                    if game.status != "ACTIVE":
                        await ws.send_json({"type": "ILLEGAL_MOVE", "message": f"Game is {game.status}."})
                        return
                    if game.active_turn != player_color:
                        await ws.send_json({"type": "ILLEGAL_MOVE", "message": "Not your turn."})
                        return
                    uci_move = str(msg.get("move") or "").strip()
                    claim_draw = bool(msg.get("claim_draw", False))
                    outcome = validate_and_apply_move(game, moves, uci_move, claim_draw=claim_draw)

                    if not outcome.ok:
                        if outcome.game_over and outcome.termination_reason:
                            game.white_time_ms = outcome.white_time_ms
                            game.black_time_ms = outcome.black_time_ms
                            finalize_completed_game(db, game, moves, outcome.result, outcome.termination_reason)
                            db.commit()
                            trigger_analysis = len(moves) >= 2
                            state = serialize_game_state(db, game, self.connected_users(game_id))
                            await self.broadcast(game_id, {"type": "GAME_OVER", "game": state})
                        else:
                            await ws.send_json({"type": "ILLEGAL_MOVE", "message": outcome.error or "Illegal move."})
                        return

                    now_dt = datetime.now(timezone.utc)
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
                    game.last_move_at = now_dt
                    game.eco_code = outcome.eco_code
                    game.opening_name = outcome.opening_name
                    # Making a move implicitly declines an opponent's pending draw offer
                    if game.draw_offered_by and game.draw_offered_by != player_color:
                        game.draw_offered_by = None

                    if outcome.game_over and outcome.termination_reason:
                        finalize_completed_game(db, game, moves, outcome.result, outcome.termination_reason)
                        trigger_analysis = len(moves) >= 2

                    db.commit()
                    state = serialize_game_state(db, game, self.connected_users(game_id))
                    await self.broadcast(
                        game_id,
                        {
                            "type": "GAME_OVER" if outcome.game_over else "MOVE_APPLIED",
                            "move": {"uci": outcome.uci, "san": outcome.san, "ply": outcome.ply, "color": outcome.color},
                            "game": state,
                        },
                    )

                elif cmd == "RESIGN":
                    if game.status != "ACTIVE":
                        return
                    if len(moves) < 2:
                        finalize_completed_game(db, game, moves, "*", "ABORTED")
                    else:
                        res = "0-1" if player_color == "w" else "1-0"
                        finalize_completed_game(db, game, moves, res, "RESIGNATION")
                        trigger_analysis = True
                    db.commit()
                    state = serialize_game_state(db, game, self.connected_users(game_id))
                    await self.broadcast(game_id, {"type": "GAME_OVER", "game": state})

                elif cmd == "DRAW_OFFER":
                    if game.status != "ACTIVE":
                        return
                    game.draw_offered_by = player_color
                    db.commit()
                    await self.broadcast(
                        game_id,
                        {"type": "DRAW_OFFERED", "by": player_color, "game": serialize_game_state(db, game, self.connected_users(game_id))},
                    )

                elif cmd == "DRAW_ACCEPT":
                    if game.status != "ACTIVE" or not game.draw_offered_by or game.draw_offered_by == player_color:
                        return
                    finalize_completed_game(db, game, moves, "1/2-1/2", "DRAW_AGREEMENT")
                    trigger_analysis = len(moves) >= 2
                    db.commit()
                    await self.broadcast(
                        game_id,
                        {"type": "GAME_OVER", "game": serialize_game_state(db, game, self.connected_users(game_id))},
                    )

                elif cmd == "DRAW_DECLINE":
                    if game.status != "ACTIVE":
                        return
                    game.draw_offered_by = None
                    db.commit()
                    await self.broadcast(
                        game_id,
                        {"type": "DRAW_DECLINED", "by": player_color, "game": serialize_game_state(db, game, self.connected_users(game_id))},
                    )

                elif cmd == "CLAIM_DRAW":
                    if game.status != "ACTIVE":
                        return
                    board = reconstruct_board(game, moves)
                    if board.can_claim_fifty_moves() or board.can_claim_threefold_repetition():
                        reason = "FIFTY_MOVE_RULE" if board.can_claim_fifty_moves() else "THREEFOLD_REPETITION"
                        finalize_completed_game(db, game, moves, "1/2-1/2", reason)
                        trigger_analysis = len(moves) >= 2
                        db.commit()
                        await self.broadcast(
                            game_id,
                            {"type": "GAME_OVER", "game": serialize_game_state(db, game, self.connected_users(game_id))},
                        )
            finally:
                db.close()

        if trigger_analysis:
            asyncio.create_task(asyncio.to_thread(run_game_analysis_background, game_id))

    async def _clock_daemon(self) -> None:
        """Sweeps active multiplayer rooms every 1s to auto-flag timeouts and abandonment."""
        import time

        while True:
            await asyncio.sleep(1.0)
            active_game_ids = [gid for gid, conns in list(self._rooms.items()) if conns]
            if not active_game_ids and not self._disconnect_since:
                continue

            check_ids = set(active_game_ids) | {gid for (gid, _) in list(self._disconnect_since.keys())}
            for gid in check_ids:
                trigger_analysis = False
                state_to_send: dict[str, Any] | None = None
                async with coordinator.game_lock(gid):
                    db = SessionLocal()
                    try:
                        game = db.query(Game).filter(Game.id == gid).first()
                        if not game or game.status != "ACTIVE":
                            for k in [k for k in self._disconnect_since if k[0] == gid]:
                                self._disconnect_since.pop(k, None)
                            continue
                        moves = db.query(GameMove).filter(GameMove.game_id == gid).order_by(GameMove.ply.asc()).all()
                        w_ms, b_ms = compute_live_clocks(game)

                        # Timeout check (once at least 2 plies have been played)
                        if len(moves) >= 2 and (w_ms <= 0 or b_ms <= 0):
                            board = reconstruct_board(game, moves)
                            if w_ms <= 0:
                                game.white_time_ms = 0
                                game.black_time_ms = b_ms
                                res = "1/2-1/2" if board.has_insufficient_material(chess.BLACK) else "0-1"
                            else:
                                game.white_time_ms = w_ms
                                game.black_time_ms = 0
                                res = "1/2-1/2" if board.has_insufficient_material(chess.WHITE) else "1-0"
                            finalize_completed_game(db, game, moves, res, "TIMEOUT")
                            db.commit()
                            trigger_analysis = True
                            state_to_send = serialize_game_state(db, game, self.connected_users(gid))
                        else:
                            # Abandonment check (disconnected > 60 seconds during active game)
                            now_mono = time.monotonic()
                            for uid, col in ((game.white_user_id, "w"), (game.black_user_id, "b")):
                                if not uid:
                                    continue
                                disc_at = self._disconnect_since.get((gid, uid))
                                if disc_at and (now_mono - disc_at) >= 60.0:
                                    self._disconnect_since.pop((gid, uid), None)
                                    if len(moves) < 2:
                                        finalize_completed_game(db, game, moves, "*", "ABORTED")
                                    else:
                                        res = "0-1" if col == "w" else "1-0"
                                        finalize_completed_game(db, game, moves, res, "ABANDONMENT")
                                        trigger_analysis = True
                                    db.commit()
                                    state_to_send = serialize_game_state(db, game, self.connected_users(gid))
                                    break
                    finally:
                        db.close()

                if state_to_send is not None:
                    await self.broadcast(gid, {"type": "GAME_OVER", "game": state_to_send})
                if trigger_analysis:
                    asyncio.create_task(asyncio.to_thread(run_game_analysis_background, gid))


game_hub = GameWebSocketHub()
