"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Download, History } from "lucide-react";
import { apiFetch } from "@/lib/api";

export default function GameHistoryArchivePage() {
  const [games, setGames] = useState<any[]>([]);
  const [mode, setMode] = useState("");
  const [category, setCategory] = useState("");

  useEffect(() => {
    const params = new URLSearchParams({ limit: "50" });
    if (mode) params.set("mode", mode);
    if (category) params.set("category", category);
    apiFetch(`/api/games?${params.toString()}`)
      .then((d) => setGames(d.games || []))
      .catch(() => undefined);
  }, [mode, category]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold flex items-center gap-2">
            <History className="w-6 h-6 text-amber-400" /> Game Archive & PGN Vault
          </h1>
          <p className="text-xs text-slate-400">
            Replay every recorded online, friend, tournament, and Stockfish game with full engine reports.
          </p>
        </div>

        <div className="flex gap-2 text-xs">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
          >
            <option value="">All Modes</option>
            <option value="ONLINE">Online</option>
            <option value="FRIEND">Friend Room</option>
            <option value="COMPUTER">vs Stockfish</option>
            <option value="TOURNAMENT">Tournament</option>
          </select>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
          >
            <option value="">All Speeds</option>
            <option value="bullet">Bullet</option>
            <option value="blitz">Blitz</option>
            <option value="rapid">Rapid</option>
            <option value="classical">Classical</option>
          </select>
        </div>
      </div>

      <div className="arena-card overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-900/90 text-slate-400 uppercase text-[11px]">
            <tr>
              <th className="py-3 px-4">Match</th>
              <th className="py-3 px-4">Mode / Control</th>
              <th className="py-3 px-4">Opening</th>
              <th className="py-3 px-4">Result</th>
              <th className="py-3 px-4">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {games.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-12 text-center text-slate-400">
                  No games match the current filter yet.
                </td>
              </tr>
            ) : (
              games.map((g) => (
                <tr key={g.id} className="hover:bg-slate-900/50">
                  <td className="py-3 px-4 font-bold text-slate-100">
                    {g.white_player?.username || "White"} vs {g.black_player?.username || "Black"}
                  </td>
                  <td className="py-3 px-4 text-slate-400">
                    {g.mode} · {g.time_control}
                  </td>
                  <td className="py-3 px-4 text-slate-300">
                    {g.eco_code ? `${g.eco_code} ` : ""}
                    {g.opening_name || "Standard"}
                  </td>
                  <td className="py-3 px-4 font-mono font-bold text-amber-300">
                    {g.result} ({g.termination_reason || g.status})
                  </td>
                  <td className="py-3 px-4 flex items-center gap-2">
                    <Link href={`/analysis/${g.id}`} className="btn-gold px-3 py-1 rounded-lg">
                      Replay & Analyze
                    </Link>
                    <a
                      href={`/api/games/${g.id}/pgn`}
                      className="p-1.5 rounded bg-slate-800 text-slate-300 hover:text-amber-300"
                      title="Download PGN"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
