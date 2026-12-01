"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch, setStoredToken } from "@/lib/api";

export interface RatingEntry {
  rating: number;
  rd: number;
  peak_rating: number;
  games_played: number;
  wins: number;
  losses: number;
  draws: number;
  history: { at: string; rating: number }[];
}

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  role: "PLAYER" | "MODERATOR" | "ADMIN";
  unread_notifications: number;
  profile: {
    display_name: string;
    bio: string;
    country_code: string;
    avatar_url: string | null;
    title: string | null;
    board_theme: string;
    piece_theme: string;
    preferred_time_control: string;
    streak_days: number;
    total_games: number;
    wins: number;
    losses: number;
    draws: number;
  };
  ratings: Record<string, RatingEntry>;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<AuthUser>;
  register: (email: string, username: string, password: string, displayName?: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  login: async () => {
    throw new Error("Not initialized");
  },
  register: async () => {
    throw new Error("Not initialized");
  },
  logout: async () => {},
  refreshUser: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: AuthUser }>("/api/auth/me");
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = async (identifier: string, password: string): Promise<AuthUser> => {
    const res = await apiFetch<{ user: AuthUser; token: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    });
    if (res.token) setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const register = async (
    email: string,
    username: string,
    password: string,
    displayName?: string
  ): Promise<AuthUser> => {
    const res = await apiFetch<{ user: AuthUser; token: string }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, username, password, display_name: displayName || username }),
    });
    if (res.token) setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    setStoredToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
