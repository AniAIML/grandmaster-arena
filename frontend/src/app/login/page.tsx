"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Crown, KeyRound, LogIn, ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, setStoredToken } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const { login, refreshUser } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Password recovery UI state
  const [showReset, setShowReset] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    if (code) {
      apiFetch<{ token: string }>("/api/auth/google/callback", {
        method: "POST",
        body: JSON.stringify({ code }),
      })
        .then(async (res) => {
          if (res.token) setStoredToken(res.token);
          await refreshUser();
          router.push("/dashboard");
        })
        .catch((err: Error) => setError(err.message));
    }
  }, [refreshUser, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(identifier, password);
      router.push("/dashboard");
    } catch (err: any) {
      setError(err.message || "Sign in failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    try {
      const res = await apiFetch<{ configured: boolean; url: string | null; message?: string }>(
        "/api/auth/google/url"
      );
      if (res.configured && res.url) {
        window.location.href = res.url;
      } else {
        setError(res.message || "Google OAuth client ID is not configured in .env yet.");
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetMessage(null);
    try {
      const res = await apiFetch<{ message: string; recovery_token?: string }>(
        "/api/auth/password-reset/request",
        {
          method: "POST",
          body: JSON.stringify({ email: resetEmail }),
        }
      );
      if (res.recovery_token) setResetToken(res.recovery_token);
      setResetMessage(res.message);
    } catch (err: any) {
      setResetMessage(err.message);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>("/api/auth/password-reset/confirm", {
        method: "POST",
        body: JSON.stringify({ email: resetEmail, token: resetToken, new_password: newPassword }),
      });
      setResetMessage(res.message);
      setShowReset(false);
    } catch (err: any) {
      setResetMessage(err.message);
    }
  };

  return (
    <div className="max-w-md mx-auto pt-6 space-y-6">
      <div className="arena-card p-7 space-y-5">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 mx-auto rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-300">
            <Crown className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-extrabold">Enter Grandmaster Arena</h1>
          <p className="text-xs text-slate-400">
            Sign in to synchronize ratings, live games, puzzles, and AI Coach history.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Email or Username
            </label>
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="ChallengerOne or you@example.com"
              className="w-full px-3.5 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="text-xs font-semibold text-slate-300">Password</label>
              <button
                type="button"
                onClick={() => setShowReset(!showReset)}
                className="text-xs text-amber-400 hover:underline"
              >
                Forgot password?
              </button>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full btn-gold py-2.5 rounded-lg text-sm flex items-center justify-center gap-2"
          >
            <LogIn className="w-4 h-4" />
            {submitting ? "Signing in…" : "Sign In"}
          </button>
        </form>

        <button
          type="button"
          onClick={handleGoogleLogin}
          className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 transition"
        >
          Continue with Google OAuth
        </button>

        {/* Quick Demo Login Helpers */}
        <div className="pt-2 border-t border-slate-800 space-y-2">
          <p className="text-[11px] text-slate-400 text-center">Quick Test Credentials:</p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setIdentifier("ChallengerOne");
                setPassword("Player@12345");
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] text-slate-300"
            >
              Player: ChallengerOne
            </button>
            <button
              type="button"
              onClick={() => {
                setIdentifier("ArenaAdmin");
                setPassword("Admin@12345");
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/30 text-[11px] text-amber-300 flex items-center justify-center gap-1"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Admin: ArenaAdmin
            </button>
          </div>
        </div>

        <p className="text-center text-xs text-slate-400">
          New contender?{" "}
          <Link href="/register" className="text-amber-300 font-semibold hover:underline">
            Create your free account
          </Link>
        </p>
      </div>

      {showReset && (
        <div className="arena-card p-6 space-y-4">
          <h2 className="text-sm font-bold flex items-center gap-2 text-amber-300">
            <KeyRound className="w-4 h-4" /> Password Recovery
          </h2>
          {resetMessage && (
            <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
              {resetMessage}
            </div>
          )}
          <form onSubmit={handleRequestReset} className="flex gap-2">
            <input
              type="email"
              required
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
              placeholder="Account email"
              className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300"
            >
              Issue Token
            </button>
          </form>
          <form onSubmit={handleConfirmReset} className="space-y-2">
            <input
              type="text"
              required
              value={resetToken}
              onChange={(e) => setResetToken(e.target.value)}
              placeholder="Paste recovery token"
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            />
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            />
            <button type="submit" className="w-full btn-gold py-2 rounded-lg text-xs">
              Reset Password
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
