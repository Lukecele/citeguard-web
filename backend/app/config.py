"""Application configuration loaded cleanly from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

# Automatically load backend/.env without overriding explicit process environment variables
_BACKEND_ENV = Path(__file__).resolve().parents[1] / ".env"
load_dotenv(dotenv_path=_BACKEND_ENV, override=False)


@dataclass(frozen=True)
class Settings:
    env: str
    app_url: str
    api_url: str
    cors_origins: list[str]
    max_upload_mb: int
    free_citation_limit: int
    rate_limit_per_min: int
    storage_backend: str
    local_db_path: str
    upstash_redis_rest_url: str
    upstash_redis_rest_token: str
    stripe_secret_key: str
    stripe_webhook_secret: str
    stripe_price_single_pass: str
    stripe_price_pro_monthly: str
    stripe_single_pass_eur_cents: int
    stripe_pro_monthly_eur_cents: int
    supabase_url: str
    supabase_jwt_secret: str
    resend_api_key: str = ""
    email_from: str = ""

    @property
    def has_upstash(self) -> bool:
        return bool(self.upstash_redis_rest_url and self.upstash_redis_rest_token)

    @property
    def has_stripe(self) -> bool:
        return bool(self.stripe_secret_key)

    @property
    def resolved_storage_backend(self) -> str:
        if self.storage_backend in {"sqlite", "upstash"}:
            return self.storage_backend
        return "upstash" if self.has_upstash else "sqlite"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    raw_origins = os.getenv(
        "CITEGUARD_CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    )
    cors = [o.strip() for o in raw_origins.split(",") if o.strip()]
    return Settings(
        env=os.getenv("CITEGUARD_ENV", "development").strip(),
        app_url=os.getenv("CITEGUARD_APP_URL", "http://localhost:3000").rstrip("/"),
        api_url=os.getenv("CITEGUARD_API_URL", "http://127.0.0.1:8000").rstrip("/"),
        cors_origins=cors,
        max_upload_mb=int(os.getenv("CITEGUARD_MAX_UPLOAD_MB", "15")),
        free_citation_limit=int(os.getenv("CITEGUARD_FREE_CITATION_LIMIT", "15")),
        rate_limit_per_min=int(os.getenv("CITEGUARD_RATE_LIMIT_PER_MIN", "30")),
        storage_backend=os.getenv("CITEGUARD_STORAGE_BACKEND", "auto").strip().lower(),
        local_db_path=os.getenv("CITEGUARD_LOCAL_DB_PATH", "./citeguard_local.db").strip(),
        upstash_redis_rest_url=os.getenv("UPSTASH_REDIS_REST_URL", "").rstrip("/"),
        upstash_redis_rest_token=os.getenv("UPSTASH_REDIS_REST_TOKEN", "").strip(),
        stripe_secret_key=os.getenv("STRIPE_SECRET_KEY", "").strip(),
        stripe_webhook_secret=os.getenv("STRIPE_WEBHOOK_SECRET", "").strip(),
        stripe_price_single_pass=os.getenv("STRIPE_PRICE_SINGLE_PASS", "").strip(),
        stripe_price_pro_monthly=os.getenv("STRIPE_PRICE_PRO_MONTHLY", "").strip(),
        stripe_single_pass_eur_cents=int(os.getenv("STRIPE_SINGLE_PASS_EUR_CENTS", "700")),
        stripe_pro_monthly_eur_cents=int(os.getenv("STRIPE_PRO_MONTHLY_EUR_CENTS", "1500")),
        supabase_url=os.getenv("SUPABASE_URL", "").rstrip("/"),
        supabase_jwt_secret=os.getenv("SUPABASE_JWT_SECRET", "").strip(),
        resend_api_key=os.getenv("RESEND_API_KEY", "").strip(),
        email_from=os.getenv("CITEGUARD_EMAIL_FROM", "").strip(),
    )
