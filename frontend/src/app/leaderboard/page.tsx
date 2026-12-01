"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Crown, Medal } from "lucide-react";
import { apiFetch } from "@/lib/api";

const CATS = ["blitz", "rapid", "bullet", "classical", "puzzle"] as const;

export default function LeaderboardPage() {
  const [category, setCategory] = useState<string>("blitz");
  const [entries, setEntries] = useState<any[]>([]);

  useEffect(() => {
    apiFetch(`/api/leaderboard/${category}?limit=50`)
      .then((d) => setEntries(d.entries || []))
      .catch(() => undefined);
  }, [category]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold flex items-center gap-2">
            <Crown className="w-6 h-6 text-amber-400" /> Global Glicko-2 Leaderboard
          </h1>
          <p className="text-xs text-slate-400">
            Separate live ratings across Bullet, Blitz, Rapid, Classical & Tactical Puzzles.
          </p>
        </div>

        <div className="flex gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800">
          {CATS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize transition ${
                category === c ? "bg-amber-500 text-slate-950" : "text-slate-300 hover:text-white"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {/* Top 3 Podium */}
      {entries.length >= 3 && (
        <div className="grid md:grid-cols-3 gap-4">
          {entries.slice(0, 3).map((e, i) => (
            <Link
              key={e.user_id}
              href={`/profile/${e.username}`}
              className="arena-card p-5 hover:border-amber-400/60 transition flex items-center justify-between"
            >
              <div>
                <div className="text-xs text-amber-300 font-bold flex items-center gap-1">
                  <Medal className="w-4 h-4" /> Rank #{i + 1}
                </div>
                <div className="text-lg font-extrabold text-white mt-1 flex items-center gap-1.5">
                  {e.title && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black">
                      {e.title}
                    </span>
                  )}
                  {e.username}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Peak {e.peak_rating} · {e.wins}W / {e.losses}L / {e.draws}D
                </div>
              </div>
              <div className="text-3xl font-black font-mono text-amber-300">{e.rating}</div>
            </Link>
          ))}
        </div>
      )}

      <div className="arena-card overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-900/90 text-slate-400 uppercase text-[11px]">
            <tr>
              <th className="py-3 px-4">Rank</th>
              <th className="py-3 px-4">Contender</th>
              <th className="py-3 px-4">Rating</th>
              <th className="py-3 px-4">Peak</th>
              <th className="py-3 px-4">Games</th>
              <th className="py-3 px-4">Win Rate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {entries.map((e) => (
              <tr key={e.user_id} className="hover:bg-slate-900/50 transition">
                <td className="py-3 px-4 font-mono font-bold text-amber-300">#{e.rank}</td>
                <td className="py-3 px-4">
                  <Link
                    href={`/profile/${e.username}`}
                    className="font-bold text-slate-100 hover:text-amber-300 flex items-center gap-1.5"
                  >
                    {e.title && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black">
                        {e.title}
                      </span>
                    )}
                    {e.username}
                  </Link>
                </td>
                <td className="py-3 px-4 font-mono font-extrabold text-amber-300">{e.rating}</td>
                <td className="py-3 px-4 font-mono text-slate-400">{e.peak_rating}</td>
                <td className="py-3 px-4 font-mono text-slate-300">{e.games_played}</td>
                <td className="py-3 px-4 font-mono text-emerald-300">{e.win_rate}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
