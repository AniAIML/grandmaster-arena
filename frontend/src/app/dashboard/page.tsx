"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  Bot,
  Flame,
  GraduationCap,
  Puzzle,
  Swords,
  Trophy,
  UserPlus,
  WifiOff,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";

export default function DashboardPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [recentGames, setRecentGames] = useState<any[]>([]);
  const [dailyPuzzle, setDailyPuzzle] = useState<any | null>(null);
  const [friendsData, setFriendsData] = useState<{ friends: any[]; incoming: any[] }>({
    friends: [],
    incoming: [],
  });
  const [friendInput, setFriendInput] = useState("");
  const [friendMsg, setFriendMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.push("/login");
      return;
    }
    if (user) {
      apiFetch("/api/games?limit=8")
        .then((d) => setRecentGames(d.games || []))
        .catch(() => undefined);
      apiFetch("/api/puzzles/daily")
        .then((d) => setDailyPuzzle(d.puzzle))
        .catch(() => undefined);
      apiFetch("/api/users/me/friends")
        .then((d) => setFriendsData({ friends: d.friends || [], incoming: d.incoming || [] }))
        .catch(() => undefined);
    }
  }, [user, loading, router]);

  if (loading || !user) {
    return <div className="py-20 text-center text-sm text-slate-400">Loading your Arena command center…</div>;
  }

  const sendFriendReq = async (e: React.FormEvent) => {
    e.preventDefault();
    setFriendMsg(null);
    try {
      await apiFetch("/api/users/friends/request", {
        method: "POST",
        body: JSON.stringify({ username: friendInput }),
      });
      setFriendMsg(`Friend request sent to ${friendInput}!`);
      setFriendInput("");
    } catch (err: any) {
      setFriendMsg(err.message);
    }
  };

  const challengeFriend = async (username: string) => {
    try {
      const res = await apiFetch<{ game_id: string }>(`/api/games/challenge/${username}`, {
        method: "POST",
        body: JSON.stringify({ time_control: "3+2", rated: true }),
      });
      router.push(`/play/${res.game_id}`);
    } catch (err: any) {
      setFriendMsg(err.message);
    }
  };

  return (
    <div className="space-y-7">
      {/* Top Welcome Banner */}
      <div className="arena-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-extrabold">{user.profile.display_name}</h1>
            <span className="text-xs px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono">
              @{user.username}
            </span>
            {user.profile.streak_days > 0 && (
              <span className="inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full bg-orange-500/20 text-orange-300 font-semibold">
                <Flame className="w-3.5 h-3.5" /> {user.profile.streak_days}d Streak
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Record: {user.profile.wins}W · {user.profile.losses}L · {user.profile.draws}D ({user.profile.total_games} total games)
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link href="/play/online" className="btn-gold px-4 py-2.5 rounded-xl text-xs flex items-center gap-1.5">
            <Swords className="w-4 h-4" /> Online Match
          </Link>
          <Link
            href="/play/computer"
            className="px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 border border-amber-500/30 text-amber-200 flex items-center gap-1.5"
          >
            <Bot className="w-4 h-4" /> vs Stockfish
          </Link>
          <Link
            href="/play/offline"
            className="px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center gap-1.5"
          >
            <WifiOff className="w-4 h-4 text-emerald-400" /> Offline 2P
          </Link>
          <Link
            href="/coach"
            className="px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 flex items-center gap-1.5"
          >
            <GraduationCap className="w-4 h-4 text-sky-400" /> AI Coach
          </Link>
        </div>
      </div>

      {/* 5 Glicko-2 Rating Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {(["bullet", "blitz", "rapid", "classical", "puzzle"] as const).map((cat) => {
          const r = user.ratings[cat];
          return (
            <div key={cat} className="arena-card p-4 space-y-1">
              <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold">{cat}</div>
              <div className="text-2xl font-black font-mono text-amber-300">{r ? Math.round(r.rating) : 1200}</div>
              <div className="text-[11px] text-slate-500">
                Peak {r ? Math.round(r.peak_rating) : 1200} · {r ? r.games_played : 0} played
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Recent Games */}
        <div className="lg:col-span-8 arena-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Activity className="w-4 h-4 text-amber-400" /> Recent Games
            </h2>
            <Link href="/games" className="text-xs text-amber-300 hover:underline">
              Full History →
            </Link>
          </div>

          {recentGames.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 space-y-3">
              <p>No completed matches yet. Start a battle against Stockfish or jump into online matchmaking!</p>
              <Link href="/play/computer" className="inline-block btn-gold px-4 py-2 rounded-lg text-xs">
                Play First Game
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {recentGames.map((g) => (
                <div
                  key={g.id}
                  className="p-3.5 rounded-xl bg-slate-900/75 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-100">
                      {g.white_player?.username || "White"} vs {g.black_player?.username || "Black"}
                    </div>
                    <div className="text-slate-400 text-[11px]">
                      {g.mode} · {g.time_control} · {g.opening_name || "Standard Chess"} · Result:{" "}
                      <span className="text-amber-300 font-semibold">{g.result}</span> ({g.termination_reason || g.status})
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {g.white_accuracy != null && (
                      <span className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[11px]">
                        Acc {g.white_accuracy}% / {g.black_accuracy}%
                      </span>
                    )}
                    {g.status === "ACTIVE" || g.status === "WAITING" ? (
                      <Link href={`/play/${g.id}`} className="btn-gold px-3 py-1.5 rounded-lg">
                        Resume
                      </Link>
                    ) : (
                      <Link
                        href={`/analysis/${g.id}`}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 font-semibold text-amber-300 transition"
                      >
                        Analyze
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Side Column: Daily Puzzle + Friends */}
        <div className="lg:col-span-4 space-y-5">
          {dailyPuzzle && (
            <div className="arena-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold flex items-center gap-2 text-amber-300">
                  <Puzzle className="w-4 h-4" /> Daily Tactical Puzzle
                </h2>
                <span className="text-xs font-mono text-slate-400">★ {dailyPuzzle.rating}</span>
              </div>
              <p className="text-sm font-semibold text-slate-100">{dailyPuzzle.title}</p>
              <p className="text-xs text-slate-400">{dailyPuzzle.opening_tags}</p>
              <Link
                href="/puzzles"
                className="block text-center w-full btn-gold py-2 rounded-lg text-xs"
              >
                Solve Daily Puzzle
              </Link>
            </div>
          )}

          <div className="arena-card p-5 space-y-3.5">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-amber-400" /> Friends & Direct Challenges
            </h2>
            <form onSubmit={sendFriendReq} className="flex gap-2">
              <input
                type="text"
                required
                value={friendInput}
                onChange={(e) => setFriendInput(e.target.value)}
                placeholder="Add friend by username…"
                className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 text-xs font-semibold"
              >
                Add
              </button>
            </form>
            {friendMsg && <p className="text-[11px] text-amber-300">{friendMsg}</p>}

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {friendsData.friends.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Add contenders (e.g. <code className="text-slate-300">LightningTiger</code>) to challenge them directly!
                </p>
              ) : (
                friendsData.friends.map((f) => (
                  <div
                    key={f.user_id}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-100">{f.username}</span>
                      <span className="ml-2 text-slate-400 font-mono">{f.blitz_rating}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void challengeFriend(f.username)}
                      className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 font-bold text-[11px]"
                    >
                      Challenge
                    </button>
                  </div>
                ))
              )}
            </div>

            <Link
              href="/tournaments"
              className="flex items-center justify-center gap-1.5 w-full py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-amber-300"
            >
              <Trophy className="w-3.5 h-3.5" /> Browse Live Tournaments
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
