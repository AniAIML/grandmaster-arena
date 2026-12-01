"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Key, Loader2, Shield, Swords, UserPlus, Users } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";

const POOLS = [
  { tc: "1+0", name: "Bullet", desc: "1 min · Hyper-fast reflexes" },
  { tc: "2+1", name: "Bullet", desc: "2 min + 1s increment" },
  { tc: "3+0", name: "Blitz", desc: "3 min · Pure speed tactics" },
  { tc: "3+2", name: "Blitz", desc: "3 min + 2s · Official Arena Standard" },
  { tc: "5+0", name: "Blitz", desc: "5 min · Classic club blitz" },
  { tc: "10+0", name: "Rapid", desc: "10 min · Deep calculation" },
  { tc: "15+10", name: "Rapid", desc: "15 min + 10s · Championship rapid" },
  { tc: "30+0", name: "Classical", desc: "30 min · Serious tournament study" },
];

export default function OnlinePlayLobbyPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [rated, setRated] = useState(true);
  const [searchingTc, setSearchingTc] = useState<string | null>(null);
  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [privateTc, setPrivateTc] = useState("5+3");
  const [challengeUser, setChallengeUser] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Auto-join room if ?join=GMA-XXXXXX is passed from a notification/link
  useEffect(() => {
    if (!user) return;
    const params = new URLSearchParams(window.location.search);
    const joinCode = params.get("join");
    if (joinCode) {
      setRoomCodeInput(joinCode);
      apiFetch<{ game_id: string }>(`/api/games/join/${encodeURIComponent(joinCode)}`, {
        method: "POST",
      })
        .then((res) => router.push(`/play/${res.game_id}`))
        .catch((err: Error) => setError(err.message));
    }
  }, [user, router]);

  // Poll matchmaking status while queued
  useEffect(() => {
    if (!searchingTc || !user) return;
    const timer = setInterval(async () => {
      try {
        const st = await apiFetch<{ status: string; game_id: string | null }>("/api/games/matchmake/status");
        if (st.status === "MATCHED" && st.game_id) {
          setSearchingTc(null);
          router.push(`/play/${st.game_id}`);
        }
      } catch {
        // ignore transient poll error
      }
    }, 1200);
    return () => clearInterval(timer);
  }, [searchingTc, user, router]);

  const enterQueue = async (tc: string) => {
    if (!user) {
      router.push("/login");
      return;
    }
    setError(null);
    setSearchingTc(tc);
    try {
      const res = await apiFetch<{ status: string; game_id: string | null }>("/api/games/matchmake", {
        method: "POST",
        body: JSON.stringify({ time_control: tc, rated }),
      });
      if (res.status === "MATCHED" && res.game_id) {
        setSearchingTc(null);
        router.push(`/play/${res.game_id}`);
      }
    } catch (err: any) {
      setSearchingTc(null);
      setError(err.message);
    }
  };

  const cancelQueue = async () => {
    setSearchingTc(null);
    try {
      await apiFetch("/api/games/matchmake", { method: "DELETE" });
    } catch {
      // ignore
    }
  };

  const createFriendRoom = async () => {
    if (!user) {
      router.push("/login");
      return;
    }
    setError(null);
    try {
      const res = await apiFetch<{ game_id: string }>("/api/games/private", {
        method: "POST",
        body: JSON.stringify({ time_control: privateTc, rated: false, preferred_color: "random" }),
      });
      router.push(`/play/${res.game_id}`);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const joinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      router.push("/login");
      return;
    }
    setError(null);
    try {
      const res = await apiFetch<{ game_id: string }>(
        `/api/games/join/${encodeURIComponent(roomCodeInput.trim())}`,
        { method: "POST" }
      );
      router.push(`/play/${res.game_id}`);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const sendDirectChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      router.push("/login");
      return;
    }
    setError(null);
    try {
      const res = await apiFetch<{ game_id: string }>(
        `/api/games/challenge/${encodeURIComponent(challengeUser.trim())}`,
        {
          method: "POST",
          body: JSON.stringify({ time_control: privateTc, rated }),
        }
      );
      router.push(`/play/${res.game_id}`);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold flex items-center gap-2.5">
            <Swords className="w-7 h-7 text-amber-400" /> Online Multiplayer & Friend Rooms
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Every move and millisecond clock is validated on the authoritative FastAPI + Redis server.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-900 p-1 rounded-xl border border-slate-800">
          <button
            type="button"
            onClick={() => setRated(true)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              rated ? "bg-amber-500 text-slate-950" : "text-slate-300"
            }`}
          >
            <Shield className="w-3.5 h-3.5 inline mr-1" />
            Rated (Glicko-2)
          </button>
          <button
            type="button"
            onClick={() => setRated(false)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              !rated ? "bg-amber-500 text-slate-950" : "text-slate-300"
            }`}
          >
            Casual
          </button>
        </div>
      </div>

      {!loading && !user && (
        <div className="arena-card p-4 border-amber-500/40 flex items-center justify-between text-xs">
          <span className="text-amber-200">
            Sign in to enter rated matchmaking or create private friend rooms (or play Offline 2P without an account).
          </span>
          <Link href="/login" className="btn-gold px-3.5 py-1.5 rounded-lg">
            Sign In
          </Link>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
          {error}
        </div>
      )}

      {searchingTc && (
        <div className="arena-card p-6 border-amber-400/60 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
            <div>
              <div className="text-sm font-bold text-amber-300">
                Searching for {searchingTc} ({rated ? "Rated" : "Casual"}) opponent…
              </div>
              <div className="text-xs text-slate-400">
                Open a second browser/incognito account and click {searchingTc} to pair immediately!
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void cancelQueue()}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-rose-950/70 text-xs font-semibold text-rose-200 border border-rose-500/30"
          >
            Cancel Search
          </button>
        </div>
      )}

      {/* Quick Pairing Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {POOLS.map((pool) => (
          <button
            key={pool.tc}
            type="button"
            disabled={Boolean(searchingTc)}
            onClick={() => void enterQueue(pool.tc)}
            className="arena-card p-5 text-left hover:border-amber-400/70 hover:-translate-y-0.5 transition group disabled:opacity-50"
          >
            <div className="flex items-center justify-between">
              <span className="text-2xl font-black font-mono text-amber-300 group-hover:text-amber-200">
                {pool.tc}
              </span>
              <span className="text-[11px] uppercase tracking-wider px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                {pool.name}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-2">{pool.desc}</p>
          </button>
        ))}
      </div>

      {/* Private Friend Rooms & Direct Challenges */}
      <div className="grid md:grid-cols-3 gap-5">
        <div className="arena-card p-5 space-y-3.5">
          <h2 className="text-sm font-bold flex items-center gap-2 text-amber-300">
            <Users className="w-4 h-4" /> Create Private Friend Room
          </h2>
          <p className="text-xs text-slate-400">
            Generates a unique 6-character Room Code and invite link you can share with any friend.
          </p>
          <select
            value={privateTc}
            onChange={(e) => setPrivateTc(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
          >
            {POOLS.map((p) => (
              <option key={p.tc} value={p.tc}>
                {p.tc} ({p.name})
              </option>
            ))}
            <option value="5+3">5+3 (Club Blitz)</option>
          </select>
          <button
            type="button"
            onClick={() => void createFriendRoom()}
            className="w-full btn-gold py-2.5 rounded-lg text-xs"
          >
            Create Private Room
          </button>
        </div>

        <div className="arena-card p-5 space-y-3.5">
          <h2 className="text-sm font-bold flex items-center gap-2 text-amber-300">
            <Key className="w-4 h-4" /> Join by Room Code
          </h2>
          <p className="text-xs text-slate-400">
            Enter a friend&apos;s Room Code (e.g. <code className="text-amber-200">GMA-8K2P9Q</code>) to start immediately.
          </p>
          <form onSubmit={joinByCode} className="space-y-2.5">
            <input
              type="text"
              required
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              placeholder="GMA-XXXXXX"
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono uppercase text-white"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 font-bold text-xs text-amber-300 transition"
            >
              Join Private Game
            </button>
          </form>
        </div>

        <div className="arena-card p-5 space-y-3.5">
          <h2 className="text-sm font-bold flex items-center gap-2 text-amber-300">
            <UserPlus className="w-4 h-4" /> Challenge Contender
          </h2>
          <p className="text-xs text-slate-400">
            Sends an instant real-time challenge notification to a player by username.
          </p>
          <form onSubmit={sendDirectChallenge} className="space-y-2.5">
            <input
              type="text"
              required
              value={challengeUser}
              onChange={(e) => setChallengeUser(e.target.value)}
              placeholder="Opponent username…"
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            />
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 font-bold text-xs text-amber-300 transition"
            >
              Send Live Challenge
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
