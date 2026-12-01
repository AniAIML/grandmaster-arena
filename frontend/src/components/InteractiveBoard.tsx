"use client";

import React, { useMemo, useState } from "react";
import { Chess, Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import { BOARD_THEMES, PIECE_THEMES } from "@/lib/themes";
import { useTheme } from "@/context/ThemeContext";

interface InteractiveBoardProps {
  fen: string;
  orientation?: "white" | "black";
  disabled?: boolean;
  lastMove?: { from: string; to: string } | null;
  hintSquares?: { from?: string; to?: string } | null;
  onMove: (uci: string, san: string, fenAfter: string) => boolean | Promise<boolean>;
}

export default function InteractiveBoard({
  fen,
  orientation = "white",
  disabled = false,
  lastMove = null,
  hintSquares = null,
  onMove,
}: InteractiveBoardProps) {
  const { boardTheme, pieceTheme } = useTheme();
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square } | null>(null);

  const theme = BOARD_THEMES[boardTheme] || BOARD_THEMES.royal_gold;
  const pStyle = PIECE_THEMES[pieceTheme] || PIECE_THEMES.neo_crown;

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare || disabled) return new Map<string, boolean>();
    const moves = chess.moves({ square: selectedSquare, verbose: true });
    const map = new Map<string, boolean>();
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, selectedSquare, disabled]);

  const kingCheckSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (cell && cell.type === "k" && cell.color === turn) {
          return cell.square;
        }
      }
    }
    return null;
  }, [chess]);

  const executeValidatedMove = (from: Square, to: Square, promotion?: "q" | "r" | "b" | "n"): boolean => {
    if (disabled) return false;
    const clone = new Chess(chess.fen());
    const candidates = clone.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!candidates.length) return false;

    const isPromo = candidates.some((m) => Boolean(m.promotion));
    if (isPromo && !promotion) {
      setPendingPromotion({ from, to });
      return false;
    }

    const chosen = clone.move({ from, to, promotion: promotion || undefined });
    if (!chosen) return false;
    setSelectedSquare(null);
    setPendingPromotion(null);
    const uci = `${chosen.from}${chosen.to}${chosen.promotion || ""}`;
    void onMove(uci, chosen.san, clone.fen());
    return true;
  };

  const onSquareClick = (sq: Square) => {
    if (disabled) return;
    if (selectedSquare && selectedSquare !== sq && legalTargets.has(sq)) {
      executeValidatedMove(selectedSquare, sq);
      return;
    }
    const piece = chess.get(sq);
    if (piece && piece.color === chess.turn()) {
      setSelectedSquare(sq === selectedSquare ? null : sq);
    } else {
      setSelectedSquare(null);
    }
  };

  const onPieceDrop = (sourceSquare: Square, targetSquare: Square): boolean => {
    if (disabled) return false;
    return executeValidatedMove(sourceSquare, targetSquare);
  };

  const customSquareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};
    if (lastMove?.from) {
      styles[lastMove.from] = { backgroundColor: "rgba(212, 175, 55, 0.36)" };
    }
    if (lastMove?.to) {
      styles[lastMove.to] = { backgroundColor: "rgba(212, 175, 55, 0.48)" };
    }
    if (hintSquares?.from) {
      styles[hintSquares.from] = {
        backgroundColor: "rgba(16, 185, 129, 0.45)",
        boxShadow: "inset 0 0 0 3px #10B981",
      };
    }
    if (hintSquares?.to) {
      styles[hintSquares.to] = {
        backgroundColor: "rgba(16, 185, 129, 0.55)",
        boxShadow: "inset 0 0 0 3px #34D399",
      };
    }
    if (selectedSquare) {
      styles[selectedSquare] = {
        backgroundColor: "rgba(251, 191, 36, 0.55)",
      };
    }
    legalTargets.forEach((isCapture, sq) => {
      styles[sq] = {
        ...(styles[sq] || {}),
        background: isCapture
          ? "radial-gradient(circle, transparent 56%, rgba(212, 175, 55, 0.72) 60%)"
          : "radial-gradient(circle, rgba(212, 175, 55, 0.68) 22%, transparent 25%)",
      };
    });
    if (kingCheckSquare) {
      styles[kingCheckSquare] = {
        background: "radial-gradient(circle, rgba(239,68,68,0.88) 0%, rgba(185,28,28,0.45) 68%, transparent 100%)",
      };
    }
    return styles;
  }, [lastMove, hintSquares, selectedSquare, legalTargets, kingCheckSquare]);

  return (
    <div className="relative w-full max-w-[560px] mx-auto">
      <div
        className="rounded-xl overflow-hidden shadow-gold border-2 border-amber-500/35"
        style={{ filter: pStyle.filter }}
      >
        <Chessboard
          id="grandmaster-arena-board"
          position={chess.fen()}
          boardOrientation={orientation}
          arePiecesDraggable={!disabled}
          onPieceDrop={onPieceDrop}
          onSquareClick={onSquareClick}
          customDarkSquareStyle={{ backgroundColor: theme.darkSquare }}
          customLightSquareStyle={{ backgroundColor: theme.lightSquare }}
          customSquareStyles={customSquareStyles}
          animationDuration={180}
        />
      </div>

      {pendingPromotion && (
        <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm rounded-xl flex items-center justify-center z-30">
          <div className="arena-card p-5 text-center space-y-3 border border-amber-400/50">
            <p className="text-sm font-semibold text-amber-300 uppercase tracking-wider">
              Choose Promotion Piece
            </p>
            <div className="flex items-center gap-3">
              {(
                [
                  ["q", "Queen ♛"],
                  ["r", "Rook ♜"],
                  ["b", "Bishop ♝"],
                  ["n", "Knight ♞"],
                ] as const
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => executeValidatedMove(pendingPromotion.from, pendingPromotion.to, code)}
                  className="px-3.5 py-2.5 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 font-semibold text-sm border border-amber-500/30 transition"
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
