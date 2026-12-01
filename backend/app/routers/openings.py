from __future__ import annotations

from fastapi import APIRouter
from app.models import INITIAL_FEN
from app.services.openings_book import OPENING_CATALOG, opening_index

router = APIRouter(prefix="/api/openings", tags=["openings"])


@router.get("")
def list_openings(q: str | None = None, eco: str | None = None):
    rows = OPENING_CATALOG
    if eco:
        rows = [r for r in rows if r.eco.upper().startswith(eco.strip().upper())]
    if q:
        needle = q.strip().lower()
        rows = [
            r
            for r in rows
            if needle in r.name.lower() or needle in r.eco.lower() or needle in r.moves_san.lower()
        ]
    return {
        "openings": [
            {
                "eco": r.eco,
                "name": r.name,
                "moves_san": r.moves_san,
                "white_win_pct": r.white_win_pct,
                "draw_pct": r.draw_pct,
                "black_win_pct": r.black_win_pct,
                "master_games": r.master_games,
                "plan": r.plan,
            }
            for r in rows
        ]
    }


@router.get("/explore")
def explore_position(fen: str = INITIAL_FEN):
    return opening_index.explore_fen(fen)
