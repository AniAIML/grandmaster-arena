"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  BookOpen,
  Bot,
  Crown,
  Download,
  GraduationCap,
  History,
  Home,
  LayoutDashboard,
  LogOut,
  Puzzle,
  Settings,
  ShieldAlert,
  Swords,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { BOARD_THEMES, PIECE_THEMES } from "@/lib/themes";

const NAV_LINKS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/play/computer", label: "vs Computer", icon: Bot },
  { href: "/play/online", label: "Multiplayer", icon: Swords },
  { href: "/play/offline", label: "2 Players", icon: Users },
  { href: "/learn", label: "Learn", icon: BookOpen },
  { href: "/puzzles", label: "Puzzles", icon: Puzzle },
  { href: "/coach", label: "AI Coach", icon: GraduationCap },
  { href: "/analysis", label: "Analysis", icon: History },
  { href: "/tournaments", label: "Tourneys", icon: Trophy },
  { href: "/leaderboard", label: "Rankings", icon: Crown },
  { href: "/dashboard", label: "Profile", icon: LayoutDashboard },
];

export default function Navbar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { boardTheme, setBoardTheme, pieceTheme, setPieceTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const pageBannerTitle = () => {
    if (pathname === "/") return "GRANDMASTER ARENA";
    if (pathname.startsWith("/play/computer")) return "VS STOCKFISH AI";
    if (pathname.startsWith("/learn")) return "TUTORIAL ACADEMY";
    if (pathname.startsWith("/play/online")) return "LIVE MULTIPLAYER";
    if (pathname.startsWith("/play/offline")) return "2 PLAYERS PASS & PLAY";
    if (pathname.startsWith("/puzzles")) return "TACTICAL PUZZLES";
    if (pathname.startsWith("/coach")) return "AI GRANDMASTER COACH";
    if (pathname.startsWith("/tournaments")) return "CHAMPIONSHIPS";
    if (pathname.startsWith("/leaderboard")) return "WORLD RANKINGS";
    return "GRANDMASTER ARENA";
  };

  return (
    <header className="sticky top-0 z-40 royal-wood-header text-amber-50 select-none">
      <div className="max-w-[1600px] mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
        {/* Left: Avatar Crest + Brand */}
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href={user ? `/profile/${user.username}` : "/"}
            className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-amber-800 p-0.5 shadow-gold shrink-0 hover:scale-105 transition"
            title={user ? `${user.username} Profile` : "Grandmaster Arena Home"}
          >
            <div className="w-full h-full rounded-full bg-slate-950 flex items-center justify-center text-amber-300 font-black text-sm">
              {user ? user.username.slice(0, 2).toUpperCase() : <Crown className="w-5 h-5 text-amber-400" />}
            </div>
          </Link>

          <Link href="/" className="hidden sm:block leading-tight">
            <span className="font-black tracking-wider text-sm gold-gradient-text block">
              GRANDMASTER
            </span>
            <span className="text-[9px] tracking-[0.26em] text-amber-200/80 block">ROYAL ARENA</span>
          </Link>
        </div>

        {/* Center: Mobile Royal Banner Title / Desktop Sleek Navigation */}
        <div className="xl:hidden text-center truncate px-1">
          <div className="text-xs sm:text-sm font-black tracking-wider text-amber-200 drop-shadow">
            {pageBannerTitle()}
          </div>
        </div>

        <nav className="hidden xl:flex items-center gap-1">
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  active
                    ? "bg-amber-400/25 text-amber-200 border border-amber-300/60 shadow-sm"
                    : "text-amber-100/85 hover:text-white hover:bg-black/25"
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-amber-300" />
                {item.label}
              </Link>
            );
          })}
          {user?.role === "ADMIN" && (
            <Link
              href="/admin"
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-rose-200 bg-rose-950/60 border border-rose-400/40 flex items-center gap-1"
            >
              <ShieldAlert className="w-3.5 h-3.5" /> Admin
            </Link>
          )}
        </nav>

        {/* Right: Auth Pill + Red/Gold Ribbon Settings Gear */}
        <div className="flex items-center gap-2 shrink-0">
          {user ? (
            <Link
              href="/notifications"
              className="relative p-2 rounded-lg bg-black/30 hover:bg-black/45 border border-amber-400/30 text-amber-200"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {user.unread_notifications > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center">
                  {Math.min(9, user.unread_notifications)}
                </span>
              )}
            </Link>
          ) : (
            <Link
              href="/login"
              className="hidden sm:inline-flex px-3 py-1.5 rounded-lg text-xs font-extrabold bg-black/35 hover:bg-black/50 border border-amber-400/45 text-amber-200"
            >
              Sign In
            </Link>
          )}

          <button
            type="button"
            onClick={() => setDrawerOpen(!drawerOpen)}
            aria-label="Open Arena Menu & Settings"
            className="w-10 h-10 rounded-xl bg-gradient-to-b from-red-600 via-red-700 to-red-900 border-2 border-amber-400 shadow-lg flex items-center justify-center text-amber-200 hover:brightness-110 transition"
          >
            {drawerOpen ? <X className="w-5 h-5" /> : <Settings className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Settings & Full Mode Drawer */}
      {drawerOpen && (
        <div className="border-t-2 border-amber-500/50 bg-[#1a0d05]/98 backdrop-blur-xl px-4 py-4 shadow-2xl">
          <div className="max-w-5xl mx-auto space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-amber-500/20">
              <div className="flex items-center gap-3">
                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-amber-300/80 font-bold mb-1">
                    Board Theme
                  </label>
                  <select
                    value={boardTheme}
                    onChange={(e) => setBoardTheme(e.target.value)}
                    className="bg-black/50 border border-amber-500/40 text-xs text-amber-100 rounded-lg px-2.5 py-1.5"
                  >
                    {Object.values(BOARD_THEMES).map((t) => (
                      <option key={t.id} value={t.id} className="bg-slate-900">
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] uppercase tracking-wider text-amber-300/80 font-bold mb-1">
                    Piece Finish
                  </label>
                  <select
                    value={pieceTheme}
                    onChange={(e) => setPieceTheme(e.target.value)}
                    className="bg-black/50 border border-amber-500/40 text-xs text-amber-100 rounded-lg px-2.5 py-1.5"
                  >
                    {Object.values(PIECE_THEMES).map((p) => (
                      <option key={p.id} value={p.id} className="bg-slate-900">
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href="/GrandmasterArena.apk"
                  download
                  className="px-3 py-2 rounded-lg arcade-btn-green text-white text-xs font-extrabold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> Download Android APK
                </a>
                {user ? (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerOpen(false);
                      void logout();
                    }}
                    className="px-3 py-2 rounded-lg bg-rose-950/80 border border-rose-500/50 text-xs font-bold text-rose-200 flex items-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Sign Out
                  </button>
                ) : (
                  <Link
                    href="/register"
                    onClick={() => setDrawerOpen(false)}
                    className="btn-gold px-3.5 py-2 rounded-lg text-xs"
                  >
                    Create Free Account
                  </Link>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {NAV_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className="px-3 py-2.5 rounded-xl royal-wood-slot text-xs font-bold text-amber-100 flex items-center gap-2"
                  >
                    <Icon className="w-4 h-4 text-amber-300 shrink-0" />
                    {item.label}
                  </Link>
                );
              })}
              <Link
                href="/openings"
                onClick={() => setDrawerOpen(false)}
                className="px-3 py-2.5 rounded-xl royal-wood-slot text-xs font-bold text-amber-100 flex items-center gap-2"
              >
                <BookOpen className="w-4 h-4 text-amber-300 shrink-0" />
                ECO Openings
              </Link>
              <Link
                href="/games"
                onClick={() => setDrawerOpen(false)}
                className="px-3 py-2.5 rounded-xl royal-wood-slot text-xs font-bold text-amber-100 flex items-center gap-2"
              >
                <History className="w-4 h-4 text-amber-300 shrink-0" />
                Game Archive
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
