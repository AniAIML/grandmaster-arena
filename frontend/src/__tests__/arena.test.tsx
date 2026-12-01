import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Chess } from "chess.js";
import EvalBar from "@/components/EvalBar";
import { formatClockMs } from "@/lib/api";
import { BOT_PRESETS } from "@/lib/stockfishWorker";
import { BOARD_THEMES } from "@/lib/themes";

describe("Grandmaster Arena Frontend Core & Components", () => {
  it("formats live chess clocks accurately including sub-10s tenths", () => {
    expect(formatClockMs(180_000)).toBe("3:00");
    expect(formatClockMs(65_000)).toBe("1:05");
    expect(formatClockMs(4_350)).toBe("0:04.3");
  });

  it("renders EvalBar with centipawn and forced mate labels", () => {
    const { rerender } = render(<EvalBar evalCp={145} />);
    expect(screen.getByText("+1.4")).toBeDefined();

    rerender(<EvalBar evalCp={29000} mateIn={3} />);
    expect(screen.getByText("M3")).toBeDefined();
  });

  it("defines all 6 Stockfish difficulty tiers from Beginner to Grandmaster", () => {
    const levels = Object.keys(BOT_PRESETS);
    expect(levels).toEqual([
      "Beginner",
      "Easy",
      "Intermediate",
      "Advanced",
      "Expert",
      "Grandmaster",
    ]);
    expect(BOT_PRESETS.Grandmaster.skillLevel).toBe(20);
  });

  it("validates legal chess moves and special rules via chess.js", () => {
    const chess = new Chess();
    expect(chess.move("e4")?.san).toBe("e4");
    expect(chess.move("e5")?.san).toBe("e5");
    expect(() => chess.move("e5")).toThrow();
    expect(Object.keys(BOARD_THEMES).length).toBeGreaterThanOrEqual(4);
  });
});
