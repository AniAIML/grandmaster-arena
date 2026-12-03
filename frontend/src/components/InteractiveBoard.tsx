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
  dangerSquares?: string[];
  maxWidthClass?: string;
  onMove: (uci: string, san: string, fenAfter: string) => boolean | Promise<boolean>;
}

export default function InteractiveBoard({
  fen,
  orientation = "white",
  disabled = false,
  lastMove = null,
  hintSquares = null,
  dangerSquares = [],
  maxWidthClass = "max-w-[580px]",
  onMove,
}: InteractiveBoardProps) {
  const { boardTheme, pieceTheme } = useTheme();
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square } | null>(null);

  const theme = BOARD_THEMES[boardTheme] || BOARD_THEMES.imperial_walnut;
  const pStyle = PIECE_THEMES[pieceTheme] || PIECE_THEMES.royal_gilded;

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

  const checkHighlightSquares = useMemo(() => {
    if (!chess.inCheck()) return { king: null as string | null, attackers: [] as string[] };
    const turn = chess.turn();
    const opp = turn === "w" ? "b" : "w";
    const board = chess.board();
    let kingSq: Square | null = null;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (cell && cell.type === "k" && cell.color === turn) {
          kingSq = cell.square;
        }
      }
    }
    const attackers: string[] = [];
    if (kingSq) {
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const cell = board[r][c];
          if (cell && cell.color === opp) {
            try {
              // Check if opponent piece attacks the king square
              const probe = new Chess(chess.fen());
              const parts = probe.fen().split(" ");
              parts[1] = opp;
              parts[3] = "-";
              const oppBoard = new Chess(parts.join(" "));
              const mvs = oppBoard.moves({ square: cell.square, verbose: true });
              if (mvs.some((m) => m.to === kingSq)) {
                attackers.push(cell.square);
              }
            } catch {
              // ignore probe fallback
            }
          }
        }
      }
    }
    return { king: kingSq, attackers };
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
      styles[lastMove.from] = { backgroundColor: "rgba(234, 179, 8, 0.36)" };
    }
    if (lastMove?.to) {
      styles[lastMove.to] = { backgroundColor: "rgba(234, 179, 8, 0.5)" };
    }
    if (hintSquares?.from) {
      styles[hintSquares.from] = {
        backgroundColor: "rgba(16, 185, 129, 0.52)",
        boxShadow: "inset 0 0 0 3.5px #34D399",
      };
    }
    if (hintSquares?.to) {
      styles[hintSquares.to] = {
        backgroundColor: "rgba(16, 185, 129, 0.65)",
        boxShadow: "inset 0 0 0 3.5px #6EE7B7",
      };
    }
    if (selectedSquare) {
      styles[selectedSquare] = {
        backgroundColor: "rgba(250, 204, 21, 0.58)",
        boxShadow: "inset 0 0 0 2.5px #FEF08A",
      };
    }
    legalTargets.forEach((isCapture, sq) => {
      styles[sq] = {
        ...(styles[sq] || {}),
        background: isCapture
          ? "radial-gradient(circle, transparent 54%, rgba(34, 197, 94, 0.85) 60%)"
          : "radial-gradient(circle, rgba(34, 197, 94, 0.78) 23%, transparent 27%)",
      };
    });
    for (const dSq of dangerSquares) {
      styles[dSq] = {
        backgroundColor: "rgba(220, 38, 38, 0.78)",
        boxShadow: "inset 0 0 0 3px #EF4444",
      };
    }
    if (checkHighlightSquares.king) {
      styles[checkHighlightSquares.king] = {
        backgroundColor: "rgba(220, 38, 38, 0.85)",
        boxShadow: "inset 0 0 0 3.5px #FCA5A5",
      };
    }
    for (const attSq of checkHighlightSquares.attackers) {
      styles[attSq] = {
        backgroundColor: "rgba(220, 38, 38, 0.72)",
        boxShadow: "inset 0 0 0 3px #F87171",
      };
    }
    return styles;
  }, [lastMove, hintSquares, selectedSquare, legalTargets, dangerSquares, checkHighlightSquares]);

  return (
    <div className={`relative w-full ${maxWidthClass} mx-auto`}>
      <div className="royal-board-frame">
        <div className="rounded-lg overflow-hidden" style={{ filter: pStyle.filter }}>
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
      </div>

      {pendingPromotion && (
        <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm rounded-xl flex items-center justify-center z-30">
          <div className="royal-wood-panel p-5 rounded-2xl text-center space-y-3">
            <p className="text-sm font-extrabold text-amber-200 uppercase tracking-wider">
              Choose Promotion Piece
            </p>
            <div className="flex items-center gap-2.5">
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
                  className="px-3.5 py-2.5 rounded-xl royal-wood-slot text-amber-100 hover:text-white font-bold text-sm transition"
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              className="text-xs text-amber-200/80 hover:text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
