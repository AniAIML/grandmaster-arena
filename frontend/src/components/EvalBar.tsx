"use client";

import React from "react";

interface EvalBarProps {
  evalCp: number;
  mateIn?: number | null;
  flipped?: boolean;
}

export default function EvalBar({ evalCp, mateIn = null, flipped = false }: EvalBarProps) {
  let whitePct = 50;
  if (mateIn !== null && mateIn !== undefined) {
    whitePct = mateIn > 0 ? 98 : mateIn < 0 ? 2 : 50;
  } else {
    const clamped = Math.max(-900, Math.min(900, evalCp));
    whitePct = 50 + 48 * (2 / (1 + Math.exp(-0.004 * clamped)) - 1);
  }

  const label =
    mateIn !== null && mateIn !== undefined
      ? mateIn === 0
        ? "#"
        : `M${Math.abs(mateIn)}`
      : `${evalCp >= 0 ? "+" : ""}${(evalCp / 100).toFixed(1)}`;

  const whiteAdvantage = mateIn !== null && mateIn !== undefined ? mateIn >= 0 : evalCp >= 0;

  return (
    <div
      aria-label="Position evaluation bar"
      className="relative w-7 sm:w-8 rounded-lg overflow-hidden border border-amber-500/30 bg-slate-900 flex flex-col select-none shrink-0"
      style={{ minHeight: "340px" }}
    >
      <div
        className="w-full transition-all duration-300 ease-out"
        style={{
          height: `${flipped ? whitePct : 100 - whitePct}%`,
          backgroundColor: flipped ? "#F8FAFC" : "#111827",
        }}
      />
      <div
        className="w-full flex-1 transition-all duration-300 ease-out"
        style={{
          backgroundColor: flipped ? "#111827" : "#F8FAFC",
        }}
      />
      <span
        className={`absolute left-0 right-0 text-center text-[10px] font-mono font-bold px-0.5 ${
          whiteAdvantage
            ? flipped
              ? "top-1.5 text-slate-900"
              : "bottom-1.5 text-slate-900"
            : flipped
              ? "bottom-1.5 text-amber-300"
              : "top-1.5 text-amber-300"
        }`}
      >
        {label}
      </span>
    </div>
  );
}
