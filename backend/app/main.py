"""CiteGuard Web FastAPI entrypoint."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import time
import uuid
from typing import Any

from citeguard_mcp import __version__ as MCP_VERSION
from citeguard_mcp.verifier import search_verified_literature, verify_citation
from fastapi import FastAPI, File, Form, Header, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from . import __version__
from .auditor import (
    DEMO_MANUSCRIPT_TEXT,
    _public_audit_view,
    get_audit_job_status,
    run_document_audit,
    start_async_audit_job,
    start_async_unlock_job,
    unlock_existing_audit,
    verify_single_smart,
)
from .billing import (
    confirm_checkout_session,
    create_checkout_session,
    create_portal_session,
    handle_stripe_webhook,
    restore_from_stripe_session,
)
from .cache import get_cache
from .config import get_settings
from .exporter import generate_clean_bibtex, generate_clean_ris, generate_pdf_certificate
from .extractor import extract_text_from_uploads
from .store import get_store, sanitize_account

_ACCOUNT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{6,64}$")

settings = get_settings()
app = FastAPI(
    title="CiteGuard Web API",
    description="Forensic citation integrity auditing for PDF, DOCX, LaTeX, BibTeX & LLM drafts.",
    version=__version__,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SingleVerifyRequest(BaseModel):
    identifier_or_query: str = Field(..., min_length=2, max_length=500)
    claimed_title: str | None = Field(default=None, max_length=500)
    claimed_author: str | None = Field(default=None, max_length=200)
    claimed_year: int | None = None


class CheckoutRequest(BaseModel):
    plan: str
    audit_id: str | None = None
    email: str | None = None


class ConfirmCheckoutRequest(BaseModel):
    session_id: str


class RestoreAccountRequest(BaseModel):
    access_key: str | None = Field(default=None, max_length=128)
    stripe_session_id: str | None = Field(default=None, max_length=128)
    email: str | None = Field(default=None, max_length=254)


def _verify_supabase_hs256_jwt(token: str, secret: str) -> str | None:
    """Verify Supabase HS256 JWT without third-party dependencies and return user sub."""
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header_b64, payload_b64, sig_b64 = parts
        signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
        expected = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
        sig = base64.urlsafe_b64decode(sig_b64 + "=" * (-len(sig_b64) % 4))
        if not hmac.compare_digest(expected, sig):
            return None
        payload = json.loads(base64.urlsafe_b64decode(payload_b64 + "=" * (-len(payload_b64) % 4)))
        if payload.get("exp") and time.time() > float(payload["exp"]):
            return None
        sub = str(payload.get("sub") or "")
        return sub if _ACCOUNT_ID_RE.match(sub) else None
    except Exception:
        return None


def _resolve_account_id(
    authorization: str | None,
    x_citeguard_account: str | None,
) -> str:
    if authorization and authorization.lower().startswith("bearer ") and settings.supabase_jwt_secret:
        token = authorization.split(" ", 1)[1].strip()
        sub = _verify_supabase_hs256_jwt(token, settings.supabase_jwt_secret)
        if sub:
            return sub
    if x_citeguard_account and _ACCOUNT_ID_RE.match(x_citeguard_account.strip()):
        return x_citeguard_account.strip()
    return f"guest_{uuid.uuid4().hex[:14]}"


def _extract_client_ip(request: Request) -> str:
    forwarded = (request.headers.get("x-forwarded-for") or "").strip()
    return (
        (request.headers.get("cf-connecting-ip") or "").strip()
        or (request.headers.get("true-client-ip") or "").strip()
        or (forwarded.split(",")[-1].strip() if forwarded else "")
        or (request.client.host if request.client else "unknown")
    )


def _enforce_rate_limit(request: Request) -> None:
    client_ip = _extract_client_ip(request)
    allowed, _ = get_cache().check_rate_limit(
        f"api:{client_ip}",
        limit=settings.rate_limit_per_min,
        window_seconds=60,
    )
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded. Please wait a minute before running another audit.",
        )


@app.api_route("/api/health", methods=["GET", "HEAD"])
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "version": __version__,
        "citeguard_mcp_version": MCP_VERSION,
        "cache_backend": get_cache().backend_name,
        "storage_backend": get_store().backend,
        "stripe_mode": "live_or_test" if settings.has_stripe else "local_sandbox",
        "free_citation_limit": settings.free_citation_limit,
        "free_daily_citation_limit": settings.free_daily_citation_limit,
        "mini_pass_citation_limit": settings.mini_pass_citation_limit,
        "short_pass_citation_limit": settings.short_pass_citation_limit,
        "mini_pass_eur_cents": settings.stripe_mini_pass_eur_cents,
        "short_pass_eur_cents": settings.stripe_short_pass_eur_cents,
    }


def _sanitize_account(acct: dict[str, Any]) -> dict[str, Any]:
    return sanitize_account(acct)


@app.get("/api/account/me")
def get_account_profile(
    authorization: str | None = Header(default=None),
    x_citeguard_account: str | None = Header(default=None),
) -> dict[str, Any]:
    account_id = _resolve_account_id(authorization, x_citeguard_account)
    store = get_store()
    acct = store.get_or_create_account(account_id)
    audits = store.list_audits_for_account(account_id, limit=12)
    return {"account": _sanitize_account(acct), "recent_audits": audits}


async def _extract_audit_input(
    files: list[UploadFile] | None,
    file: UploadFile | None,
    text: str | None,
) -> tuple[str, str, str]:
    incoming: list[UploadFile] = []
    if files:
        incoming.extend(f for f in files if f and f.filename)
    if file is not None and file.filename:
        incoming.append(file)

    if incoming:
        max_bytes = settings.max_upload_mb * 1024 * 1024
        loaded: list[tuple[str, bytes]] = []
        total_size = 0
        for uf in incoming[:10]:
            raw = await uf.read()
            total_size += len(raw)
            if total_size > max_bytes:
                raise HTTPException(
                    status_code=413,
                    detail=f"Uploaded files exceed {settings.max_upload_mb} MB combined limit.",
                )
            if not raw:
                raise HTTPException(status_code=400, detail=f"Uploaded file '{uf.filename}' is empty.")
            loaded.append((uf.filename or "document.txt", raw))
        try:
            extracted_text, filename, fmt = extract_text_from_uploads(loaded)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if text and text.strip():
            extracted_text = f"{extracted_text}\n{text.strip()}"
        return extracted_text, filename, fmt

    if text and text.strip():
        return text.strip(), "pasted-manuscript.txt", "text"

    raise HTTPException(
        status_code=400,
        detail="Upload a PDF, DOCX, LaTeX (.tex/.bib/.zip), RIS (.ris), PubMed (.nbib), or Markdown file, or paste manuscript text.",
    )


@app.post("/api/audit")
async def create_audit(
    request: Request,
    file: UploadFile | None = File(default=None),
    files: list[UploadFile] | None = File(default=None),
    text: str | None = Form(default=None),
    authorization: str | None = Header(default=None),
    x_citeguard_account: str | None = Header(default=None),
) -> dict[str, Any]:
    _enforce_rate_limit(request)
    account_id = _resolve_account_id(authorization, x_citeguard_account)
    extracted_text, filename, fmt = await _extract_audit_input(files, file, text)
    return run_document_audit(
        text=extracted_text,
        filename=filename,
        file_format=fmt,
        account_id=account_id,
        client_ip=_extract_client_ip(request),
    )


@app.post("/api/audit/jobs")
async def create_audit_job(
    request: Request,
    file: UploadFile | None = File(default=None),
    files: list[UploadFile] | None = File(default=None),
    text: str | None = Form(default=None),
    authorization: str | None = Header(default=None),
    x_citeguard_account: str | None = Header(default=None),
) -> dict[str, Any]:
    _enforce_rate_limit(request)
    account_id = _resolve_account_id(authorization, x_citeguard_account)
    extracted_text, filename, fmt = await _extract_audit_input(files, file, text)
    return start_async_audit_job(
        text=extracted_text,
        filename=filename,
        file_format=fmt,
        account_id=account_id,
        client_ip=_extract_client_ip(request),
    )


@app.get("/api/audit/jobs/{job_id}")
def poll_audit_job(
    job_id: str,
    authorization: str | None = Header(default=None),
    x_citeguard_account: str | None = Header(default=None),
) -> dict[str, Any]:
    account_id = _resolve_account_id(authorization, x_citeguard_account)
    job = get_audit_job_status(job_id, account_id)
    if not job:
        raise HTTPException(status_code=404, detail="Audit job not found.")
    return job


@app.post("/api/audit/demo")
def create_demo_audit(
    request: Request,
    authorization: str | None = Header(default=None),
    x_citeguard_account: str | None = Header(default=None),
) -> dict[str, Any]:
    _enforce_rate_limit(request)
    account_id = _resolve_account_id(authorization, x_citeguard_account)
    return run_document_audit(
        text=DEMO_MANUSCRIPT_TEXT,
        filename="CiteGuard_Forensic_Demo.md",
        file_format="md",
        account_id=account_id,
        bypass_daily_quota=True,
    )


def _has_export_access(audit: dict[str, Any]) -> bool:
    if "exports_unlocked" in audit:
        return bool(audit.get("exports_unlocked"))
    return bool(audit.get("is_unlocked") and audit.get("unlock_source") != "free_tier")


@app.get("/api/audit/{audit_id}")
def get_audit(
    audit_id: str,
    authorization: str | None = Header(default=None),
    x_citeguard_account: str | None = Header(default=None),
) -> dict[str, Any]:
    store = get_store()
    audit = store.get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit report not found.")
    if not _has_export_access(audit) and (authorization or x_citeguard_account):
        account_id = _resolve_account_id(authorization, x_citeguard_account)
        if audit.get("account_id") == account_id:
            acct = store.get_or_create_account(account_id)
            if acct.get("tier") == "pro":
                return unlock_existing_audit(audit_id, unlock_source="pro", store=store) or _public_audit_view(audit)
    return _public_audit_view(audit)


def _select_credit_for_audit(acct: dict[str, Any], total_citations: int) -> tuple[str, str] | None:
    """Pick the smallest owned credit eligible for `total_citations`, returning (unlock_source, credit_kind)."""
    if total_citations <= settings.mini_pass_citation_limit and int(acct.get("mini_pass_credits", 0)) >= 1:
        return "mini_pass", "mini_pass"
    if total_citations <= settings.short_pass_citation_limit and int(acct.get("short_pass_credits", 0)) >= 1:
        return "short_pass", "short_pass"
    if int(acct.get("single_pass_credits", 0)) >= 1:
        return "single_pass", "single_pass"
    return None


@app.post("/api/audit/{audit_id}/unlock-with-credit")
def unlock_with_credit(
    audit_id: str,
    authorization: str | None = Header(default=None),
    x_citeguard_account: str | None = Header(default=None),
) -> dict[str, Any]:
    account_id = _resolve_account_id(authorization, x_citeguard_account)
    store = get_store()
    acct = store.get_or_create_account(account_id)
    audit = store.get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found.")
    if _has_export_access(audit):
        return _public_audit_view(audit)
    if acct.get("tier") == "pro":
        return unlock_existing_audit(audit_id, unlock_source="pro", owner_account_id=account_id, store=store) or {}
    total_cits = int(audit.get("total_citations", 0))
    picked = _select_credit_for_audit(acct, total_cits)
    if not picked:
        raise HTTPException(
            status_code=402,
            detail="No eligible pass credits available for this manuscript length.",
        )
    unlock_source, credit_kind = picked
    unlocked = unlock_existing_audit(audit_id, unlock_source=unlock_source, owner_account_id=account_id, store=store)
    if not unlocked or not unlocked.get("exports_unlocked"):
        raise HTTPException(status_code=503, detail="Could not complete unlock verification; your pass credit was not consumed.")
    if credit_kind == "mini_pass":
        store.update_account(account_id, consume_mini_credit=True)
    elif credit_kind == "short_pass":
        store.update_account(account_id, consume_short_credit=True)
    else:
        store.update_account(account_id, consume_credit=True)
    return unlocked


@app.post("/api/audit/{audit_id}/unlock-job")
def unlock_with_credit_job(
    audit_id: str,
    authorization: str | None = Header(default=None),
    x_citeguard_account: str | None = Header(default=None),
) -> dict[str, Any]:
    account_id = _resolve_account_id(authorization, x_citeguard_account)
    store = get_store()
    acct = store.get_or_create_account(account_id)
    audit = store.get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found.")
    if _has_export_access(audit):
        return {
            "job_id": f"job_done_{audit_id[-8:]}",
            "status": "completed",
            "filename": audit.get("filename") or "manuscript",
            "total_citations": int(audit.get("total_citations", 0)),
            "target_citations": 0,
            "completed_citations": 0,
            "audit_id": audit_id,
            "audit": _public_audit_view(audit),
            "error": None,
        }
    total_cits = int(audit.get("total_citations", 0))
    if acct.get("tier") == "pro":
        job = start_async_unlock_job(
            audit_id=audit_id,
            account_id=account_id,
            unlock_source="pro",
            consume_credit=False,
            store=store,
        )
    else:
        picked = _select_credit_for_audit(acct, total_cits)
        if not picked:
            raise HTTPException(
                status_code=402,
                detail="No eligible pass credits available for this manuscript length.",
            )
        unlock_source, credit_kind = picked
        job = start_async_unlock_job(
            audit_id=audit_id,
            account_id=account_id,
            unlock_source=unlock_source,
            consume_credit=True,
            consume_credit_kind=credit_kind,
            store=store,
        )
    if not job:
        raise HTTPException(status_code=503, detail="Could not start unlock job; your pass credit was not consumed.")
    return job


@app.get("/api/audit/{audit_id}/export/bibtex")
def export_audit_bibtex(audit_id: str) -> Response:
    audit = get_store().get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found.")
    if not _has_export_access(audit):
        raise HTTPException(
            status_code=402,
            detail="Unlock exports (€7 Single Paper Pass or Pro) to download complete verified .bib.",
        )
    bib = generate_clean_bibtex(audit)
    return Response(
        content=bib,
        media_type="application/x-bibtex; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{audit_id}_verified.bib"'},
    )


@app.get("/api/audit/{audit_id}/export/ris")
def export_audit_ris(audit_id: str) -> Response:
    audit = get_store().get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found.")
    if not _has_export_access(audit):
        raise HTTPException(
            status_code=402,
            detail="Unlock exports (€7 Single Paper Pass or Pro) to download complete verified .ris.",
        )
    ris = generate_clean_ris(audit)
    return Response(
        content=ris,
        media_type="application/x-research-info-systems; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{audit_id}_verified.ris"'},
    )


@app.get("/api/audit/{audit_id}/export/pdf")
def export_audit_pdf(audit_id: str) -> Response:
    audit = get_store().get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found.")
    if not _has_export_access(audit):
        raise HTTPException(
            status_code=402,
            detail="Unlock exports (€7 Single Paper Pass or Pro) to download the Integrity Certificate PDF.",
        )
    pdf_bytes = generate_pdf_certificate(audit)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{audit_id}_certificate.pdf"'},
    )


@app.get("/api/audit/{audit_id}/export/json")
def export_audit_json(audit_id: str) -> dict[str, Any]:
    audit = get_store().get_audit(audit_id)
    if not audit:
        raise HTTPException(status_code=404, detail="Audit not found.")
    return _public_audit_view(audit)


@app.post("/api/verify/single")
def verify_single_citation(
    req: SingleVerifyRequest,
    request: Request,
) -> dict[str, Any]:
    _enforce_rate_limit(request)
    return verify_single_smart(
        req.identifier_or_query,
        claimed_title=req.claimed_title,
        claimed_author=req.claimed_author,
        claimed_year=req.claimed_year,
    )


@app.get("/api/search")
def search_literature(query: str, limit: int = 5, request: Request = None) -> dict[str, Any]:  # type: ignore[assignment]
    if request is not None:
        _enforce_rate_limit(request)
    if not query or len(query.strip()) < 3:
        raise HTTPException(status_code=400, detail="Query must contain at least 3 characters.")
    return search_verified_literature(query.strip(), limit=min(max(limit, 1), 15))


@app.post("/api/billing/checkout")
def billing_checkout(
    req: CheckoutRequest,
    request: Request,
    authorization: str | None = Header(default=None),
    x_citeguard_account: str | None = Header(default=None),
) -> dict[str, Any]:
    _enforce_rate_limit(request)
    account_id = _resolve_account_id(authorization, x_citeguard_account)
    return create_checkout_session(
        plan=req.plan,
        account_id=account_id,
        audit_id=req.audit_id,
        email=req.email,
    )


@app.post("/api/billing/confirm-session")
def billing_confirm_session(
    req: ConfirmCheckoutRequest,
    request: Request,
    authorization: str | None = Header(default=None),
    x_citeguard_account: str | None = Header(default=None),
) -> dict[str, Any]:
    _enforce_rate_limit(request)
    account_id = _resolve_account_id(authorization, x_citeguard_account)
    return confirm_checkout_session(session_id=req.session_id, account_id=account_id)


@app.post("/api/account/restore")
def restore_account(
    req: RestoreAccountRequest,
    request: Request,
) -> dict[str, Any]:
    _enforce_rate_limit(request)
    store = get_store()
    if req.access_key:
        acct = store.find_account_by_access_key(req.access_key)
        if not acct:
            raise HTTPException(status_code=404, detail="Invalid or unrecognized CiteGuard Access Key.")
        return {"account": _sanitize_account(acct), "recent_audits": store.list_audits_for_account(acct["account_id"], limit=12)}
    if req.stripe_session_id and req.email:
        acct = restore_from_stripe_session(session_id=req.stripe_session_id, email=req.email)
        return {"account": _sanitize_account(acct), "recent_audits": store.list_audits_for_account(acct["account_id"], limit=12)}
    raise HTTPException(
        status_code=400,
        detail="Provide a CiteGuard Access Key (cgk_...) or both your Stripe email and Checkout Session ID.",
    )


@app.post("/api/billing/portal")
def billing_portal(
    request: Request,
    authorization: str | None = Header(default=None),
    x_citeguard_account: str | None = Header(default=None),
) -> dict[str, Any]:
    _enforce_rate_limit(request)
    account_id = _resolve_account_id(authorization, x_citeguard_account)
    return create_portal_session(account_id=account_id)


@app.post("/api/billing/webhook")
async def stripe_webhook(
    request: Request,
    stripe_signature: str | None = Header(default=None, alias="Stripe-Signature"),
) -> dict[str, Any]:
    payload = await request.body()
    return handle_stripe_webhook(payload, stripe_signature)
