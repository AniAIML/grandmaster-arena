from __future__ import annotations

import json
import logging
import time
from collections import deque
from typing import Any
from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import settings
from app.services.redis_coord import coordinator

logger = logging.getLogger("grandmaster_arena")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)


class MetricsRegistry:
    def __init__(self) -> None:
        self.started_at = time.time()
        self.total_requests = 0
        self.failed_requests = 0
        self.latencies_ms: deque[float] = deque(maxlen=500)
        self.active_ws_connections = 0
        self.stockfish_runs = 0
        self.stockfish_failures = 0
        self.ai_requests = 0
        self.ai_failures = 0

    def record_http(self, status_code: int, duration_ms: float) -> None:
        self.total_requests += 1
        if status_code >= 500:
            self.failed_requests += 1
        self.latencies_ms.append(round(duration_ms, 2))

    def snapshot(self) -> dict[str, Any]:
        samples = sorted(self.latencies_ms)
        n = len(samples)
        p50 = samples[int(0.50 * (n - 1))] if n else 0.0
        p95 = samples[int(0.95 * (n - 1))] if n else 0.0
        avg = round(sum(samples) / n, 2) if n else 0.0
        return {
            "uptime_sec": int(time.time() - self.started_at),
            "total_requests": self.total_requests,
            "failed_requests": self.failed_requests,
            "latency_avg_ms": avg,
            "latency_p50_ms": p50,
            "latency_p95_ms": p95,
            "active_ws_connections": self.active_ws_connections,
            "stockfish_runs": self.stockfish_runs,
            "stockfish_failures": self.stockfish_failures,
            "ai_requests": self.ai_requests,
            "ai_failures": self.ai_failures,
            "coordination_backend": coordinator.backend_mode,
        }


metrics = MetricsRegistry()


class ObservabilityAndSecurityMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        t0 = time.perf_counter()
        client_ip = request.client.host if request.client else "unknown"
        path = request.url.path

        # Sliding-window rate limit for mutating API endpoints
        if request.method in ("POST", "PUT", "PATCH", "DELETE") and path.startswith("/api/"):
            limit = 40 if path.startswith("/api/auth/") else 180
            allowed = await coordinator.check_rate_limit(f"http:{client_ip}:{path[:18]}", limit=limit, window_sec=60)
            if not allowed:
                return Response(
                    content=json.dumps({"detail": "Too many requests. Please slow down."}),
                    status_code=429,
                    media_type="application/json",
                )

            # Origin check for cookie-authenticated mutations (CSRF protection)
            origin = request.headers.get("origin")
            host = request.headers.get("host", "")
            same_origin = bool(origin and host and origin in (f"http://{host}", f"https://{host}"))
            if origin and not same_origin and settings.environment == "production":
                allowed_origins = set(settings.cors_origin_list)
                if allowed_origins and origin not in allowed_origins:
                    return Response(
                        content=json.dumps({"detail": "Cross-origin state mutation blocked."}),
                        status_code=403,
                        media_type="application/json",
                    )

        try:
            response = await call_next(request)
        except Exception as exc:
            dur = (time.perf_counter() - t0) * 1000.0
            metrics.record_http(500, dur)
            logger.error(
                json.dumps(
                    {
                        "event": "http_exception",
                        "method": request.method,
                        "path": path,
                        "duration_ms": round(dur, 2),
                        "error": str(exc),
                    }
                )
            )
            raise

        dur = (time.perf_counter() - t0) * 1000.0
        metrics.record_http(response.status_code, dur)
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Response-Time-Ms"] = f"{dur:.1f}"

        if path.startswith("/api/") and not path.startswith("/api/health"):
            logger.info(
                json.dumps(
                    {
                        "event": "http_request",
                        "method": request.method,
                        "path": path,
                        "status": response.status_code,
                        "duration_ms": round(dur, 2),
                        "ip": client_ip,
                    }
                )
            )
        return response
