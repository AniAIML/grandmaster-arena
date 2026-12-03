"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Activity,
  BookOpen,
  Bot,
  Crown,
  Download,
  GraduationCap,
  Puzzle,
  Sparkles,
  Swords,
  Trophy,
  Users,
} from "lucide-react";
import { apiFetch } from "@/lib/api";

export default function LandingPage() {
  const [stats, setStats] = useState({
    players_registered: 5,
    online_now: 3,
    games_played: 0,
    puzzles_curated: 20,
    open_tournaments: 1,
  });

  useEffect(() => {
    apiFetch("/api/public-stats")
      .then((d) => setStats(d))
      .catch(() => undefined);
  }, []);

  return (
    <div className="flex-1 flex flex-col justify-between max-w-4xl w-full mx-auto py-2 sm:py-4 select-none">
      {/* Top Royal King & Queen Emblem + Mode Stack */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="flex flex-col items-center text-center space-y-5 my-auto"
      >
        {/* Sculpted Obsidian King & Gold Queen Emblem */}
        <div className="relative flex flex-col items-center pt-1">
          <div className="absolute -inset-6 rounded-full bg-emerald-500/15 blur-2xl pointer-events-none" />
          <div className="relative flex items-end justify-center gap-1">
            {/* Obsidian King */}
            <div className="w-16 h-20 sm:w-20 sm:h-24 rounded-2xl bg-gradient-to-b from-slate-600 via-slate-800 to-slate-950 border-2 border-slate-400/50 shadow-2xl flex flex-col items-center justify-center -rotate-6 translate-x-2 z-10">
              <span className="text-4xl sm:text-5xl leading-none drop-shadow-[0_4px_8px_rgba(0,0,0,0.85)] text-slate-100">
                ♚
              </span>
              <span className="text-[9px] font-black tracking-widest text-slate-300 uppercase mt-1">
                KING
              </span>
            </div>
            {/* Royal Gold Queen */}
            <div className="w-16 h-20 sm:w-20 sm:h-24 rounded-2xl bg-gradient-to-b from-amber-200 via-amber-500 to-amber-800 border-2 border-yellow-200 shadow-[0_10px_28px_rgba(234,179,8,0.45)] flex flex-col items-center justify-center rotate-6 -translate-x-2 z-20">
              <span className="text-4xl sm:text-5xl leading-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)] text-slate-950">
                ♕
              </span>
              <span className="text-[9px] font-black tracking-widest text-slate-950 uppercase mt-1">
                QUEEN
              </span>
            </div>
          </div>

          <div className="mt-4 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/40 border border-amber-400/35 text-[11px] font-bold text-amber-200">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Stockfish 16 NNUE · AWS Bedrock AI Coach · {stats.online_now} Live Now
          </div>

          <h1 className="mt-2.5 text-xl sm:text-2xl font-black tracking-[0.14em] text-white uppercase drop-shadow">
            CHOOSE YOUR MODE
          </h1>
        </div>

        {/* Play-Store Glossy Arcade Mode Stack */}
        <div className="w-full max-w-md space-y-3.5 px-2">
          <Link
            href="/play/computer"
            className="w-full py-3.5 sm:py-4 px-5 rounded-2xl arcade-btn-green text-white font-black text-base sm:text-lg tracking-wider uppercase flex items-center justify-between"
          >
            <span className="w-9 h-9 rounded-xl bg-black/20 flex items-center justify-center">
              <Bot className="w-6 h-6" />
            </span>
            <span className="flex-1 text-center">PLAY VS COMPUTER</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-black/25 font-extrabold">
              AI + HINT
            </span>
          </Link>

          <Link
            href="/play/online"
            className="w-full py-3.5 sm:py-4 px-5 rounded-2xl arcade-btn-gold text-white font-black text-base sm:text-lg tracking-wider uppercase flex items-center justify-between"
          >
            <span className="w-9 h-9 rounded-xl bg-black/20 flex items-center justify-center">
              <Swords className="w-6 h-6" />
            </span>
            <span className="flex-1 text-center">ONLINE MULTIPLAYER</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-black/25 font-extrabold">
              RATED
            </span>
          </Link>

          <Link
            href="/play/offline"
            className="w-full py-3.5 sm:py-4 px-5 rounded-2xl arcade-btn-blue text-white font-black text-base sm:text-lg tracking-wider uppercase flex items-center justify-between"
          >
            <span className="w-9 h-9 rounded-xl bg-black/20 flex items-center justify-center">
              <Users className="w-6 h-6" />
            </span>
            <span className="flex-1 text-center">2 PLAYERS</span>
            <span className="w-9" />
          </Link>

          <Link
            href="/puzzles"
            className="w-full py-3.5 sm:py-4 px-5 rounded-2xl arcade-btn-blue text-white font-black text-base sm:text-lg tracking-wider uppercase flex items-center justify-between"
          >
            <span className="w-9 h-9 rounded-xl bg-black/20 flex items-center justify-center">
              <Puzzle className="w-6 h-6" />
            </span>
            <span className="flex-1 text-center">PUZZLES</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-black/25 font-extrabold">
              {stats.puzzles_curated}+
            </span>
          </Link>

          <Link
            href="/learn"
            className="w-full py-3.5 sm:py-4 px-5 rounded-2xl arcade-btn-blue text-white font-black text-base sm:text-lg tracking-wider uppercase flex items-center justify-between"
          >
            <span className="w-9 h-9 rounded-xl bg-black/20 flex items-center justify-center">
              <GraduationCap className="w-6 h-6" />
            </span>
            <span className="flex-1 text-center">LEARN CHESS</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-black/25 font-extrabold">
              12 STEPS
            </span>
          </Link>
        </div>
      </motion.section>

      {/* Bottom Royal Wood Dock ("ARENA TOOLS & ANDROID APP") */}
      <section className="mt-6 royal-wood-panel rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-black tracking-[0.16em] text-amber-200 uppercase">
            GRANDMASTER PRO SUITE
          </span>
          <a
            href="/GrandmasterArena.apk"
            download
            className="text-[11px] font-black px-3 py-1 rounded-full arcade-btn-green text-white flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> GET ANDROID APK
          </a>
        </div>

        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {[
            { href: "/coach", label: "AI Coach", icon: Sparkles, accent: "text-amber-300" },
            { href: "/tournaments", label: "Tourneys", icon: Trophy, accent: "text-yellow-300" },
            { href: "/openings", label: "Openings", icon: BookOpen, accent: "text-emerald-300" },
            { href: "/analysis", label: "Analysis", icon: Activity, accent: "text-sky-300" },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="royal-wood-slot rounded-xl p-2.5 sm:p-3 flex flex-col items-center justify-center gap-1.5 text-center transition"
              >
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-black/35 border border-amber-400/30 flex items-center justify-center">
                  <Icon className={`w-5 h-5 ${item.accent}`} />
                </div>
                <span className="text-[11px] sm:text-xs font-extrabold text-amber-100 leading-tight">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[11px] text-amber-200/75 px-1 pt-0.5">
          <span className="flex items-center gap-1">
            <Crown className="w-3.5 h-3.5 text-amber-400" /> {stats.players_registered} Contenders
          </span>
          <Link href="/leaderboard" className="font-bold text-amber-300 hover:underline">
            View Glicko-2 Leaderboard →
          </Link>
        </div>
      </section>
    </div>
  );
}
