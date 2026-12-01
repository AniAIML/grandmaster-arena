from __future__ import annotations

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.database import Base, SessionLocal, engine
from app.middleware.observability import ObservabilityAndSecurityMiddleware
from app.routers import (
    admin,
    analysis,
    auth,
    coach,
    games,
    health,
    openings,
    puzzles,
    tournaments,
    users,
    ws,
)
from app.services.redis_coord import coordinator
from app.services.seed import seed_initial_data
from app.ws.game_hub import game_hub


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db)
    finally:
        db.close()
    await coordinator.connect()
    game_hub.start_background_ticker()
    yield


app = FastAPI(
    title="Grandmaster Arena API",
    version="1.0.0",
    description="Authoritative Chess Platform API — Multiplayer WebSockets, Stockfish Analysis, Glicko-2 & AI Coach",
    lifespan=lifespan,
)

app.add_middleware(ObservabilityAndSecurityMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(games.router)
app.include_router(ws.router)
app.include_router(analysis.router)
app.include_router(coach.router)
app.include_router(puzzles.router)
app.include_router(openings.router)
app.include_router(users.router)
app.include_router(tournaments.router)
app.include_router(admin.router)
