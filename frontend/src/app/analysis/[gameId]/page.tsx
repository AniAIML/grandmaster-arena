"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Chess } from "chess.js";
import { ChevronLeft, ChevronRight, GraduationCap, Loader2, Sparkles } from "lucide-react";
import InteractiveBoard from "@/components/InteractiveBoard";
import EvalBar from "@/components/EvalBar";
import { apiFetch } from "@/lib/api";

const BADGE_COLORS: Record<string, string> = {
  Brilliant: "bg-cyan-500/20 text-cyan-300 border-cyan-400/40",
  Best: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
  Excellent: "bg-teal-500/20 text-teal-300 border-teal-400/40",
  Good: "bg-slate-700/50 text-slate-200 border-slate-600",
  Book: "bg-amber-500/20 text-amber-200 border-amber-400/40",
  Inaccuracy: "bg-yellow-500/20 text-yellow-300 border-yellow-400/40",
  Mistake: "bg-orange-500/20 text-orange-300 border-orange-400/40",
  "Missed Win": "bg-pink-500/20 text-pink-300 border-pink-400/40",
  Blunder: "bg-rose-500/25 text-rose-300 border-rose-500/50",
};

export default function GameAnalysisReportPage() {
  const params = useParams<{ gameId: string }>();
  const gameId = params.gameId;
  const [game, setGame] = useState<any | null>(null);
  const [analysis, setAnalysis] = useState<any | null>(null);
  const [running, setRunning] = useState(false);
  const [plyIndex, setPlyIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    try {
      const [gRes, aRes] = await Promise.all([
        apiFetch<{ game: any }>(`/api/games/${gameId}`),
        apiFetch<{ analysis: any }>(`/api/analysis/${gameId}`),
      ]);
      setGame(gRes.game);
      if (aRes.analysis && aRes.analysis.status === "COMPLETED") {
        setAnalysis(aRes.analysis);
        setPlyIndex(aRes.analysis.move_breakdown?.length || 0);
      } else {
        setRunning(true);
        const trig = await apiFetch<{ analysis: any }>(`/api/analysis/${gameId}?sync=true`, {
          method: "POST",
        });
        setAnalysis(trig.analysis);
        setPlyIndex(trig.analysis?.move_breakdown?.length || 0);
        setRunning(false);
      }
    } catch (err: any) {
      setRunning(false);
      setError(err.message);
    }
  }, [gameId]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  if (error) {
    return <div className="py-16 text-center text-sm text-rose-300">{error}</div>;
  }

  if (!game || running || !analysis) {
    return (
      <div className="py-24 text-center space-y-3">
        <Loader2 className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
        <p className="text-sm font-semibold text-amber-200">
          Running Stockfish UCI Move-by-Move Evaluation…
        </p>
      </div>
    );
  }

  const breakdown: any[] = analysis.move_breakdown || [];
  const currentStep = plyIndex === 0 ? null : breakdown[plyIndex - 1];
  const displayedFen = plyIndex === 0 ? new Chess().fen() : currentStep?.fen_after || game.current_fen;
  const displayedEvalCp = plyIndex === 0 ? 20 : currentStep?.eval_cp ?? 0;
  const displayedMate = plyIndex === 0 ? null : currentStep?.mate_in ?? null;
  const series: any[] = analysis.eval_series || [];

  return (
    <div className="space-y-6">
      {/* Header Accuracy Summary */}
      <div className="arena-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-wider text-amber-300 font-bold">
            Post-Game Engine Report · {analysis.engine_name}
          </div>
          <h1 className="text-xl font-extrabold mt-0.5">
            {game.white_player?.username || "White"} vs {game.black_player?.username || "Black"} ({game.result})
          </h1>
          <div className="text-xs text-slate-400">
            {analysis.opening_eco || "A00"} · {analysis.opening_name || "Standard Chess"}
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="text-center px-4 py-2 rounded-xl bg-slate-900 border border-slate-800">
            <div className="text-[11px] text-slate-400">White Accuracy</div>
            <div className="text-2xl font-black font-mono text-amber-300">
              {analysis.white_accuracy ?? 0}%
            </div>
          </div>
          <div className="text-center px-4 py-2 rounded-xl bg-slate-900 border border-slate-800">
            <div className="text-[11px] text-slate-400">Black Accuracy</div>
            <div className="text-2xl font-black font-mono text-amber-300">
              {analysis.black_accuracy ?? 0}%
            </div>
          </div>
          <Link
            href={`/coach?fen=${encodeURIComponent(displayedFen)}&gameId=${gameId}`}
            className="btn-gold px-4 py-2.5 rounded-xl text-xs flex items-center gap-1.5"
          >
            <GraduationCap className="w-4 h-4" /> Explain Position
          </Link>
        </div>
      </div>

      {/* Interactive SVG Evaluation Curve */}
      {series.length > 1 && (
        <div className="arena-card p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-400 flex justify-between">
            <span>Win-Probability & Advantage Graph (Click any point to jump)</span>
            <span className="font-mono text-amber-300">Ply {plyIndex} / {breakdown.length}</span>
          </div>
          <svg
            viewBox={`0 0 ${Math.max(200, series.length * 14)} 90`}
            className="w-full h-24 bg-slate-950 rounded-lg border border-slate-800 cursor-pointer"
          >
            <line x1="0" y1="45" x2={Math.max(200, series.length * 14)} y2="45" stroke="#334155" strokeDasharray="3 3" />
            <polyline
              fill="none"
              stroke="#D4AF37"
              strokeWidth="2.5"
              points={series
                .map((pt, i) => {
                  const x = (i / Math.max(1, series.length - 1)) * Math.max(200, series.length * 14);
                  const y = 90 - ((pt.win_pct_white ?? 50) / 100) * 86 - 2;
                  return `${x},${y}`;
                })
                .join(" ")}
            />
            {series.map((pt, i) => {
              const x = (i / Math.max(1, series.length - 1)) * Math.max(200, series.length * 14);
              const y = 90 - ((pt.win_pct_white ?? 50) / 100) * 86 - 2;
              return (
                <circle
                  key={i}
                  cx={x}
                  cy={y}
                  r={plyIndex === pt.ply ? 5 : 3}
                  fill={pt.classification === "Blunder" ? "#F43F5E" : "#FBBF24"}
                  onClick={() => setPlyIndex(pt.ply)}
                />
              );
            })}
          </svg>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 arena-card p-5 space-y-4">
          <div className="flex gap-3 items-stretch">
            <EvalBar evalCp={displayedEvalCp} mateIn={displayedMate} />
            <div className="flex-1">
              <InteractiveBoard
                fen={displayedFen}
                disabled
                lastMove={
                  currentStep
                    ? { from: currentStep.uci.slice(0, 2), to: currentStep.uci.slice(2, 4) }
                    : null
                }
                onMove={() => false}
              />
            </div>
          </div>

          {/* Replay Scrubber */}
          <div className="flex items-center justify-between bg-slate-900 p-3 rounded-xl border border-slate-800">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPlyIndex(0)}
                className="px-2.5 py-1.5 rounded bg-slate-800 text-xs font-mono"
              >
                |&lt;
              </button>
              <button
                type="button"
                onClick={() => setPlyIndex((p) => Math.max(0, p - 1))}
                className="px-3 py-1.5 rounded bg-slate-800 text-xs flex items-center"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPlyIndex((p) => Math.min(breakdown.length, p + 1))}
                className="px-3 py-1.5 rounded bg-slate-800 text-xs flex items-center"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPlyIndex(breakdown.length)}
                className="px-2.5 py-1.5 rounded bg-slate-800 text-xs font-mono"
              >
                &gt;|
              </button>
            </div>

            {currentStep && (
              <div className="text-xs flex items-center gap-2">
                <span className="font-mono font-bold text-white">{currentStep.san}</span>
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                    BADGE_COLORS[currentStep.classification] || BADGE_COLORS.Good
                  }`}
                >
                  {currentStep.classification}
                </span>
                {currentStep.best_move_san && currentStep.classification !== "Best" && (
                  <span className="text-slate-400">
                    Best: <strong className="text-emerald-300 font-mono">{currentStep.best_move_san}</strong>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Classification Breakdown & Move Table */}
        <div className="lg:col-span-5 space-y-5">
          <div className="arena-card p-5 space-y-3">
            <h2 className="text-sm font-bold flex items-center gap-2 text-amber-300">
              <Sparkles className="w-4 h-4" /> Move Quality Tally
            </h2>
            <div className="grid grid-cols-3 text-xs font-semibold text-slate-400 pb-1 border-b border-slate-800">
              <span>Classification</span>
              <span className="text-center">White</span>
              <span className="text-center">Black</span>
            </div>
            {(
              ["Brilliant", "Best", "Excellent", "Good", "Book", "Inaccuracy", "Mistake", "Missed Win", "Blunder"] as const
            ).map((cls) => (
              <div key={cls} className="grid grid-cols-3 text-xs items-center">
                <span className="text-slate-200">{cls}</span>
                <span className="text-center font-mono text-amber-200">
                  {analysis.white_summary?.[cls] ?? 0}
                </span>
                <span className="text-center font-mono text-slate-300">
                  {analysis.black_summary?.[cls] ?? 0}
                </span>
              </div>
            ))}
          </div>

          <div className="arena-card p-5 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Move-by-Move Replay
            </h3>
            <div className="max-h-72 overflow-y-auto space-y-1">
              {breakdown.map((m) => (
                <button
                  key={m.ply}
                  type="button"
                  onClick={() => setPlyIndex(m.ply)}
                  className={`w-full px-3 py-1.5 rounded-lg flex items-center justify-between text-xs transition ${
                    plyIndex === m.ply
                      ? "bg-amber-500/20 border border-amber-400/50 text-white"
                      : "bg-slate-900/60 hover:bg-slate-800 text-slate-300"
                  }`}
                >
                  <span className="font-mono">
                    {m.move_number}
                    {m.color === "w" ? "." : "..."} <strong>{m.san}</strong>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-400">
                      {m.eval_cp >= 0 ? "+" : ""}
                      {(m.eval_cp / 100).toFixed(2)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                        BADGE_COLORS[m.classification] || BADGE_COLORS.Good
                      }`}
                    >
                      {m.classification}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
