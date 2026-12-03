"use client";

import React, { useEffect, useState } from "react";
import { BookOpenCheck, CheckCircle2, ChevronRight, GraduationCap, Lightbulb, RotateCcw } from "lucide-react";
import InteractiveBoard from "@/components/InteractiveBoard";
import { playChessSound } from "@/lib/themes";

interface Lesson {
  id: string;
  title: string;
  piece: string;
  summary: string;
  instruction: string;
  fen: string;
  targetUci: string;
  hintFrom: string;
  hintTo: string;
  successNote: string;
}

const LESSONS: Lesson[] = [
  {
    id: "pawn",
    title: "1. The Pawn — First Step",
    piece: "♙ Pawn",
    summary: "Pawns march straight forward 1 square at a time — or 2 squares on their very first move from the starting rank.",
    instruction: "Advance your e2 pawn two squares forward to e4 to claim the center!",
    fen: "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1",
    targetUci: "e2e4",
    hintFrom: "e2",
    hintTo: "e4",
    successNote: "Great! 1. e4 is the most popular opening move in chess history.",
  },
  {
    id: "rook",
    title: "2. The Rook — Ranks & Files",
    piece: "♖ Rook",
    summary: "Rooks slide any number of unobstructed squares horizontally (ranks) or vertically (files).",
    instruction: "Slide your Rook from a1 all the way up the open a-file to a8!",
    fen: "4k3/8/8/8/8/8/8/R3K3 w - - 0 1",
    targetUci: "a1a8",
    hintFrom: "a1",
    hintTo: "a8",
    successNote: "Well done! Rooks love open files with no pawns in the way.",
  },
  {
    id: "bishop",
    title: "3. The Bishop — Diagonal Sniper",
    piece: "♗ Bishop",
    summary: "Bishops glide diagonally any distance, always staying on the same color square they started on.",
    instruction: "Move your light-squared Bishop from c1 to g5!",
    fen: "4k3/8/8/8/8/8/8/2B1K3 w - - 0 1",
    targetUci: "c1g5",
    hintFrom: "c1",
    hintTo: "g5",
    successNote: "Nice! Long open diagonals make Bishops powerful attackers.",
  },
  {
    id: "knight",
    title: "4. The Knight — The L-Shape Jump",
    piece: "♘ Knight",
    summary: "Knights move in an 'L' shape (2 squares in one direction, then 1 square perpendicular) and are the ONLY piece that can jump over other pieces.",
    instruction: "Jump your Knight from g1 over your pawns to f3!",
    fen: "4k3/8/8/8/8/8/5PPP/4K1NR w - - 0 1",
    targetUci: "g1f3",
    hintFrom: "g1",
    hintTo: "f3",
    successNote: "Awesome! Knights thrive near the center of the board.",
  },
  {
    id: "queen",
    title: "5. The Queen — Ultimate Power",
    piece: "♕ Queen",
    summary: "The Queen combines the powers of a Rook and a Bishop — moving straight or diagonally any distance.",
    instruction: "Capture the undefended Black Rook on h7 with your Queen on d3!",
    fen: "4k3/7r/8/8/8/3Q4/8/4K3 w - - 0 1",
    targetUci: "d3h7",
    hintFrom: "d3",
    hintTo: "h7",
    successNote: "Clean capture! Always watch for undefended pieces along diagonals.",
  },
  {
    id: "castling",
    title: "6. King Safety & Castling",
    piece: "♔ King",
    summary: "Castling moves your King 2 squares toward a Rook and jumps the Rook to the other side — tucking your King into safety in one move.",
    instruction: "Castle kingside by moving your King from e1 to g1!",
    fen: "4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1",
    targetUci: "e1g1",
    hintFrom: "e1",
    hintTo: "g1",
    successNote: "O-O! Your King is safe behind the pawns and your Rook is activated.",
  },
  {
    id: "checkmate",
    title: "7. Delivering Checkmate",
    piece: "♛ Checkmate",
    summary: "Checkmate happens when the opponent's King is in check and has NO legal move to escape, block, or capture the attacker.",
    instruction: "Deliver checkmate in 1 move by playing your Queen from h5 to f7!",
    fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
    targetUci: "h5f7",
    hintFrom: "h5",
    hintTo: "f7",
    successNote: "Checkmate! Qxf7# is the classic Scholar's Mate.",
  },
  {
    id: "fork",
    title: "8. First Tactic — The Royal Fork",
    piece: "♞ Fork",
    summary: "A fork attacks two or more valuable pieces at the same time. Knights are masters of the fork!",
    instruction: "Jump your Knight from d5 to c7 to attack both the Black King and Rook simultaneously!",
    fen: "r3k3/ppp2ppp/8/3N4/8/8/PPP2PPP/4K2R w Kq - 0 1",
    targetUci: "d5c7",
    hintFrom: "d5",
    hintTo: "c7",
    successNote: "Nc7+! That's a Royal Fork — Black must move the King and you win the Rook on a8.",
  },
];

const STORAGE_KEY = "gma_learn_completed_v1";

export default function LearnChessPage() {
  const [idx, setIdx] = useState(0);
  const [fen, setFen] = useState(LESSONS[0].fen);
  const [completed, setCompleted] = useState<string[]>([]);
  const [showHint, setShowHint] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setCompleted(parsed);
      }
    } catch {
      // ignore
    }
  }, []);

  const lesson = LESSONS[idx];

  const selectLesson = (nextIdx: number) => {
    setIdx(nextIdx);
    setFen(LESSONS[nextIdx].fen);
    setShowHint(false);
    setFeedback(null);
  };

  const handleMove = (uci: string, _san: string, fenAfter: string) => {
    if (uci === lesson.targetUci) {
      setFen(fenAfter);
      playChessSound("gameover");
      setFeedback({ ok: true, text: lesson.successNote });
      if (!completed.includes(lesson.id)) {
        const updated = [...completed, lesson.id];
        setCompleted(updated);
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }
      }
      return true;
    }
    playChessSound("check");
    setFeedback({
      ok: false,
      text: `Legal move, but not the lesson goal! ${lesson.instruction}`,
    });
    return false;
  };

  const progressPct = Math.round((completed.length / LESSONS.length) * 100);

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      {/* Left: Interactive Lesson Board */}
      <div className="lg:col-span-7 arena-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-mono text-amber-300 uppercase">{lesson.piece}</div>
            <h1 className="text-xl font-extrabold flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-amber-400" /> {lesson.title}
            </h1>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowHint(!showHint)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-amber-500/40 text-xs text-amber-300 flex items-center gap-1"
            >
              <Lightbulb className="w-3.5 h-3.5" /> {showHint ? "Hide Hint" : "Show Hint"}
            </button>
            <button
              type="button"
              onClick={() => selectLesson(idx)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-300 leading-relaxed">{lesson.summary}</p>

        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs font-semibold text-amber-200">
          Goal: {lesson.instruction}
        </div>

        <InteractiveBoard
          fen={fen}
          disabled={Boolean(feedback?.ok)}
          hintSquares={showHint ? { from: lesson.hintFrom, to: lesson.hintTo } : null}
          onMove={handleMove}
        />

        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 ${
              feedback.ok
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                : "bg-rose-500/15 border-rose-500/40 text-rose-200"
            }`}
          >
            <span>{feedback.text}</span>
            {feedback.ok && idx < LESSONS.length - 1 && (
              <button
                type="button"
                onClick={() => selectLesson(idx + 1)}
                className="btn-gold px-3.5 py-1.5 rounded-lg shrink-0 flex items-center gap-1"
              >
                Next Lesson <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right: Step-by-Step Curriculum */}
      <div className="lg:col-span-5 arena-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold flex items-center gap-2 text-amber-300">
            <BookOpenCheck className="w-4 h-4" /> Beginner Curriculum
          </h2>
          <span className="text-xs font-mono text-amber-300">
            {completed.length}/{LESSONS.length} ({progressPct}%)
          </span>
        </div>

        <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="space-y-2">
          {LESSONS.map((item, i) => {
            const done = completed.includes(item.id);
            const active = i === idx;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectLesson(i)}
                className={`w-full p-3 rounded-xl border text-left text-xs flex items-center justify-between transition ${
                  active
                    ? "bg-amber-500/15 border-amber-400/60 text-white"
                    : "bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700"
                }`}
              >
                <div>
                  <div className="font-bold">{item.title}</div>
                  <div className="text-[11px] text-slate-400">{item.piece}</div>
                </div>
                {done && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
