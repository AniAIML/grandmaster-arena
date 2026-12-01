export interface BoardThemeSpec {
  id: string;
  name: string;
  darkSquare: string;
  lightSquare: string;
  accent: string;
}

export const BOARD_THEMES: Record<string, BoardThemeSpec> = {
  royal_gold: {
    id: "royal_gold",
    name: "Royal Navy & Gold",
    darkSquare: "#1E2D4D",
    lightSquare: "#E8DFC8",
    accent: "#D4AF37",
  },
  emerald_tourney: {
    id: "emerald_tourney",
    name: "Emerald Championship",
    darkSquare: "#2E6F4E",
    lightSquare: "#EEEED2",
    accent: "#10B981",
  },
  imperial_walnut: {
    id: "imperial_walnut",
    name: "Imperial Walnut",
    darkSquare: "#8B5A2B",
    lightSquare: "#F0D9B5",
    accent: "#F59E0B",
  },
  obsidian_ice: {
    id: "obsidian_ice",
    name: "Obsidian Sapphire",
    darkSquare: "#1E293B",
    lightSquare: "#CBD5E1",
    accent: "#38BDF8",
  },
};

export const PIECE_THEMES: Record<string, { id: string; name: string; filter: string }> = {
  neo_crown: {
    id: "neo_crown",
    name: "Neo Crown",
    filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.45))",
  },
  royal_gilded: {
    id: "royal_gilded",
    name: "Royal Gilded",
    filter: "sepia(0.22) saturate(1.35) contrast(1.06) drop-shadow(0 3px 4px rgba(0,0,0,0.5))",
  },
  crisp_tournament: {
    id: "crisp_tournament",
    name: "Crisp Tournament",
    filter: "contrast(1.12) drop-shadow(0 1px 2px rgba(0,0,0,0.35))",
  },
};

export function playChessSound(kind: "move" | "capture" | "check" | "gameover"): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;
    if (kind === "move") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(290, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.06);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (kind === "capture") {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.09);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (kind === "check") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.12);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.15);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(554, now + 0.1);
      osc.frequency.setValueAtTime(659, now + 0.2);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.start(now);
      osc.stop(now + 0.36);
    }
  } catch {
    // Audio blocked prior to user gesture
  }
}
