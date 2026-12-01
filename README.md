# GRANDMASTER ARENA

Production-ready full-stack chess platform combining real-time multiplayer, private friend rooms, 2-player offline pass-and-play, 6-tier Stockfish 16 NNUE computer play, post-game engine accuracy analysis, daily & themed tactical puzzles, interactive ECO opening explorer, Glicko-2 ratings, Swiss & Knockout tournaments, protected Admin Command Center, and an AI Chess Coach grounded by Stockfish + AWS Bedrock / Gemini.

## Quick Start (Local Development)

### 1. Backend (FastAPI + SQLAlchemy/Alembic + Stockfish Engine)
```bash
cd backend
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt
.venv/Scripts/alembic upgrade head
.venv/Scripts/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Frontend (Next.js + Tailwind + Chess.js + Stockfish WASM)
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` (Demo Admin: `ArenaAdmin` / `Admin@12345`, Demo Contender: `ChallengerOne` / `Player@12345`).

## Full Docker Compose Stack (PostgreSQL 16 + Redis 7 + Stockfish + FastAPI + Next.js + Caddy)
```bash
docker compose up -d --build
```

## Automated Tests
```bash
# Backend pytest suite (Chess rules, Glicko-2, Auth, RBAC, Multi-client WebSockets, Analysis, Coach, Puzzles, Tournaments)
cd backend && .venv/Scripts/python -m pytest -v

# Frontend TypeScript, Vitest & Production Build
cd frontend && npm run typecheck && npm test && npm run build
```
