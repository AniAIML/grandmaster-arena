"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import { GraduationCap, MessageSquare, RotateCcw, Send, Sparkles } from "lucide-react";
import InteractiveBoard from "@/components/InteractiveBoard";
import EvalBar from "@/components/EvalBar";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";

const QUICK_PROMPTS = [
  "What is the best move right now?",
  "Explain this position in simple words.",
  "Why would deviating here be a blunder?",
  "How can I formulate a winning plan?",
  "What is the best opening setup here?",
  "How can I improve my blitz rating?",
];

export default function AiChessCoachPage() {
  const { user } = useAuth();
  const [fen, setFen] = useState(new Chess().fen());
  const [pgn, setPgn] = useState("");
  const [playerColor, setPlayerColor] = useState<"w" | "b">("w");
  const [fenInput, setFenInput] = useState("");
  const [question, setQuestion] = useState("");
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [conversations, setConversations] = useState<any[]>([]);
  const [evalData, setEvalData] = useState<any>({ eval_cp: 20, mate_in: null, best_move_san: "e4" });
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qFen = params.get("fen");
    const qColor = params.get("color");
    if (qFen) {
      try {
        const b = new Chess(qFen);
        setFen(b.fen());
      } catch {
        // ignore invalid query fen
      }
    }
    if (qColor === "b") setPlayerColor("b");
  }, []);

  useEffect(() => {
    if (!user) return;
    apiFetch("/api/coach/conversations")
      .then((d) => setConversations(d.conversations || []))
      .catch(() => undefined);
  }, [user]);

  const handleBoardMove = (_uci: string, _san: string, fenAfter: string) => {
    setFen(fenAfter);
    return true;
  };

  const applyCustomFen = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const b = new Chess(fenInput.trim());
      setFen(b.fen());
      setFenInput("");
    } catch {
      setError("Invalid FEN string — please check piece placement and side to move.");
    }
  };

  const submitQuestion = async (promptText: string) => {
    if (!promptText.trim()) return;
    setError(null);
    setAsking(true);
    try {
      if (!user) {
        const res = await apiFetch<any>("/api/coach/quick-tip", {
          method: "POST",
          body: JSON.stringify({
            question: promptText.trim(),
            fen,
            pgn,
            player_color: playerColor,
          }),
        });
        const nowIso = new Date().toISOString();
        setMessages((prev) => [
          ...prev,
          { role: "user", content: promptText.trim(), fen, at: nowIso },
          {
            role: "assistant",
            content: res.reply,
            provider: res.provider,
            evaluation: res.evaluation,
            at: nowIso,
          },
        ]);
        if (res.evaluation) setEvalData(res.evaluation);
        setQuestion("");
        return;
      }

      const res = await apiFetch("/api/coach/ask", {
        method: "POST",
        body: JSON.stringify({
          question: promptText.trim(),
          fen,
          pgn,
          player_color: playerColor,
          conversation_id: conversationId,
        }),
      });
      setConversationId(res.conversation_id);
      setMessages(res.messages || []);
      if (res.evaluation) setEvalData(res.evaluation);
      setQuestion("");
      apiFetch("/api/coach/conversations")
        .then((d) => setConversations(d.conversations || []))
        .catch(() => undefined);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setAsking(false);
    }
  };

  const loadConversation = async (id: string) => {
    try {
      const res = await apiFetch(`/api/coach/conversations/${id}`);
      setConversationId(res.id);
      setFen(res.fen_context);
      setPlayerColor(res.player_color === "b" ? "b" : "w");
      setMessages(res.messages || []);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      {/* Left: Position Studio */}
      <div className="lg:col-span-6 arena-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-amber-400" />
            <h1 className="text-lg font-extrabold">AI Chess Coach Studio</h1>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setPlayerColor(playerColor === "w" ? "b" : "w")}
              className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-amber-300"
            >
              Perspective: {playerColor === "w" ? "White" : "Black"}
            </button>
            <button
              type="button"
              onClick={() => {
                setFen(new Chess().fen());
                setPgn("");
              }}
              className="p-1.5 rounded bg-slate-900 border border-slate-700 text-slate-300"
              title="Reset board"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex gap-3 items-stretch">
          <EvalBar evalCp={evalData.eval_cp ?? 0} mateIn={evalData.mate_in} flipped={playerColor === "b"} />
          <div className="flex-1">
            <InteractiveBoard
              fen={fen}
              orientation={playerColor === "w" ? "white" : "black"}
              onMove={handleBoardMove}
            />
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 text-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Stockfish Verified Best Move:</span>
            <span className="font-mono font-bold text-amber-300">
              {evalData.best_move_san || "Move pieces or ask Coach"}
            </span>
          </div>
          <div className="text-[11px] font-mono text-slate-500 truncate">FEN: {fen}</div>
        </div>

        <form onSubmit={applyCustomFen} className="flex gap-2">
          <input
            type="text"
            value={fenInput}
            onChange={(e) => setFenInput(e.target.value)}
            placeholder="Paste any FEN string to study…"
            className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
          />
          <button
            type="submit"
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 font-bold text-xs text-amber-300 transition"
          >
            Load FEN
          </button>
        </form>
      </div>

      {/* Right: Conversational Coach */}
      <div className="lg:col-span-6 space-y-4">
        <div className="arena-card p-5 flex flex-col h-[620px]">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4" /> Stockfish Objective Engine + AWS Bedrock / Gemini Explanation
            </div>
            <button
              type="button"
              onClick={() => {
                setConversationId(null);
                setMessages([]);
              }}
              className="text-xs text-slate-400 hover:text-white"
            >
              + New Session
            </button>
          </div>

          {!user && (
            <div className="my-3 p-3 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-between text-xs">
              <span className="text-amber-200">Sign in to ask questions and save coaching transcripts.</span>
              <Link href="/login" className="btn-gold px-3 py-1 rounded">
                Sign In
              </Link>
            </div>
          )}

          {error && (
            <div className="my-2 p-2.5 rounded bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Messages Feed */}
          <div className="flex-1 overflow-y-auto py-3 space-y-3 pr-1">
            {messages.length === 0 ? (
              <div className="space-y-3 pt-2">
                <p className="text-xs text-slate-400">
                  Set any position on the board and click a Grandmaster prompt below, or ask your own tactical question:
                </p>
                <div className="grid sm:grid-cols-2 gap-2">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={asking}
                      onClick={() => void submitQuestion(q)}
                      className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/40 text-left text-xs text-slate-200 transition"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`p-3.5 rounded-xl text-xs whitespace-pre-wrap leading-relaxed ${
                    m.role === "user"
                      ? "bg-amber-500/15 border border-amber-500/35 text-amber-100 ml-8"
                      : "bg-slate-900/90 border border-slate-800 text-slate-200 mr-4"
                  }`}
                >
                  {m.provider && (
                    <div className="text-[10px] font-mono text-amber-400 mb-1 uppercase">
                      Coach ({m.provider})
                    </div>
                  )}
                  {m.content}
                </div>
              ))
            )}
            {asking && (
              <div className="text-xs text-amber-300 animate-pulse px-2">
                Running Stockfish position evaluation & synthesizing explanation…
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitQuestion(question);
            }}
            className="pt-3 border-t border-slate-800 flex gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask why a move is a blunder, best plan, or tactical motif…"
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="btn-gold px-4 py-2.5 rounded-xl text-xs flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" /> Ask
            </button>
          </form>
        </div>

        {conversations.length > 0 && (
          <div className="arena-card p-4 space-y-2">
            <div className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-amber-400" /> Recent Coaching Sessions
            </div>
            <div className="flex flex-wrap gap-2">
              {conversations.slice(0, 6).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => void loadConversation(c.id)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 truncate max-w-[180px]"
                >
                  {c.title}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
