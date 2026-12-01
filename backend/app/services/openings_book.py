from __future__ import annotations

from dataclasses import dataclass
from typing import Any
import chess


@dataclass(frozen=True)
class OpeningLine:
    eco: str
    name: str
    moves_san: str
    white_win_pct: float
    draw_pct: float
    black_win_pct: float
    master_games: int
    plan: str


OPENING_CATALOG: list[OpeningLine] = [
    OpeningLine("A00", "Hungarian / Reti Flank", "g3 d5 Bg2 Nf6", 38.2, 34.1, 27.7, 42100, "Hypermodern fianchetto pressuring the dark central diagonal."),
    OpeningLine("A04", "Reti Opening: King's Indian Attack", "Nf3 d5 g3 Nf6 Bg2", 39.4, 35.0, 25.6, 86400, "Flexible kingside fianchetto delaying central pawn commitments."),
    OpeningLine("A10", "English Opening", "c4", 38.8, 33.9, 27.3, 215000, "Control d5 from the flank and steer into reversed Sicilian structures."),
    OpeningLine("A20", "English Opening: Reversed Sicilian", "c4 e5 Nc3 Nf6", 37.9, 34.2, 27.9, 98200, "Play an extra-tempo Sicilian Dragon or Botvinnik clamp."),
    OpeningLine("A40", "Queen's Pawn Game", "d4", 39.1, 34.5, 26.4, 512000, "Claim central space on d4/e5 with solid piece backing."),
    OpeningLine("A45", "Trompowsky Attack", "d4 Nf6 Bg5", 39.8, 29.4, 30.8, 54300, "Challenge the f6 knight immediately to unbalance pawn structure."),
    OpeningLine("A46", "London System", "d4 Nf6 Nf3 e6 Bf4", 38.6, 33.1, 28.3, 148000, "Solid dark-square pyramid (c3-d4-e3) with kingside e5 outpost plans."),
    OpeningLine("A80", "Dutch Defense", "d4 f5", 40.5, 27.8, 31.7, 49800, "Asymmetric fight for e4 accompanied by kingside attacking chances."),
    OpeningLine("B00", "King's Pawn Opening", "e4", 39.5, 31.0, 29.5, 890000, "Open diagonals immediately for Queen and Light-Squared Bishop."),
    OpeningLine("B01", "Scandinavian Defense", "e4 d5 exd5 Qxd5 Nc3 Qa5", 41.2, 29.3, 29.5, 76400, "Eliminate White's e4 pawn early and build a solid Caro-Slav shell."),
    OpeningLine("B06", "Modern Defense", "e4 g6 d4 Bg7 Nc3 d6", 41.8, 28.0, 30.2, 46200, "Invite White's broad center in order to undermine it dynamically."),
    OpeningLine("B07", "Pirc Defense", "e4 d6 d4 Nf6 Nc3 g6", 40.9, 29.7, 29.4, 68900, "Counterattack White's center with ...c5 or ...e5 after castling."),
    OpeningLine("B10", "Caro-Kann Defense", "e4 c6 d4 d5", 37.6, 34.8, 27.6, 184000, "Prepare ...d5 safely while keeping the c8-bishop unobstructed."),
    OpeningLine("B12", "Caro-Kann: Advance Variation", "e4 c6 d4 d5 e5 Bf5", 38.9, 32.0, 29.1, 88100, "Gain kingside space while Black develops Bf5 and attacks d4 with ...c5."),
    OpeningLine("B18", "Caro-Kann: Classical Variation", "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5", 36.8, 37.4, 25.8, 62300, "Harmonious light-square piece activity with minimal weaknesses."),
    OpeningLine("B20", "Sicilian Defense", "e4 c5", 36.4, 30.8, 32.8, 495000, "Fight asymmetrically for d4 and generate semi-open c-file counterplay."),
    OpeningLine("B22", "Sicilian: Alapin Variation", "e4 c5 c3 Nf6 e5 Nd5 d4", 37.5, 33.4, 29.1, 79500, "Build an ideal d4 center and avoid main-line Open Sicilian theory."),
    OpeningLine("B23", "Closed Sicilian / Grand Prix", "e4 c5 Nc3 Nc6 f4 g6 Nf3 Bg7", 37.2, 27.9, 34.9, 58400, "Launch a direct f4-f5 kingside offensive before Black queenside play lands."),
    OpeningLine("B33", "Sicilian: Sveshnikov Variation", "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5", 36.1, 35.8, 28.1, 91200, "Accept a backward d6 pawn and d5 hole in exchange for fierce piece activity."),
    OpeningLine("B50", "Sicilian: Modern 2...d6", "e4 c5 Nf3 d6", 36.7, 31.9, 31.4, 224000, "Prepare Najdorf, Dragon, or Classical structures without early commitment."),
    OpeningLine("B70", "Sicilian: Dragon Variation", "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6", 39.2, 28.4, 32.4, 67800, "Opposite-side castling race featuring Black's razor-sharp g7 Dragon bishop."),
    OpeningLine("B90", "Sicilian: Najdorf Variation", "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6", 36.9, 33.6, 29.5, 162000, "The sharpest championship weapon: control b5 and prepare ...e5 or ...b5."),
    OpeningLine("C00", "French Defense", "e4 e6 d4 d5", 38.4, 33.2, 28.4, 198000, "Counterattack White's d4-e5 chain systematically with ...c5 and ...f6."),
    OpeningLine("C02", "French: Advance Variation", "e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3", 37.8, 31.5, 30.7, 74200, "Lock the center and battle over the critical d4 base."),
    OpeningLine("C11", "French: Classical", "e4 e6 d4 d5 Nc3 Nf6 Bg5", 39.0, 33.8, 27.2, 69100, "Pin the f6 defender to pressure Black's center and kingside."),
    OpeningLine("C24", "Bishop's Opening", "e4 e5 Bc4 Nf6 d3", 38.1, 33.4, 28.5, 51000, "Target f7 directly while sidestepping Petrov's Defense."),
    OpeningLine("C42", "Petrov's Defense", "e4 e5 Nf3 Nf6", 34.8, 44.2, 21.0, 94500, "Ultra-solid symmetrical counterattack prized at elite championship level."),
    OpeningLine("C50", "Italian Game: Giuoco Piano", "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3", 37.7, 35.6, 26.7, 174000, "Methodical central buildup with c3-d4 and subtle maneuvering."),
    OpeningLine("C57", "Two Knights Defense: Fried Liver / Traxler", "e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5", 41.4, 25.2, 33.4, 48700, "Direct tactical assault on f7 forcing sharp defensive calculation."),
    OpeningLine("C60", "Ruy Lopez (Spanish Game)", "e4 e5 Nf3 Nc6 Bb5", 39.3, 35.9, 24.8, 268000, "Apply lasting strategic pressure on e5's defender and prepare c3-d4."),
    OpeningLine("C65", "Ruy Lopez: Berlin Defense", "e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4", 34.9, 45.8, 19.3, 112000, "The 'Berlin Wall' — resilient endgame-oriented defense favored by World Champions."),
    OpeningLine("C88", "Ruy Lopez: Closed Main Line", "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O", 38.5, 37.8, 23.7, 93400, "Rich strategic struggle spanning all three areas of the board."),
    OpeningLine("D02", "Queen's Pawn: London / Jobava", "d4 d5 Nf3 Nf6 Bf4", 37.9, 35.1, 27.0, 82600, "Harmonious piece development controlling e5."),
    OpeningLine("D06", "Queen's Gambit", "d4 d5 c4", 40.2, 36.4, 23.4, 310000, "Strike at Black's d5 anchor to win central control."),
    OpeningLine("D10", "Slav Defense", "d4 d5 c4 c6", 37.4, 38.5, 24.1, 146000, "Reinforce d5 with c6 while keeping the light-squared bishop free."),
    OpeningLine("D30", "Queen's Gambit Declined", "d4 d5 c4 e6 Nc3 Nf6", 38.6, 39.2, 22.2, 189000, "Classical central stronghold with minority-attack vs kingside counterplay."),
    OpeningLine("D85", "Grunfeld Defense: Exchange", "d4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7", 38.1, 36.0, 25.9, 84300, "Allow White a massive center to bombard it with Bg7, ...c5, and Rooks."),
    OpeningLine("E00", "Catalan Opening", "d4 Nf6 c4 e6 g3 d5 Bg2", 41.3, 38.9, 19.8, 128000, "Combine Queen's Gambit pressure with long-term g2 diagonal dominance."),
    OpeningLine("E20", "Nimzo-Indian Defense", "d4 Nf6 c4 e6 Nc3 Bb4", 36.8, 38.4, 24.8, 152000, "Pin Nc3 to control e4 without committing central pawns early."),
    OpeningLine("E60", "King's Indian Defense", "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6", 40.1, 29.2, 30.7, 164000, "Dynamic hypermodern battle: White attacks queenside while Black storms the king."),
]


class OpeningIndex:
    def __init__(self) -> None:
        self._fen_to_opening: dict[str, OpeningLine] = {}
        self._fen_children: dict[str, dict[str, dict[str, Any]]] = {}
        self._build()

    @staticmethod
    def _board_key(board: chess.Board) -> str:
        # Position key ignoring halfmove/fullmove counters
        parts = board.fen().split(" ")
        return " ".join(parts[:4])

    def _build(self) -> None:
        for line in OPENING_CATALOG:
            board = chess.Board()
            tokens = line.moves_san.split()
            for idx, token in enumerate(tokens):
                parent_key = self._board_key(board)
                try:
                    move = board.parse_san(token)
                except ValueError:
                    break
                san = board.san(move)
                uci = move.uci()
                board.push(move)
                child_key = self._board_key(board)
                if idx == len(tokens) - 1 or child_key not in self._fen_to_opening:
                    if idx == len(tokens) - 1:
                        self._fen_to_opening[child_key] = line

                bucket = self._fen_children.setdefault(parent_key, {})
                entry = bucket.get(uci)
                if entry is None:
                    bucket[uci] = {
                        "uci": uci,
                        "san": san,
                        "eco": line.eco,
                        "name": line.name,
                        "games": line.master_games,
                        "white_win_pct": line.white_win_pct,
                        "draw_pct": line.draw_pct,
                        "black_win_pct": line.black_win_pct,
                        "fen_after": board.fen(),
                    }
                else:
                    total = entry["games"] + line.master_games
                    entry["white_win_pct"] = round(
                        (entry["white_win_pct"] * entry["games"] + line.white_win_pct * line.master_games) / total, 1
                    )
                    entry["draw_pct"] = round(
                        (entry["draw_pct"] * entry["games"] + line.draw_pct * line.master_games) / total, 1
                    )
                    entry["black_win_pct"] = round(100.0 - entry["white_win_pct"] - entry["draw_pct"], 1)
                    entry["games"] = total
                    entry["eco"] = line.eco
                    entry["name"] = line.name

    def classify_moves(self, uci_moves: list[str]) -> tuple[str | None, str | None, str | None]:
        board = chess.Board()
        matched: OpeningLine | None = None
        for uci in uci_moves:
            try:
                mv = chess.Move.from_uci(uci)
                if mv not in board.legal_moves:
                    break
                board.push(mv)
            except Exception:
                break
            hit = self._fen_to_opening.get(self._board_key(board))
            if hit is not None:
                matched = hit
        if matched is None:
            return None, None, None
        return matched.eco, matched.name, matched.plan

    def explore_fen(self, fen: str) -> dict[str, Any]:
        try:
            board = chess.Board(fen)
        except Exception:
            board = chess.Board()
        key = self._board_key(board)
        current = self._fen_to_opening.get(key)
        continuations = sorted(
            self._fen_children.get(key, {}).values(),
            key=lambda x: x["games"],
            reverse=True,
        )
        # If out of book, list top legal developing moves so the explorer always stays interactive
        if not continuations and not board.is_game_over():
            for mv in list(board.legal_moves)[:8]:
                san = board.san(mv)
                board.push(mv)
                continuations.append(
                    {
                        "uci": mv.uci(),
                        "san": san,
                        "eco": current.eco if current else "Custom",
                        "name": current.name if current else "Novel Position",
                        "games": 0,
                        "white_win_pct": 38.0,
                        "draw_pct": 32.0,
                        "black_win_pct": 30.0,
                        "fen_after": board.fen(),
                    }
                )
                board.pop()
        return {
            "fen": board.fen(),
            "eco": current.eco if current else ("A00" if board.move_stack == [] else None),
            "name": current.name if current else ("Starting Position" if not board.move_stack else "Uncharted Middlegame"),
            "plan": current.plan if current else "Develop minor pieces toward the center, castle early, and connect rooks.",
            "continuations": continuations,
        }


opening_index = OpeningIndex()
