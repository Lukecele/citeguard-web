"""Persistence store for audits, user quotas, Single Paper Passes, and Stripe idempotency.

Supports two zero-cost backends out of the box:
1. Local SQLite (default in dev / Docker volume / VPS)
2. Upstash Redis REST API (serverless Free Tier: 250 MB, 500k commands/month)
"""

from __future__ import annotations

import hashlib
import json
import secrets
import sqlite3
import threading
import time
import uuid
from typing import Any

from .cache import CacheService, get_cache
from .config import Settings, get_settings


class AuditStore:
    """Unified persistence layer for CiteGuard Web."""

    AUDIT_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days in Upstash Redis
    STRIPE_EVENT_TTL_SECONDS = 60 * 60 * 24 * 90  # 90 days idempotency

    def __init__(self, settings: Settings | None = None, cache: CacheService | None = None) -> None:
        self.settings = settings or get_settings()
        self.cache = cache or get_cache()
        self.backend = self.settings.resolved_storage_backend
        self._lock = threading.Lock()
        self._conn: sqlite3.Connection | None = None
        if self.backend == "sqlite":
            self._init_sqlite()

    def _init_sqlite(self) -> None:
        self._conn = sqlite3.connect(self.settings.local_db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            cur = self._conn.cursor()
            cur.executescript(
                """
                create table if not exists accounts (
                    account_id text primary key,
                    email text,
                    tier text not null default 'free',
                    single_pass_credits integer not null default 0,
                    mini_pass_credits integer not null default 0,
                    short_pass_credits integer not null default 0,
                    stripe_customer_id text,
                    stripe_subscription_id text,
                    access_key text,
                    access_key_hash text,
                    updated_at real not null
                );

                create table if not exists audits (
                    audit_id text primary key,
                    account_id text not null,
                    filename text not null,
                    file_format text not null,
                    total_citations integer not null,
                    is_unlocked integer not null default 0,
                    unlock_source text not null default 'free_tier',
                    payload_json text not null,
                    created_at real not null,
                    updated_at real not null
                );

                create index if not exists idx_audits_account on audits(account_id, created_at desc);

                create table if not exists stripe_events (
                    event_id text primary key,
                    event_type text not null,
                    processed_at real not null
                );

                create table if not exists checkout_sessions (
                    session_id text primary key,
                    account_id text not null,
                    audit_id text,
                    plan text not null,
                    status text not null default 'pending',
                    created_at real not null,
                    completed_at real
                );
                """
            )
            cols = {r[1] for r in cur.execute("pragma table_info(accounts)").fetchall()}
            if "access_key" not in cols:
                cur.execute("alter table accounts add column access_key text")
            if "access_key_hash" not in cols:
                cur.execute("alter table accounts add column access_key_hash text")
            if "mini_pass_credits" not in cols:
                cur.execute("alter table accounts add column mini_pass_credits integer not null default 0")
            if "short_pass_credits" not in cols:
                cur.execute("alter table accounts add column short_pass_credits integer not null default 0")
            self._conn.commit()

    def get_or_create_account(self, account_id: str, email: str | None = None) -> dict[str, Any]:
        aid = (account_id or "").strip() or f"guest_{uuid.uuid4().hex[:12]}"
        now = time.time()
        if self.backend == "upstash" and self.cache.upstash:
            key = f"cg:acct:{aid}"
            existing = self.cache.get_json(key)
            if existing:
                if email and not existing.get("email"):
                    existing["email"] = email
                    existing["updated_at"] = now
                    self.cache.set_json(key, existing)
                return existing
            acct = {
                "account_id": aid,
                "email": email,
                "tier": "free",
                "single_pass_credits": 0,
                "mini_pass_credits": 0,
                "short_pass_credits": 0,
                "stripe_customer_id": None,
                "stripe_subscription_id": None,
                "updated_at": now,
            }
            self.cache.set_json(key, acct)
            return acct

        assert self._conn is not None
        with self._lock:
            row = self._conn.execute("select * from accounts where account_id = ?", (aid,)).fetchone()
            if row:
                acct = dict(row)
                if email and not acct.get("email"):
                    self._conn.execute(
                        "update accounts set email = ?, updated_at = ? where account_id = ?",
                        (email, now, aid),
                    )
                    self._conn.commit()
                    acct["email"] = email
                return acct
            self._conn.execute(
                """
                insert into accounts (account_id, email, tier, single_pass_credits, updated_at)
                values (?, ?, 'free', 0, ?)
                """,
                (aid, email, now),
            )
            self._conn.commit()
            return {
                "account_id": aid,
                "email": email,
                "tier": "free",
                "single_pass_credits": 0,
                "mini_pass_credits": 0,
                "short_pass_credits": 0,
                "stripe_customer_id": None,
                "stripe_subscription_id": None,
                "updated_at": now,
            }

    def update_account(
        self,
        account_id: str,
        *,
        tier: str | None = None,
        add_credits: int = 0,
        consume_credit: bool = False,
        add_mini_credits: int = 0,
        consume_mini_credit: bool = False,
        add_short_credits: int = 0,
        consume_short_credit: bool = False,
        stripe_customer_id: str | None = None,
        stripe_subscription_id: str | None = None,
        email: str | None = None,
        issue_access_key: bool = False,
    ) -> dict[str, Any]:
        acct = self.get_or_create_account(account_id, email=email)
        if tier:
            acct["tier"] = tier
        if add_credits:
            acct["single_pass_credits"] = int(acct.get("single_pass_credits", 0)) + add_credits
        if consume_credit:
            acct["single_pass_credits"] = max(0, int(acct.get("single_pass_credits", 0)) - 1)
        if add_mini_credits:
            acct["mini_pass_credits"] = int(acct.get("mini_pass_credits", 0)) + add_mini_credits
        if consume_mini_credit:
            acct["mini_pass_credits"] = max(0, int(acct.get("mini_pass_credits", 0)) - 1)
        if add_short_credits:
            acct["short_pass_credits"] = int(acct.get("short_pass_credits", 0)) + add_short_credits
        if consume_short_credit:
            acct["short_pass_credits"] = max(0, int(acct.get("short_pass_credits", 0)) - 1)
        if stripe_customer_id:
            acct["stripe_customer_id"] = stripe_customer_id
        if stripe_subscription_id is not None:
            acct["stripe_subscription_id"] = stripe_subscription_id
        if email:
            acct["email"] = email
        should_issue = (
            issue_access_key
            or acct.get("tier") == "pro"
            or int(acct.get("single_pass_credits", 0)) > 0
            or int(acct.get("mini_pass_credits", 0)) > 0
            or int(acct.get("short_pass_credits", 0)) > 0
            or bool(acct.get("stripe_customer_id"))
        )
        if should_issue and not acct.get("access_key"):
            token = f"cgk_{secrets.token_urlsafe(18)}"
            acct["access_key"] = token
            acct["access_key_hash"] = hashlib.sha256(token.encode("utf-8")).hexdigest()
        acct["updated_at"] = time.time()

        if self.backend == "upstash" and self.cache.upstash:
            self.cache.set_json(f"cg:acct:{acct['account_id']}", acct, strict=True)
            if acct.get("stripe_customer_id"):
                self.cache.set_json(f"cg:stripe_cus:{acct['stripe_customer_id']}", acct["account_id"], strict=True)
            if acct.get("access_key_hash"):
                self.cache.set_json(f"cg:keyhash:{acct['access_key_hash']}", acct["account_id"], strict=True)
            return acct

        assert self._conn is not None
        with self._lock:
            self._conn.execute(
                """
                update accounts
                set email = ?, tier = ?, single_pass_credits = ?,
                    mini_pass_credits = ?, short_pass_credits = ?,
                    stripe_customer_id = ?, stripe_subscription_id = ?,
                    access_key = ?, access_key_hash = ?, updated_at = ?
                where account_id = ?
                """,
                (
                    acct.get("email"),
                    acct["tier"],
                    int(acct.get("single_pass_credits", 0)),
                    int(acct.get("mini_pass_credits", 0)),
                    int(acct.get("short_pass_credits", 0)),
                    acct.get("stripe_customer_id"),
                    acct.get("stripe_subscription_id"),
                    acct.get("access_key"),
                    acct.get("access_key_hash"),
                    acct["updated_at"],
                    acct["account_id"],
                ),
            )
            self._conn.commit()
        return acct

    def find_account_by_access_key(self, access_key: str) -> dict[str, Any] | None:
        raw = (access_key or "").strip()
        if not raw.startswith("cgk_") or len(raw) < 16:
            return None
        digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
        if self.backend == "upstash" and self.cache.upstash:
            aid = self.cache.get_json(f"cg:keyhash:{digest}")
            return self.get_or_create_account(str(aid)) if aid else None
        assert self._conn is not None
        with self._lock:
            row = self._conn.execute(
                "select * from accounts where access_key_hash = ? limit 1",
                (digest,),
            ).fetchone()
            return dict(row) if row else None

    def find_account_by_stripe_customer(self, customer_id: str) -> str | None:
        if not customer_id:
            return None
        if self.backend == "upstash" and self.cache.upstash:
            res = self.cache.get_json(f"cg:stripe_cus:{customer_id}")
            return str(res) if res else None
        assert self._conn is not None
        with self._lock:
            row = self._conn.execute(
                "select account_id from accounts where stripe_customer_id = ? limit 1",
                (customer_id,),
            ).fetchone()
            return str(row["account_id"]) if row else None

    def save_audit(self, audit: dict[str, Any]) -> None:
        now = time.time()
        audit.setdefault("created_at", now)
        audit["updated_at"] = now
        aid = audit["audit_id"]
        acct_id = audit["account_id"]

        if self.backend == "upstash" and self.cache.upstash:
            self.cache.set_json(f"cg:audit:{aid}", audit, ttl_seconds=self.AUDIT_TTL_SECONDS, strict=True)
            idx_key = f"cg:acct_audits:{acct_id}"
            ids: list[str] = self.cache.get_json(idx_key) or []
            ids = [aid] + [x for x in ids if x != aid]
            self.cache.set_json(idx_key, ids[:25], ttl_seconds=self.AUDIT_TTL_SECONDS)
            return

        assert self._conn is not None
        raw = json.dumps(audit, ensure_ascii=False)
        with self._lock:
            self._conn.execute(
                """
                insert into audits (
                    audit_id, account_id, filename, file_format, total_citations,
                    is_unlocked, unlock_source, payload_json, created_at, updated_at
                ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                on conflict(audit_id) do update set
                    account_id = excluded.account_id,
                    is_unlocked = excluded.is_unlocked,
                    unlock_source = excluded.unlock_source,
                    payload_json = excluded.payload_json,
                    updated_at = excluded.updated_at
                """,
                (
                    aid,
                    acct_id,
                    audit.get("filename", "pasted-text.txt"),
                    audit.get("file_format", "text"),
                    int(audit.get("total_citations", 0)),
                    1 if audit.get("is_unlocked") else 0,
                    audit.get("unlock_source", "free_tier"),
                    raw,
                    float(audit["created_at"]),
                    now,
                ),
            )
            self._conn.commit()

    def get_audit(self, audit_id: str) -> dict[str, Any] | None:
        if self.backend == "upstash" and self.cache.upstash:
            return self.cache.get_json(f"cg:audit:{audit_id}")
        assert self._conn is not None
        with self._lock:
            row = self._conn.execute(
                "select payload_json from audits where audit_id = ?",
                (audit_id,),
            ).fetchone()
            return json.loads(row["payload_json"]) if row else None

    def list_audits_for_account(self, account_id: str, limit: int = 12) -> list[dict[str, Any]]:
        if self.backend == "upstash" and self.cache.upstash:
            ids: list[str] = self.cache.get_json(f"cg:acct_audits:{account_id}") or []
            items: list[dict[str, Any]] = []
            for aid in ids[:limit]:
                rec = self.get_audit(aid)
                if rec:
                    items.append(self._summarize_audit(rec))
            return items
        assert self._conn is not None
        with self._lock:
            rows = self._conn.execute(
                "select payload_json from audits where account_id = ? order by created_at desc limit ?",
                (account_id, limit),
            ).fetchall()
        return [self._summarize_audit(json.loads(r["payload_json"])) for r in rows]

    @staticmethod
    def _summarize_audit(audit: dict[str, Any]) -> dict[str, Any]:
        return {
            "audit_id": audit["audit_id"],
            "filename": audit.get("filename"),
            "file_format": audit.get("file_format"),
            "total_citations": audit.get("total_citations", 0),
            "audited_citations": audit.get("audited_citations", 0),
            "locked_citations": audit.get("locked_citations", 0),
            "integrity_score": audit.get("integrity_score", 100.0),
            "is_unlocked": bool(audit.get("is_unlocked")),
            "exports_unlocked": bool(
                audit.get("exports_unlocked")
                if "exports_unlocked" in audit
                else (audit.get("is_unlocked") and audit.get("unlock_source") != "free_tier")
            ),
            "unlock_source": audit.get("unlock_source"),
            "created_at": audit.get("created_at"),
        }

    def save_checkout_session(
        self,
        session_id: str,
        *,
        account_id: str,
        audit_id: str | None,
        plan: str,
        status: str = "pending",
    ) -> None:
        now = time.time()
        data = {
            "session_id": session_id,
            "account_id": account_id,
            "audit_id": audit_id,
            "plan": plan,
            "status": status,
            "created_at": now,
            "completed_at": now if status == "completed" else None,
        }
        if self.backend == "upstash" and self.cache.upstash:
            self.cache.set_json(f"cg:chk:{session_id}", data, ttl_seconds=60 * 60 * 24 * 7, strict=True)
            return
        assert self._conn is not None
        with self._lock:
            self._conn.execute(
                """
                insert into checkout_sessions (session_id, account_id, audit_id, plan, status, created_at, completed_at)
                values (?, ?, ?, ?, ?, ?, ?)
                on conflict(session_id) do update set
                    status = excluded.status,
                    completed_at = excluded.completed_at
                """,
                (session_id, account_id, audit_id, plan, status, now, data["completed_at"]),
            )
            self._conn.commit()

    def get_checkout_session(self, session_id: str) -> dict[str, Any] | None:
        if self.backend == "upstash" and self.cache.upstash:
            return self.cache.get_json(f"cg:chk:{session_id}")
        assert self._conn is not None
        with self._lock:
            row = self._conn.execute(
                "select * from checkout_sessions where session_id = ?",
                (session_id,),
            ).fetchone()
            return dict(row) if row else None

    def is_stripe_event_processed(self, event_id: str) -> bool:
        if self.backend == "upstash" and self.cache.upstash:
            return bool(self.cache.get_json(f"cg:stripe_evt:{event_id}"))
        assert self._conn is not None
        with self._lock:
            row = self._conn.execute(
                "select event_id from stripe_events where event_id = ?",
                (event_id,),
            ).fetchone()
            return bool(row)

    def mark_stripe_event_processed(self, event_id: str, event_type: str) -> bool:
        """Atomically record event_id; return True if newly recorded, False if duplicate."""
        if self.backend == "upstash" and self.cache.upstash:
            return self.cache.set_nx_json(
                f"cg:stripe_evt:{event_id}",
                {"event_id": event_id, "event_type": event_type, "processed_at": time.time()},
                ttl_seconds=self.STRIPE_EVENT_TTL_SECONDS,
                strict=True,
            )

        assert self._conn is not None
        with self._lock:
            existing = self._conn.execute(
                "select event_id from stripe_events where event_id = ?",
                (event_id,),
            ).fetchone()
            if existing:
                return False
            self._conn.execute(
                "insert into stripe_events (event_id, event_type, processed_at) values (?, ?, ?)",
                (event_id, event_type, time.time()),
            )
            self._conn.commit()
            return True

    def unmark_stripe_event_processed(self, event_id: str) -> None:
        """Roll back an idempotency marker if downstream entitlement application fails."""
        if not event_id:
            return
        if self.backend == "upstash" and self.cache.upstash:
            self.cache.delete(f"cg:stripe_evt:{event_id}")
            return
        assert self._conn is not None
        with self._lock:
            self._conn.execute("delete from stripe_events where event_id = ?", (event_id,))
            self._conn.commit()


_store_singleton: AuditStore | None = None


def sanitize_account(acct: dict[str, Any]) -> dict[str, Any]:
    """Strip internal secret hash fields before serializing an account to clients."""
    clean = dict(acct)
    clean.pop("access_key_hash", None)
    clean.setdefault("mini_pass_credits", 0)
    clean.setdefault("short_pass_credits", 0)
    return clean


def get_store() -> AuditStore:
    global _store_singleton
    if _store_singleton is None:
        _store_singleton = AuditStore()
    return _store_singleton
