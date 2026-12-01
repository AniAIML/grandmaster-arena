"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Check,
  Copy,
  Flag,
  GraduationCap,
  Handshake,
  Sparkles,
  Wifi,
  WifiOff,
} from "lucide-react";
import InteractiveBoard from "@/components/InteractiveBoard";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, buildWsPlayUrl, formatClockMs, getStoredToken } from "@/lib/api";
import { playChessSound } from "@/lib/themes";

export default function LiveMultiplayerGamePage() {
  const params = useParams<{ gameId: string }>();
  const gameId = params.gameId;
  const { user, refreshUser } = useAuth();

  const [game, setGame] = useState<any | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [whiteClock, setWhiteClock] = useState(180_000);
  const [blackClock, setBlackClock] = useState(180_000);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncClocksFromState = (g: any) => {
    setWhiteClock(g.white_time_ms ?? 180_000);
    setBlackClock(g.black_time_ms ?? 180_000);
  };

  const fetchInitialGame = useCallback(async () => {
    try {
      const res = await apiFetch<{ game: any }>(`/api/games/${gameId}`);
      setGame(res.game);
      syncClocksFromState(res.game);
    } catch (err: any) {
      setError(err.message);
    }
  }, [gameId]);

  const connectWebSocket = useCallback(async () => {
    if (!user || !gameId) return;
    let tok = getStoredToken();
    if (!tok) {
      try {
        const ticketRes = await apiFetch<{ ticket: string }>("/api/auth/ws-ticket", { method: "POST" });
        tok = ticketRes.ticket;
      } catch {
        return;
      }
    }
    if (!tok) return;

    const url = buildWsPlayUrl(gameId, tok);
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      setError(null);
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.game) {
          setGame(msg.game);
          syncClocksFromState(msg.game);
        }
        if (msg.type === "MOVE_APPLIED") {
          const san = String(msg.move?.san || "");
          playChessSound(san.includes("+") ? "check" : san.includes("x") ? "capture" : "move");
        } else if (msg.type === "ILLEGAL_MOVE" || msg.type === "ERROR") {
          setError(msg.message || "Move rejected by server.");
        } else if (msg.type === "GAME_OVER") {
          playChessSound("gameover");
          void refreshUser();
        }
      } catch {
        // ignore malformed message
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
      reconnectTimer.current = setTimeout(() => {
        void connectWebSocket();
      }, 2000);
    };
  }, [user, gameId, refreshUser]);

  useEffect(() => {
    void fetchInitialGame();
  }, [fetchInitialGame]);

  useEffect(() => {
    void connectWebSocket();
    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      wsRef.current?.close();
    };
  }, [connectWebSocket]);

  // Smooth client display countdown synced with server updates
  useEffect(() => {
    if (!game || game.status !== "ACTIVE") return;
    const interval = setInterval(() => {
      if ((game.moves?.length ?? 0) < 2) return;
      if (game.active_turn === "w") {
        setWhiteClock((c) => Math.max(0, c - 100));
      } else {
        setBlackClock((c) => Math.max(0, c - 100));
      }
    }, 100);
    return () => clearInterval(interval);
  }, [game]);

  if (!game) {
    return (
      <div className="py-20 text-center text-sm text-slate-400">
        {error || "Loading live Grandmaster Arena board…"}
      </div>
    );
  }

  const myColor: "w" | "b" | null =
    user && game.white_player?.id === user.id
      ? "w"
      : user && game.black_player?.id === user.id
        ? "b"
        : null;
  const orientation: "white" | "black" = myColor === "b" ? "black" : "white";
  const lastMv =
    game.moves && game.moves.length > 0
      ? {
          from: game.moves[game.moves.length - 1].uci.slice(0, 2),
          to: game.moves[game.moves.length - 1].uci.slice(2, 4),
        }
      : null;

  const sendWsOrRestMove = async (uci: string) => {
    setError(null);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "MOVE_SUBMIT", move: uci }));
      return true;
    }
    try {
      const res = await apiFetch<{ game: any }>(`/api/games/${gameId}/move`, {
        method: "POST",
        body: JSON.stringify({ move: uci }),
      });
      setGame(res.game);
      syncClocksFromState(res.game);
      return true;
    } catch (err: any) {
      setError(err.message);
      return false;
    }
  };

  const sendWsAction = (type: string) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type }));
    }
  };

  const copyRoomInvite = () => {
    const url = `${window.location.origin}/play/online?join=${game.room_code}`;
    void navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const topPlayer = orientation === "white" ? game.black_player : game.white_player;
  const bottomPlayer = orientation === "white" ? game.white_player : game.black_player;
  const topClock = orientation === "white" ? blackClock : whiteClock;
  const bottomClock = orientation === "white" ? whiteClock : blackClock;
  const topTurn = (orientation === "white" && game.active_turn === "b") || (orientation === "black" && game.active_turn === "w");

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 arena-card p-4 sm:p-5 space-y-3.5">
        {/* Waiting for Friend Room Banner */}
        {game.status === "WAITING" && game.room_code && (
          <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-400/50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs uppercase tracking-wider text-amber-300 font-bold">
                Waiting for Opponent · Private Room Code
              </div>
              <div className="text-xl font-black font-mono text-white mt-0.5">{game.room_code}</div>
            </div>
            <button
              type="button"
              onClick={copyRoomInvite}
              className="btn-gold px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? "Invite Link Copied!" : "Copy Invite Link"}
            </button>
          </div>
        )}

        {/* Opponent Strip */}
        <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800">
          <div className="flex items-center gap-2 text-xs">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                topPlayer?.connected ? "bg-emerald-400" : "bg-slate-600"
              }`}
            />
            <span className="font-bold text-slate-100">{topPlayer?.username || "Waiting for opponent…"}</span>
            {topPlayer?.rating && (
              <span className="text-slate-400 font-mono">({Math.round(topPlayer.rating)})</span>
            )}
            {topPlayer?.rating_delta != null && (
              <span
                className={`font-mono font-bold ${
                  topPlayer.rating_delta >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {topPlayer.rating_delta >= 0 ? `+${topPlayer.rating_delta}` : topPlayer.rating_delta}
              </span>
            )}
          </div>
          <div
            className={`px-3 py-1 rounded-lg font-mono text-base font-extrabold ${
              topTurn && game.status === "ACTIVE"
                ? "bg-amber-500 text-slate-950"
                : "bg-slate-950 text-slate-300 border border-slate-800"
            }`}
          >
            {formatClockMs(topClock)}
          </div>
        </div>

        <InteractiveBoard
          fen={game.current_fen}
          orientation={orientation}
          disabled={
            game.status !== "ACTIVE" || !myColor || game.active_turn !== myColor
          }
          lastMove={lastMv}
          onMove={(uci) => sendWsOrRestMove(uci)}
        />

        {/* Bottom Player Strip */}
        <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800">
          <div className="flex items-center gap-2 text-xs">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                bottomPlayer?.connected ? "bg-emerald-400" : "bg-slate-600"
              }`}
            />
            <span className="font-bold text-slate-100">{bottomPlayer?.username || "Seat Open"}</span>
            {bottomPlayer?.rating && (
              <span className="text-slate-400 font-mono">({Math.round(bottomPlayer.rating)})</span>
            )}
            {bottomPlayer?.rating_delta != null && (
              <span
                className={`font-mono font-bold ${
                  bottomPlayer.rating_delta >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {bottomPlayer.rating_delta >= 0 ? `+${bottomPlayer.rating_delta}` : bottomPlayer.rating_delta}
              </span>
            )}
          </div>
          <div
            className={`px-3 py-1 rounded-lg font-mono text-base font-extrabold ${
              !topTurn && game.status === "ACTIVE"
                ? "bg-amber-500 text-slate-950"
                : "bg-slate-950 text-slate-300 border border-slate-800"
            }`}
          >
            {formatClockMs(bottomClock)}
          </div>
        </div>
      </div>

      {/* Right Control & Move Panel */}
      <div className="lg:col-span-5 space-y-4">
        <div className="arena-card p-5 space-y-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold uppercase tracking-wider text-amber-300">
              {game.mode} · {game.time_control} ({game.category})
            </span>
            <span className="flex items-center gap-1.5 text-slate-400">
              {wsConnected ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" /> Live Socket
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-400" /> Reconnecting…
                </>
              )}
            </span>
          </div>

          {game.opening_name && (
            <div className="text-xs text-slate-300 bg-slate-900/70 px-3 py-2 rounded-lg border border-slate-800">
              <span className="text-amber-400 font-mono mr-1.5">{game.eco_code}</span>
              {game.opening_name}
            </div>
          )}

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Incoming Draw Offer */}
          {game.status === "ACTIVE" &&
            myColor &&
            game.draw_offered_by &&
            game.draw_offered_by !== myColor && (
              <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/50 space-y-2">
                <p className="text-xs font-bold text-amber-200">
                  Your opponent offered a draw.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => sendWsAction("DRAW_ACCEPT")}
                    className="flex-1 btn-gold py-1.5 rounded-lg text-xs"
                  >
                    Accept Draw
                  </button>
                  <button
                    type="button"
                    onClick={() => sendWsAction("DRAW_DECLINE")}
                    className="flex-1 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-200"
                  >
                    Decline
                  </button>
                </div>
              </div>
            )}

          {/* Active Player Action Bar */}
          {game.status === "ACTIVE" && myColor && (
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => sendWsAction("DRAW_OFFER")}
                disabled={game.draw_offered_by === myColor}
                className="flex-1 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Handshake className="w-3.5 h-3.5 text-amber-400" />
                {game.draw_offered_by === myColor ? "Draw Offered" : "Offer Draw"}
              </button>
              <button
                type="button"
                onClick={() => sendWsAction("RESIGN")}
                className="flex-1 py-2 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/40 text-xs font-semibold text-rose-200 flex items-center justify-center gap-1.5"
              >
                <Flag className="w-3.5 h-3.5" /> Resign
              </button>
            </div>
          )}

          {/* Completed Match Summary */}
          {(game.status === "COMPLETED" || game.status === "ABORTED") && (
            <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-400/50 space-y-3">
              <div>
                <div className="text-base font-extrabold text-amber-300">
                  Result: {game.result} · {game.termination_reason}
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  Full game PGN and move clocks saved to PostgreSQL/SQLite.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/analysis/${game.id}`}
                  className="btn-gold px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" /> Stockfish Analysis
                </Link>
                <Link
                  href={`/coach?fen=${encodeURIComponent(game.current_fen)}&gameId=${game.id}`}
                  className="px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-semibold text-sky-300 flex items-center gap-1.5"
                >
                  <GraduationCap className="w-3.5 h-3.5" /> Ask AI Coach
                </Link>
                <Link
                  href="/play/online"
                  className="px-3.5 py-2 rounded-lg bg-slate-900 border border-amber-500/35 text-xs font-semibold text-amber-200"
                >
                  New Match
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Move List */}
        <div className="arena-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Authoritative Move Log
            </h3>
            <a
              href={`/api/games/${game.id}/pgn`}
              className="text-xs text-amber-300 hover:underline"
            >
              Download PGN
            </a>
          </div>
          <div className="max-h-72 overflow-y-auto grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono">
            {!game.moves || game.moves.length === 0 ? (
              <p className="col-span-2 text-slate-500 font-sans">Awaiting opening move…</p>
            ) : (
              Array.from({ length: Math.ceil(game.moves.length / 2) }).map((_, idx) => (
                <React.Fragment key={idx}>
                  <div className="text-slate-200">
                    <span className="text-slate-500 mr-2">{idx + 1}.</span>
                    {game.moves[idx * 2]?.san}
                  </div>
                  <div className="text-slate-300">{game.moves[idx * 2 + 1]?.san || ""}</div>
                </React.Fragment>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
