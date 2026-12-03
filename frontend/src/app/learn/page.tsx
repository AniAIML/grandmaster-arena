"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Check,
  ChevronLeft,
  ChevronsRight,
  Lightbulb,
  RotateCcw,
} from "lucide-react";
import InteractiveBoard from "@/components/InteractiveBoard";
import { playChessSound } from "@/lib/themes";

type LessonCategory = "MOVES" | "BASIC CONCEPTS" | "CHECK";

interface Lesson {
  id: string;
  category: LessonCategory;
  shortTitle: string;
  icon: string;
  cardTitle: string;
  explanation: string;
  fen: string;
  acceptedUcis: string[];
  hintFrom: string;
  hintTo: string;
  dangerSquares?: string[];
  successText: string;
}

const LESSONS: Lesson[] = [
  // MOVES (6 Piece Cards matching Screenshot #5)
  {
    id: "pawn",
    category: "MOVES",
    shortTitle: "Pawn",
    icon: "♙",
    cardTitle: "The Pawn",
    explanation:
      "Pawns move straight forward one square, or two squares on their very first move. Advance your e2 pawn to e4!",
    fen: "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1",
    acceptedUcis: ["e2e4"],
    hintFrom: "e2",
    hintTo: "e4",
    successText: "Awesome! 1. e4 claims the center right away.",
  },
  {
    id: "knight",
    category: "MOVES",
    shortTitle: "Knight",
    icon: "♘",
    cardTitle: "The Knight",
    explanation:
      "The Knight jumps in an 'L' shape (two squares one way, then one square sideways) and leaps right over other pieces. Jump from g1 to f3!",
    fen: "4k3/8/8/8/8/8/5PPP/4K1NR w - - 0 1",
    acceptedUcis: ["g1f3"],
    hintFrom: "g1",
    hintTo: "f3",
    successText: "Great jump! Knights are the only pieces that leap over obstacles.",
  },
  {
    id: "bishop",
    category: "MOVES",
    shortTitle: "Bishop",
    icon: "♗",
    cardTitle: "The Bishop",
    explanation:
      "Bishops glide diagonally any number of open squares while staying on the same color. Slide your Bishop from c1 to g5!",
    fen: "4k3/8/8/8/8/8/8/2B1K3 w - - 0 1",
    acceptedUcis: ["c1g5"],
    hintFrom: "c1",
    hintTo: "g5",
    successText: "Sharp diagonal control! Bishops rule long open diagonals.",
  },
  {
    id: "rook",
    category: "MOVES",
    shortTitle: "Rook",
    icon: "♖",
    cardTitle: "The Rook",
    explanation:
      "Rooks power straight along horizontal ranks and vertical files as far as the path is clear. Slide your Rook from a1 to a8!",
    fen: "4k3/8/8/8/8/8/8/R3K3 w - - 0 1",
    acceptedUcis: ["a1a8"],
    hintFrom: "a1",
    hintTo: "a8",
    successText: "Commanding! Rooks dominate open files and the 7th/8th ranks.",
  },
  {
    id: "queen",
    category: "MOVES",
    shortTitle: "Queen",
    icon: "♕",
    cardTitle: "The Queen",
    explanation:
      "The Queen is your strongest piece, combining Rook + Bishop power in straight lines or diagonals. Move your Queen from d1 to h5!",
    fen: "4k3/8/8/8/8/8/8/3QK3 w - - 0 1",
    acceptedUcis: ["d1h5"],
    hintFrom: "d1",
    hintTo: "h5",
    successText: "Brilliant! Protect your Queen carefully — she is worth 9 points.",
  },
  {
    id: "king",
    category: "MOVES",
    shortTitle: "King",
    icon: "♔",
    cardTitle: "The King",
    explanation:
      "The King steps one square in any direction, but may never step onto an attacked square. Step your King forward from e1 to e2!",
    fen: "4k3/8/8/8/8/8/8/4K3 w - - 0 1",
    acceptedUcis: ["e1e2"],
    hintFrom: "e1",
    hintTo: "e2",
    successText: "Well done! Keep your King safe early, then activate him in the endgame.",
  },

  // BASIC CONCEPTS (Matching Screenshot #5 green pill buttons)
  {
    id: "capturing",
    category: "BASIC CONCEPTS",
    shortTitle: "Capturing",
    icon: "⚔️",
    cardTitle: "Capturing Opponent Pieces",
    explanation:
      "Pawns capture one square diagonally forward! Capture the undefended Black Knight on d5 using your e4 pawn.",
    fen: "4k3/8/8/3n4/4P3/8/8/4K3 w - - 0 1",
    acceptedUcis: ["e4d5"],
    hintFrom: "e4",
    hintTo: "d5",
    successText: "Clean capture! Trading a 1-point pawn for a 3-point Knight wins material.",
  },
  {
    id: "castling",
    category: "BASIC CONCEPTS",
    shortTitle: "Castling & Safety",
    icon: "🏰",
    cardTitle: "Castling Your King",
    explanation:
      "Castling moves your King two squares toward a Rook and swings the Rook to the other side in one turn. Move your King e1 → g1!",
    fen: "4k3/8/8/8/8/8/5PPP/4K2R w K - 0 1",
    acceptedUcis: ["e1g1"],
    hintFrom: "e1",
    hintTo: "g1",
    successText: "O-O! Your King is safely tucked behind a pawn shield.",
  },
  {
    id: "promotion",
    category: "BASIC CONCEPTS",
    shortTitle: "Pawn Promotion",
    icon: "👑",
    cardTitle: "Promoting a Pawn",
    explanation:
      "When a pawn reaches the 8th rank, it transforms into a Queen, Rook, Bishop, or Knight! Push a7 → a8 and choose Queen.",
    fen: "4k3/P7/8/8/8/8/8/4K3 w - - 0 1",
    acceptedUcis: ["a7a8q"],
    hintFrom: "a7",
    hintTo: "a8",
    successText: "New Queen crowned on a8! Every endgame pawn is a future Queen.",
  },

  // CHECK & TACTICS (Matching Screenshot #1, #5, #6!)
  {
    id: "giving_check",
    category: "CHECK",
    shortTitle: "Check",
    icon: "⚡",
    cardTitle: "Putting the King in Check",
    explanation:
      "A Check directly attacks the enemy King, forcing your opponent to respond immediately. Move your Rook e1 → e8 to give check!",
    fen: "2k5/8/8/8/8/8/8/4R1K1 w - - 0 1",
    acceptedUcis: ["e1e8"],
    hintFrom: "e1",
    hintTo: "e8",
    successText: "Re8+! Direct attack on the King.",
  },
  {
    id: "getting_out_of_check",
    category: "CHECK",
    shortTitle: "Getting Out of Check",
    icon: "🛡️",
    cardTitle: "Getting out of check",
    explanation:
      "Move the King out of check, capture the checking piece, or block the check using another piece, unless that piece is blocking another check.",
    fen: "2k5/8/8/2P5/7q/8/4N1P1/5Q1K w - - 0 1",
    acceptedUcis: ["h1g1", "e2g3"],
    hintFrom: "h1",
    hintTo: "g1",
    dangerSquares: ["h4", "h1"],
    successText: "Safe! You resolved the Queen's check on the h-file.",
  },
  {
    id: "checkmate",
    category: "CHECK",
    shortTitle: "Checkmate & Royal Fork",
    icon: "🏆",
    cardTitle: "Delivering Checkmate",
    explanation:
      "Checkmate wins the game immediately when the enemy King is in check and has zero legal escapes. Play Queen h5 → f7#!",
    fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
    acceptedUcis: ["h5f7"],
    hintFrom: "h5",
    hintTo: "f7",
    successText: "Checkmate! Qxf7# wins on the spot — you completed all 12 lessons!",
  },
];

const STORAGE_KEY = "gma_learn_completed_v2";

export default function LearnChessPage() {
  // null = Categorized Lesson Grid (Screenshot #5), number = Focused Tutorial Board (Screenshot #1/#6)
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [fen, setFen] = useState<string>(LESSONS[0].fen);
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

  const openLesson = (index: number) => {
    setActiveIdx(index);
    setFen(LESSONS[index].fen);
    setShowHint(false);
    setFeedback(null);
  };

  // VIEW 1: CATEGORIZED LESSON SELECTOR (Matches Screenshot #5)
  if (activeIdx === null) {
    const moveLessons = LESSONS.map((l, i) => ({ l, i })).filter((x) => x.l.category === "MOVES");
    const conceptLessons = LESSONS.map((l, i) => ({ l, i })).filter(
      (x) => x.l.category === "BASIC CONCEPTS"
    );
    const checkLessons = LESSONS.map((l, i) => ({ l, i })).filter((x) => x.l.category === "CHECK");

    return (
      <div className="max-w-2xl w-full mx-auto space-y-5 pb-6 select-none">
        {/* Top Back + Title Row */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <Link
            href="/"
            className="w-10 h-10 rounded-xl royal-wood-slot flex items-center justify-center text-amber-300 hover:scale-105 transition"
          >
            <ChevronLeft className="w-6 h-6" />
          </Link>
          <h1 className="text-base sm:text-lg font-black tracking-[0.12em] text-white uppercase text-center">
            SELECT A LESSON TO LEARN
          </h1>
          <span className="text-xs font-mono font-extrabold text-amber-300 px-2.5 py-1 rounded-lg bg-black/40 border border-amber-400/35">
            {completed.length}/{LESSONS.length}
          </span>
        </div>

        {/* SECTION 1: MOVES (2-Column Wooden Piece Cards with Checkboxes) */}
        <section className="royal-wood-panel rounded-2xl p-4 sm:p-5 space-y-3.5">
          <h2 className="text-center text-sm sm:text-base font-black tracking-[0.16em] text-white uppercase">
            MOVES
          </h2>
          <div className="grid grid-cols-2 gap-3">
            {moveLessons.map(({ l, i }) => {
              const done = completed.includes(l.id);
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => openLesson(i)}
                  className="royal-wood-slot rounded-xl px-3 py-3 flex items-center justify-between gap-2 text-left transition"
                >
                  <span className="text-2xl sm:text-3xl leading-none drop-shadow text-amber-100">
                    {l.icon}
                  </span>
                  <span className="flex-1 font-extrabold text-xs sm:text-sm text-white truncate">
                    {l.shortTitle}
                  </span>
                  <span
                    className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${
                      done
                        ? "bg-emerald-500 border-emerald-300 text-slate-950"
                        : "bg-black/40 border-amber-500/40"
                    }`}
                  >
                    {done && <Check className="w-4 h-4 stroke-[3]" />}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* SECTION 2: BASIC CONCEPTS (Glossy Green Buttons + Checkbox) */}
        <section className="royal-wood-panel rounded-2xl p-4 sm:p-5 space-y-3.5">
          <h2 className="text-center text-sm sm:text-base font-black tracking-[0.16em] text-white uppercase">
            BASIC CONCEPTS
          </h2>
          <div className="space-y-3 max-w-md mx-auto">
            {conceptLessons.map(({ l, i }) => {
              const done = completed.includes(l.id);
              return (
                <div key={l.id} className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openLesson(i)}
                    className="flex-1 py-3 px-4 rounded-xl arcade-btn-green text-white font-black text-sm tracking-wide"
                  >
                    {l.shortTitle}
                  </button>
                  <span
                    className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 ${
                      done
                        ? "bg-emerald-500 border-emerald-300 text-slate-950"
                        : "bg-black/40 border-amber-500/40"
                    }`}
                  >
                    {done && <Check className="w-4 h-4 stroke-[3]" />}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* SECTION 3: CHECK & CHECKMATE */}
        <section className="royal-wood-panel rounded-2xl p-4 sm:p-5 space-y-3.5">
          <h2 className="text-center text-sm sm:text-base font-black tracking-[0.16em] text-white uppercase">
            CHECK
          </h2>
          <div className="space-y-3 max-w-md mx-auto">
            {checkLessons.map(({ l, i }) => {
              const done = completed.includes(l.id);
              return (
                <div key={l.id} className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openLesson(i)}
                    className="flex-1 py-3 px-4 rounded-xl arcade-btn-green text-white font-black text-sm tracking-wide"
                  >
                    {l.shortTitle}
                  </button>
                  <span
                    className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 ${
                      done
                        ? "bg-emerald-500 border-emerald-300 text-slate-950"
                        : "bg-black/40 border-amber-500/40"
                    }`}
                  >
                    {done && <Check className="w-4 h-4 stroke-[3]" />}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  // VIEW 2: FOCUSED FULL-SCREEN TUTORIAL BOARD (Matches Screenshot #1 & #6)
  const lesson = LESSONS[activeIdx];

  const handleLessonMove = (uci: string, _san: string, fenAfter: string) => {
    if (lesson.acceptedUcis.includes(uci)) {
      setFen(fenAfter);
      playChessSound("gameover");
      setFeedback({ ok: true, text: lesson.successText });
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
      text: `Try again! ${lesson.explanation}`,
    });
    return false;
  };

  return (
    <div className="max-w-xl w-full mx-auto flex-1 flex flex-col justify-between gap-4 pb-3 select-none">
      {/* Top Tutorial Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setActiveIdx(null)}
          className="w-10 h-10 rounded-xl royal-wood-slot flex items-center justify-center text-amber-300 hover:scale-105 transition"
          title="Back to All Lessons"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>

        <div className="text-center">
          <div className="text-[10px] font-black tracking-[0.2em] text-amber-300 uppercase">
            LESSON {activeIdx + 1} OF {LESSONS.length} · {lesson.category}
          </div>
          <div className="text-sm sm:text-base font-black text-white">{lesson.shortTitle}</div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowHint(!showHint)}
            className="w-10 h-10 rounded-xl royal-wood-slot flex items-center justify-center text-yellow-300"
            title="Show Square Hint"
          >
            <Lightbulb className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => openLesson(activeIdx)}
            className="w-10 h-10 rounded-xl royal-wood-slot flex items-center justify-center text-amber-200"
            title="Reset Lesson"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Full-View Interactive Tutorial Chessboard */}
      <div className="my-auto">
        <InteractiveBoard
          fen={fen}
          disabled={Boolean(feedback?.ok)}
          hintSquares={showHint ? { from: lesson.hintFrom, to: lesson.hintTo } : null}
          dangerSquares={feedback?.ok ? [] : lesson.dangerSquares || []}
          maxWidthClass="max-w-[540px]"
          onMove={handleLessonMove}
        />
      </div>

      {/* Bottom Royal Wood Instruction Card + Circular >> Next Button (Exact Screenshot #1/#6 Layout) */}
      <div className="flex items-center gap-3">
        <div
          className={`flex-1 royal-wood-panel rounded-2xl p-4 space-y-1.5 ${
            feedback?.ok ? "border-emerald-400" : ""
          }`}
        >
          <h2 className="text-sm sm:text-base font-black text-amber-300">
            {feedback?.ok ? "✓ Lesson Completed!" : lesson.cardTitle}
          </h2>
          <p className="text-xs sm:text-sm text-white/95 leading-relaxed font-medium">
            {feedback ? feedback.text : lesson.explanation}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (activeIdx < LESSONS.length - 1) {
              openLesson(activeIdx + 1);
            } else {
              setActiveIdx(null);
            }
          }}
          title={activeIdx < LESSONS.length - 1 ? "Next Lesson" : "All Lessons"}
          className="w-14 h-14 sm:w-16 sm:h-16 rounded-full arcade-circle-btn shrink-0 flex items-center justify-center text-amber-300"
        >
          <ChevronsRight className="w-7 h-7 sm:w-8 sm:h-8" />
        </button>
      </div>
    </div>
  );
}
