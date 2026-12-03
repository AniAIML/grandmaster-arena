"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  BookOpen,
  Bot,
  Crown,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Puzzle,
  ShieldAlert,
  Sun,
  Swords,
  Trophy,
  User,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { BOARD_THEMES } from "@/lib/themes";

const NAV_LINKS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/play/online", label: "Multiplayer", icon: Swords },
  { href: "/play/computer", label: "vs Computer", icon: Bot },
  { href: "/play/offline", label: "Offline 2P", icon: Users },
  { href: "/learn", label: "Learn", icon: BookOpen },
  { href: "/puzzles", label: "Puzzles", icon: Puzzle },
  { href: "/coach", label: "AI Coach", icon: GraduationCap },
  { href: "/analysis", label: "Analysis", icon: History },
  { href: "/openings", label: "Openings", icon: BookOpen },
  { href: "/tournaments", label: "Tournaments", icon: Trophy },
  { href: "/leaderboard", label: "Rankings", icon: Crown },
];

export default function Navbar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { colorMode, toggleColorMode, boardTheme, setBoardTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-amber-500/20 bg-slate-950/85 dark:bg-slate-950/85 backdrop-blur-md text-slate-100">
      <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2.5 shrink-0 group">
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-amber-300 via-amber-500 to-amber-700 flex items-center justify-center text-slate-950 shadow-gold">
            <Crown className="w-5 h-5" />
          </div>
          <div className="leading-tight">
            <span className="font-extrabold tracking-wider text-sm sm:text-base gold-gradient-text block">
              GRANDMASTER
            </span>
            <span className="text-[10px] tracking-[0.26em] text-slate-400 block">ARENA</span>
          </div>
        </Link>

        <nav className="hidden xl:flex items-center gap-1">
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition ${
                  active
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                    : "text-slate-300 hover:text-amber-300 hover:bg-slate-800/70"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </Link>
            );
          })}
          {user?.role === "ADMIN" && (
            <Link
              href="/admin"
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
                pathname.startsWith("/admin")
                  ? "bg-rose-500/25 text-rose-300 border border-rose-500/40"
                  : "text-rose-300 hover:bg-rose-500/15"
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Admin
            </Link>
          )}
        </nav>

        <div className="flex items-center gap-2">
          <select
            aria-label="Board theme"
            value={boardTheme}
            onChange={(e) => setBoardTheme(e.target.value)}
            className="hidden md:block bg-slate-900 border border-amber-500/25 text-xs text-slate-200 rounded-lg px-2 py-1.5 focus:outline-none focus:border-amber-400"
          >
            {Object.values(BOARD_THEMES).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={toggleColorMode}
            title="Toggle Dark / Light Theme"
            className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300"
          >
            {colorMode === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {user ? (
            <>
              <Link
                href="/notifications"
                className="relative p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
                title="Notifications"
              >
                <Bell className="w-4 h-4" />
                {user.unread_notifications > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center justify-center">
                    {Math.min(9, user.unread_notifications)}
                  </span>
                )}
              </Link>
              <Link
                href={`/profile/${user.username}`}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/30 text-xs font-semibold text-amber-200"
              >
                <User className="w-3.5 h-3.5 text-amber-400" />
                {user.profile?.title && (
                  <span className="px-1 py-0.2 bg-amber-500 text-slate-950 rounded text-[10px] font-extrabold">
                    {user.profile.title}
                  </span>
                )}
                <span>{user.username}</span>
              </Link>
              <button
                type="button"
                onClick={() => void logout()}
                title="Sign out"
                className="p-2 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-700 text-slate-300 hover:text-rose-300"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-200 hover:text-amber-300"
              >
                Sign In
              </Link>
              <Link href="/register" className="btn-gold px-3.5 py-1.5 rounded-lg text-xs">
                Join Free
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="xl:hidden p-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="xl:hidden border-t border-slate-800 bg-slate-950 px-4 py-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-200 flex items-center gap-2"
              >
                <Icon className="w-4 h-4 text-amber-400" />
                {item.label}
              </Link>
            );
          })}
          <Link
            href="/games"
            onClick={() => setMobileOpen(false)}
            className="px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 text-slate-200 flex items-center gap-2"
          >
            <History className="w-4 h-4 text-amber-400" />
            Game Archive
          </Link>
          {user?.role === "ADMIN" && (
            <Link
              href="/admin"
              onClick={() => setMobileOpen(false)}
              className="px-3 py-2 rounded-lg text-xs font-semibold bg-rose-950/60 text-rose-300 flex items-center gap-2"
            >
              <ShieldAlert className="w-4 h-4" />
              Admin Panel
            </Link>
          )}
        </div>
      )}
    </header>
  );
}
