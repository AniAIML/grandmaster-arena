from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.orm import Session
from fastapi import APIRouter, Depends

from app.config import settings
from app.database import get_db
from app.middleware.observability import metrics
from app.models import Game, Puzzle, Tournament, User
from app.services.redis_coord import coordinator

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
async def health_check(db: Session = Depends(get_db)):
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    await coordinator.connect()
    return {
        "status": "ok" if db_ok else "degraded",
        "service": settings.app_name,
        "database": "connected" if db_ok else "error",
        "database_dialect": "postgresql" if settings.database_url.startswith("postgresql") else "sqlite-wal",
        "coordination": coordinator.backend_mode,
        "ai_provider": "aws-bedrock" if settings.bedrock_enabled else ("gemini" if settings.gemini_api_key else "stockfish-gm-synthesizer"),
        "metrics": metrics.snapshot(),
    }


@router.get("/public-stats")
async def public_platform_stats(db: Session = Depends(get_db)):
    return {
        "players_registered": db.query(User).count(),
        "online_now": max(1, await coordinator.online_count()),
        "games_played": db.query(Game).filter(Game.status == "COMPLETED").count(),
        "active_games": db.query(Game).filter(Game.status == "ACTIVE").count(),
        "puzzles_curated": db.query(Puzzle).count(),
        "open_tournaments": db.query(Tournament).filter(Tournament.status.in_(["REGISTRATION", "ACTIVE"])).count(),
    }
