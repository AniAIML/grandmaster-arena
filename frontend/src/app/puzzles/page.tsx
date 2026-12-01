"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Flame, Lightbulb, Puzzle as PuzzleIcon, XCircle } from "lucide-react";
import InteractiveBoard from "@/components/InteractiveBoard";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { playChessSound } from "@/lib/themes";

const THEMES = ["all", "checkmate", "fork", "pin", "skewer", "sacrifice", "backrank", "endgame"];
const DIFFS = ["ALL", "EASY", "MEDIUM", "HARD", "MASTER"];

export default function PuzzlesArenaPage() {
  const { user, refreshUser } = useAuth();
  const [puzzles, setPuzzles] = useState<any[]>([]);
  const [activePuzzle, setActivePuzzle] = useState<any | null>(null);
  const [fen, setFen] = useState("");
  const [moveIndex, setMoveIndex] = useState(0);
  const [playedUcis, setPlayedUcis] = useState<string[]>([]);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [hintSquares, setHintSquares] = useState<{ from?: string; to?: string } | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "info" | "ok" | "err"; text: string } | null>(null);
  const [solved, setSolved] = useState(false);
  const [startedAt, setStartedAt] = useState<number>(Date.now());
  const [themeFilter, setThemeFilter] = useState("all");
  const [diffFilter, setDiffFilter] = useState("ALL");
  const [history, setHistory] = useState<any[]>([]);

  const loadList = async (theme = themeFilter, diff = diffFilter) => {
    try {
      const res = await apiFetch<{ puzzles: any[] }>(
        `/api/puzzles/list?theme=${encodeURIComponent(theme)}&difficulty=${encodeURIComponent(diff)}`
      );
      setPuzzles(res.puzzles || []);
      if (res.puzzles?.length && !activePuzzle) {
        selectPuzzle(res.puzzles[0]);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadList();
    if (user) {
      apiFetch("/api/puzzles/history")
        .then((d) => setHistory(d.attempts || []))
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const selectPuzzle = (p: any) => {
    setActivePuzzle(p);
    setFen(p.fen);
    setMoveIndex(0);
    setPlayedUcis([]);
    setHintsUsed(0);
    setHintSquares(null);
    setSolved(false);
    setStartedAt(Date.now());
    setFeedback({
      kind: "info",
      text: `Find the best continuation for ${p.side_to_move === "w" ? "White" : "Black"}!`,
    });
  };

  const handleMove = async (uci: string) => {
    if (!activePuzzle || solved) return false;
    setHintSquares(null);
    try {
      const res = await apiFetch<any>(`/api/puzzles/${activePuzzle.id}/validate-move`, {
        method: "POST",
        body: JSON.stringify({ fen, move_index: moveIndex, move_uci: uci }),
      });

      if (!res.correct) {
        playChessSound("check");
        setFeedback({ kind: "err", text: res.message || "Incorrect move — try again!" });
        if (user) {
          void apiFetch(`/api/puzzles/${activePuzzle.id}/attempt`, {
            method: "POST",
            body: JSON.stringify({
              solved: false,
              moves_played_uci: [...playedUcis, uci],
              hints_used: hintsUsed,
              time_spent_ms: Date.now() - startedAt,
            }),
          }).then(() => refreshUser());
        }
        return false;
      }

      const nextPlayed = [...playedUcis, uci];
      if (res.opponent_reply) {
        nextPlayed.push(res.opponent_reply.uci);
        setMoveIndex(res.opponent_reply.next_index);
      } else {
        setMoveIndex(moveIndex + 1);
      }
      setPlayedUcis(nextPlayed);
      setFen(res.fen_after);

      if (res.completed) {
        setSolved(true);
        playChessSound("gameover");
        if (user) {
          const att = await apiFetch<any>(`/api/puzzles/${activePuzzle.id}/attempt`, {
            method: "POST",
            body: JSON.stringify({
              solved: true,
              moves_played_uci: nextPlayed,
              hints_used: hintsUsed,
              time_spent_ms: Date.now() - startedAt,
            }),
          });
          await refreshUser();
          const h = await apiFetch("/api/puzzles/history");
          setHistory(h.attempts || []);
          setFeedback({
            kind: "ok",
            text: `Puzzle Solved! Rating ${att.rating_delta >= 0 ? "+" : ""}${att.rating_delta} → ${att.rating_after} (Streak: ${att.streak_days}d)`,
          });
        } else {
          setFeedback({
            kind: "ok",
            text: "Brilliant! Puzzle Solved — sign in to earn Glicko-2 puzzle rating & streaks.",
          });
        }
      } else {
        playChessSound("move");
        setFeedback({
          kind: "info",
          text: `Correct (${res.san})! Opponent replied ${res.opponent_reply?.san || ""} — keep going!`,
        });
      }
      return true;
    } catch (err: any) {
      setFeedback({ kind: "err", text: err.message });
      return false;
    }
  };

  const requestHint = () => {
    if (!activePuzzle || solved) return;
    const expected = activePuzzle.moves_uci?.[moveIndex];
    if (!expected) return;
    const nextCount = hintsUsed + 1;
    setHintsUsed(nextCount);
    if (nextCount === 1) {
      setHintSquares({ from: expected.slice(0, 2) });
      setFeedback({ kind: "info", text: `Hint 1: Move the piece highlighted on ${expected.slice(0, 2)}.` });
    } else {
      setHintSquares({ from: expected.slice(0, 2), to: expected.slice(2, 4) });
      setFeedback({
        kind: "info",
        text: `Hint 2: Play ${expected.slice(0, 2)} → ${expected.slice(2, 4)}.`,
      });
    }
  };

  const nextPuzzle = () => {
    if (!puzzles.length || !activePuzzle) return;
    const idx = puzzles.findIndex((p) => p.id === activePuzzle.id);
    const next = puzzles[(idx + 1) % puzzles.length];
    selectPuzzle(next);
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 arena-card p-5 space-y-4">
        {activePuzzle ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <PuzzleIcon className="w-5 h-5 text-amber-400" />
                  <h1 className="text-lg font-extrabold">{activePuzzle.title}</h1>
                  {activePuzzle.is_daily && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-extrabold uppercase">
                      Daily
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-400">
                  Rating ★ {activePuzzle.rating} · {activePuzzle.difficulty} · Themes:{" "}
                  {activePuzzle.themes.join(", ")}
                </div>
              </div>
              {user && (
                <div className="flex items-center gap-2 text-xs font-mono">
                  <span className="px-2.5 py-1 rounded bg-slate-900 border border-slate-800 text-amber-300">
                    Your Puzzle ★ {Math.round(user.ratings?.puzzle?.rating || 1200)}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-orange-500/15 text-orange-300 flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5" /> {user.profile.streak_days}d
                  </span>
                </div>
              )}
            </div>

            <InteractiveBoard
              fen={fen}
              orientation={activePuzzle.side_to_move === "b" ? "black" : "white"}
              disabled={solved}
              hintSquares={hintSquares}
              onMove={handleMove}
            />

            {feedback && (
              <div
                className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
                  feedback.kind === "ok"
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                    : feedback.kind === "err"
                      ? "bg-rose-500/15 border-rose-500/40 text-rose-200"
                      : "bg-amber-500/10 border-amber-500/30 text-amber-200"
                }`}
              >
                <span className="flex items-center gap-2">
                  {feedback.kind === "ok" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : feedback.kind === "err" ? (
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  ) : null}
                  {feedback.text}
                </span>
                <div className="flex gap-2 shrink-0">
                  {!solved && (
                    <button
                      type="button"
                      onClick={requestHint}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 flex items-center gap-1"
                    >
                      <Lightbulb className="w-3.5 h-3.5" /> Hint
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={nextPuzzle}
                    className="btn-gold px-3 py-1.5 rounded-lg"
                  >
                    Next Puzzle →
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="py-20 text-center text-sm text-slate-400">Loading tactical puzzles…</div>
        )}
      </div>

      {/* Filters, Catalog & Attempt History */}
      <div className="lg:col-span-5 space-y-5">
        <div className="arena-card p-5 space-y-3.5">
          <h2 className="text-sm font-bold text-amber-300">Filter Tactical Motifs</h2>
          <div className="flex flex-wrap gap-1.5">
            {THEMES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setThemeFilter(t);
                  void loadList(t, diffFilter);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs capitalize ${
                  themeFilter === t
                    ? "bg-amber-500 text-slate-950 font-bold"
                    : "bg-slate-900 text-slate-300 border border-slate-800"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {DIFFS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setDiffFilter(d);
                  void loadList(themeFilter, d);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                  diffFilter === d
                    ? "bg-amber-500/25 text-amber-300 border border-amber-400/50"
                    : "bg-slate-900 text-slate-400 border border-slate-800"
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          <div className="max-h-64 overflow-y-auto space-y-1.5 pt-1">
            {puzzles.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => selectPuzzle(p)}
                className={`w-full p-2.5 rounded-xl text-left text-xs flex items-center justify-between border transition ${
                  activePuzzle?.id === p.id
                    ? "bg-amber-500/15 border-amber-400/50 text-white"
                    : "bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700"
                }`}
              >
                <div>
                  <div className="font-semibold">
                    {p.solved_by_me ? "✓ " : ""}
                    {p.title}
                  </div>
                  <div className="text-[11px] text-slate-400">{p.themes.join(" · ")}</div>
                </div>
                <span className="font-mono text-amber-300">★ {p.rating}</span>
              </button>
            ))}
          </div>
        </div>

        {history.length > 0 && (
          <div className="arena-card p-5 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Recent Training History
            </h3>
            <div className="max-h-48 overflow-y-auto space-y-1.5 text-xs">
              {history.slice(0, 8).map((a) => (
                <div
                  key={a.id}
                  className="p-2 rounded-lg bg-slate-900/70 flex items-center justify-between"
                >
                  <span className="truncate">{a.puzzle_title}</span>
                  <span
                    className={`font-mono font-bold ${
                      a.solved ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {a.solved ? "SOLVED" : "RETRY"} ({a.rating_delta >= 0 ? `+${a.rating_delta}` : a.rating_delta})
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
