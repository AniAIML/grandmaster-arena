"use client";

import React, { useEffect, useState } from "react";
import { Chess } from "chess.js";
import { Download, RefreshCw, RotateCcw, Users, WifiOff } from "lucide-react";
import InteractiveBoard from "@/components/InteractiveBoard";
import { formatClockMs } from "@/lib/api";
import { playChessSound } from "@/lib/themes";

const STORAGE_KEY = "gma_offline_pass_and_play_v1";

export default function OfflinePassAndPlayPage() {
  const [fen, setFen] = useState(new Chess().fen());
  const [movesSan, setMovesSan] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [autoFlip, setAutoFlip] = useState(true);
  const [manualFlip, setManualFlip] = useState(false);

  const [initialMin, setInitialMin] = useState(5);
  const [incrementSec, setIncrementSec] = useState(2);
  const [whiteMs, setWhiteMs] = useState(5 * 60_000);
  const [blackMs, setBlackMs] = useState(5 * 60_000);
  const [clockRunning, setClockRunning] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Restore saved offline game on load
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.fen) setFen(parsed.fen);
        if (Array.isArray(parsed.movesSan)) setMovesSan(parsed.movesSan);
        if (typeof parsed.whiteMs === "number") setWhiteMs(parsed.whiteMs);
        if (typeof parsed.blackMs === "number") setBlackMs(parsed.blackMs);
      }
    } catch {
      // ignore
    }
  }, []);

  // Persist offline state on every change
  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ fen, movesSan, whiteMs, blackMs })
      );
    } catch {
      // ignore
    }
  }, [fen, movesSan, whiteMs, blackMs]);

  useEffect(() => {
    if (!clockRunning || statusBanner) return;
    const turn = fen.split(" ")[1] || "w";
    const interval = setInterval(() => {
      if (turn === "w") {
        setWhiteMs((prev) => {
          if (prev <= 100) {
            setStatusBanner("Black wins on time (0-1)!");
            setClockRunning(false);
            playChessSound("gameover");
            return 0;
          }
          return prev - 100;
        });
      } else {
        setBlackMs((prev) => {
          if (prev <= 100) {
            setStatusBanner("White wins on time (1-0)!");
            setClockRunning(false);
            playChessSound("gameover");
            return 0;
          }
          return prev - 100;
        });
      }
    }, 100);
    return () => clearInterval(interval);
  }, [clockRunning, fen, statusBanner]);

  const handleMove = (uci: string, san: string, fenAfter: string) => {
    if (statusBanner) return false;
    const prevTurn = fen.split(" ")[1] || "w";
    if (prevTurn === "w") setWhiteMs((t) => t + incrementSec * 1000);
    else setBlackMs((t) => t + incrementSec * 1000);

    setFen(fenAfter);
    setMovesSan((prev) => [...prev, san]);
    setLastMove({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
    setClockRunning(true);

    const g = new Chess(fenAfter);
    if (g.isGameOver()) {
      setClockRunning(false);
      playChessSound("gameover");
      if (g.isCheckmate()) {
        setStatusBanner(`${prevTurn === "w" ? "White" : "Black"} wins by Checkmate!`);
      } else if (g.isStalemate()) {
        setStatusBanner("Draw by Stalemate (½-½).");
      } else if (g.isThreefoldRepetition()) {
        setStatusBanner("Draw by Threefold Repetition (½-½).");
      } else if (g.isInsufficientMaterial()) {
        setStatusBanner("Draw by Insufficient Material (½-½).");
      } else {
        setStatusBanner("Draw (½-½).");
      }
    } else {
      playChessSound(g.inCheck() ? "check" : san.includes("x") ? "capture" : "move");
    }
    return true;
  };

  const resetMatch = (mins = initialMin, inc = incrementSec) => {
    const fresh = new Chess();
    setFen(fresh.fen());
    setMovesSan([]);
    setLastMove(null);
    setWhiteMs(mins * 60_000);
    setBlackMs(mins * 60_000);
    setClockRunning(false);
    setStatusBanner(null);
  };

  const exportPgn = () => {
    const g = new Chess();
    for (const san of movesSan) {
      try {
        g.move(san);
      } catch {
        break;
      }
    }
    const blob = new Blob([g.pgn()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "grandmaster-arena-offline.pgn";
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeTurn = fen.split(" ")[1] || "w";
  const orientation: "white" | "black" = autoFlip
    ? activeTurn === "w"
      ? "white"
      : "black"
    : manualFlip
      ? "black"
      : "white";

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 arena-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-emerald-400" />
            <span className="text-sm font-bold">Offline 2-Player Pass & Play</span>
            <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              Works 100% Offline
            </span>
          </div>
          <div className="flex gap-2">
            <div
              className={`px-3 py-1 rounded-lg font-mono text-sm font-bold border ${
                activeTurn === "w"
                  ? "bg-amber-500 text-slate-950 border-amber-400"
                  : "bg-slate-900 text-slate-300 border-slate-700"
              }`}
            >
              ♔ {formatClockMs(whiteMs)}
            </div>
            <div
              className={`px-3 py-1 rounded-lg font-mono text-sm font-bold border ${
                activeTurn === "b"
                  ? "bg-amber-500 text-slate-950 border-amber-400"
                  : "bg-slate-900 text-slate-300 border-slate-700"
              }`}
            >
              ♚ {formatClockMs(blackMs)}
            </div>
          </div>
        </div>

        <InteractiveBoard
          fen={fen}
          orientation={orientation}
          disabled={Boolean(statusBanner)}
          lastMove={lastMove}
          onMove={handleMove}
        />

        {statusBanner && (
          <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-400/50 flex items-center justify-between">
            <span className="text-sm font-bold text-amber-300">{statusBanner}</span>
            <button
              type="button"
              onClick={() => resetMatch()}
              className="btn-gold px-3.5 py-1.5 rounded-lg text-xs"
            >
              Play Again
            </button>
          </div>
        )}
      </div>

      <div className="lg:col-span-5 space-y-5">
        <div className="arena-card p-5 space-y-4">
          <h2 className="text-sm font-bold flex items-center gap-2 text-amber-300">
            <Users className="w-4 h-4" /> Local Match Settings
          </h2>

          <div className="grid grid-cols-4 gap-2">
            {[
              [3, 2, "3+2 Blitz"],
              [5, 0, "5+0 Blitz"],
              [10, 0, "10+0 Rapid"],
              [15, 10, "15+10 Rapid"],
            ].map(([m, inc, label]) => (
              <button
                key={String(label)}
                type="button"
                onClick={() => {
                  setInitialMin(Number(m));
                  setIncrementSec(Number(inc));
                  resetMatch(Number(m), Number(inc));
                }}
                className={`py-2 px-2 rounded-lg text-xs font-semibold border ${
                  initialMin === m && incrementSec === inc
                    ? "bg-amber-500 text-slate-950 border-amber-400"
                    : "bg-slate-900 text-slate-300 border-slate-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoFlip}
                onChange={(e) => setAutoFlip(e.target.checked)}
                className="accent-amber-400"
              />
              <span>Auto-rotate board after each move</span>
            </label>
            {!autoFlip && (
              <button
                type="button"
                onClick={() => setManualFlip(!manualFlip)}
                className="px-2.5 py-1 rounded bg-slate-800 text-amber-300 flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Flip
              </button>
            )}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => resetMatch()}
              className="flex-1 btn-gold py-2 rounded-lg text-xs flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> New Local Match
            </button>
            <button
              type="button"
              onClick={exportPgn}
              disabled={movesSan.length === 0}
              className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" /> Export PGN
            </button>
          </div>
        </div>

        <div className="arena-card p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Move Sheet</h3>
          <div className="max-h-60 overflow-y-auto grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono">
            {movesSan.length === 0 ? (
              <p className="col-span-2 text-slate-500 font-sans">
                Game state auto-saves locally on your device after every move.
              </p>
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
