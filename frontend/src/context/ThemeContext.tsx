"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { BOARD_THEMES, PIECE_THEMES } from "@/lib/themes";

interface ThemeContextValue {
  colorMode: "dark" | "light";
  toggleColorMode: () => void;
  boardTheme: string;
  setBoardTheme: (id: string) => void;
  pieceTheme: string;
  setPieceTheme: (id: string) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  colorMode: "dark",
  toggleColorMode: () => {},
  boardTheme: "imperial_walnut",
  setBoardTheme: () => {},
  pieceTheme: "royal_gilded",
  setPieceTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [colorMode, setColorMode] = useState<"dark" | "light">("dark");
  const [boardTheme, setBoardThemeState] = useState<string>("imperial_walnut");
  const [pieceTheme, setPieceThemeState] = useState<string>("royal_gilded");

  useEffect(() => {
    const savedMode = window.localStorage.getItem("gma_color_mode") as "dark" | "light" | null;
    const mode = savedMode === "light" ? "light" : "dark";
    setColorMode(mode);
    document.documentElement.classList.toggle("dark", mode === "dark");
    document.documentElement.classList.toggle("light", mode === "light");

    const savedBoard = window.localStorage.getItem("gma_board_theme");
    if (savedBoard && BOARD_THEMES[savedBoard]) setBoardThemeState(savedBoard);

    const savedPiece = window.localStorage.getItem("gma_piece_theme");
    if (savedPiece && PIECE_THEMES[savedPiece]) setPieceThemeState(savedPiece);
  }, []);

  const toggleColorMode = () => {
    const next = colorMode === "dark" ? "light" : "dark";
    setColorMode(next);
    window.localStorage.setItem("gma_color_mode", next);
    document.documentElement.classList.toggle("dark", next === "dark");
    document.documentElement.classList.toggle("light", next === "light");
  };

  const setBoardTheme = (id: string) => {
    if (!BOARD_THEMES[id]) return;
    setBoardThemeState(id);
    window.localStorage.setItem("gma_board_theme", id);
  };

  const setPieceTheme = (id: string) => {
    if (!PIECE_THEMES[id]) return;
    setPieceThemeState(id);
    window.localStorage.setItem("gma_piece_theme", id);
  };

  return (
    <ThemeContext.Provider
      value={{ colorMode, toggleColorMode, boardTheme, setBoardTheme, pieceTheme, setPieceTheme }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
