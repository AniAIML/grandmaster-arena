from __future__ import annotations

import json
import chess
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Game, GameAnalysis, User
from app.schemas import PositionEvalRequest
from app.services.auth import get_current_user, get_optional_user
from app.services.engine_analysis import evaluate_position, run_game_analysis_background, run_game_analysis_sync

router = APIRouter(prefix="/api/analysis", tags=["analysis"])


def _serialize_analysis(row: GameAnalysis) -> dict:
    return {
        "game_id": row.game_id,
        "status": row.status,
        "engine_name": row.engine_name,
        "engine_depth": row.engine_depth,
        "white_accuracy": row.white_accuracy,
        "black_accuracy": row.black_accuracy,
        "white_summary": json.loads(row.white_summary_json or "{}"),
        "black_summary": json.loads(row.black_summary_json or "{}"),
        "eval_series": json.loads(row.eval_series_json or "[]"),
        "move_breakdown": json.loads(row.move_breakdown_json or "[]"),
        "key_moments": json.loads(row.key_moments_json or "[]"),
        "opening_eco": row.opening_eco,
        "opening_name": row.opening_name,
        "completed_at": row.completed_at.isoformat() if row.completed_at else None,
    }


@router.post("/position")
def evaluate_single_position(payload: PositionEvalRequest):
    try:
        chess.Board(payload.fen)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid FEN string.")
    ev = evaluate_position(payload.fen, depth=payload.depth, multipv=3)
    return {
        "eval_cp": ev.eval_cp,
        "mate_in": ev.mate_in,
        "best_move_uci": ev.best_move_uci,
        "best_move_san": ev.best_move_san,
        "pv_san": ev.pv_san,
        "top_moves": ev.top_moves,
        "engine_name": ev.engine_name,
        "depth": ev.depth,
    }


@router.post("/{game_id}")
def trigger_analysis(
    game_id: str,
    background_tasks: BackgroundTasks,
    sync: bool = False,
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    game = db.query(Game).filter(Game.id == game_id).first()
    if not game:
        raise HTTPException(status_code=404, detail="Game not found.")
    existing = db.query(GameAnalysis).filter(GameAnalysis.game_id == game_id).first()
    if existing and existing.status == "COMPLETED":
        return {"analysis": _serialize_analysis(existing)}

    if sync:
        done = run_game_analysis_sync(db, game_id)
        return {"analysis": _serialize_analysis(done)}

    if not existing:
        existing = GameAnalysis(game_id=game_id, status="QUEUED")
        db.add(existing)
        db.commit()
        db.refresh(existing)
    background_tasks.add_task(run_game_analysis_background, game_id)
    return {"analysis": _serialize_analysis(existing)}


@router.get("/{game_id}")
def get_analysis(
    game_id: str,
    _user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    game = db.query(Game).filter(Game.id == game_id).first()
    if not game:
        raise HTTPException(status_code=404, detail="Game not found.")
    row = db.query(GameAnalysis).filter(GameAnalysis.game_id == game_id).first()
    if not row:
        return {"analysis": None}
    return {"analysis": _serialize_analysis(row)}
