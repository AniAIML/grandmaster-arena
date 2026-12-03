"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import {
  AlertTriangle,
  ChevronLeft,
  Crown,
  Flag,
  GraduationCap,
  Lightbulb,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import InteractiveBoard from "@/components/InteractiveBoard";
import EvalBar from "@/components/EvalBar";
import {
  BOT_PRESETS,
  BotDifficulty,
  EngineEvalUpdate,
  StockfishWorkerClient,
} from "@/lib/stockfishWorker";
import { BOARD_THEMES, PIECE_THEMES, playChessSound } from "@/lib/themes";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";

const LEVEL_INDEX: Record<BotDifficulty, number> = {
  Beginner: 1,
  Easy: 2,
  Intermediate: 3,
  Advanced: 4,
  Expert: 5,
  Grandmaster: 6,
};

interface HistorySnapshot {
  fen: string;
  movesUci: string[];
  movesSan: string[];
  lastMove: { from: string; to: string } | null;
}

export default function PlayComputerPage() {
  const { user } = useAuth();
  const { boardTheme, setBoardTheme, pieceTheme, setPieceTheme } = useTheme();

  const [difficulty, setDifficulty] = useState<BotDifficulty>("Beginner");
  const [playerColor, setPlayerColor] = useState<"w" | "b">("w");
  const [customDepth, setCustomDepth] = useState<number>(BOT_PRESETS.Beginner.depth);
  const [customTimeMs, setCustomTimeMs] = useState<number>(BOT_PRESETS.Beginner.moveTimeMs);

  const [fen, setFen] = useState(new Chess().fen());
  const [movesUci, setMovesUci] = useState<string[]>([]);
  const [movesSan, setMovesSan] = useState<string[]>([]);
  const [snapshots, setSnapshots] = useState<HistorySnapshot[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [hintSquares, setHintSquares] = useState<{ from: string; to: string } | null>(null);
  const [hintsLeft, setHintsLeft] = useState<number>(5);
  const [hintLoading, setHintLoading] = useState<boolean>(false);
  const [thinking, setThinking] = useState(false);

  const [evalState, setEvalState] = useState<EngineEvalUpdate>({
    evalCp: 20,
    mateIn: null,
    bestMoveUci: null,
    depth: 1,
  });
  const [gameResult, setGameResult] = useState<{ result: string; reason: string } | null>(null);
  const [savedGameId, setSavedGameId] = useState<string | null>(null);

  // Collapsible Engine Config & Live AI Coach Tip
  const [configOpen, setConfigOpen] = useState(false);
  const [coachTip, setCoachTip] = useState<{
    loading: boolean;
    text: string | null;
    bestSan: string | null;
    provider: string | null;
  }>({ loading: false, text: null, bestSan: null, provider: null });

  const engineRef = useRef<StockfishWorkerClient | null>(null);
  const persistedRef = useRef(false);

  useEffect(() => {
    engineRef.current = new StockfishWorkerClient((ev) => setEvalState(ev));
    return () => {
      engineRef.current?.destroy();
    };
  }, []);

  const currentBoard = new Chess(fen);
  const isCheck = currentBoard.inCheck() && !currentBoard.isGameOver();

  const selectDifficulty = (diff: BotDifficulty) => {
    setDifficulty(diff);
    setCustomDepth(BOT_PRESETS[diff].depth);
    setCustomTimeMs(BOT_PRESETS[diff].moveTimeMs);
  };

  const checkAndHandleTerminal = async (
    board: Chess,
    nextMovesUci: string[],
    forced?: { result: string; reason: string }
  ) => {
    let outcome = forced || null;
    if (!outcome && board.isGameOver()) {
      if (board.isCheckmate()) {
        outcome = { result: board.turn() === "w" ? "0-1" : "1-0", reason: "CHECKMATE" };
      } else if (board.isStalemate()) {
        outcome = { result: "1/2-1/2", reason: "STALEMATE" };
      } else if (board.isThreefoldRepetition()) {
        outcome = { result: "1/2-1/2", reason: "THREEFOLD_REPETITION" };
      } else if (board.isInsufficientMaterial()) {
        outcome = { result: "1/2-1/2", reason: "INSUFFICIENT_MATERIAL" };
      } else {
        outcome = { result: "1/2-1/2", reason: "FIFTY_MOVE_RULE" };
      }
    }
    if (!outcome) return false;

    setGameResult(outcome);
    playChessSound("gameover");
    if (user && !persistedRef.current && nextMovesUci.length >= 2) {
      persistedRef.current = true;
      try {
        const saved = await apiFetch<{ game_id: string }>("/api/games/computer/complete", {
          method: "POST",
          body: JSON.stringify({
            difficulty,
            player_color: playerColor,
            time_control: "10+0",
            moves_uci: nextMovesUci,
            result: outcome.result,
            termination_reason: outcome.reason,
          }),
        });
        setSavedGameId(saved.game_id);
      } catch {
        // Playable offline or unauthenticated
      }
    }
    return true;
  };

  const triggerEngineTurn = async (currentFen: string, currentUcis: string[], currentSans: string[]) => {
    const board = new Chess(currentFen);
    if (board.isGameOver() || board.turn() === playerColor) return;
    setThinking(true);
    try {
      const preset = BOT_PRESETS[difficulty];
      const uci = await engineRef.current?.findBestMove(currentFen, {
        skillLevel: preset.skillLevel,
        depth: customDepth,
        moveTimeMs: customTimeMs,
      });
      if (!uci) return;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? (uci[4] as "q" | "r" | "b" | "n") : undefined;
      const mv = board.move({ from, to, promotion });
      if (!mv) return;

      const updatedUcis = [...currentUcis, uci];
      const updatedSans = [...currentSans, mv.san];
      setFen(board.fen());
      setMovesUci(updatedUcis);
      setMovesSan(updatedSans);
      setLastMove({ from, to });
      playChessSound(board.inCheck() ? "check" : mv.captured ? "capture" : "move");
      await checkAndHandleTerminal(board, updatedUcis);
    } finally {
      setThinking(false);
    }
  };

  const startNewGame = (side: "w" | "b" = playerColor) => {
    const fresh = new Chess();
    persistedRef.current = false;
    setPlayerColor(side);
    setFen(fresh.fen());
    setMovesUci([]);
    setMovesSan([]);
    setSnapshots([]);
    setLastMove(null);
    setHintSquares(null);
    setHintsLeft(5);
    setGameResult(null);
    setSavedGameId(null);
    setCoachTip({ loading: false, text: null, bestSan: null, provider: null });
    setEvalState({ evalCp: 20, mateIn: null, bestMoveUci: null, depth: 1 });
    if (side === "b") {
      void triggerEngineTurn(fresh.fen(), [], []);
    }
  };

  const handlePlayerMove = async (uci: string, san: string, fenAfter: string) => {
    if (gameResult || thinking) return false;
    // Save snapshot BEFORE player's move so UNDO restores player's turn cleanly
    setSnapshots((prev) => [
      ...prev,
      { fen, movesUci, movesSan, lastMove },
    ]);
    setHintSquares(null);
    setCoachTip({ loading: false, text: null, bestSan: null, provider: null });

    const updatedUcis = [...movesUci, uci];
    const updatedSans = [...movesSan, san];
    const nextBoard = new Chess(fenAfter);
    setFen(fenAfter);
    setMovesUci(updatedUcis);
    setMovesSan(updatedSans);
    setLastMove({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
    playChessSound(nextBoard.inCheck() ? "check" : san.includes("x") ? "capture" : "move");

    const ended = await checkAndHandleTerminal(nextBoard, updatedUcis);
    if (!ended) {
      void triggerEngineTurn(fenAfter, updatedUcis, updatedSans);
    }
    return true;
  };

  const handleUndo = () => {
    if (thinking || snapshots.length === 0) return;
    const prev = snapshots[snapshots.length - 1];
    setSnapshots((s) => s.slice(0, -1));
    setFen(prev.fen);
    setMovesUci(prev.movesUci);
    setMovesSan(prev.movesSan);
    setLastMove(prev.lastMove);
    setHintSquares(null);
    setGameResult(null);
    playChessSound("move");
  };

  const cycleThemeAndPieces = () => {
    const bKeys = Object.keys(BOARD_THEMES);
    const pKeys = Object.keys(PIECE_THEMES);
    const nextB = bKeys[(bKeys.indexOf(boardTheme) + 1) % bKeys.length];
    const nextP = pKeys[(pKeys.indexOf(pieceTheme) + 1) % pKeys.length];
    setBoardTheme(nextB);
    setPieceTheme(nextP);
    playChessSound("move");
  };

  const requestSmartHint = async () => {
    if (thinking || gameResult || hintsLeft <= 0 || hintLoading) return;
    setHintLoading(true);
    try {
      const bestUci = await engineRef.current?.findBestMove(fen, {
        skillLevel: 20,
        depth: 12,
        moveTimeMs: 450,
      });
      if (bestUci && bestUci.length >= 4) {
        setHintSquares({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4) });
        setHintsLeft((h) => Math.max(0, h - 1));
        playChessSound("move");
      }
    } finally {
      setHintLoading(false);
    }
  };

  const askInlineAiCoach = async () => {
    if (coachTip.loading) return;
    setCoachTip({ loading: true, text: null, bestSan: null, provider: null });
    try {
      const res = await apiFetch<any>("/api/coach/quick-tip", {
        method: "POST",
        body: JSON.stringify({
          question: "Give me a quick Grandmaster tip and best move for this exact board.",
          fen,
          pgn: movesSan.join(" "),
          player_color: playerColor,
        }),
      });
      setCoachTip({
        loading: false,
        text: res.reply,
        bestSan: res.evaluation?.best_move_san || null,
        provider: res.provider || null,
      });
      if (res.evaluation?.best_move_uci?.length >= 4) {
        setHintSquares({
          from: res.evaluation.best_move_uci.slice(0, 2),
          to: res.evaluation.best_move_uci.slice(2, 4),
        });
      }
    } catch {
      // Fallback to /api/analysis/position if needed
      try {
        const pos = await apiFetch<any>("/api/analysis/position", {
          method: "POST",
          body: JSON.stringify({ fen, depth: 10 }),
        });
        setCoachTip({
          loading: false,
          text: `Stockfish recommends ${pos.best_move_san || "developing centrally"} (PV: ${(pos.pv_san || []).slice(0, 4).join(" ")}).`,
          bestSan: pos.best_move_san || null,
          provider: "stockfish-16",
        });
      } catch {
        setCoachTip({
          loading: false,
          text: "Tap HINT below to highlight Stockfish's strongest move right on the board.",
          bestSan: null,
          provider: null,
        });
      }
    }
  };

  const resignGame = () => {
    if (gameResult) return;
    const board = new Chess(fen);
    const res = playerColor === "w" ? "0-1" : "1-0";
    void checkAndHandleTerminal(board, movesUci, { result: res, reason: "RESIGNATION" });
  };

  return (
    <div className="max-w-6xl w-full mx-auto flex-1 flex flex-col justify-between gap-4 select-none">
      {/* Top Arcade Level Bar (Matches Play Store Screenshot #2/#3) */}
      <div className="flex items-center justify-between gap-2 px-1">
        <Link
          href="/"
          className="w-10 h-10 rounded-xl royal-wood-slot flex items-center justify-center text-amber-300 hover:scale-105 transition shrink-0"
          title="Back to Mode Select"
        >
          <ChevronLeft className="w-6 h-6" />
        </Link>

        <button
          type="button"
          onClick={() => setConfigOpen(!configOpen)}
          className="px-4 py-1.5 rounded-2xl royal-wood-panel text-center hover:brightness-110 transition"
        >
          <div className="text-[11px] font-black tracking-[0.2em] text-amber-300 uppercase">
            LEVEL {LEVEL_INDEX[difficulty]} · ~{BOT_PRESETS[difficulty].elo} ELO
          </div>
          <div className="text-sm sm:text-base font-black text-white uppercase tracking-wider flex items-center justify-center gap-1.5">
            {difficulty}
            {thinking && (
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            )}
          </div>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void askInlineAiCoach()}
            disabled={coachTip.loading}
            className="px-3 py-2 rounded-xl arcade-btn-gold text-white text-xs font-black flex items-center gap-1.5"
            title="Live AWS Bedrock + Stockfish AI Coach Tip"
          >
            <GraduationCap className="w-4 h-4" />
            <span className="hidden sm:inline">{coachTip.loading ? "Coach…" : "AI Tip"}</span>
          </button>
          <button
            type="button"
            onClick={() => setConfigOpen(!configOpen)}
            className="w-10 h-10 rounded-xl royal-wood-slot flex items-center justify-center text-amber-200"
            title="Difficulty & Side Settings"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Prominent IN CHECK Alert Banner so beginners never feel stuck */}
      {isCheck && (
        <div className="max-w-xl mx-auto w-full px-4 py-2.5 rounded-xl bg-red-600/25 border-2 border-red-400 text-red-100 text-xs sm:text-sm font-extrabold flex items-center justify-between gap-2 animate-pulse">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
            YOUR KING IS IN CHECK! Move your King, capture the attacker, or block the check.
          </span>
          <button
            type="button"
            onClick={() => void requestSmartHint()}
            className="px-2.5 py-1 rounded-lg bg-red-500 text-white text-[11px] font-black shrink-0"
          >
            Show Escape
          </button>
        </div>
      )}

      {/* Collapsible Difficulty & Color Selector Drawer */}
      {configOpen && (
        <div className="max-w-2xl mx-auto w-full royal-wood-panel rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-amber-200 flex items-center gap-1.5">
              <Crown className="w-4 h-4 text-amber-400" /> Choose AI Level & Color
            </span>
            <button
              type="button"
              onClick={() => setConfigOpen(false)}
              className="text-amber-200 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {(Object.keys(BOT_PRESETS) as BotDifficulty[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  selectDifficulty(lvl);
                  setConfigOpen(false);
                }}
                className={`p-2 rounded-xl text-xs font-extrabold border transition ${
                  difficulty === lvl
                    ? "arcade-btn-green text-white"
                    : "royal-wood-slot text-amber-100"
                }`}
              >
                <div className="text-[10px] opacity-90">LVL {LEVEL_INDEX[lvl]}</div>
                <div className="truncate">{lvl}</div>
                <div className="text-[10px] font-mono opacity-85">{BOT_PRESETS[lvl].elo}</div>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  startNewGame("w");
                  setConfigOpen(false);
                }}
                className="px-3.5 py-2 rounded-xl btn-gold text-xs"
              >
                Play as White ♔
              </button>
              <button
                type="button"
                onClick={() => {
                  startNewGame("b");
                  setConfigOpen(false);
                }}
                className="px-3.5 py-2 rounded-xl royal-wood-slot text-xs font-bold text-amber-100"
              >
                Play as Black ♚
              </button>
            </div>
            {!gameResult && movesSan.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setConfigOpen(false);
                  resignGame();
                }}
                className="px-3 py-2 rounded-xl bg-rose-950/80 border border-rose-400/50 text-xs font-bold text-rose-200 flex items-center gap-1"
              >
                <Flag className="w-3.5 h-3.5" /> Resign
              </button>
            )}
          </div>
        </div>
      )}

      {/* Live Inline AI Coach Tip Banner */}
      {(coachTip.loading || coachTip.text) && (
        <div className="max-w-2xl mx-auto w-full royal-wood-panel rounded-2xl p-3.5 text-xs space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-black text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Grandmaster AI Coach {coachTip.provider ? `(${coachTip.provider})` : ""}
            </span>
            <button
              type="button"
              onClick={() => setCoachTip({ loading: false, text: null, bestSan: null, provider: null })}
              className="text-amber-200/80 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {coachTip.loading ? (
            <p className="text-amber-100 animate-pulse">
              Analyzing board with Stockfish 16 & AWS Bedrock Grandmaster Coach…
            </p>
          ) : (
            <div className="text-amber-50 leading-relaxed whitespace-pre-wrap">{coachTip.text}</div>
          )}
        </div>
      )}

      {/* Main Full-View Board Stage */}
      <div className="flex items-stretch justify-center gap-2 sm:gap-3 my-auto">
        <div className="hidden sm:flex">
          <EvalBar
            evalCp={evalState.evalCp}
            mateIn={evalState.mateIn}
            flipped={playerColor === "b"}
          />
        </div>
        <div className="flex-1 max-w-[560px]">
          <InteractiveBoard
            fen={fen}
            orientation={playerColor === "w" ? "white" : "black"}
            disabled={Boolean(gameResult) || thinking || currentBoard.turn() !== playerColor}
            lastMove={lastMove}
            hintSquares={hintSquares}
            maxWidthClass="max-w-[560px]"
            onMove={handlePlayerMove}
          />
        </div>
      </div>

      {/* Game Over Banner */}
      {gameResult && (
        <div className="max-w-xl mx-auto w-full royal-wood-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-black text-amber-300">
              GAME OVER · {gameResult.result} ({gameResult.reason})
            </div>
            <div className="text-xs text-amber-100/85">
              {savedGameId
                ? "Match archived — inspect move-by-move accuracy!"
                : "Great game! Play a rematch or step up a level."}
            </div>
          </div>
          <div className="flex gap-2">
            {savedGameId && (
              <Link
                href={`/analysis/${savedGameId}`}
                className="btn-gold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" /> Accuracy Report
              </Link>
            )}
            <button
              type="button"
              onClick={() => startNewGame(playerColor)}
              className="px-3.5 py-2 rounded-xl arcade-btn-green text-white text-xs font-black"
            >
              Play Again
            </button>
          </div>
        </div>
      )}

      {/* Play-Store 4 Circular Glossy Bottom Action Buttons: RESTART · PIECES · UNDO · HINT (5) */}
      <div className="max-w-md mx-auto w-full grid grid-cols-4 gap-3 pt-1 pb-2">
        <button
          type="button"
          onClick={() => startNewGame(playerColor)}
          className="flex flex-col items-center gap-1.5 group"
        >
          <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full arcade-circle-btn flex items-center justify-center text-amber-300">
            <RotateCcw className="w-6 h-6 sm:w-7 sm:h-7" />
          </span>
          <span className="text-[11px] font-black tracking-wider text-white uppercase">
            RESTART
          </span>
        </button>

        <button
          type="button"
          onClick={cycleThemeAndPieces}
          className="flex flex-col items-center gap-1.5 group"
        >
          <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full arcade-circle-btn flex items-center justify-center text-amber-300">
            <Palette className="w-6 h-6 sm:w-7 sm:h-7" />
          </span>
          <span className="text-[11px] font-black tracking-wider text-white uppercase">
            PIECES
          </span>
        </button>

        <button
          type="button"
          disabled={thinking || snapshots.length === 0}
          onClick={handleUndo}
          className="flex flex-col items-center gap-1.5 group disabled:opacity-45"
        >
          <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full arcade-circle-btn flex items-center justify-center text-amber-300">
            <Undo2 className="w-6 h-6 sm:w-7 sm:h-7" />
          </span>
          <span className="text-[11px] font-black tracking-wider text-white uppercase">
            UNDO
          </span>
        </button>

        <button
          type="button"
          disabled={thinking || Boolean(gameResult) || hintsLeft <= 0 || hintLoading}
          onClick={() => void requestSmartHint()}
          className="flex flex-col items-center gap-1.5 group disabled:opacity-45"
        >
          <span className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-full arcade-circle-btn flex items-center justify-center text-amber-300">
            <Lightbulb className="w-6 h-6 sm:w-7 sm:h-7 text-yellow-300" />
            <span className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-red-600 border-2 border-amber-200 text-white text-xs font-black flex items-center justify-center shadow">
              {hintsLeft}
            </span>
          </span>
          <span className="text-[11px] font-black tracking-wider text-white uppercase">
            {hintLoading ? "WAIT…" : "HINT"}
          </span>
        </button>
      </div>
    </div>
  );
}
