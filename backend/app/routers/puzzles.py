from __future__ import annotations

from datetime import datetime, timedelta, timezone
import chess
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Profile, Puzzle, PuzzleAttempt, User
from app.schemas import PuzzleAttemptRequest, PuzzleValidateMoveRequest
from app.services.auth import get_current_user, get_optional_user
from app.services.glicko2 import (
    GlickoState,
    append_rating_history,
    calculate_glicko2_update,
    ensure_user_ratings,
    evaluate_and_unlock_achievements,
)

router = APIRouter(prefix="/api/puzzles", tags=["puzzles"])


def _serialize_puzzle(p: Puzzle) -> dict:
    moves = [m for m in p.moves_uci.split() if m]
    board = chess.Board(p.fen)
    return {
        "id": p.id,
        "title": p.title,
        "fen": p.fen,
        "side_to_move": "w" if board.turn == chess.WHITE else "b",
        "solution_length": len(moves),
        "moves_uci": moves,
        "rating": p.rating,
        "difficulty": p.difficulty,
        "themes": [t.strip() for t in p.themes_csv.split(",") if t.strip()],
        "opening_tags": p.opening_tags,
        "is_daily": p.is_daily,
        "plays_count": p.plays_count,
        "solve_rate": round((p.solves_count / p.plays_count) * 100.0, 1) if p.plays_count > 0 else 65.0,
    }


@router.get("/daily")
def get_daily_puzzle(db: Session = Depends(get_db)):
    daily = db.query(Puzzle).filter(Puzzle.is_daily == True).order_by(Puzzle.id.asc()).first()  # noqa: E712
    if not daily:
        daily = db.query(Puzzle).order_by(Puzzle.id.asc()).first()
    if not daily:
        raise HTTPException(status_code=404, detail="No puzzles available.")
    return {"puzzle": _serialize_puzzle(daily)}


@router.get("/list")
def list_puzzles(
    theme: str | None = None,
    difficulty: str | None = None,
    user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    q = db.query(Puzzle)
    if difficulty and difficulty.upper() != "ALL":
        q = q.filter(Puzzle.difficulty == difficulty.upper())
    if theme and theme.lower() != "all":
        q = q.filter(Puzzle.themes_csv.ilike(f"%{theme.strip().lower()}%"))

    rows = q.order_by(Puzzle.rating.asc()).limit(50).all()
    solved_ids: set[int] = set()
    if user:
        solved_ids = {
            a.puzzle_id
            for a in db.query(PuzzleAttempt)
            .filter(PuzzleAttempt.user_id == user.id, PuzzleAttempt.solved == True)  # noqa: E712
            .all()
        }
    return {
        "puzzles": [
            {**_serialize_puzzle(p), "solved_by_me": p.id in solved_ids}
            for p in rows
        ]
    }


@router.post("/{puzzle_id}/validate-move")
def validate_puzzle_step(
    puzzle_id: int,
    payload: PuzzleValidateMoveRequest,
    db: Session = Depends(get_db),
):
    """
    Validates a single player move against both legal chess rules (python-chess)
    and the puzzle's tactical solution line (including automatic checkmate equivalence!).
    """
    puzzle = db.query(Puzzle).filter(Puzzle.id == puzzle_id).first()
    if not puzzle:
        raise HTTPException(status_code=404, detail="Puzzle not found.")

    try:
        board = chess.Board(payload.fen)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid board FEN.")

    try:
        played_mv = chess.Move.from_uci(payload.move_uci.strip().lower())
    except Exception:
        return {"legal": False, "correct": False, "message": "Malformed move."}

    if played_mv not in board.legal_moves:
        return {"legal": False, "correct": False, "message": "Illegal chess move."}

    solution = [m for m in puzzle.moves_uci.split() if m]
    if payload.move_index >= len(solution):
        return {"legal": True, "correct": True, "completed": True, "fen_after": board.fen()}

    expected_uci = solution[payload.move_index]
    san = board.san(played_mv)
    board.push(played_mv)

    # Any immediate checkmate is also accepted as a valid tactical finish!
    is_mate_finish = board.is_checkmate()
    is_exact = played_mv.uci() == expected_uci
    if not (is_exact or is_mate_finish):
        return {
            "legal": True,
            "correct": False,
            "san": san,
            "message": "Not the strongest tactical continuation — look for forcing checks, captures, or pins!",
        }

    next_idx = payload.move_index + 1
    opponent_reply: dict | None = None
    completed = is_mate_finish or next_idx >= len(solution)

    if not completed and next_idx < len(solution):
        opp_mv = chess.Move.from_uci(solution[next_idx])
        if opp_mv in board.legal_moves:
            opp_san = board.san(opp_mv)
            board.push(opp_mv)
            opponent_reply = {"uci": opp_mv.uci(), "san": opp_san, "next_index": next_idx + 1}
            if next_idx + 1 >= len(solution):
                completed = True

    return {
        "legal": True,
        "correct": True,
        "san": san,
        "completed": completed,
        "fen_after": board.fen(),
        "opponent_reply": opponent_reply,
    }


@router.post("/{puzzle_id}/attempt")
def record_puzzle_attempt(
    puzzle_id: int,
    payload: PuzzleAttemptRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    puzzle = db.query(Puzzle).filter(Puzzle.id == puzzle_id).first()
    if not puzzle:
        raise HTTPException(status_code=404, detail="Puzzle not found.")

    ratings = ensure_user_ratings(db, user.id)
    pr = ratings["puzzle"]
    r_before = pr.rating

    # Verify moves are legal if client claims solved
    effective_solved = payload.solved
    if effective_solved and payload.moves_played_uci:
        board = chess.Board(puzzle.fen)
        for u in payload.moves_played_uci:
            try:
                mv = chess.Move.from_uci(u.strip().lower())
                if mv not in board.legal_moves:
                    effective_solved = False
                    break
                board.push(mv)
            except Exception:
                effective_solved = False
                break

    # Hints reduce effective Glicko score slightly so hint-assisted solves reward less rating
    score = (1.0 if payload.hints_used == 0 else 0.7) if effective_solved else 0.0
    updated = calculate_glicko2_update(
        GlickoState(pr.rating, pr.rd, pr.volatility),
        GlickoState(float(puzzle.rating), puzzle.rd, 0.06),
        score,
    )

    pr.rating, pr.rd, pr.volatility = updated.rating, updated.rd, updated.volatility
    pr.peak_rating = max(pr.peak_rating, pr.rating)
    pr.games_played += 1
    if effective_solved:
        pr.wins += 1
    else:
        pr.losses += 1
    append_rating_history(pr, pr.rating)

    puzzle.plays_count += 1
    if effective_solved:
        puzzle.solves_count += 1

    # Daily streak tracking
    prof = db.query(Profile).filter(Profile.user_id == user.id).first()
    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    yesterday_str = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%d")
    if prof and effective_solved:
        if prof.last_puzzle_date == today_str:
            pass
        elif prof.last_puzzle_date == yesterday_str:
            prof.streak_days += 1
            prof.last_puzzle_date = today_str
        else:
            prof.streak_days = 1
            prof.last_puzzle_date = today_str

    attempt = PuzzleAttempt(
        user_id=user.id,
        puzzle_id=puzzle.id,
        solved=effective_solved,
        moves_played_uci=" ".join(payload.moves_played_uci),
        hints_used=payload.hints_used,
        time_spent_ms=payload.time_spent_ms,
        rating_before=r_before,
        rating_after=pr.rating,
    )
    db.add(attempt)
    unlocked = evaluate_and_unlock_achievements(db, user.id)
    db.commit()

    return {
        "solved": effective_solved,
        "rating_before": round(r_before, 1),
        "rating_after": round(pr.rating, 1),
        "rating_delta": round(pr.rating - r_before, 1),
        "streak_days": prof.streak_days if prof else 0,
        "unlocked_achievements": unlocked,
    }


@router.get("/history")
def puzzle_training_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(PuzzleAttempt)
        .filter(PuzzleAttempt.user_id == user.id)
        .order_by(PuzzleAttempt.created_at.desc())
        .limit(30)
        .all()
    )
    return {
        "attempts": [
            {
                "id": r.id,
                "puzzle_id": r.puzzle_id,
                "puzzle_title": r.puzzle.title if r.puzzle else f"Puzzle #{r.puzzle_id}",
                "difficulty": r.puzzle.difficulty if r.puzzle else "MEDIUM",
                "solved": r.solved,
                "hints_used": r.hints_used,
                "time_spent_ms": r.time_spent_ms,
                "rating_before": round(r.rating_before, 1),
                "rating_after": round(r.rating_after, 1),
                "rating_delta": round(r.rating_after - r.rating_before, 1),
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }
