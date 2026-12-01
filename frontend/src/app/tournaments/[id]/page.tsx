"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Play, Trophy, Users } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";

export default function TournamentDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { user } = useAuth();
  const [tournament, setTournament] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    apiFetch(`/api/tournaments/${id}`)
      .then((d) => setTournament(d.tournament))
      .catch((err: Error) => setError(err.message));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (!tournament) {
    return <div className="py-20 text-center text-sm text-slate-400">{error || "Loading tournament…"}</div>;
  }

  const canManage = user && (user.role === "ADMIN" || user.id === tournament.created_by);

  const joinTourney = async () => {
    setError(null);
    try {
      const res = await apiFetch(`/api/tournaments/${id}/register`, { method: "POST" });
      setTournament(res.tournament);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const advanceRound = async () => {
    setError(null);
    try {
      const res = await apiFetch(`/api/tournaments/${id}/advance`, { method: "POST" });
      setTournament(res.tournament);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="arena-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-mono text-amber-300">
            {tournament.format} · {tournament.time_control} · Round {tournament.current_round}/{tournament.total_rounds}
          </div>
          <h1 className="text-2xl font-extrabold flex items-center gap-2 mt-0.5">
            <Trophy className="w-6 h-6 text-amber-400" /> {tournament.name}
          </h1>
          <p className="text-xs text-slate-400 mt-1">{tournament.description}</p>
        </div>

        <div className="flex gap-2.5">
          {user && tournament.status === "REGISTRATION" && !tournament.is_registered && (
            <button
              type="button"
              onClick={() => void joinTourney()}
              className="btn-gold px-4 py-2.5 rounded-xl text-xs"
            >
              Register for Tournament
            </button>
          )}
          {canManage && tournament.status !== "COMPLETED" && (
            <button
              type="button"
              onClick={() => void advanceRound()}
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              {tournament.current_round === 0 ? "Pair & Start Round 1" : "Pair Next Round"}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Standings */}
        <div className="lg:col-span-6 arena-card p-5 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-2 text-amber-300">
            <Users className="w-4 h-4" /> Live Standings ({tournament.player_count}/{tournament.max_players})
          </h2>
          <table className="w-full text-left text-xs">
            <thead className="text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2">#</th>
                <th className="py-2">Player</th>
                <th className="py-2">Seed</th>
                <th className="py-2">Score</th>
                <th className="py-2">Buchholz</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(tournament.standings || []).map((s: any) => (
                <tr key={s.user_id}>
                  <td className="py-2 font-mono text-amber-300">{s.rank}</td>
                  <td className="py-2 font-bold">
                    <Link href={`/profile/${s.username}`} className="hover:text-amber-300">
                      {s.username}
                    </Link>
                  </td>
                  <td className="py-2 font-mono text-slate-400">{s.seed_rating}</td>
                  <td className="py-2 font-mono font-extrabold text-white">{s.score}</td>
                  <td className="py-2 font-mono text-slate-400">{s.buchholz}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pairings */}
        <div className="lg:col-span-6 arena-card p-5 space-y-4">
          <h2 className="text-sm font-bold text-amber-300">Server-Generated Pairings</h2>
          {(tournament.rounds || []).length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">
              Registration open — pairings appear automatically when Round 1 starts.
            </p>
          ) : (
            (tournament.rounds || [])
              .slice()
              .reverse()
              .map((rnd: any) => (
                <div key={rnd.round} className="space-y-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Round {rnd.round}
                  </div>
                  {rnd.matches.map((m: any) => (
                    <div
                      key={m.board}
                      className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="text-slate-500 font-mono mr-2">Bd {m.board}</span>
                        <strong>{m.white_username}</strong> vs <strong>{m.black_username}</strong>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-amber-300">{m.result}</span>
                        {m.game_id && (
                          <Link
                            href={`/play/${m.game_id}`}
                            className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 font-bold text-[11px]"
                          >
                            Board
                          </Link>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ))
          )}
        </div>
      </div>
    </div>
  );
}
