"use client";

import React, { useEffect, useState } from "react";
import { Chess } from "chess.js";
import { BookOpen, RotateCcw, Search } from "lucide-react";
import InteractiveBoard from "@/components/InteractiveBoard";
import { apiFetch } from "@/lib/api";

export default function OpeningExplorerPage() {
  const [fen, setFen] = useState(new Chess().fen());
  const [explorer, setExplorer] = useState<any>({
    eco: "A00",
    name: "Starting Position",
    plan: "Develop minor pieces toward the center and castle early.",
    continuations: [],
  });
  const [catalog, setCatalog] = useState<any[]>([]);
  const [query, setQuery] = useState("");

  const refreshExplorer = async (nextFen: string) => {
    setFen(nextFen);
    try {
      const data = await apiFetch(`/api/openings/explore?fen=${encodeURIComponent(nextFen)}`);
      setExplorer(data);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void refreshExplorer(new Chess().fen());
    apiFetch("/api/openings")
      .then((d) => setCatalog(d.openings || []))
      .catch(() => undefined);
  }, []);

  const searchCatalog = async (q: string) => {
    setQuery(q);
    try {
      const d = await apiFetch(`/api/openings?q=${encodeURIComponent(q)}`);
      setCatalog(d.openings || []);
    } catch {
      // ignore
    }
  };

  const loadOpeningLine = (movesSan: string) => {
    const g = new Chess();
    for (const tok of movesSan.split(/\s+/)) {
      try {
        g.move(tok);
      } catch {
        break;
      }
    }
    void refreshExplorer(g.fen());
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-6 arena-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-mono text-amber-400">{explorer.eco || "Custom"}</div>
            <h1 className="text-lg font-extrabold flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-amber-400" /> {explorer.name}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void refreshExplorer(new Chess().fen())}
            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300 flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Start
          </button>
        </div>

        <InteractiveBoard
          fen={fen}
          onMove={(_uci, _san, fenAfter) => {
            void refreshExplorer(fenAfter);
            return true;
          }}
        />

        <div className="p-3.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-300">
          <strong className="text-amber-300">Strategic Plan:</strong> {explorer.plan}
        </div>
      </div>

      <div className="lg:col-span-6 space-y-5">
        {/* Candidate Continuations */}
        <div className="arena-card p-5 space-y-3">
          <h2 className="text-sm font-bold text-amber-300">Master Tree Continuations</h2>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {(explorer.continuations || []).map((c: any) => (
              <button
                key={c.uci}
                type="button"
                onClick={() => void refreshExplorer(c.fen_after)}
                className="w-full p-3 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-800 text-left space-y-1.5 transition"
              >
                <div className="flex items-center justify-between text-xs">
                  <span>
                    <strong className="font-mono text-amber-300 text-sm mr-2">{c.san}</strong>
                    <span className="text-slate-300">{c.name}</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {c.games ? `${c.games.toLocaleString()} games` : "Playable"}
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full overflow-hidden flex text-[9px] font-bold">
                  <div
                    style={{ width: `${c.white_win_pct}%` }}
                    className="bg-slate-100 text-slate-950 text-center"
                  />
                  <div style={{ width: `${c.draw_pct}%` }} className="bg-slate-500" />
                  <div style={{ width: `${c.black_win_pct}%` }} className="bg-slate-950" />
                </div>
                <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                  <span>White {c.white_win_pct}%</span>
                  <span>Draw {c.draw_pct}%</span>
                  <span>Black {c.black_win_pct}%</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Searchable ECO Encyclopedia */}
        <div className="arena-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-slate-200">ECO Opening Encyclopedia</h2>
            <div className="relative flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="text"
                value={query}
                onChange={(e) => void searchCatalog(e.target.value)}
                placeholder="Search Sicilian, Ruy Lopez, C65…"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
              />
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto space-y-1.5">
            {catalog.map((op) => (
              <button
                key={`${op.eco}-${op.name}`}
                type="button"
                onClick={() => loadOpeningLine(op.moves_san)}
                className="w-full p-2.5 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-left text-xs flex items-center justify-between gap-2"
              >
                <div>
                  <span className="font-mono text-amber-400 mr-2">{op.eco}</span>
                  <strong className="text-slate-100">{op.name}</strong>
                  <div className="text-[11px] font-mono text-slate-400 truncate max-w-md">
                    {op.moves_san}
                  </div>
                </div>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {op.master_games.toLocaleString()}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
