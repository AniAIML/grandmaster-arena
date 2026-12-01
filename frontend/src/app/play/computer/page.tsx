"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import { Bot, Flag, GraduationCap, RotateCcw, Sparkles } from "lucide-react";
import InteractiveBoard from "@/components/InteractiveBoard";
import EvalBar from "@/components/EvalBar";
import {
  BOT_PRESETS,
  BotDifficulty,
  EngineEvalUpdate,
  StockfishWorkerClient,
} from "@/lib/stockfishWorker";
import { playChessSound } from "@/lib/themes";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function PlayComputerPage() {
  const { user } = useAuth();
  const [difficulty, setDifficulty] = useState<BotDifficulty>("Intermediate");
  const [playerColor, setPlayerColor] = useState<"w" | "b">("w");
  const [customDepth, setCustomDepth] = useState<number>(BOT_PRESETS.Intermediate.depth);
  const [customTimeMs, setCustomTimeMs] = useState<number>(BOT_PRESETS.Intermediate.moveTimeMs);

  const [fen, setFen] = useState(new Chess().fen());
  const [movesUci, setMovesUci] = useState<string[]>([]);
  const [movesSan, setMovesSan] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [evalState, setEvalState] = useState<EngineEvalUpdate>({
    evalCp: 20,
    mateIn: null,
    bestMoveUci: null,
    depth: 1,
  });
  const [gameResult, setGameResult] = useState<{ result: string; reason: string } | null>(null);
  const [savedGameId, setSavedGameId] = useState<string | null>(null);

  const engineRef = useRef<StockfishWorkerClient | null>(null);
  const persistedRef = useRef(false);

  useEffect(() => {
    engineRef.current = new StockfishWorkerClient((ev) => setEvalState(ev));
    return () => {
      engineRef.current?.destroy();
    };
  }, []);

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
        // Offline or unauthenticated — game still playable locally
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
    setLastMove(null);
    setGameResult(null);
    setSavedGameId(null);
    setEvalState({ evalCp: 20, mateIn: null, bestMoveUci: null, depth: 1 });
    if (side === "b") {
      void triggerEngineTurn(fresh.fen(), [], []);
    }
  };

  const handlePlayerMove = async (uci: string, san: string, fenAfter: string) => {
    if (gameResult || thinking) return false;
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

  const resignGame = () => {
    if (gameResult) return;
    const board = new Chess(fen);
    const res = playerColor === "w" ? "0-1" : "1-0";
    void checkAndHandleTerminal(board, movesUci, { result: res, reason: "RESIGNATION" });
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      {/* Board + Eval Bar */}
      <div className="lg:col-span-7 arena-card p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-300">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold flex items-center gap-2">
                Stockfish 16 NNUE ({difficulty} · ~{BOT_PRESETS[difficulty].elo} Elo)
                {thinking && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 animate-pulse">
                    Calculating…
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-400">{BOT_PRESETS[difficulty].tagline}</div>
            </div>
          </div>
          <div className="text-xs font-mono text-slate-400">Depth {evalState.depth}</div>
        </div>

        <div className="flex gap-3 items-stretch justify-center">
          <EvalBar
            evalCp={evalState.evalCp}
            mateIn={evalState.mateIn}
            flipped={playerColor === "b"}
          />
          <div className="flex-1">
            <InteractiveBoard
              fen={fen}
              orientation={playerColor === "w" ? "white" : "black"}
              disabled={Boolean(gameResult) || thinking || new Chess(fen).turn() !== playerColor}
              lastMove={lastMove}
              onMove={handlePlayerMove}
            />
          </div>
        </div>

        {gameResult && (
          <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-400/50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-extrabold text-amber-300">
                Game Over · {gameResult.result} ({gameResult.reason})
              </div>
              <div className="text-xs text-slate-300">
                {savedGameId
                  ? "Saved to your Arena archive — Stockfish accuracy report ready!"
                  : "Sign in to automatically save computer matches and run full accuracy reports."}
              </div>
            </div>
            <div className="flex gap-2">
              {savedGameId && (
                <Link
                  href={`/analysis/${savedGameId}`}
                  className="btn-gold px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" /> View Analysis
                </Link>
              )}
              <button
                type="button"
                onClick={() => startNewGame(playerColor)}
                className="px-3.5 py-2 rounded-lg bg-slate-900 border border-amber-500/40 text-xs font-semibold text-amber-200"
              >
                Rematch
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Controls & Move Sheet */}
      <div className="lg:col-span-5 space-y-5">
        <div className="arena-card p-5 space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300">
            Engine Configuration
          </h2>

          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(BOT_PRESETS) as BotDifficulty[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => selectDifficulty(lvl)}
                className={`px-2.5 py-2 rounded-lg text-xs font-semibold border transition ${
                  difficulty === lvl
                    ? "bg-amber-500 text-slate-950 border-amber-400"
                    : "bg-slate-900 text-slate-300 border-slate-800 hover:border-amber-500/40"
                }`}
              >
                <div>{lvl}</div>
                <div className="text-[10px] opacity-80">{BOT_PRESETS[lvl].elo}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">Search Depth: {customDepth}</label>
              <input
                type="range"
                min={1}
                max={20}
                value={customDepth}
                onChange={(e) => setCustomDepth(Number(e.target.value))}
                className="w-full accent-amber-400"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Think Time: {customTimeMs}ms</label>
              <input
                type="range"
                min={100}
                max={2500}
                step={100}
                value={customTimeMs}
                onChange={(e) => setCustomTimeMs(Number(e.target.value))}
                className="w-full accent-amber-400"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => startNewGame("w")}
              className="flex-1 btn-gold py-2 rounded-lg text-xs flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> New as White
            </button>
            <button
              type="button"
              onClick={() => startNewGame("b")}
              className="flex-1 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/35 text-xs font-semibold text-amber-200"
            >
              New as Black
            </button>
            {!gameResult && movesSan.length > 0 && (
              <button
                type="button"
                onClick={resignGame}
                className="px-3 py-2 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-1"
              >
                <Flag className="w-3.5 h-3.5" /> Resign
              </button>
            )}
          </div>

          <Link
            href={`/coach?fen=${encodeURIComponent(fen)}&color=${playerColor}`}
            className="w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-sky-300 flex items-center justify-center gap-1.5"
          >
            <GraduationCap className="w-4 h-4" /> Ask AI Coach About Current Position
          </Link>
        </div>

        <div className="arena-card p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Move History</h3>
          <div className="max-h-60 overflow-y-auto grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono">
            {movesSan.length === 0 ? (
              <p className="col-span-2 text-slate-500 font-sans">Make a move on the board to begin.</p>
            ) : (
              Array.from({ length: Math.ceil(movesSan.length / 2) }).map((_, idx) => (
                <React.Fragment key={idx}>
                  <div className="text-slate-200">
                    <span className="text-slate-500 mr-2">{idx + 1}.</span>
                    {movesSan[idx * 2]}
                  </div>
                  <div className="text-slate-300">{movesSan[idx * 2 + 1] || ""}</div>
                </React.Fragment>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
