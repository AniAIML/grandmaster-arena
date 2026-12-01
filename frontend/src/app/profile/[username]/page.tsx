"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Award, Flag, Save, Swords, UserPlus } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { apiFetch } from "@/lib/api";
import { BOARD_THEMES, PIECE_THEMES } from "@/lib/themes";

export default function PlayerProfilePage() {
  const params = useParams<{ username: string }>();
  const username = params.username;
  const router = useRouter();
  const { user: viewer, refreshUser } = useAuth();
  const { boardTheme, setBoardTheme, pieceTheme, setPieceTheme } = useTheme();

  const [profileData, setProfileData] = useState<any | null>(null);
  const [bioInput, setBioInput] = useState("");
  const [displayInput, setDisplayInput] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    apiFetch(`/api/users/${encodeURIComponent(username)}`)
      .then((d) => {
        setProfileData(d.user);
        setBioInput(d.user.profile?.bio || "");
        setDisplayInput(d.user.profile?.display_name || d.user.username);
      })
      .catch(() => setProfileData(null));
  }, [username]);

  if (!profileData) {
    return <div className="py-20 text-center text-sm text-slate-400">Loading contender profile…</div>;
  }

  const isMe = viewer && viewer.id === profileData.id;

  const saveMyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      await apiFetch("/api/auth/profile", {
        method: "PATCH",
        body: JSON.stringify({
          display_name: displayInput,
          bio: bioInput,
          board_theme: boardTheme,
          piece_theme: pieceTheme,
        }),
      });
      await refreshUser();
      setStatusMsg("Profile & Arena theme preferences saved!");
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const addFriend = async () => {
    try {
      await apiFetch("/api/users/friends/request", {
        method: "POST",
        body: JSON.stringify({ username: profileData.username }),
      });
      setStatusMsg("Friend request sent!");
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const challengePlayer = async () => {
    try {
      const res = await apiFetch<{ game_id: string }>(
        `/api/games/challenge/${encodeURIComponent(profileData.username)}`,
        {
          method: "POST",
          body: JSON.stringify({ time_control: "3+2", rated: true }),
        }
      );
      router.push(`/play/${res.game_id}`);
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const reportPlayer = async () => {
    try {
      await apiFetch("/api/users/reports", {
        method: "POST",
        body: JSON.stringify({
          reported_username: profileData.username,
          reason: "Fair-play review request",
          details: "Submitted from public profile",
        }),
      });
      setStatusMsg("Fair-play report submitted to Admin moderators.");
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const blitzHist = profileData.ratings?.blitz?.history || [];

  return (
    <div className="space-y-6">
      <div className="arena-card p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            {profileData.profile?.title && (
              <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-black text-xs">
                {profileData.profile.title}
              </span>
            )}
            <h1 className="text-2xl font-extrabold">{profileData.profile?.display_name}</h1>
            <span className="text-xs font-mono text-slate-400">@{profileData.username}</span>
          </div>
          {profileData.profile?.bio && (
            <p className="text-xs text-slate-300 mt-1.5 max-w-xl">{profileData.profile.bio}</p>
          )}
          <div className="text-xs text-slate-400 mt-1">
            Total Record: {profileData.profile?.wins}W · {profileData.profile?.losses}L ·{" "}
            {profileData.profile?.draws}D
          </div>
        </div>

        {!isMe && viewer && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void challengePlayer()}
              className="btn-gold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5"
            >
              <Swords className="w-4 h-4" /> Challenge 3+2
            </button>
            <button
              type="button"
              onClick={() => void addFriend()}
              className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs font-semibold text-amber-200 flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" /> Add Friend
            </button>
            <button
              type="button"
              onClick={() => void reportPlayer()}
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-rose-300"
              title="Report player"
            >
              <Flag className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200">
          {statusMsg}
        </div>
      )}

      {/* Ratings Grid */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5">
        {(["bullet", "blitz", "rapid", "classical", "puzzle"] as const).map((cat) => {
          const r = profileData.ratings?.[cat];
          return (
            <div key={cat} className="arena-card p-4">
              <div className="text-xs uppercase text-slate-400 font-semibold">{cat}</div>
              <div className="text-2xl font-black font-mono text-amber-300 mt-0.5">
                {r ? Math.round(r.rating) : 1200}
              </div>
              <div className="text-[11px] text-slate-500">Peak {r ? Math.round(r.peak_rating) : 1200}</div>
            </div>
          );
        })}
      </div>

      {/* Rating History Chart */}
      {blitzHist.length > 1 && (
        <div className="arena-card p-5 space-y-2">
          <h2 className="text-sm font-bold text-amber-300">Blitz Rating Progression</h2>
          <svg viewBox="0 0 400 80" className="w-full h-24 bg-slate-950 rounded-lg border border-slate-800 p-2">
            <polyline
              fill="none"
              stroke="#D4AF37"
              strokeWidth="2.5"
              points={blitzHist
                .map((pt: any, i: number) => {
                  const vals = blitzHist.map((x: any) => x.rating);
                  const minR = Math.min(...vals) - 25;
                  const maxR = Math.max(...vals) + 25;
                  const x = (i / Math.max(1, blitzHist.length - 1)) * 380 + 10;
                  const y = 72 - ((pt.rating - minR) / Math.max(1, maxR - minR)) * 64;
                  return `${x},${y}`;
                })
                .join(" ")}
            />
          </svg>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Achievements */}
        <div className="lg:col-span-6 arena-card p-5 space-y-3.5">
          <h2 className="text-sm font-bold flex items-center gap-2 text-amber-300">
            <Award className="w-4 h-4" /> Arena Achievements
          </h2>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {(profileData.achievements || []).map((a: any) => (
              <div
                key={a.code}
                className={`p-3 rounded-xl border text-xs ${
                  a.unlocked
                    ? "bg-amber-500/15 border-amber-400/50 text-amber-100"
                    : "bg-slate-900/50 border-slate-800 text-slate-500"
                }`}
              >
                <div className="font-bold flex justify-between">
                  <span>{a.name}</span>
                  <span className="font-mono">+{a.xp_points} XP</span>
                </div>
                <p className="text-[11px] mt-1 opacity-85">{a.description}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Profile Settings (if own profile) or Recent Games */}
        <div className="lg:col-span-6 arena-card p-5 space-y-4">
          {isMe ? (
            <>
              <h2 className="text-sm font-bold text-amber-300">Customize Profile & Board Themes</h2>
              <form onSubmit={saveMyProfile} className="space-y-3 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">Display Name</label>
                  <input
                    type="text"
                    value={displayInput}
                    onChange={(e) => setDisplayInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Bio</label>
                  <textarea
                    rows={2}
                    value={bioInput}
                    onChange={(e) => setBioInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1">Board Theme</label>
                    <select
                      value={boardTheme}
                      onChange={(e) => setBoardTheme(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    >
                      {Object.values(BOARD_THEMES).map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Piece Style</label>
                    <select
                      value={pieceTheme}
                      onChange={(e) => setPieceTheme(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    >
                      {Object.values(PIECE_THEMES).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  className="btn-gold px-4 py-2 rounded-lg flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" /> Save Preferences
                </button>
              </form>
            </>
          ) : (
            <>
              <h2 className="text-sm font-bold text-amber-300">Recent Matches</h2>
              <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
                {(profileData.recent_games || []).map((g: any) => (
                  <Link
                    key={g.id}
                    href={`/analysis/${g.id}`}
                    className="block p-3 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800"
                  >
                    <div className="font-bold">
                      {g.white_player?.username || "White"} vs {g.black_player?.username || "Black"}
                    </div>
                    <div className="text-slate-400 text-[11px]">
                      {g.time_control} · Result {g.result}
                    </div>
                  </Link>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
