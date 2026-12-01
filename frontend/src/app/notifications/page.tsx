"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Check } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";

export default function NotificationsPage() {
  const { user, refreshUser } = useAuth();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [incomingFriends, setIncomingFriends] = useState<any[]>([]);

  const loadAll = useCallback(() => {
    if (!user) return;
    apiFetch("/api/users/me/notifications")
      .then((d) => setNotifications(d.notifications || []))
      .catch(() => undefined);
    apiFetch("/api/users/me/friends")
      .then((d) => setIncomingFriends(d.incoming || []))
      .catch(() => undefined);
  }, [user]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const markAllRead = async () => {
    await apiFetch("/api/users/me/notifications/read", { method: "POST" });
    await refreshUser();
    loadAll();
  };

  const respondFriend = async (friendshipId: number, action: "ACCEPT" | "DECLINE") => {
    await apiFetch(`/api/users/friends/${friendshipId}/respond`, {
      method: "POST",
      body: JSON.stringify({ action }),
    });
    loadAll();
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold flex items-center gap-2">
          <Bell className="w-6 h-6 text-amber-400" /> Notifications & Challenges
        </h1>
        {notifications.length > 0 && (
          <button
            type="button"
            onClick={() => void markAllRead()}
            className="px-3.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-amber-300 flex items-center gap-1.5"
          >
            <Check className="w-3.5 h-3.5" /> Mark All Read
          </button>
        )}
      </div>

      {incomingFriends.length > 0 && (
        <div className="arena-card p-5 space-y-3">
          <h2 className="text-sm font-bold text-amber-300">Pending Friend Requests</h2>
          {incomingFriends.map((f) => (
            <div
              key={f.friendship_id}
              className="p-3 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between text-xs"
            >
              <span>
                <strong>{f.username}</strong> ({f.blitz_rating}) wants to connect
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void respondFriend(f.friendship_id, "ACCEPT")}
                  className="btn-gold px-3 py-1 rounded"
                >
                  Accept
                </button>
                <button
                  type="button"
                  onClick={() => void respondFriend(f.friendship_id, "DECLINE")}
                  className="px-3 py-1 rounded bg-slate-800 text-slate-300"
                >
                  Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2.5">
        {notifications.length === 0 ? (
          <div className="arena-card p-10 text-center text-xs text-slate-400">
            No notifications yet.
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`arena-card p-4 flex items-center justify-between gap-4 text-xs ${
                !n.is_read ? "border-amber-400/50" : "opacity-80"
              }`}
            >
              <div>
                <div className="text-[10px] font-mono uppercase text-amber-400">{n.type}</div>
                <div className="font-bold text-sm text-white">{n.title}</div>
                <div className="text-slate-400 mt-0.5">{n.body}</div>
              </div>
              {n.action_url && (
                <Link href={n.action_url} className="btn-gold px-3.5 py-2 rounded-lg shrink-0">
                  Open
                </Link>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
