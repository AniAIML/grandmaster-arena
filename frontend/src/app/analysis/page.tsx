"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import { Activity, Sparkles } from "lucide-react";
import InteractiveBoard from "@/components/InteractiveBoard";
import EvalBar from "@/components/EvalBar";
import { apiFetch } from "@/lib/api";

export default function AnalysisHubPage() {
  const [games, setGames] = useState<any[]>([]);
  const [pgnText, setPgnText] = useState("");
  const [fen, setFen] = useState(new Chess().fen());
  const [liveEval, setLiveEval] = useState<{ eval_cp: number; mate_in: number | null; best_move_san: string | null }>({
    eval_cp: 20,
    mate_in: null,
    best_move_san: "e4",
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch("/api/games?limit=15")
      .then((d) => setGames(d.games || []))
      .catch(() => undefined);
  }, []);

  const evaluateFen = async (nextFen: string) => {
    setFen(nextFen);
    try {
      const ev = await apiFetch("/api/analysis/position", {
        method: "POST",
        body: JSON.stringify({ fen: nextFen, depth: 10 }),
      });
      setLiveEval(ev);
    } catch {
      // ignore
    }
  };

  const loadPgn = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const g = new Chess();
      g.loadPgn(pgnText.trim());
      void evaluateFen(g.fen());
    } catch {
      setError("Could not parse PGN — verify move notation.");
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-6 arena-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-extrabold flex items-center gap-2">
            <Activity className="w-5 h-5 text-amber-400" /> Position & PGN Analysis Board
          </h1>
          <span className="text-xs font-mono text-amber-300">
            Best: {liveEval.best_move_san || "—"}
          </span>
        </div>

        <div className="flex gap-3 items-stretch">
          <EvalBar evalCp={liveEval.eval_cp} mateIn={liveEval.mate_in} />
          <div className="flex-1">
            <InteractiveBoard
              fen={fen}
              onMove={(_uci, _san, fenAfter) => {
                void evaluateFen(fenAfter);
                return true;
              }}
            />
          </div>
        </div>

        {error && <p className="text-xs text-rose-300">{error}</p>}

        <form onSubmit={loadPgn} className="space-y-2">
          <textarea
            rows={3}
            value={pgnText}
            onChange={(e) => setPgnText(e.target.value)}
            placeholder="Paste PGN movetext (e.g. 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6)…"
            className="w-full p-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-mono text-white"
          />
          <button type="submit" className="btn-gold px-4 py-2 rounded-lg text-xs">
            Load & Evaluate PGN
          </button>
        </form>
      </div>

      <div className="lg:col-span-6 arena-card p-5 space-y-4">
        <h2 className="text-base font-bold flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-400" /> Analyze Completed Games
        </h2>
        {games.length === 0 ? (
          <p className="text-xs text-slate-400 py-8 text-center">
            Play a game against Stockfish or Online to generate full move-by-move accuracy reports!
          </p>
        ) : (
          <div className="space-y-2.5 max-h-[540px] overflow-y-auto">
            {games.map((g) => (
              <div
                key={g.id}
                className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-100">
                    {g.white_player?.username || "White"} vs {g.black_player?.username || "Black"}
                  </div>
                  <div className="text-slate-400 text-[11px]">
                    {g.mode} · {g.opening_name || "Standard"} · {g.result}
                  </div>
                </div>
                <Link href={`/analysis/${g.id}`} className="btn-gold px-3 py-1.5 rounded-lg">
                  Open Report
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
