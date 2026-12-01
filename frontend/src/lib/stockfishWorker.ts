import { Chess } from "chess.js";

export type BotDifficulty =
  | "Beginner"
  | "Easy"
  | "Intermediate"
  | "Advanced"
  | "Expert"
  | "Grandmaster";

export interface BotPreset {
  name: BotDifficulty;
  elo: number;
  skillLevel: number;
  depth: number;
  moveTimeMs: number;
  tagline: string;
}

export const BOT_PRESETS: Record<BotDifficulty, BotPreset> = {
  Beginner: {
    name: "Beginner",
    elo: 750,
    skillLevel: 1,
    depth: 2,
    moveTimeMs: 180,
    tagline: "Gentle club newcomer — great for learning piece coordination.",
  },
  Easy: {
    name: "Easy",
    elo: 1100,
    skillLevel: 4,
    depth: 4,
    moveTimeMs: 280,
    tagline: "Casual sparring partner that spots simple captures.",
  },
  Intermediate: {
    name: "Intermediate",
    elo: 1500,
    skillLevel: 9,
    depth: 8,
    moveTimeMs: 500,
    tagline: "Solid tournament player with sharp two-move tactics.",
  },
  Advanced: {
    name: "Advanced",
    elo: 1900,
    skillLevel: 14,
    depth: 12,
    moveTimeMs: 850,
    tagline: "Disciplined candidate-level calculation and positional squeeze.",
  },
  Expert: {
    name: "Expert",
    elo: 2300,
    skillLevel: 18,
    depth: 15,
    moveTimeMs: 1200,
    tagline: "Master-strength precision punishing subtle inaccuracies.",
  },
  Grandmaster: {
    name: "Grandmaster",
    elo: 2800,
    skillLevel: 20,
    depth: 18,
    moveTimeMs: 1650,
    tagline: "Full-power Stockfish 16 NNUE — championship super-GM strength.",
  },
};

export interface EngineEvalUpdate {
  evalCp: number; // White POV
  mateIn: number | null; // +N White, -N Black
  bestMoveUci: string | null;
  depth: number;
}

function fallbackTacticalMove(fen: string, skillLevel: number): string | null {
  const game = new Chess(fen);
  const moves = game.moves({ verbose: true });
  if (!moves.length) return null;
  if (skillLevel <= 2 && Math.random() < 0.45) {
    const m = moves[Math.floor(Math.random() * moves.length)];
    return `${m.from}${m.to}${m.promotion || ""}`;
  }
  const values: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  let best = moves[0];
  let bestScore = -99999;
  for (const m of moves) {
    game.move(m);
    let score = 0;
    if (game.isCheckmate()) score += 50000;
    else if (game.inCheck()) score += 45;
    if (m.captured) score += values[m.captured] || 100;
    if (m.promotion) score += 800;
    score += (Math.random() - 0.5) * (22 - skillLevel) * 8;
    game.undo();
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return `${best.from}${best.to}${best.promotion || ""}`;
}

export class StockfishWorkerClient {
  private worker: Worker | null = null;
  private ready = false;
  private pendingResolve: ((uci: string | null) => void) | null = null;
  private onEval: ((ev: EngineEvalUpdate) => void) | null = null;
  private currentTurnIsWhite = true;

  constructor(onEval?: (ev: EngineEvalUpdate) => void) {
    this.onEval = onEval || null;
    if (typeof window !== "undefined" && typeof Worker !== "undefined") {
      try {
        this.worker = new Worker("/stockfish/stockfish.js");
        this.worker.onmessage = (e: MessageEvent) => this.handleLine(String(e.data || ""));
        this.worker.onerror = () => {
          this.worker = null;
          this.ready = false;
        };
        this.worker.postMessage("uci");
        this.worker.postMessage("isready");
      } catch {
        this.worker = null;
      }
    }
  }

  private handleLine(line: string): void {
    const text = line.trim();
    if (text === "readyok" || text === "uciok") {
      this.ready = true;
      return;
    }
    if (text.startsWith("info ") && text.includes(" score ")) {
      const depthMatch = text.match(/\bdepth\s+(\d+)/);
      const cpMatch = text.match(/\bscore\s+cp\s+(-?\d+)/);
      const mateMatch = text.match(/\bscore\s+mate\s+(-?\d+)/);
      const pvMatch = text.match(/\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)/);
      const sign = this.currentTurnIsWhite ? 1 : -1;
      let evalCp = 0;
      let mateIn: number | null = null;
      if (mateMatch) {
        const m = parseInt(mateMatch[1], 10) * sign;
        mateIn = m;
        evalCp = m > 0 ? 29000 : -29000;
      } else if (cpMatch) {
        evalCp = parseInt(cpMatch[1], 10) * sign;
      }
      if (this.onEval) {
        this.onEval({
          evalCp,
          mateIn,
          bestMoveUci: pvMatch ? pvMatch[1] : null,
          depth: depthMatch ? parseInt(depthMatch[1], 10) : 1,
        });
      }
    } else if (text.startsWith("bestmove ")) {
      const parts = text.split(/\s+/);
      const uci = parts[1] && parts[1] !== "(none)" ? parts[1] : null;
      if (this.pendingResolve) {
        const resolve = this.pendingResolve;
        this.pendingResolve = null;
        resolve(uci);
      }
    }
  }

  public async findBestMove(
    fen: string,
    opts: { skillLevel: number; depth: number; moveTimeMs: number }
  ): Promise<string | null> {
    this.currentTurnIsWhite = fen.split(" ")[1] !== "b";
    if (!this.worker) {
      await new Promise((r) => setTimeout(r, 240));
      return fallbackTacticalMove(fen, opts.skillLevel);
    }

    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.pendingResolve = null;
          resolve(fallbackTacticalMove(fen, opts.skillLevel));
        }
      }, Math.max(2500, opts.moveTimeMs + 2000));

      this.pendingResolve = (uci) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(uci || fallbackTacticalMove(fen, opts.skillLevel));
        }
      };

      try {
        this.worker!.postMessage("stop");
        this.worker!.postMessage(`setoption name Skill Level value ${Math.max(0, Math.min(20, opts.skillLevel))}`);
        this.worker!.postMessage(`position fen ${fen}`);
        this.worker!.postMessage(`go depth ${Math.max(1, Math.min(22, opts.depth))} movetime ${Math.max(80, opts.moveTimeMs)}`);
      } catch {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve(fallbackTacticalMove(fen, opts.skillLevel));
        }
      }
    });
  }

  public evaluateOnly(fen: string, depth = 12): void {
    this.currentTurnIsWhite = fen.split(" ")[1] !== "b";
    if (!this.worker || !this.ready) return;
    try {
      this.worker.postMessage("stop");
      this.worker.postMessage("setoption name Skill Level value 20");
      this.worker.postMessage(`position fen ${fen}`);
      this.worker.postMessage(`go depth ${depth}`);
    } catch {
      // ignore
    }
  }

  public destroy(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}
