"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Chess } from "chess.js";
import {
  Activity,
  Bot,
  Crown,
  GraduationCap,
  Puzzle,
  Sparkles,
  Swords,
  Trophy,
  Users,
  WifiOff,
} from "lucide-react";
import InteractiveBoard from "@/components/InteractiveBoard";
import { apiFetch } from "@/lib/api";
import { playChessSound } from "@/lib/themes";

export default function LandingPage() {
  const [fen, setFen] = useState("r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3");
  const [stats, setStats] = useState({
    players_registered: 5,
    online_now: 3,
    games_played: 0,
    puzzles_curated: 20,
    open_tournaments: 1,
  });
  const [leaders, setLeaders] = useState<any[]>([]);

  useEffect(() => {
    apiFetch("/api/public-stats")
      .then((d) => setStats(d))
      .catch(() => undefined);
    apiFetch("/api/leaderboard/blitz?limit=5")
      .then((d) => setLeaders(d.entries || []))
      .catch(() => undefined);
  }, []);

  const handleSandboxMove = (_uci: string, _san: string, fenAfter: string) => {
    setFen(fenAfter);
    playChessSound("move");
    // Instant playful engine reply on landing sandbox
    setTimeout(() => {
      try {
        const g = new Chess(fenAfter);
        const moves = g.moves({ verbose: true });
        if (moves.length > 0) {
          const reply = moves[Math.floor(Math.random() * moves.length)];
          g.move(reply);
          setFen(g.fen());
        }
      } catch {
        // ignore
      }
    }, 380);
    return true;
  };

  return (
    <div className="space-y-14 pb-10">
      {/* Hero Section */}
      <section className="grid lg:grid-cols-12 gap-8 items-center pt-4">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45 }}
          className="lg:col-span-7 space-y-6"
        >
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            Server-Authoritative Multiplayer · Stockfish 16 WASM · AWS Bedrock AI Coach
          </div>

          <h1 className="text-4xl sm:text-5xl xl:text-6xl font-black tracking-tight leading-[1.08]">
            Master Every Square in{" "}
            <span className="gold-gradient-text">GRANDMASTER ARENA</span>
          </h1>

          <p className="text-base sm:text-lg text-slate-400 max-w-2xl leading-relaxed">
            Compete in rated real-time multiplayer, challenge friends with private room codes, battle
            Stockfish 16 across six skill tiers, play 2-player offline anywhere, and unlock move-by-move
            Grandmaster AI coaching.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <Link
              href="/play/online"
              className="btn-gold px-4 py-3.5 rounded-xl text-sm flex items-center justify-center gap-2 shadow-gold"
            >
              <Swords className="w-4 h-4" />
              Play Online
            </Link>
            <Link
              href="/play/computer"
              className="px-4 py-3.5 rounded-xl text-sm font-semibold bg-slate-900 hover:bg-slate-800 text-amber-200 border border-amber-500/35 flex items-center justify-center gap-2 transition"
            >
              <Bot className="w-4 h-4 text-amber-400" />
              vs Stockfish
            </Link>
            <Link
              href="/play/offline"
              className="px-4 py-3.5 rounded-xl text-sm font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 flex items-center justify-center gap-2 transition"
            >
              <WifiOff className="w-4 h-4 text-emerald-400" />
              Offline 2P
            </Link>
            <Link
              href="/coach"
              className="px-4 py-3.5 rounded-xl text-sm font-semibold bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 flex items-center justify-center gap-2 transition"
            >
              <GraduationCap className="w-4 h-4 text-sky-400" />
              AI Coach
            </Link>
          </div>

          {/* Live Platform Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3">
            {[
              { label: "Contenders", value: stats.players_registered },
              { label: "Tactical Puzzles", value: stats.puzzles_curated },
              { label: "Open Tourneys", value: stats.open_tournaments },
              { label: "Online Now", value: stats.online_now },
            ].map((item) => (
              <div key={item.label} className="arena-card px-4 py-3">
                <div className="text-xl font-extrabold text-amber-300 font-mono">{item.value}</div>
                <div className="text-xs text-slate-400">{item.label}</div>
              </div>
            ))}
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5 }}
          className="lg:col-span-5 arena-card p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-amber-300 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" /> Interactive Italian Game Sandbox — Drag a Piece!
            </span>
            <button
              type="button"
              onClick={() => setFen(new Chess().fen())}
              className="text-slate-400 hover:text-amber-300 underline"
            >
              Reset Board
            </button>
          </div>
          <InteractiveBoard fen={fen} onMove={handleSandboxMove} />
        </motion.div>
      </section>

      {/* Capability Pillars */}
      <section className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
        {[
          {
            icon: Swords,
            title: "Real-Time Multiplayer & Friend Rooms",
            desc: "Authenticated WebSockets, millisecond server clocks, rating-matched pools, and 1-click private Room Codes.",
            href: "/play/online",
          },
          {
            icon: GraduationCap,
            title: "Stockfish-Grounded AI Chess Coach",
            desc: "Objective engine best-move calculation paired with natural-language explanations of tactics, blunders, and plans.",
            href: "/coach",
          },
          {
            icon: Activity,
            title: "Deep Post-Game Accuracy Analysis",
            desc: "Lichess-calibrated win-probability curves, Brilliant/Blunder classification, interactive eval graph, and ECO detection.",
            href: "/analysis",
          },
          {
            icon: Puzzle,
            title: "Daily & Tactical Puzzle Trainer",
            desc: "Curated Checkmate, Fork, Pin, Skewer, and Sacrifice combinations with legal move verification & streak rewards.",
            href: "/puzzles",
          },
          {
            icon: Trophy,
            title: "Swiss & Knockout Championships",
            desc: "Automated Dutch Swiss and single-elimination bracket pairings with Buchholz tiebreaks and live tournament boards.",
            href: "/tournaments",
          },
          {
            icon: Users,
            title: "Offline Pass-and-Play & Computer",
            desc: "Play side-by-side offline with auto-rotating board & clocks, or train against Stockfish 16 WASM from Beginner to GM.",
            href: "/play/offline",
          },
        ].map((f) => {
          const Icon = f.icon;
          return (
            <Link
              key={f.title}
              href={f.href}
              className="arena-card p-6 hover:border-amber-400/60 transition group block space-y-2.5"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300 group-hover:scale-105 transition">
                <Icon className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-slate-100 group-hover:text-amber-300 transition">
                {f.title}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">{f.desc}</p>
            </Link>
          );
        })}
      </section>

      {/* Top Ranked Contenders Preview */}
      {leaders.length > 0 && (
        <section className="arena-card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Crown className="w-5 h-5 text-amber-400" /> Top Blitz Contenders (Glicko-2)
            </h2>
            <Link href="/leaderboard" className="text-xs font-semibold text-amber-300 hover:underline">
              Full Leaderboard →
            </Link>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {leaders.map((p) => (
              <Link
                key={p.user_id}
                href={`/profile/${p.username}`}
                className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 hover:border-amber-500/40 transition"
              >
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>#{p.rank}</span>
                  {p.title && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-extrabold text-[10px]">
                      {p.title}
                    </span>
                  )}
                </div>
                <div className="font-bold text-sm truncate text-slate-100">{p.username}</div>
                <div className="text-amber-400 font-mono font-bold text-base mt-1">{p.rating}</div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
