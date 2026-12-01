from __future__ import annotations

import os
from pathlib import Path
import chess
import pytest

# Point tests at an isolated SQLite test database before importing app modules
TEST_DB_PATH = Path(__file__).resolve().parent / "test_grandmaster_arena.db"
if TEST_DB_PATH.exists():
    TEST_DB_PATH.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"
os.environ["BEDROCK_ENABLED"] = "false"
os.environ["GEMINI_API_KEY"] = ""

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Game, GameMove  # noqa: E402
from app.services.chess_rules import validate_and_apply_move  # noqa: E402
from app.services.glicko2 import GlickoState, calculate_glicko2_update  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c
    if TEST_DB_PATH.exists():
        try:
            TEST_DB_PATH.unlink()
        except Exception:
            pass


def _make_dummy_game(fen: str = chess.STARTING_FEN) -> Game:
    board = chess.Board(fen)
    return Game(
        id="test-game",
        mode="ONLINE",
        category="blitz",
        time_control="3+2",
        initial_time_ms=180_000,
        increment_ms=2_000,
        rated=True,
        status="ACTIVE",
        current_fen=fen,
        active_turn="w" if board.turn == chess.WHITE else "b",
        white_time_ms=180_000,
        black_time_ms=180_000,
    )


def test_chess_special_moves_castling_en_passant_and_promotion():
    # 1. Kingside castling
    g_castle = _make_dummy_game("r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1")
    res_castle = validate_and_apply_move(g_castle, [], "e1g1")
    assert res_castle.ok is True
    assert res_castle.san == "O-O"

    # 2. En passant capture
    g_ep = _make_dummy_game("rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3")
    res_ep = validate_and_apply_move(g_ep, [], "e5f6")
    assert res_ep.ok is True
    assert res_ep.san == "exf6"

    # 3. Pawn promotion (Queen & Knight underpromotion)
    g_promo = _make_dummy_game("4q3/5P1k/8/8/8/8/6PP/6K1 w - - 0 1")
    res_promo = validate_and_apply_move(g_promo, [], "f7e8n")
    assert res_promo.ok is True
    assert "N" in res_promo.san

    # 4. Illegal move rejected
    g_illegal = _make_dummy_game()
    res_bad = validate_and_apply_move(g_illegal, [], "e2e5")
    assert res_bad.ok is False


def test_checkmate_stalemate_insufficient_and_draw_rules():
    # Fool's Mate checkmate
    g_mate = _make_dummy_game()
    moves: list[GameMove] = []
    for uci in ("f2f3", "e7e5", "g2g4"):
        out = validate_and_apply_move(g_mate, moves, uci)
        assert out.ok is True
        moves.append(
            GameMove(
                game_id="test-game",
                ply=out.ply,
                move_number=out.move_number,
                color=out.color,
                uci=out.uci,
                san=out.san,
                fen_after=out.fen_after,
                clock_ms_remaining=180_000,
            )
        )
        g_mate.current_fen = out.fen_after
        g_mate.active_turn = "b" if out.color == "w" else "w"
    mate_out = validate_and_apply_move(g_mate, moves, "d8h4")
    assert mate_out.ok is True
    assert mate_out.game_over is True
    assert mate_out.result == "0-1"
    assert mate_out.termination_reason == "CHECKMATE"

    # Stalemate
    g_stale = _make_dummy_game("7k/5Q2/6K1/8/8/8/8/8 w - - 0 1")
    # Qg7# is mate, whereas Qe6 delivers stalemate on h8! Wait: K on g6, Q on e6 -> Kh8 has h7 attacked by K/Q, g8 attacked by Q, g7 attacked by K/Q -> stalemate!
    stale_out = validate_and_apply_move(_make_dummy_game("7k/8/6K1/8/8/4Q3/8/8 w - - 0 1"), [], "e3e6")
    assert stale_out.ok is True
    assert stale_out.game_over is True
    assert stale_out.result == "1/2-1/2"
    assert stale_out.termination_reason == "STALEMATE"

    # Insufficient material (King captures undefended lone pawn leaving K vs K)
    insuff_out = validate_and_apply_move(_make_dummy_game("4k3/4P3/8/4K3/8/8/8/8 b - - 0 1"), [], "e8e7")
    assert insuff_out.ok is True
    assert insuff_out.game_over is True
    assert insuff_out.termination_reason == "INSUFFICIENT_MATERIAL"

    # 50-move claimable draw & 75-move automatic draw
    g_50 = _make_dummy_game("4k3/8/8/8/8/8/7R/4K3 w - - 99 80")
    out_50 = validate_and_apply_move(g_50, [], "h2h3", claim_draw=True)
    assert out_50.ok is True
    assert out_50.game_over is True
    assert out_50.termination_reason == "FIFTY_MOVE_RULE"

    g_75 = _make_dummy_game("4k3/8/8/8/8/8/7R/4K3 w - - 149 110")
    out_75 = validate_and_apply_move(g_75, [], "h2h3", claim_draw=False)
    assert out_75.ok is True
    assert out_75.game_over is True
    assert out_75.termination_reason == "SEVENTY_FIVE_MOVE_RULE"


def test_glicko2_rating_calculations():
    p1 = GlickoState(rating=1500.0, rd=200.0, volatility=0.06)
    p2 = GlickoState(rating=1500.0, rd=200.0, volatility=0.06)
    w_after = calculate_glicko2_update(p1, p2, 1.0)
    l_after = calculate_glicko2_update(p2, p1, 0.0)
    assert w_after.rating > 1500.0
    assert l_after.rating < 1500.0
    assert w_after.rd < 200.0
    assert abs((w_after.rating - 1500.0) + (l_after.rating - 1500.0)) < 1.0


def test_auth_lifecycle_password_reset_and_rbac(client: TestClient):
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "kasparov@test.com",
            "username": "DeepGarry",
            "password": "StrongPassword1!",
            "display_name": "Garry K",
        },
    )
    assert reg.status_code == 201, reg.text
    tok = reg.json()["token"]
    assert reg.json()["user"]["username"] == "DeepGarry"

    # Session persistence check
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {tok}"})
    assert me.status_code == 200
    assert me.json()["user"]["ratings"]["blitz"]["rating"] == 1200.0

    # Regular player blocked from Admin Panel
    adm_denied = client.get("/api/admin/overview", headers={"Authorization": f"Bearer {tok}"})
    assert adm_denied.status_code == 403

    # Password recovery round-trip
    rst = client.post("/api/auth/password-reset/request", json={"email": "kasparov@test.com"})
    assert rst.status_code == 200
    recovery_tok = rst.json()["recovery_token"]
    assert recovery_tok

    confirm = client.post(
        "/api/auth/password-reset/confirm",
        json={"email": "kasparov@test.com", "token": recovery_tok, "new_password": "NewStrongPassword2!"},
    )
    assert confirm.status_code == 200

    relogin = client.post("/api/auth/login", json={"identifier": "DeepGarry", "password": "NewStrongPassword2!"})
    assert relogin.status_code == 200

    # Seeded Admin access works
    admin_login = client.post("/api/auth/login", json={"identifier": "ArenaAdmin", "password": "Admin@12345"})
    assert admin_login.status_code == 200
    admin_tok = admin_login.json()["token"]
    adm_ok = client.get("/api/admin/overview", headers={"Authorization": f"Bearer {admin_tok}"})
    assert adm_ok.status_code == 200
    assert adm_ok.json()["stats"]["total_users"] >= 5


def test_multiplayer_matchmaking_websocket_sync_reconnection_and_ratings(client: TestClient):
    r1 = client.post(
        "/api/auth/register",
        json={"email": "white@arena.com", "username": "WhiteKnight", "password": "Password123!"},
    )
    r2 = client.post(
        "/api/auth/register",
        json={"email": "black@arena.com", "username": "BlackBishop", "password": "Password123!"},
    )
    t1 = r1.json()["token"]
    t2 = r2.json()["token"]
    u1_id = r1.json()["user"]["id"]

    # Matchmake both players into a rated 3+2 blitz game
    m1 = client.post("/api/games/matchmake", json={"time_control": "3+2", "rated": True}, headers={"Authorization": f"Bearer {t1}"})
    assert m1.json()["status"] == "QUEUED"

    m2 = client.post("/api/games/matchmake", json={"time_control": "3+2", "rated": True}, headers={"Authorization": f"Bearer {t2}"})
    assert m2.json()["status"] == "MATCHED"
    game_id = m2.json()["game_id"]
    game_info = m2.json()["game"]

    white_tok = t1 if game_info["white_player"]["id"] == u1_id else t2
    black_tok = t2 if white_tok == t1 else t1

    # Connect two separate authenticated WebSocket sessions and play Scholar's Mate
    with client.websocket_connect(f"/ws/play/{game_id}?token={white_tok}") as ws_w, client.websocket_connect(
        f"/ws/play/{game_id}?token={black_tok}"
    ) as ws_b:
        init_w = ws_w.receive_json()
        assert init_w["type"] == "GAME_STATE"
        _ = ws_b.receive_json()

        # Drain initial presence broadcasts until we send a move
        ws_w.send_json({"type": "MOVE_SUBMIT", "move": "e2e4"})
        while True:
            ev = ws_b.receive_json()
            if ev["type"] == "MOVE_APPLIED":
                assert ev["move"]["san"] == "e4"
                break

        # Out-of-turn move by White must be rejected by authoritative server
        ws_w.send_json({"type": "MOVE_SUBMIT", "move": "d2d4"})
        while True:
            ev_err = ws_w.receive_json()
            if ev_err["type"] == "ILLEGAL_MOVE":
                assert "turn" in ev_err["message"].lower()
                break

        # Continue Scholar's Mate: ...e5, Bc4, ...Nc6
        for sender, receiver, mv_uci in (
            (ws_b, ws_w, "e7e5"),
            (ws_w, ws_b, "f1c4"),
            (ws_b, ws_w, "b8c6"),
            (ws_w, ws_b, "d1h5"),
            (ws_b, ws_w, "g8f6"),
        ):
            sender.send_json({"type": "MOVE_SUBMIT", "move": mv_uci})
            while True:
                msg = receiver.receive_json()
                if msg["type"] == "MOVE_APPLIED" and msg["move"]["uci"] == mv_uci:
                    break

    # Test Reconnection: reconnect both sockets, verify state persisted across disconnect, then deliver Qxf7#
    with client.websocket_connect(f"/ws/play/{game_id}?token={white_tok}") as ws_w2:
        rehydrated = ws_w2.receive_json()
        assert rehydrated["type"] == "GAME_STATE"
        assert len(rehydrated["game"]["moves"]) == 6

        ws_w2.send_json({"type": "MOVE_SUBMIT", "move": "h5f7"})
        while True:
            over = ws_w2.receive_json()
            if over["type"] == "GAME_OVER":
                assert over["game"]["result"] == "1-0"
                assert over["game"]["termination_reason"] == "CHECKMATE"
                assert over["game"]["white_player"]["rating_delta"] > 0
                assert over["game"]["black_player"]["rating_delta"] < 0
                break


def test_computer_game_stockfish_analysis_coach_puzzles_openings_and_tournaments(client: TestClient):
    login = client.post("/api/auth/login", json={"identifier": "ChallengerOne", "password": "Player@12345"})
    assert login.status_code == 200
    tok = login.json()["token"]
    headers = {"Authorization": f"Bearer {tok}"}

    # 1. Save completed Play-vs-Computer game & run synchronous Stockfish post-game analysis
    comp = client.post(
        "/api/games/computer/complete",
        json={
            "difficulty": "Advanced",
            "player_color": "w",
            "time_control": "10+0",
            "moves_uci": ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "a7a6"],
            "result": "1-0",
            "termination_reason": "RESIGNATION",
        },
        headers=headers,
    )
    assert comp.status_code == 200
    gid = comp.json()["game_id"]
    assert comp.json()["game"]["eco_code"] == "C60"

    ana = client.post(f"/api/analysis/{gid}?sync=true", headers=headers)
    assert ana.status_code == 200
    analysis = ana.json()["analysis"]
    assert analysis["status"] == "COMPLETED"
    assert 0.0 <= analysis["white_accuracy"] <= 100.0
    assert len(analysis["move_breakdown"]) == 6

    # 2. Conversational AI Chess Coach grounded by engine evaluation
    coach = client.post(
        "/api/coach/ask",
        json={
            "question": "What is the best move in this Ruy Lopez position and why?",
            "fen": comp.json()["game"]["current_fen"],
            "pgn": comp.json()["game"]["pgn"],
            "player_color": "w",
        },
        headers=headers,
    )
    assert coach.status_code == 200
    assert coach.json()["evaluation"]["best_move_san"] is not None
    assert len(coach.json()["reply"]) > 40

    # 3. Daily Puzzle & Legal Move Validation
    daily = client.get("/api/puzzles/daily").json()["puzzle"]
    first_sol_uci = daily["moves_uci"][0]
    val = client.post(
        f"/api/puzzles/{daily['id']}/validate-move",
        json={"fen": daily["fen"], "move_index": 0, "move_uci": first_sol_uci},
    )
    assert val.status_code == 200
    assert val.json()["correct"] is True

    att = client.post(
        f"/api/puzzles/{daily['id']}/attempt",
        json={"solved": True, "moves_played_uci": daily["moves_uci"], "hints_used": 0, "time_spent_ms": 8400},
        headers=headers,
    )
    assert att.status_code == 200
    assert att.json()["rating_delta"] > 0

    # 4. Opening Explorer
    exp = client.get("/api/openings/explore")
    assert exp.status_code == 200
    assert len(exp.json()["continuations"]) >= 4

    # 5. Swiss Tournament Pairing (Admin starts seeded Royal Sovereign Blitz Open)
    admin_tok = client.post("/api/auth/login", json={"identifier": "ArenaAdmin", "password": "Admin@12345"}).json()["token"]
    tours = client.get("/api/tournaments").json()["tournaments"]
    assert len(tours) >= 1
    tid = tours[0]["id"]
    adv = client.post(f"/api/tournaments/{tid}/advance", headers={"Authorization": f"Bearer {admin_tok}"})
    assert adv.status_code == 200
    assert adv.json()["tournament"]["current_round"] == 1
    assert len(adv.json()["tournament"]["rounds"][0]["matches"]) >= 2
