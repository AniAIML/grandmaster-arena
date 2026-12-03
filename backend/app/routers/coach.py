from __future__ import annotations

import json
from datetime import datetime, timezone
import chess
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import AiConversation, User
from app.schemas import CoachAskRequest
from app.services.ai_coach import generate_coach_reply
from app.services.auth import get_current_user, get_optional_user
from app.services.redis_coord import coordinator

router = APIRouter(prefix="/api/coach", tags=["coach"])


@router.post("/quick-tip")
async def quick_coach_tip(
    payload: CoachAskRequest,
    request: Request,
    user: User | None = Depends(get_optional_user),
):
    caller_key = user.id if user else (request.client.host if request.client else "anon")
    allowed = await coordinator.check_rate_limit(
        f"quicktip:{caller_key}",
        limit=60,
        window_sec=86_400,
    )
    if not allowed:
        raise HTTPException(status_code=429, detail="Daily quick-tip rate limit reached.")

    try:
        chess.Board(payload.fen)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid FEN position supplied.")

    result = await generate_coach_reply(
        fen=payload.fen,
        pgn=payload.pgn,
        player_color=payload.player_color,
        question=payload.question or "Give a concise 2-sentence Grandmaster tip and explain the best move.",
        history=[],
    )
    return {
        "reply": result["reply"],
        "provider": result["provider"],
        "evaluation": result["evaluation"],
    }


@router.post("/ask")
async def ask_ai_coach(
    payload: CoachAskRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed = await coordinator.check_rate_limit(
        f"coach:{user.id}",
        limit=settings.coach_daily_limit,
        window_sec=86_400,
    )
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail=f"Daily AI Coach limit ({settings.coach_daily_limit} questions/day) reached.",
        )

    try:
        chess.Board(payload.fen)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid FEN position supplied to AI Coach.")

    conv: AiConversation | None = None
    if payload.conversation_id:
        conv = (
            db.query(AiConversation)
            .filter(AiConversation.id == payload.conversation_id, AiConversation.user_id == user.id)
            .first()
        )
    if not conv:
        conv = AiConversation(
            user_id=user.id,
            game_id=payload.game_id,
            title=payload.question.strip()[:60],
            fen_context=payload.fen,
            player_color=payload.player_color,
            messages_json="[]",
            request_count=0,
        )
        db.add(conv)
        db.flush()

    history: list[dict] = json.loads(conv.messages_json or "[]")
    result = await generate_coach_reply(
        fen=payload.fen,
        pgn=payload.pgn,
        player_color=payload.player_color,
        question=payload.question,
        history=history,
    )

    now_iso = datetime.now(timezone.utc).isoformat()
    history.append({"role": "user", "content": payload.question, "fen": payload.fen, "at": now_iso})
    history.append(
        {
            "role": "assistant",
            "content": result["reply"],
            "provider": result["provider"],
            "evaluation": result["evaluation"],
            "at": now_iso,
        }
    )
    conv.fen_context = payload.fen
    conv.player_color = payload.player_color
    conv.messages_json = json.dumps(history[-40:])
    conv.request_count += 1
    db.commit()
    db.refresh(conv)

    return {
        "conversation_id": conv.id,
        "reply": result["reply"],
        "provider": result["provider"],
        "evaluation": result["evaluation"],
        "messages": json.loads(conv.messages_json),
        "remaining_daily_quota": max(0, settings.coach_daily_limit - conv.request_count),
    }


@router.get("/conversations")
def list_conversations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(AiConversation)
        .filter(AiConversation.user_id == user.id)
        .order_by(AiConversation.updated_at.desc())
        .limit(25)
        .all()
    )
    return {
        "conversations": [
            {
                "id": r.id,
                "title": r.title,
                "game_id": r.game_id,
                "fen_context": r.fen_context,
                "request_count": r.request_count,
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            }
            for r in rows
        ]
    }


@router.get("/conversations/{conversation_id}")
def get_conversation(
    conversation_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = (
        db.query(AiConversation)
        .filter(AiConversation.id == conversation_id, AiConversation.user_id == user.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    return {
        "id": conv.id,
        "title": conv.title,
        "fen_context": conv.fen_context,
        "player_color": conv.player_color,
        "messages": json.loads(conv.messages_json or "[]"),
    }
