"""Cache & sliding-window rate limiter backed by Upstash Redis REST or in-memory TTL."""

from __future__ import annotations

import json
import threading
import time
from typing import Any

import httpx

from .config import Settings, get_settings


class UpstashRestClient:
    """Minimal synchronous client for the Upstash Redis REST API."""

    def __init__(self, url: str, token: str, timeout: float = 4.0) -> None:
        self.url = url.rstrip("/")
        self.headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }
        self._client = httpx.Client(timeout=timeout)

    def command(self, *args: Any) -> Any:
        resp = self._client.post(self.url, headers=self.headers, json=list(args))
        resp.raise_for_status()
        data = resp.json()
        if isinstance(data, dict) and data.get("error"):
            raise RuntimeError(f"Upstash Redis error: {data['error']}")
        return data.get("result") if isinstance(data, dict) else None

    def pipeline(self, commands: list[list[Any]]) -> list[Any]:
        resp = self._client.post(f"{self.url}/pipeline", headers=self.headers, json=commands)
        resp.raise_for_status()
        rows = resp.json()
        return [r.get("result") if isinstance(r, dict) else None for r in rows]


class CacheService:
    """Transparent cache & rate limiter supporting Upstash Redis REST + local fallback."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self._lock = threading.Lock()
        self._mem: dict[str, tuple[float | None, str]] = {}
        self._rl_mem: dict[str, tuple[int, float]] = {}
        self.upstash: UpstashRestClient | None = (
            UpstashRestClient(
                self.settings.upstash_redis_rest_url,
                self.settings.upstash_redis_rest_token,
            )
            if self.settings.has_upstash
            else None
        )

    @property
    def backend_name(self) -> str:
        return "upstash_redis" if self.upstash else "memory_ttl"

    def get_json(self, key: str) -> Any | None:
        if self.upstash:
            try:
                raw = self.upstash.command("GET", key)
                return json.loads(raw) if isinstance(raw, str) else raw
            except Exception:
                pass
        with self._lock:
            entry = self._mem.get(key)
            if not entry:
                return None
            exp, raw = entry
            if exp is not None and time.time() > exp:
                self._mem.pop(key, None)
                return None
            return json.loads(raw)

    def set_json(
        self,
        key: str,
        value: Any,
        ttl_seconds: int | None = None,
        *,
        strict: bool = False,
    ) -> None:
        raw = json.dumps(value, ensure_ascii=False)
        if self.upstash:
            try:
                if ttl_seconds and ttl_seconds > 0:
                    self.upstash.command("SET", key, raw, "EX", int(ttl_seconds))
                else:
                    self.upstash.command("SET", key, raw)
                return
            except Exception:
                if strict:
                    raise
        with self._lock:
            exp = (time.time() + ttl_seconds) if ttl_seconds and ttl_seconds > 0 else None
            self._mem[key] = (exp, raw)

    def set_nx_json(
        self,
        key: str,
        value: Any,
        ttl_seconds: int,
        *,
        strict: bool = False,
    ) -> bool:
        """Atomically set key only if it does not exist (Redis SET NX EX). Returns True if set."""
        raw = json.dumps(value, ensure_ascii=False)
        if self.upstash:
            try:
                res = self.upstash.command("SET", key, raw, "NX", "EX", int(ttl_seconds))
                return res == "OK"
            except Exception:
                if strict:
                    raise
        now = time.time()
        with self._lock:
            entry = self._mem.get(key)
            if entry:
                exp, _ = entry
                if exp is None or now <= exp:
                    return False
            self._mem[key] = (now + ttl_seconds, raw)
            return True

    def delete(self, key: str) -> None:
        if self.upstash:
            try:
                self.upstash.command("DEL", key)
            except Exception:
                pass
        with self._lock:
            self._mem.pop(key, None)

    def get_counter(self, key: str) -> int:
        """Return current integer value for a TTL counter key (0 if missing/expired)."""
        if self.upstash:
            try:
                raw = self.upstash.command("GET", key)
                return int(raw) if raw is not None else 0
            except Exception:
                pass
        now = time.time()
        with self._lock:
            count, reset_at = self._rl_mem.get(key, (0, 0.0))
            if now > reset_at:
                self._rl_mem.pop(key, None)
                return 0
            return int(count)

    def increment_counter(self, key: str, amount: int, ttl_seconds: int = 90000) -> int:
        """Increment an integer counter by `amount` (no-op if <= 0) and ensure TTL."""
        delta = int(amount)
        if delta <= 0:
            return self.get_counter(key)
        if self.upstash:
            try:
                new_val, _ = self.upstash.pipeline([
                    ["INCRBY", key, delta],
                    ["EXPIRE", key, int(ttl_seconds)],
                ])
                return int(new_val or delta)
            except Exception:
                pass
        now = time.time()
        with self._lock:
            if len(self._rl_mem) > 512:
                expired_keys = [k for k, (_, exp) in self._rl_mem.items() if now > exp]
                for k in expired_keys:
                    self._rl_mem.pop(k, None)
            count, reset_at = self._rl_mem.get(key, (0, now + ttl_seconds))
            if now > reset_at:
                count = 0
                reset_at = now + ttl_seconds
            count += delta
            self._rl_mem[key] = (count, reset_at)
            return int(count)

    def check_rate_limit(self, bucket: str, limit: int, window_seconds: int = 60) -> tuple[bool, int]:
        """Return (allowed, remaining) for a fixed-window counter."""
        rl_key = f"cg:rl:{bucket}:{int(time.time() // window_seconds)}"
        if self.upstash:
            try:
                count_res, _ = self.upstash.pipeline([
                    ["INCR", rl_key],
                    ["EXPIRE", rl_key, int(window_seconds + 5)],
                ])
                count = int(count_res or 1)
                return count <= limit, max(0, limit - count)
            except Exception:
                pass
        now = time.time()
        with self._lock:
            if len(self._rl_mem) > 512:
                expired_keys = [k for k, (_, exp) in self._rl_mem.items() if now > exp]
                for k in expired_keys:
                    self._rl_mem.pop(k, None)
            count, reset_at = self._rl_mem.get(rl_key, (0, now + window_seconds))
            if now > reset_at:
                count = 0
                reset_at = now + window_seconds
            count += 1
            self._rl_mem[rl_key] = (count, reset_at)
            return count <= limit, max(0, limit - count)


_cache_singleton: CacheService | None = None


def get_cache() -> CacheService:
    global _cache_singleton
    if _cache_singleton is None:
        _cache_singleton = CacheService()
    return _cache_singleton
