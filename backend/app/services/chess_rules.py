from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import chess
import chess.pgn
import io

from app.models import Game, GameMove
from app.services.openings_book import opening_index

TIME_CONTROL_PRESETS: dict[str, tuple[str, int, int]] = {
    "1+0": ("bullet", 60_000, 0),
    "1+1": ("bullet", 60_000, 1_000),
    "2+1": ("bullet", 120_000, 1_000),
    "3+0": ("blitz", 180_000, 0),
    "3+2": ("blitz", 180_000, 2_000),
    "5+0": ("blitz", 300_000, 0),
    "5+3": ("blitz", 300_000, 3_000),
    "10+0": ("rapid", 600_000, 0),
    "15+10": ("rapid", 900_000, 10_000),
    "30+0": ("classical", 1_800_000, 0),
}


def parse_time_control(tc: str) -> tuple[str, int, int]:
    clean = tc.strip()
    if clean in TIME_CONTROL_PRESETS:
        return TIME_CONTROL_PRESETS[clean]
    try:
        mins_str, inc_str = clean.split("+", 1)
        mins = max(1, min(120, int(mins_str)))
        inc = max(0, min(60, int(inc_str)))
    except Exception:
        return ("blitz", 180_000, 2_000)
    estimated_sec = mins * 60 + inc * 40
    if estimated_sec < 180:
        cat = "bullet"
    elif estimated_sec < 600:
        cat = "blitz"
    elif estimated_sec < 1500:
        cat = "rapid"
    else:
        cat = "classical"
    return cat, mins * 60_000, inc * 1_000


@dataclass
class MoveOutcome:
    ok: bool
    error: str | None = None
    uci: str = ""
    san: str = ""
    fen_after: str = ""
    ply: int = 0
    move_number: int = 0
    color: str = "w"
    white_time_ms: int = 0
    black_time_ms: int = 0
    move_time_ms: int = 0
    is_check: bool = False
    can_claim_fifty_moves: bool = False
    can_claim_threefold: bool = False
    game_over: bool = False
    result: str = "*"
    termination_reason: str | None = None
    eco_code: str | None = None
    opening_name: str | None = None


def reconstruct_board(game: Game, existing_moves: list[GameMove]) -> chess.Board:
    board = chess.Board()
    for m in sorted(existing_moves, key=lambda x: x.ply):
        mv = chess.Move.from_uci(m.uci)
        if mv in board.legal_moves:
            board.push(mv)
        else:
            board = chess.Board(game.current_fen)
            break
    if not existing_moves and game.current_fen:
        board = chess.Board(game.current_fen)
    return board


def compute_live_clocks(game: Game, now: datetime | None = None) -> tuple[int, int]:
    now_dt = now or datetime.now(timezone.utc)
    w_ms = game.white_time_ms
    b_ms = game.black_time_ms
    if game.status == "ACTIVE" and game.last_move_at is not None:
        last_dt = game.last_move_at
        if last_dt.tzinfo is None:
            last_dt = last_dt.replace(tzinfo=timezone.utc)
        elapsed = max(0, int((now_dt - last_dt).total_seconds() * 1000))
        if game.active_turn == "w":
            w_ms = max(0, w_ms - elapsed)
        else:
            b_ms = max(0, b_ms - elapsed)
    return w_ms, b_ms


def build_pgn_string(
    *,
    white_name: str,
    black_name: str,
    result: str,
    time_control: str,
    eco_code: str | None,
    opening_name: str | None,
    uci_moves: list[str],
    started_at: datetime | None = None,
) -> str:
    pgn_game = chess.pgn.Game()
    pgn_game.headers["Event"] = "Grandmaster Arena Match"
    pgn_game.headers["Site"] = "Grandmaster Arena"
    dt = started_at or datetime.now(timezone.utc)
    pgn_game.headers["Date"] = dt.strftime("%Y.%m.%d")
    pgn_game.headers["White"] = white_name
    pgn_game.headers["Black"] = black_name
    pgn_game.headers["Result"] = result
    pgn_game.headers["TimeControl"] = time_control
    if eco_code:
        pgn_game.headers["ECO"] = eco_code
    if opening_name:
        pgn_game.headers["Opening"] = opening_name

    node: chess.pgn.GameNode = pgn_game
    board = chess.Board()
    for uci in uci_moves:
        mv = chess.Move.from_uci(uci)
        if mv not in board.legal_moves:
            break
        node = node.add_variation(mv)
        board.push(mv)

    exporter = chess.pgn.StringExporter(headers=True, variations=False, comments=False)
    return pgn_game.accept(exporter).strip()


def validate_and_apply_move(
    game: Game,
    existing_moves: list[GameMove],
    uci_or_san: str,
    now: datetime | None = None,
    claim_draw: bool = False,
) -> MoveOutcome:
    """
    Authoritative server-side chess move validation enforcing every FIDE/standard chess rule:
    legal moves, castling rights, en passant, promotion, check, checkmate, stalemate,
    insufficient material, threefold repetition, 50-move claimable draw, 75-move automatic draw,
    and millisecond clock timeout + increment.
    """
    now_dt = now or datetime.now(timezone.utc)
    if game.status != "ACTIVE":
        return MoveOutcome(ok=False, error=f"Game is not active (status={game.status}).")

    board = reconstruct_board(game, existing_moves)
    mover_color = "w" if board.turn == chess.WHITE else "b"
    if mover_color != game.active_turn:
        game.active_turn = mover_color

    w_ms, b_ms = compute_live_clocks(game, now_dt)
    move_time_ms = 0
    if game.last_move_at is not None:
        last_dt = game.last_move_at
        if last_dt.tzinfo is None:
            last_dt = last_dt.replace(tzinfo=timezone.utc)
        move_time_ms = max(0, int((now_dt - last_dt).total_seconds() * 1000))

    # Check timeout BEFORE accepting move (once both sides have started playing or clock ran out)
    if mover_color == "w" and w_ms <= 0 and len(existing_moves) >= 2:
        # If opponent lacks mating material, timeout is a draw per FIDE rules
        if board.has_insufficient_material(chess.BLACK):
            res, reason = "1/2-1/2", "TIMEOUT_INSUFFICIENT_MATERIAL"
        else:
            res, reason = "0-1", "TIMEOUT"
        return MoveOutcome(
            ok=False,
            error="White ran out of time.",
            fen_after=board.fen(),
            white_time_ms=0,
            black_time_ms=b_ms,
            game_over=True,
            result=res,
            termination_reason=reason,
        )
    if mover_color == "b" and b_ms <= 0 and len(existing_moves) >= 2:
        if board.has_insufficient_material(chess.WHITE):
            res, reason = "1/2-1/2", "TIMEOUT_INSUFFICIENT_MATERIAL"
        else:
            res, reason = "1-0", "TIMEOUT"
        return MoveOutcome(
            ok=False,
            error="Black ran out of time.",
            fen_after=board.fen(),
            white_time_ms=w_ms,
            black_time_ms=0,
            game_over=True,
            result=res,
            termination_reason=reason,
        )

    raw = uci_or_san.strip()
    move: chess.Move | None = None
    try:
        cand = chess.Move.from_uci(raw.lower())
        if cand in board.legal_moves:
            move = cand
        elif len(raw) == 4:
            # Check if pawn reaching promotion rank forgot suffix; reject unless promotion explicitly passed
            pass
    except Exception:
        move = None

    if move is None:
        try:
            move = board.parse_san(raw)
        except Exception:
            return MoveOutcome(ok=False, error=f"Illegal move: '{raw}'.")

    if move not in board.legal_moves:
        return MoveOutcome(ok=False, error=f"Illegal move '{raw}' in current position.")

    san = board.san(move)
    uci = move.uci()
    board.push(move)

    # Apply increment after legal move
    if mover_color == "w":
        w_ms = max(0, w_ms) + game.increment_ms
    else:
        b_ms = max(0, b_ms) + game.increment_ms

    ply = len(existing_moves) + 1
    move_number = (ply + 1) // 2

    all_ucis = [m.uci for m in existing_moves] + [uci]
    eco, opening_name, _ = opening_index.classify_moves(all_ucis)

    # Terminal & draw rule evaluation
    game_over = False
    result = "*"
    termination_reason: str | None = None

    if board.is_checkmate():
        game_over = True
        result = "1-0" if mover_color == "w" else "0-1"
        termination_reason = "CHECKMATE"
    elif board.is_stalemate():
        game_over = True
        result = "1/2-1/2"
        termination_reason = "STALEMATE"
    elif board.is_insufficient_material():
        game_over = True
        result = "1/2-1/2"
        termination_reason = "INSUFFICIENT_MATERIAL"
    elif board.is_seventyfive_moves():
        game_over = True
        result = "1/2-1/2"
        termination_reason = "SEVENTY_FIVE_MOVE_RULE"
    elif board.is_fivefold_repetition():
        game_over = True
        result = "1/2-1/2"
        termination_reason = "FIVEFOLD_REPETITION"
    elif board.is_repetition(3):
        # Automatic online threefold repetition draw (standard on Lichess / Chess.com)
        game_over = True
        result = "1/2-1/2"
        termination_reason = "THREEFOLD_REPETITION"
    elif claim_draw and board.can_claim_fifty_moves():
        game_over = True
        result = "1/2-1/2"
        termination_reason = "FIFTY_MOVE_RULE"

    return MoveOutcome(
        ok=True,
        uci=uci,
        san=san,
        fen_after=board.fen(),
        ply=ply,
        move_number=move_number,
        color=mover_color,
        white_time_ms=w_ms,
        black_time_ms=b_ms,
        move_time_ms=move_time_ms,
        is_check=board.is_check(),
        can_claim_fifty_moves=board.can_claim_fifty_moves(),
        can_claim_threefold=board.can_claim_threefold_repetition(),
        game_over=game_over,
        result=result,
        termination_reason=termination_reason,
        eco_code=eco or game.eco_code,
        opening_name=opening_name or game.opening_name,
    )


def compute_anticheat_risk(move_times_ms: list[int], best_match_ratio: float | None = None) -> float:
    """
    Lightweight anti-cheat telemetry score [0..100]: detects robotic constant move pacing
    combined with abnormally high engine-top-1 agreement in complex games.
    """
    if len(move_times_ms) < 12:
        return 0.0
    valid = [t for t in move_times_ms[6:] if t > 80]
    if len(valid) < 8:
        return 0.0
    mean = sum(valid) / len(valid)
    if mean <= 0:
        return 0.0
    variance = sum((t - mean) ** 2 for t in valid) / len(valid)
    cv = (variance ** 0.5) / mean  # human blitz CV is typically > 0.55; bots often < 0.15
    pacing_flag = max(0.0, (0.28 - cv) * 160.0) if 900 <= mean <= 6500 else 0.0
    engine_flag = max(0.0, ((best_match_ratio or 0.0) - 0.88) * 350.0)
    return round(min(100.0, pacing_flag + engine_flag), 1)
