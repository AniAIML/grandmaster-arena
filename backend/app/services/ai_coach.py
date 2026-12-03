from __future__ import annotations

import json
from typing import Any
import chess
import httpx

from app.config import settings
from app.middleware.observability import metrics
from app.services.engine_analysis import PositionEval, evaluate_position
from app.services.openings_book import opening_index

PIECE_NAMES = {
    chess.PAWN: "Pawn",
    chess.KNIGHT: "Knight",
    chess.BISHOP: "Bishop",
    chess.ROOK: "Rook",
    chess.QUEEN: "Queen",
    chess.KING: "King",
}


def inspect_tactical_features(board: chess.Board) -> dict[str, Any]:
    turn = board.turn
    opp = not turn
    hanging_own: list[str] = []
    undefended_targets: list[str] = []
    checks: list[str] = []
    captures: list[str] = []

    for sq, piece in board.piece_map().items():
        if piece.piece_type == chess.KING:
            continue
        sq_name = chess.square_name(sq)
        label = f"{PIECE_NAMES[piece.piece_type]} on {sq_name}"
        if piece.color == turn:
            if board.is_attacked_by(opp, sq) and not board.is_attacked_by(turn, sq):
                hanging_own.append(label)
        else:
            if board.is_attacked_by(turn, sq) and not board.is_attacked_by(opp, sq):
                undefended_targets.append(label)

    for mv in list(board.legal_moves):
        san = board.san(mv)
        if board.gives_check(mv):
            checks.append(san)
        elif board.is_capture(mv):
            captures.append(san)

    total_non_king = sum(1 for p in board.piece_map().values() if p.piece_type != chess.KING)
    if len(board.move_stack) < 14 and total_non_king >= 24:
        phase = "Opening"
    elif total_non_king <= 10:
        phase = "Endgame"
    else:
        phase = "Middlegame"

    return {
        "phase": phase,
        "side_to_move": "White" if turn == chess.WHITE else "Black",
        "in_check": board.is_check(),
        "hanging_own": hanging_own[:4],
        "undefended_targets": undefended_targets[:4],
        "available_checks": checks[:5],
        "available_captures": captures[:6],
        "legal_move_count": board.legal_moves.count(),
    }


def _format_eval_score(ev: PositionEval) -> str:
    if ev.mate_in is not None:
        if ev.mate_in == 0:
            return "Checkmate on the board"
        side = "White" if ev.mate_in > 0 else "Black"
        return f"Forced Mate in {abs(ev.mate_in)} for {side}"
    pawns = ev.eval_cp / 100.0
    sign = "+" if pawns >= 0 else ""
    lean = "equal"
    if pawns >= 1.8:
        lean = "winning advantage for White"
    elif pawns >= 0.65:
        lean = "clear edge for White"
    elif pawns <= -1.8:
        lean = "winning advantage for Black"
    elif pawns <= -0.65:
        lean = "clear edge for Black"
    return f"{sign}{pawns:.2f} ({lean})"


async def _call_gemini(prompt: str) -> str | None:
    if not settings.gemini_api_key:
        return None
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    async with httpx.AsyncClient(timeout=18.0) as client:
        resp = await client.post(
            url,
            headers={"Content-Type": "application/json", "x-goog-api-key": settings.gemini_api_key},
            json={
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.3, "maxOutputTokens": 650},
            },
        )
        resp.raise_for_status()
        data = resp.json()
        parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
        text = "".join(p.get("text", "") for p in parts).strip()
        return text or None


def _call_bedrock_sync(prompt: str) -> tuple[str | None, str | None]:
    if not settings.bedrock_enabled:
        return None, None
    import boto3

    client = boto3.client("bedrock-runtime", region_name=settings.bedrock_region)
    candidate_models = [settings.bedrock_model]
    for fallback_id in ("apac.amazon.nova-lite-v1:0", "amazon.nova-lite-v1:0", "apac.amazon.nova-micro-v1:0"):
        if fallback_id not in candidate_models:
            candidate_models.append(fallback_id)

    last_err: Exception | None = None
    for model_id in candidate_models:
        try:
            resp = client.converse(
                modelId=model_id,
                messages=[{"role": "user", "content": [{"text": prompt}]}],
                inferenceConfig={"maxTokens": 650, "temperature": 0.3},
            )
            blocks = resp.get("output", {}).get("message", {}).get("content", [])
            text = "".join(b.get("text", "") for b in blocks if isinstance(b, dict)).strip()
            if text:
                return text, model_id
        except Exception as exc:
            last_err = exc
            continue
    if last_err:
        raise last_err
    return None, None


def _synthesize_grandmaster_coaching(
    *,
    question: str,
    player_color: str,
    ev: PositionEval,
    tactics: dict[str, Any],
    opening_info: dict[str, Any],
) -> str:
    perspective = "White" if player_color == "w" else "Black"
    eval_text = _format_eval_score(ev)
    best_san = ev.best_move_san or "none (game over)"
    alts = [
        f"**{m['san']}** ({'+' if m['eval_cp'] >= 0 else ''}{m['eval_cp'] / 100:.2f})"
        for m in ev.top_moves[1:3]
    ]
    lines: list[str] = [
        f"### Grandmaster Position Assessment ({tactics['phase']})",
        f"- **Objective Engine Evaluation:** `{eval_text}` *(side to move: **{tactics['side_to_move']}**, your perspective: **{perspective}**)*",
        f"- **Best Engine Recommendation:** **{best_san}**"
        + (f" — principal continuation: `{' '.join(ev.pv_san)}`" if len(ev.pv_san) > 1 else ""),
    ]
    if alts:
        lines.append(f"- **Strong Alternatives:** {', '.join(alts)}")
    if opening_info.get("name"):
        lines.append(f"- **Opening Theme ({opening_info.get('eco') or 'Book'}):** *{opening_info['name']}* — {opening_info.get('plan', '')}")

    # Tactical breakdown
    tactical_notes: list[str] = []
    if tactics["in_check"]:
        tactical_notes.append("Your king is currently **in check** — resolving check takes absolute priority before counterplay.")
    if tactics["hanging_own"]:
        tactical_notes.append(f"Watch undefended pieces: **{', '.join(tactics['hanging_own'])}** are currently attacked and unguarded.")
    if tactics["undefended_targets"]:
        tactical_notes.append(f"Tactical targets in the opponent's camp: **{', '.join(tactics['undefended_targets'])}** lack direct defenders.")
    if tactics["available_checks"]:
        tactical_notes.append(f"Candidate forcing checks to calculate first: `{', '.join(tactics['available_checks'])}`.")
    if tactics["available_captures"]:
        tactical_notes.append(f"Active captures on the board: `{', '.join(tactics['available_captures'][:4])}`.")

    if tactical_notes:
        lines.append("\n### Key Tactical & Strategic Factors")
        for note in tactical_notes:
            lines.append(f"1. {note}" if len(tactical_notes) == 1 else f"- {note}")

    q_lower = question.lower()
    lines.append("\n### Actionable Plan")
    if "blunder" in q_lower or "mistake" in q_lower or "why" in q_lower:
        lines.append(
            f"Any deviation from **{best_san}** cedes central tempo or leaves tactical targets exposed. Anchor your calculation around forcing moves (checks, captures, threats) before committing quiet pawn pushes, and transition immediately with **{best_san}**."
        )
    elif "improve" in q_lower or "rating" in q_lower:
        lines.append(
            "To climb consistently: (1) run a **Check-Capture-Threat** scan on every turn to eliminate 1-move blunders, (2) complete castling and connect rooks by move 10, and (3) drill daily tactical forks/pins in the Puzzles Arena."
        )
    elif "opening" in q_lower:
        lines.append(
            f"In *{opening_info.get('name', 'this structure')}*, prioritize rapid minor-piece development, contest the central dark/light squares, and play **{best_san}** to maintain initiative."
        )
    else:
        lines.append(
            f"Play **{best_san}** as your primary candidate. Keep your pieces coordinated around the center, eliminate any undefended loose pieces, and convert small positional edges before launching premature pawn storms."
        )

    return "\n".join(lines)


async def generate_coach_reply(
    *,
    fen: str,
    pgn: str,
    player_color: str,
    question: str,
    history: list[dict[str, str]],
) -> dict[str, Any]:
    """
    Runs objective Stockfish/chess-engine analysis first (never trusting an LLM to invent legal moves),
    then uses AWS Bedrock or Google Gemini when enabled to explain the verified engine truth in clear human prose.
    """
    metrics.ai_requests += 1
    try:
        board = chess.Board(fen)
    except Exception:
        board = chess.Board()
        fen = board.fen()

    ev = evaluate_position(fen, depth=10, multipv=3)
    tactics = inspect_tactical_features(board)
    opening_info = opening_index.explore_fen(fen)

    recent_chat = "\n".join(f"{m.get('role', 'user').upper()}: {m.get('content', '')[:220]}" for m in history[-4:])
    llm_prompt = f"""You are the Grandmaster Arena AI Chess Coach. Explain the position clearly, encouragingly, and accurately for a {('White' if player_color == 'w' else 'Black')} player.
CRITICAL RULE: Never invent illegal chess moves or override Stockfish's objective evaluation. Cite ONLY the verified legal moves below.

Verified Position Facts:
- Current FEN: {fen}
- PGN Move History: {pgn[:600] if pgn else 'None'}
- Phase: {tactics['phase']} | Side to move: {tactics['side_to_move']} | In Check: {tactics['in_check']}
- Stockfish Evaluation (White POV): {_format_eval_score(ev)}
- Stockfish #1 Best Move: {ev.best_move_san or 'None'} (UCI: {ev.best_move_uci or 'None'}), PV: {' '.join(ev.pv_san)}
- Top Candidate Moves: {json.dumps(ev.top_moves)}
- Opening: {opening_info.get('eco')} {opening_info.get('name')} — {opening_info.get('plan')}
- Hanging Own Pieces: {tactics['hanging_own']} | Opponent Undefended Targets: {tactics['undefended_targets']}
- Forcing Checks Available: {tactics['available_checks']} | Captures Available: {tactics['available_captures']}

Recent Conversation:
{recent_chat}

Player Question: {question}

Respond in concise Markdown (max 180 words) covering: (1) Who stands better & why, (2) Why Stockfish's best move ({ev.best_move_san}) works, and (3) Concrete tactical/strategic plan."""

    provider = "stockfish-gm-synthesizer"
    reply_text: str | None = None

    if settings.gemini_api_key:
        try:
            reply_text = await _call_gemini(llm_prompt)
            if reply_text:
                provider = f"gemini:{settings.gemini_model}"
        except Exception:
            metrics.ai_failures += 1

    if reply_text is None and settings.bedrock_enabled:
        try:
            import asyncio
            reply_text, used_model = await asyncio.to_thread(_call_bedrock_sync, llm_prompt)
            if reply_text:
                provider = f"aws-bedrock:{used_model or settings.bedrock_model}"
        except Exception:
            metrics.ai_failures += 1

    if not reply_text:
        reply_text = _synthesize_grandmaster_coaching(
            question=question,
            player_color=player_color,
            ev=ev,
            tactics=tactics,
            opening_info=opening_info,
        )

    return {
        "reply": reply_text,
        "provider": provider,
        "evaluation": {
            "eval_cp": ev.eval_cp,
            "mate_in": ev.mate_in,
            "eval_label": _format_eval_score(ev),
            "best_move_uci": ev.best_move_uci,
            "best_move_san": ev.best_move_san,
            "pv_san": ev.pv_san,
            "top_moves": ev.top_moves,
            "tactics": tactics,
            "opening": {
                "eco": opening_info.get("eco"),
                "name": opening_info.get("name"),
                "plan": opening_info.get("plan"),
            },
        },
    }
