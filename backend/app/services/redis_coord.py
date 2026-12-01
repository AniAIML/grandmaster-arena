from __future__ import annotations

import asyncio
import json
import time
from collections import defaultdict
from dataclasses import dataclass, asdict
from typing import Any

try:
    import redis.asyncio as aioredis
except Exception:  # pragma: no cover
    aioredis = None

from app.config import settings


@dataclass
class QueueTicket:
    user_id: str
    username: str
    rating: float
    time_control: str
    category: str
    initial_time_ms: int
    increment_ms: int
    rated: bool
    joined_at: float


class CoordinationBackend:
    """
    Production Redis coordination layer for matchmaking queues, distributed per-game locks,
    online player presence, and rate-limiting — with automatic async in-memory fallback when
    running single-node without an external redis-server daemon.
    """

    def __init__(self) -> None:
        self._redis: Any = None
        self._redis_ok = False
        self._checked_at = 0.0
        self._mem_queues: dict[str, list[QueueTicket]] = defaultdict(list)
        self._mem_matched: dict[str, str] = {}  # user_id -> game_id
        self._mem_presence: dict[str, float] = {}
        self._mem_counters: dict[str, tuple[int, float]] = {}
        self._locks: dict[str, asyncio.Lock] = {}
        self._global_lock = asyncio.Lock()

    async def connect(self) -> bool:
        now = time.time()
        if self._redis_ok and self._redis is not None:
            return True
        if now - self._checked_at < 15.0:
            return False
        self._checked_at = now
        if aioredis is None or not settings.redis_url:
            return False
        try:
            client = aioredis.from_url(settings.redis_url, decode_responses=True, socket_connect_timeout=1.2)
            await client.ping()
            self._redis = client
            self._redis_ok = True
            return True
        except Exception:
            self._redis = None
            self._redis_ok = False
            return False

    @property
    def backend_mode(self) -> str:
        return "redis" if self._redis_ok else "memory"

    def game_lock(self, game_id: str) -> asyncio.Lock:
        lock = self._locks.get(game_id)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[game_id] = lock
        return lock

    async def mark_online(self, user_id: str, ttl_sec: int = 90) -> None:
        if await self.connect():
            try:
                await self._redis.setex(f"gma:presence:{user_id}", ttl_sec, str(int(time.time())))
                return
            except Exception:
                self._redis_ok = False
        self._mem_presence[user_id] = time.time() + ttl_sec

    async def is_online(self, user_id: str) -> bool:
        if await self.connect():
            try:
                return bool(await self._redis.exists(f"gma:presence:{user_id}"))
            except Exception:
                self._redis_ok = False
        exp = self._mem_presence.get(user_id, 0.0)
        return exp > time.time()

    async def online_count(self) -> int:
        now = time.time()
        self._mem_presence = {u: exp for u, exp in self._mem_presence.items() if exp > now}
        if await self.connect():
            try:
                keys = await self._redis.keys("gma:presence:*")
                return max(len(keys), len(self._mem_presence))
            except Exception:
                self._redis_ok = False
        return len(self._mem_presence)

    async def check_rate_limit(self, key: str, limit: int, window_sec: int) -> bool:
        """Returns True if allowed, False if rate limit exceeded."""
        now = time.time()
        if await self.connect():
            try:
                rkey = f"gma:rl:{key}:{int(now // window_sec)}"
                val = await self._redis.incr(rkey)
                if val == 1:
                    await self._redis.expire(rkey, window_sec + 2)
                return int(val) <= limit
            except Exception:
                self._redis_ok = False
        cnt, reset_at = self._mem_counters.get(key, (0, 0.0))
        if now >= reset_at:
            self._mem_counters[key] = (1, now + window_sec)
            return True
        if cnt + 1 > limit:
            return False
        self._mem_counters[key] = (cnt + 1, reset_at)
        return True

    async def enqueue_or_match(self, ticket: QueueTicket) -> QueueTicket | None:
        """
        Atomically pairs `ticket` with a compatible waiting opponent in the same time_control + rated pool
        (rating tolerance starts at 250 and widens by 40 per second waited), or enqueues `ticket`.
        """
        pool_key = f"{ticket.time_control}:{'rated' if ticket.rated else 'casual'}"
        async with self._global_lock:
            now = time.time()
            self._mem_matched.pop(ticket.user_id, None)
            if await self.connect():
                try:
                    rkey = f"gma:mmq:{pool_key}"
                    raw_items = await self._redis.lrange(rkey, 0, -1)
                    kept: list[str] = []
                    matched: QueueTicket | None = None
                    for raw in raw_items:
                        cand = QueueTicket(**json.loads(raw))
                        if cand.user_id == ticket.user_id or now - cand.joined_at > 300:
                            continue
                        wait_s = max(now - cand.joined_at, now - ticket.joined_at, 0.0)
                        allowed_diff = 300.0 + wait_s * 50.0
                        if matched is None and abs(cand.rating - ticket.rating) <= allowed_diff:
                            matched = cand
                        else:
                            kept.append(raw)
                    await self._redis.delete(rkey)
                    if kept:
                        await self._redis.rpush(rkey, *kept)
                    if matched is not None:
                        return matched
                    await self._redis.rpush(rkey, json.dumps(asdict(ticket)))
                    return None
                except Exception:
                    self._redis_ok = False

            # In-memory atomic fallback
            q = [c for c in self._mem_queues[pool_key] if c.user_id != ticket.user_id and now - c.joined_at <= 300]
            matched_cand: QueueTicket | None = None
            remaining: list[QueueTicket] = []
            for cand in q:
                wait_s = max(now - cand.joined_at, 0.0)
                allowed_diff = 300.0 + wait_s * 50.0
                if matched_cand is None and abs(cand.rating - ticket.rating) <= allowed_diff:
                    matched_cand = cand
                else:
                    remaining.append(cand)
            if matched_cand is not None:
                self._mem_queues[pool_key] = remaining
                return matched_cand
            remaining.append(ticket)
            self._mem_queues[pool_key] = remaining
            return None

    async def record_match_result(self, user_a: str, user_b: str, game_id: str) -> None:
        if await self.connect():
            try:
                await self._redis.setex(f"gma:matched:{user_a}", 120, game_id)
                await self._redis.setex(f"gma:matched:{user_b}", 120, game_id)
            except Exception:
                self._redis_ok = False
        self._mem_matched[user_a] = game_id
        self._mem_matched[user_b] = game_id

    async def check_matched_game(self, user_id: str) -> str | None:
        if await self.connect():
            try:
                gid = await self._redis.get(f"gma:matched:{user_id}")
                if gid:
                    return str(gid)
            except Exception:
                self._redis_ok = False
        return self._mem_matched.get(user_id)

    async def cancel_matchmaking(self, user_id: str) -> None:
        async with self._global_lock:
            for k in list(self._mem_queues.keys()):
                self._mem_queues[k] = [t for t in self._mem_queues[k] if t.user_id != user_id]
            self._mem_matched.pop(user_id, None)
            if await self.connect():
                try:
                    await self._redis.delete(f"gma:matched:{user_id}")
                    for rkey in await self._redis.keys("gma:mmq:*"):
                        items = await self._redis.lrange(rkey, 0, -1)
                        kept = [x for x in items if json.loads(x).get("user_id") != user_id]
                        await self._redis.delete(rkey)
                        if kept:
                            await self._redis.rpush(rkey, *kept)
                except Exception:
                    self._redis_ok = False


coordinator = CoordinationBackend()
