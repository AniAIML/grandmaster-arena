"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Ban, CheckCircle2, Plus, ShieldAlert } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, loading } = useAuth();

  const [overview, setOverview] = useState<any | null>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [activeGames, setActiveGames] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [tab, setTab] = useState<"health" | "users" | "games" | "puzzles" | "reports" | "audit">("health");
  const [msg, setMsg] = useState<string | null>(null);

  // New puzzle form
  const [pTitle, setPTitle] = useState("");
  const [pFen, setPFen] = useState("6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1");
  const [pMoves, setPMoves] = useState("e1e8");
  const [pRating, setPRating] = useState(1200);
  const [pThemes, setPThemes] = useState("checkmate,backrank");

  const loadAdminData = useCallback(async () => {
    try {
      const [ov, us, gm, rp, al] = await Promise.all([
        apiFetch("/api/admin/overview"),
        apiFetch("/api/admin/users"),
        apiFetch("/api/admin/games/active"),
        apiFetch("/api/admin/reports"),
        apiFetch("/api/admin/audit-logs"),
      ]);
      setOverview(ov);
      setUsers(us.users || []);
      setActiveGames(gm.games || []);
      setReports(rp.reports || []);
      setAuditLogs(al.logs || []);
    } catch (err: any) {
      setMsg(err.message);
    }
  }, []);

  useEffect(() => {
    if (!loading) {
      if (!user || user.role !== "ADMIN") {
        router.push("/dashboard");
        return;
      }
      void loadAdminData();
    }
  }, [user, loading, router, loadAdminData]);

  if (!overview) {
    return <div className="py-20 text-center text-sm text-slate-400">Loading Admin Command Center…</div>;
  }

  const toggleBan = async (u: any) => {
    await apiFetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      body: JSON.stringify({ is_banned: !u.is_banned }),
    });
    void loadAdminData();
  };

  const abortGame = async (gameId: string) => {
    await apiFetch(`/api/admin/games/${gameId}/abort`, { method: "POST" });
    void loadAdminData();
  };

  const createPuzzle = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch("/api/admin/puzzles", {
        method: "POST",
        body: JSON.stringify({
          title: pTitle,
          fen: pFen,
          moves_uci: pMoves,
          rating: pRating,
          difficulty: pRating >= 1650 ? "HARD" : "MEDIUM",
          themes_csv: pThemes,
        }),
      });
      setPTitle("");
      setMsg("Verified legal puzzle added to Arena catalog!");
      void loadAdminData();
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const resolveReport = async (reportId: number, ban: boolean) => {
    await apiFetch(`/api/admin/reports/${reportId}`, {
      method: "PATCH",
      body: JSON.stringify({
        status: ban ? "ACTIONED" : "DISMISSED",
        admin_notes: "Reviewed by Admin",
        ban_reported_user: ban,
      }),
    });
    void loadAdminData();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold flex items-center gap-2 text-rose-300">
            <ShieldAlert className="w-6 h-6" /> Admin Command Center & Observability
          </h1>
          <p className="text-xs text-slate-400">
            RBAC-protected moderation, live WebSocket/engine telemetry, anti-cheat alerts, and audit trail.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs">
          {(["health", "users", "games", "puzzles", "reports", "audit"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-lg font-bold capitalize ${
                tab === t ? "bg-amber-500 text-slate-950" : "text-slate-300"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {msg && (
        <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200">
          {msg}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
        {[
          ["Users", overview.stats.total_users],
          ["Online", overview.stats.online_users],
          ["Games", overview.stats.total_games],
          ["Active", overview.stats.active_games],
          ["Puzzles", overview.stats.total_puzzles],
          ["Tourneys", overview.stats.active_tournaments],
          ["Reports", overview.stats.open_reports],
          ["WS Conns", overview.health.active_ws_connections],
        ].map(([label, val]) => (
          <div key={String(label)} className="arena-card p-3.5">
            <div className="text-slate-400 text-[11px]">{label}</div>
            <div className="text-xl font-black font-mono text-amber-300 mt-0.5">{val}</div>
          </div>
        ))}
      </div>

      {tab === "health" && (
        <div className="grid md:grid-cols-2 gap-5">
          <div className="arena-card p-5 space-y-3 text-xs">
            <h2 className="text-sm font-bold flex items-center gap-2 text-amber-300">
              <Activity className="w-4 h-4" /> Server & Engine Telemetry
            </h2>
            <div className="grid grid-cols-2 gap-2.5 font-mono">
              <div className="p-3 rounded bg-slate-900">p50 Latency: {overview.health.latency_p50_ms}ms</div>
              <div className="p-3 rounded bg-slate-900">p95 Latency: {overview.health.latency_p95_ms}ms</div>
              <div className="p-3 rounded bg-slate-900">Total Reqs: {overview.health.total_requests}</div>
              <div className="p-3 rounded bg-slate-900">5xx Errors: {overview.health.failed_requests}</div>
              <div className="p-3 rounded bg-slate-900">Stockfish Runs: {overview.health.stockfish_runs}</div>
              <div className="p-3 rounded bg-slate-900">AI Coach Reqs: {overview.health.ai_requests}</div>
              <div className="p-3 rounded bg-slate-900 col-span-2">
                Coordinator Mode: {overview.health.coordination_backend.toUpperCase()}
              </div>
            </div>
          </div>

          <div className="arena-card p-5 space-y-3 text-xs">
            <h2 className="text-sm font-bold text-amber-300">Anti-Cheat Risk Monitor</h2>
            {(overview.anticheat_alerts || []).length === 0 ? (
              <p className="text-slate-400 py-6">Zero anomalous pacing / engine-correlation flags detected.</p>
            ) : (
              overview.anticheat_alerts.map((a: any) => (
                <div key={a.game_id} className="p-2.5 rounded bg-rose-950/40 border border-rose-500/40 flex justify-between">
                  <span className="font-mono">{a.game_id.slice(0, 8)}</span>
                  <span className="text-rose-300 font-bold">Risk {a.cheat_risk_score}%</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === "users" && (
        <div className="arena-card overflow-hidden">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900 text-slate-400">
              <tr>
                <th className="py-3 px-4">Username</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Blitz</th>
                <th className="py-3 px-4">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 px-4 font-bold">{u.username}</td>
                  <td className="py-2.5 px-4 text-slate-400">{u.email}</td>
                  <td className="py-2.5 px-4 font-mono text-amber-300">{u.role}</td>
                  <td className="py-2.5 px-4 font-mono">{u.blitz_rating}</td>
                  <td className="py-2.5 px-4">
                    <button
                      type="button"
                      onClick={() => void toggleBan(u)}
                      className={`px-2.5 py-1 rounded text-[11px] font-bold inline-flex items-center gap-1 ${
                        u.is_banned
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-rose-500/20 text-rose-300"
                      }`}
                    >
                      {u.is_banned ? <CheckCircle2 className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                      {u.is_banned ? "Unban" : "Suspend"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "games" && (
        <div className="arena-card p-5 space-y-2.5 text-xs">
          <h2 className="text-sm font-bold text-amber-300">Live Active & Waiting Games</h2>
          {activeGames.length === 0 ? (
            <p className="text-slate-400 py-6 text-center">No active games running at this second.</p>
          ) : (
            activeGames.map((g) => (
              <div
                key={g.id}
                className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between"
              >
                <div>
                  <strong>{g.white_player?.username || "White"}</strong> vs{" "}
                  <strong>{g.black_player?.username || "Black"}</strong> ({g.time_control} · {g.status})
                </div>
                <button
                  type="button"
                  onClick={() => void abortGame(g.id)}
                  className="px-3 py-1 rounded bg-rose-500/20 text-rose-300 font-bold"
                >
                  Force Abort
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "puzzles" && (
        <div className="arena-card p-5 max-w-xl space-y-3 text-xs">
          <h2 className="text-sm font-bold flex items-center gap-1.5 text-amber-300">
            <Plus className="w-4 h-4" /> Add Verified Legal Chess Puzzle
          </h2>
          <form onSubmit={createPuzzle} className="space-y-3">
            <input
              type="text"
              required
              value={pTitle}
              onChange={(e) => setPTitle(e.target.value)}
              placeholder="Puzzle Title"
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
            />
            <input
              type="text"
              required
              value={pFen}
              onChange={(e) => setPFen(e.target.value)}
              placeholder="FEN"
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
            />
            <input
              type="text"
              required
              value={pMoves}
              onChange={(e) => setPMoves(e.target.value)}
              placeholder="Space-separated UCI moves (e.g. e1e8)"
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 font-mono text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={pRating}
                onChange={(e) => setPRating(Number(e.target.value))}
                className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />
              <input
                type="text"
                value={pThemes}
                onChange={(e) => setPThemes(e.target.value)}
                placeholder="Themes CSV"
                className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />
            </div>
            <button type="submit" className="btn-gold px-4 py-2 rounded-lg">
              Validate & Publish Puzzle
            </button>
          </form>
        </div>
      )}

      {tab === "reports" && (
        <div className="arena-card p-5 space-y-2.5 text-xs">
          <h2 className="text-sm font-bold text-amber-300">User Reports Queue</h2>
          {reports.length === 0 ? (
            <p className="text-slate-400 py-6 text-center">No open player reports.</p>
          ) : (
            reports.map((r) => (
              <div
                key={r.id}
                className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between"
              >
                <div>
                  <strong>{r.reported_user}</strong> reported by {r.reporter} — {r.reason} ({r.status})
                </div>
                {r.status === "OPEN" && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void resolveReport(r.id, true)}
                      className="px-2.5 py-1 rounded bg-rose-500/20 text-rose-300 font-bold"
                    >
                      Ban User
                    </button>
                    <button
                      type="button"
                      onClick={() => void resolveReport(r.id, false)}
                      className="px-2.5 py-1 rounded bg-slate-800 text-slate-300"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === "audit" && (
        <div className="arena-card p-5 space-y-2 max-h-96 overflow-y-auto text-xs font-mono">
          {auditLogs.map((l) => (
            <div key={l.id} className="p-2 rounded bg-slate-900/80 flex justify-between">
              <span>
                [{l.action}] {l.target_type}:{l.target_id?.slice(0, 12)}
              </span>
              <span className="text-slate-500">{l.created_at}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
