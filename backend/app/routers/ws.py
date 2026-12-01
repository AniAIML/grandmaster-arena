from __future__ import annotations

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from app.config import settings
from app.database import SessionLocal
from app.models import Game, User
from app.services.auth import decode_token
from app.ws.game_hub import game_hub, serialize_game_state

router = APIRouter(tags=["websockets"])


def _authenticate_ws(ws: WebSocket) -> str | None:
    token = ws.query_params.get("token") or ws.cookies.get(settings.session_cookie_name)
    if not token:
        return None
    payload = decode_token(token)
    if not payload or not payload.get("sub"):
        return None
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == str(payload["sub"])).first()
        if not user or not user.is_active or user.is_banned:
            return None
        return user.id
    finally:
        db.close()


@router.websocket("/ws/play/{game_id}")
async def ws_play_game(websocket: WebSocket, game_id: str):
    user_id = _authenticate_ws(websocket)
    if not user_id:
        await websocket.close(code=4401, reason="Authentication required")
        return

    db = SessionLocal()
    try:
        game = db.query(Game).filter(Game.id == game_id).first()
        if not game:
            await websocket.close(code=4404, reason="Game not found")
            return
    finally:
        db.close()

    await websocket.accept()
    await game_hub.register(game_id, websocket, user_id)

    # Immediately hydrate full state on connect/reconnect and broadcast player presence
    db = SessionLocal()
    try:
        game = db.query(Game).filter(Game.id == game_id).first()
        if game:
            state = serialize_game_state(db, game, game_hub.connected_users(game_id))
            await websocket.send_json({"type": "GAME_STATE", "game": state})
            await game_hub.broadcast(
                game_id,
                {"type": "PLAYER_PRESENCE", "connected_users": list(game_hub.connected_users(game_id)), "game": state},
            )
    finally:
        db.close()

    try:
        while True:
            msg = await websocket.receive_json()
            if isinstance(msg, dict):
                await game_hub.handle_command(game_id, user_id, websocket, msg)
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        await game_hub.unregister(game_id, websocket, user_id)
        db = SessionLocal()
        try:
            game = db.query(Game).filter(Game.id == game_id).first()
            if game:
                state = serialize_game_state(db, game, game_hub.connected_users(game_id))
                await game_hub.broadcast(
                    game_id,
                    {"type": "PLAYER_PRESENCE", "connected_users": list(game_hub.connected_users(game_id)), "game": state},
                )
        finally:
            db.close()
