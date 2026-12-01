export const TOKEN_KEY = "gma_auth_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body && typeof options.body === "string") {
    headers.set("Content-Type", "application/json");
  }
  const tok = getStoredToken();
  if (tok && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${tok}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    let errDetail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) {
        errDetail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(errDetail);
  }

  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export function buildWsPlayUrl(gameId: string, ticketOrToken: string): string {
  if (typeof window === "undefined") return "";
  const explicitWs = process.env.NEXT_PUBLIC_WS_BASE_URL;
  if (explicitWs) {
    return `${explicitWs.replace(/\/$/, "")}/ws/play/${gameId}?token=${encodeURIComponent(ticketOrToken)}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = window.location.hostname;
  // On localhost:3000 dev server, connect directly to FastAPI WebSocket on port 8000; behind HTTPS/proxy use same host
  const targetHost =
    window.location.port === "3000" && (host === "localhost" || host === "127.0.0.1")
      ? `${host}:8000`
      : window.location.host;
  return `${proto}//${targetHost}/ws/play/${gameId}?token=${encodeURIComponent(ticketOrToken)}`;
}

export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms));
  const totalSec = Math.floor(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0 && clamped < 10_000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `0:${String(secs).padStart(2, "0")}.${tenths}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}
