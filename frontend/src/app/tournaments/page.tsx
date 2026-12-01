"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlusCircle, Trophy } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";

export default function TournamentsListPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [tournaments, setTournaments] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [format, setFormat] = useState<"SWISS" | "KNOCKOUT">("SWISS");
  const [timeControl, setTimeControl] = useState("3+2");
  const [maxPlayers, setMaxPlayers] = useState(16);
  const [rounds, setRounds] = useState(4);
  const [error, setError] = useState<string | null>(null);

  const loadTournaments = () => {
    apiFetch("/api/tournaments")
      .then((d) => setTournaments(d.tournaments || []))
      .catch(() => undefined);
  };

  useEffect(() => {
    loadTournaments();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      router.push("/login");
      return;
    }
    setError(null);
    try {
      const res = await apiFetch<{ tournament: any }>("/api/tournaments", {
        method: "POST",
        body: JSON.stringify({
          name,
          description: `${format} ${timeControl} Championship`,
          format,
          time_control: timeControl,
          max_players: maxPlayers,
          total_rounds: rounds,
        }),
      });
      router.push(`/tournaments/${res.tournament.id}`);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-8 space-y-4">
        <div>
          <h1 className="text-2xl font-extrabold flex items-center gap-2">
            <Trophy className="w-6 h-6 text-amber-400" /> Swiss & Knockout Championships
          </h1>
          <p className="text-xs text-slate-400">
            Server-generated pairings, Buchholz tiebreaks, and live playable tournament boards.
          </p>
        </div>

        <div className="space-y-3">
          {tournaments.map((t) => (
            <Link
              key={t.id}
              href={`/tournaments/${t.id}`}
              className="arena-card p-5 block hover:border-amber-400/60 transition"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                      {t.format}
                    </span>
                    <h2 className="text-base font-bold text-white">{t.name}</h2>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{t.description}</p>
                </div>
                <div className="text-right text-xs">
                  <div className="font-mono font-bold text-amber-300">
                    {t.time_control} · {t.player_count}/{t.max_players} Players
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Status: {t.status} (Round {t.current_round}/{t.total_rounds})
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>

      <div className="lg:col-span-4 arena-card p-5 space-y-4">
        <h2 className="text-sm font-bold flex items-center gap-2 text-amber-300">
          <PlusCircle className="w-4 h-4" /> Host New Tournament
        </h2>
        {error && <p className="text-xs text-rose-300">{error}</p>}
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">Tournament Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Sunday Grandmaster Cup"
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-slate-400 mb-1">Format</label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as "SWISS" | "KNOCKOUT")}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
              >
                <option value="SWISS">Swiss System</option>
                <option value="KNOCKOUT">Knockout Bracket</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Time Control</label>
              <select
                value={timeControl}
                onChange={(e) => setTimeControl(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
              >
                <option value="1+0">1+0 Bullet</option>
                <option value="3+2">3+2 Blitz</option>
                <option value="5+0">5+0 Blitz</option>
                <option value="10+0">10+0 Rapid</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-slate-400 mb-1">Player Cap</label>
              <input
                type="number"
                min={2}
                max={64}
                value={maxPlayers}
                onChange={(e) => setMaxPlayers(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Rounds</label>
              <input
                type="number"
                min={1}
                max={9}
                value={rounds}
                onChange={(e) => setRounds(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />
            </div>
          </div>
          <button type="submit" className="w-full btn-gold py-2.5 rounded-lg">
            Create Championship
          </button>
        </form>
      </div>
    </div>
  );
}
