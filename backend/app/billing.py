"""Stripe Checkout & HMAC-verified Webhook handlers (direct to Italian IBAN)."""

from __future__ import annotations

import html
import json
import urllib.request
import uuid
from typing import Any

import stripe
from fastapi import HTTPException

from .auditor import unlock_existing_audit
from .config import Settings, get_settings
from .store import AuditStore, get_store, sanitize_account

VALID_PLANS = {"mini_pass", "short_pass", "single_pass", "pro_monthly"}


def _plan_spec(plan: str, cfg: Settings) -> dict[str, Any]:
    specs: dict[str, dict[str, Any]] = {
        "mini_pass": {
            "name": f"CiteGuard Mini Check (up to {cfg.mini_pass_citation_limit} citations)",
            "description": f"Unlock 1 short manuscript/batch up to {cfg.mini_pass_citation_limit} citations + Clean .bib/.ris & PDF Certificate.",
            "amount_cents": cfg.stripe_mini_pass_eur_cents,
            "price_id": cfg.stripe_price_mini_pass,
            "max_citations": cfg.mini_pass_citation_limit,
            "is_subscription": False,
        },
        "short_pass": {
            "name": f"CiteGuard Short Paper Pass (up to {cfg.short_pass_citation_limit} citations)",
            "description": f"Unlock 1 draft/paper up to {cfg.short_pass_citation_limit} citations + Clean .bib/.ris & PDF Certificate.",
            "amount_cents": cfg.stripe_short_pass_eur_cents,
            "price_id": cfg.stripe_price_short_pass,
            "max_citations": cfg.short_pass_citation_limit,
            "is_subscription": False,
        },
        "single_pass": {
            "name": "CiteGuard Single Paper Pass",
            "description": "Unlock unlimited citations + clean BibTeX & PDF Integrity Certificate for 1 paper.",
            "amount_cents": cfg.stripe_single_pass_eur_cents,
            "price_id": cfg.stripe_price_single_pass,
            "max_citations": None,
            "is_subscription": False,
        },
        "pro_monthly": {
            "name": "CiteGuard Pro Monthly",
            "description": "Unlimited citation audits, clean BibTeX & PDF Certificates.",
            "amount_cents": cfg.stripe_pro_monthly_eur_cents,
            "price_id": cfg.stripe_price_pro_monthly,
            "max_citations": None,
            "is_subscription": True,
        },
    }
    return specs[plan]


def create_checkout_session(
    *,
    plan: str,
    account_id: str,
    audit_id: str | None = None,
    email: str | None = None,
    settings: Settings | None = None,
    store: AuditStore | None = None,
) -> dict[str, Any]:
    """Create a Stripe Checkout session (or local sandbox test session in dev without keys)."""
    if plan not in VALID_PLANS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported plan. Choose 'mini_pass', 'short_pass', 'single_pass', or 'pro_monthly'.",
        )

    cfg = settings or get_settings()
    s = store or get_store()
    s.get_or_create_account(account_id, email=email)
    spec = _plan_spec(plan, cfg)
    target_audit = s.get_audit(audit_id) if audit_id else None
    if audit_id and not target_audit:
        raise HTTPException(status_code=404, detail="Target audit not found.")
    if target_audit and spec["max_citations"] is not None:
        total_cits = int(target_audit.get("total_citations", 0))
        if total_cits > spec["max_citations"]:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"This document has {total_cits} citations, above the {spec['max_citations']}-citation limit "
                    f"for {plan}. Choose a larger pass or Single Paper Pass (€7)."
                ),
            )

    if not cfg.has_stripe:
        if cfg.env != "development":
            raise HTTPException(status_code=503, detail="Stripe billing is not configured on this server.")
        session_id = f"demo_cs_{uuid.uuid4().hex[:16]}"
        s.save_checkout_session(session_id, account_id=account_id, audit_id=audit_id, plan=plan, status="pending")
        audit_q = f"&audit_id={audit_id}" if audit_id else ""
        checkout_url = f"{cfg.app_url}/?checkout=demo_confirm&session_id={session_id}&plan={plan}{audit_q}"
        return {
            "mode": "local_sandbox",
            "session_id": session_id,
            "plan": plan,
            "checkout_url": checkout_url,
            "message": "STRIPE_SECRET_KEY not set — using local development checkout simulation.",
        }

    stripe.api_key = cfg.stripe_secret_key
    is_pro = bool(spec["is_subscription"])
    configured_price = spec["price_id"]
    line_item: dict[str, Any]
    if configured_price:
        line_item = {"price": configured_price, "quantity": 1}
    else:
        price_data: dict[str, Any] = {
            "currency": "eur",
            "unit_amount": spec["amount_cents"],
            "product_data": {
                "name": spec["name"],
                "description": spec["description"],
            },
        }
        if is_pro:
            price_data["recurring"] = {"interval": "month"}
        line_item = {"price_data": price_data, "quantity": 1}

    audit_q = f"&audit_id={audit_id}" if audit_id else ""
    params: dict[str, Any] = {
        "mode": "subscription" if is_pro else "payment",
        "line_items": [line_item],
        "client_reference_id": account_id,
        "metadata": {
            "account_id": account_id,
            "audit_id": audit_id or "",
            "plan": plan,
        },
        "success_url": f"{cfg.app_url}/?checkout=success&session_id={{CHECKOUT_SESSION_ID}}&plan={plan}{audit_q}",
        "cancel_url": f"{cfg.app_url}/?checkout=cancelled&plan={plan}{audit_q}",
    }
    if is_pro:
        params["subscription_data"] = {"metadata": {"account_id": account_id}}
    else:
        # Ensure one-time Single Paper Pass buyers always receive a Stripe Customer ID for receipts & Billing Portal
        params["customer_creation"] = "always"
    if email:
        params["customer_email"] = email

    session_obj = stripe.checkout.Session.create(**params)
    session = session_obj.to_dict() if hasattr(session_obj, "to_dict") else dict(session_obj)
    s.save_checkout_session(session["id"], account_id=account_id, audit_id=audit_id, plan=plan, status="pending")
    return {
        "mode": "stripe_live_or_test",
        "session_id": session["id"],
        "plan": plan,
        "checkout_url": session["url"],
    }


def _maybe_send_access_key_email(
    *,
    email: str | None,
    access_key: str | None,
    plan: str,
    audit_id: str | None,
    dedup_token: str,
    settings: Settings,
    store: AuditStore,
) -> None:
    """Send Access Key backup email via Resend REST API when RESEND_API_KEY + CITEGUARD_EMAIL_FROM are configured."""
    if not (email and access_key and settings.resend_api_key and settings.email_from):
        return
    if not store.mark_stripe_event_processed(f"email_key:{dedup_token}", "access_key_email"):
        return
    plan_labels = {
        "pro_monthly": "CiteGuard Pro Monthly",
        "single_pass": "CiteGuard Single Paper Pass",
        "short_pass": "CiteGuard Short Paper Pass",
        "mini_pass": "CiteGuard Mini Check",
    }
    plan_label = plan_labels.get(plan, "CiteGuard Pass")
    safe_key = html.escape(access_key)
    app_link = f"{settings.app_url}/" + (f"?audit_id={html.escape(audit_id)}" if audit_id else "")
    body = {
        "from": settings.email_from,
        "to": [email],
        "subject": f"Your {plan_label} Access Key",
        "html": (
            f"<p>Thank you for supporting <b>CiteGuard</b> ({html.escape(plan_label)}).</p>"
            f"<p>Save your cross-device Access Key to restore Pro access, credits, and exports on any browser:</p>"
            f"<p><code style='padding:6px 10px;background:#f1f5f9;border-radius:6px;font-size:14px;'>{safe_key}</code></p>"
            f"<p><a href='{app_link}'>Open CiteGuard Web</a> (Account &rarr; Restore Access Key).</p>"
        ),
    }
    try:
        req = urllib.request.Request(
            "https://api.resend.com/emails",
            data=json.dumps(body).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {settings.resend_api_key}",
                "Content-Type": "application/json",
                "User-Agent": "CiteGuardWeb/1.1",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=6):
            pass
    except Exception:
        store.unmark_stripe_event_processed(f"email_key:{dedup_token}")


def _apply_entitlement(
    *,
    account_id: str,
    plan: str,
    audit_id: str | None,
    customer_id: str | None = None,
    subscription_id: str | None = None,
    email: str | None = None,
    store: AuditStore,
) -> dict[str, Any] | None:
    """Grant Pro subscription or Single Paper Pass credit and unlock target audit."""
    unlocked_audit: dict[str, Any] | None = None
    if plan == "pro_monthly":
        if audit_id:
            unlocked_audit = unlock_existing_audit(
                audit_id, unlock_source="pro", owner_account_id=account_id, store=store
            )
        store.update_account(
            account_id,
            tier="pro",
            stripe_customer_id=customer_id,
            stripe_subscription_id=subscription_id,
            email=email,
        )
    else:
        existing_audit = store.get_audit(audit_id) if audit_id else None
        target_already_unlocked = bool(
            existing_audit
            and (
                existing_audit.get("exports_unlocked")
                if "exports_unlocked" in existing_audit
                else (existing_audit.get("is_unlocked") and existing_audit.get("unlock_source") != "free_tier")
            )
        )
        grant_credit = (not audit_id) or (existing_audit is None) or target_already_unlocked
        if audit_id and not target_already_unlocked and existing_audit is not None:
            unlocked_audit = unlock_existing_audit(
                audit_id, unlock_source=plan if plan in {"mini_pass", "short_pass"} else "single_pass", owner_account_id=account_id, store=store
            )
        elif target_already_unlocked and audit_id:
            unlocked_audit = unlock_existing_audit(
                audit_id,
                unlock_source=str(existing_audit.get("unlock_source") or "single_pass"),
                owner_account_id=account_id,
                store=store,
            )
        store.update_account(
            account_id,
            add_credits=1 if (grant_credit and plan == "single_pass") else 0,
            add_mini_credits=1 if (grant_credit and plan == "mini_pass") else 0,
            add_short_credits=1 if (grant_credit and plan == "short_pass") else 0,
            stripe_customer_id=customer_id,
            email=email,
            issue_access_key=True,
        )
    return unlocked_audit


def confirm_checkout_session(
    *,
    session_id: str,
    account_id: str,
    settings: Settings | None = None,
    store: AuditStore | None = None,
) -> dict[str, Any]:
    """Verify completed Checkout session (Stripe API in prod, or local demo_cs_ in dev) and unlock."""
    cfg = settings or get_settings()
    s = store or get_store()
    local_sess = s.get_checkout_session(session_id)

    if session_id.startswith("demo_cs_"):
        if cfg.env != "development" or not local_sess:
            raise HTTPException(status_code=404, detail="Checkout session not found.")
        if local_sess["account_id"] != account_id:
            raise HTTPException(status_code=403, detail="Session does not belong to current account.")
        if local_sess["status"] == "completed":
            audit = unlock_existing_audit(local_sess["audit_id"], unlock_source="stripe_checkout", store=s) if local_sess.get("audit_id") else None
            return {"status": "completed", "plan": local_sess["plan"], "audit": audit, "account": sanitize_account(s.get_or_create_account(account_id))}
        unlocked = _apply_entitlement(
            account_id=account_id,
            plan=local_sess["plan"],
            audit_id=local_sess.get("audit_id"),
            store=s,
        )
        s.save_checkout_session(
            session_id,
            account_id=account_id,
            audit_id=local_sess.get("audit_id"),
            plan=local_sess["plan"],
            status="completed",
        )
        return {"status": "completed", "plan": local_sess["plan"], "audit": unlocked, "account": sanitize_account(s.get_or_create_account(account_id))}

    if not cfg.has_stripe:
        raise HTTPException(status_code=503, detail="Stripe billing is not configured.")

    stripe.api_key = cfg.stripe_secret_key
    sess_obj = stripe.checkout.Session.retrieve(session_id)
    sess = sess_obj.to_dict() if hasattr(sess_obj, "to_dict") else dict(sess_obj)
    if sess.get("payment_status") not in {"paid", "no_payment_required"}:
        raise HTTPException(status_code=402, detail="Stripe Checkout payment has not settled yet.")

    meta = sess.get("metadata") or {}
    meta_account = meta.get("account_id") or sess.get("client_reference_id") or account_id
    if meta_account != account_id:
        raise HTTPException(status_code=403, detail="Checkout session does not match active account.")

    plan = meta.get("plan") or ("pro_monthly" if sess.get("mode") == "subscription" else "single_pass")
    audit_id = meta.get("audit_id") or None
    event_key = f"session_confirm:{session_id}"
    unlocked = None
    if s.mark_stripe_event_processed(event_key, "checkout.session.confirm"):
        try:
            unlocked = _apply_entitlement(
                account_id=meta_account,
                plan=plan,
                audit_id=audit_id,
                customer_id=sess.get("customer"),
                subscription_id=sess.get("subscription"),
                email=(sess.get("customer_details") or {}).get("email"),
                store=s,
            )
            s.save_checkout_session(session_id, account_id=meta_account, audit_id=audit_id, plan=plan, status="completed")
        except Exception:
            s.unmark_stripe_event_processed(event_key)
            raise
    elif audit_id:
        unlocked = unlock_existing_audit(
            audit_id, unlock_source="stripe_checkout", owner_account_id=meta_account, store=s
        )

    acct_after = s.get_or_create_account(meta_account)
    _maybe_send_access_key_email(
        email=(sess.get("customer_details") or {}).get("email") or acct_after.get("email"),
        access_key=acct_after.get("access_key"),
        plan=plan,
        audit_id=audit_id,
        dedup_token=session_id,
        settings=cfg,
        store=s,
    )
    return {
        "status": "completed",
        "plan": plan,
        "audit": unlocked,
        "account": sanitize_account(acct_after),
        "amount_total": sess.get("amount_total"),
        "currency": sess.get("currency") or "eur",
    }


def handle_stripe_webhook(
    payload: bytes,
    sig_header: str | None,
    *,
    settings: Settings | None = None,
    store: AuditStore | None = None,
) -> dict[str, Any]:
    """Verify Stripe Webhook HMAC signature cleanly and apply idempotent entitlement updates."""
    cfg = settings or get_settings()
    s = store or get_store()

    if not cfg.stripe_webhook_secret:
        raise HTTPException(status_code=503, detail="STRIPE_WEBHOOK_SECRET is not configured.")
    if not sig_header:
        raise HTTPException(status_code=400, detail="Missing Stripe-Signature header.")

    try:
        event_obj = stripe.Webhook.construct_event(payload, sig_header, cfg.stripe_webhook_secret)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid webhook payload: {exc}") from exc
    except stripe.SignatureVerificationError as exc:
        raise HTTPException(status_code=400, detail="Invalid Stripe webhook signature.") from exc

    event = event_obj.to_dict() if hasattr(event_obj, "to_dict") else dict(event_obj)
    event_id = event.get("id", "")
    event_type = event.get("type", "")
    if s.is_stripe_event_processed(event_id):
        return {"received": True, "duplicate": True, "event_id": event_id}

    data_obj = (event.get("data") or {}).get("object") or {}
    if event_type in {"checkout.session.completed", "checkout.session.async_payment_succeeded"}:
        payment_status = data_obj.get("payment_status")
        is_paid = (
            event_type == "checkout.session.async_payment_succeeded"
            or payment_status in {"paid", "no_payment_required", None}
        )
        meta = data_obj.get("metadata") or {}
        account_id = meta.get("account_id") or data_obj.get("client_reference_id")
        plan = meta.get("plan") or ("pro_monthly" if data_obj.get("mode") == "subscription" else "single_pass")
        audit_id = meta.get("audit_id") or None
        if account_id and is_paid:
            session_id = data_obj.get("id", "")
            confirm_key = f"session_confirm:{session_id}" if session_id else ""
            newly_confirmed = (not confirm_key) or s.mark_stripe_event_processed(confirm_key, event_type)
            if newly_confirmed:
                try:
                    _apply_entitlement(
                        account_id=account_id,
                        plan=plan,
                        audit_id=audit_id,
                        customer_id=data_obj.get("customer"),
                        subscription_id=data_obj.get("subscription"),
                        email=(data_obj.get("customer_details") or {}).get("email"),
                        store=s,
                    )
                    if session_id:
                        s.save_checkout_session(
                            session_id,
                            account_id=account_id,
                            audit_id=audit_id,
                            plan=plan,
                            status="completed",
                        )
                    acct_wh = s.get_or_create_account(account_id)
                    _maybe_send_access_key_email(
                        email=(data_obj.get("customer_details") or {}).get("email") or acct_wh.get("email"),
                        access_key=acct_wh.get("access_key"),
                        plan=plan,
                        audit_id=audit_id,
                        dedup_token=session_id or event_id,
                        settings=cfg,
                        store=s,
                    )
                except Exception:
                    if confirm_key:
                        s.unmark_stripe_event_processed(confirm_key)
                    raise
    elif event_type in {"customer.subscription.deleted", "invoice.payment_failed"}:
        sub_meta = (data_obj.get("subscription_details") or {}).get("metadata") or {}
        parent_meta = ((data_obj.get("parent") or {}).get("subscription_details") or {}).get("metadata") or {}
        account_id = (
            (data_obj.get("metadata") or {}).get("account_id")
            or sub_meta.get("account_id")
            or parent_meta.get("account_id")
            or s.find_account_by_stripe_customer(str(data_obj.get("customer") or ""))
        )
        if account_id:
            if event_type == "invoice.payment_failed" and data_obj.get("billing_reason") == "subscription_create":
                pass
            else:
                s.update_account(account_id, tier="free", stripe_subscription_id="")
    elif event_type == "invoice.paid" and (data_obj.get("subscription") or ((data_obj.get("parent") or {}).get("subscription_details") or {}).get("subscription")):
        sub_meta = (data_obj.get("subscription_details") or {}).get("metadata") or {}
        parent_sub = (data_obj.get("parent") or {}).get("subscription_details") or {}
        account_id = (
            (data_obj.get("metadata") or {}).get("account_id")
            or sub_meta.get("account_id")
            or (parent_sub.get("metadata") or {}).get("account_id")
            or s.find_account_by_stripe_customer(str(data_obj.get("customer") or ""))
        )
        sub_id = str(data_obj.get("subscription") or parent_sub.get("subscription") or "") or None
        if account_id:
            s.update_account(
                account_id,
                tier="pro",
                stripe_customer_id=data_obj.get("customer"),
                stripe_subscription_id=sub_id,
                email=data_obj.get("customer_email"),
                issue_access_key=True,
            )
    elif event_type == "customer.subscription.updated":
        account_id = (data_obj.get("metadata") or {}).get("account_id") or s.find_account_by_stripe_customer(
            str(data_obj.get("customer") or "")
        )
        status = str(data_obj.get("status") or "").lower()
        if account_id:
            if status in {"active", "trialing"}:
                s.update_account(
                    account_id,
                    tier="pro",
                    stripe_customer_id=data_obj.get("customer"),
                    stripe_subscription_id=data_obj.get("id"),
                    issue_access_key=True,
                )
            elif status in {"canceled", "unpaid", "incomplete_expired"}:
                s.update_account(account_id, tier="free", stripe_subscription_id="")

    if not s.mark_stripe_event_processed(event_id, event_type):
        return {"received": True, "duplicate": True, "event_id": event_id}
    return {"received": True, "duplicate": False, "event_id": event_id, "event_type": event_type}


def create_portal_session(
    *,
    account_id: str,
    settings: Settings | None = None,
    store: AuditStore | None = None,
) -> dict[str, Any]:
    """Create a Stripe Customer Portal session for managing Pro subscription and invoices."""
    cfg = settings or get_settings()
    s = store or get_store()
    acct = s.get_or_create_account(account_id)
    customer_id = acct.get("stripe_customer_id")

    if not cfg.has_stripe:
        raise HTTPException(status_code=503, detail="Stripe billing is not configured on this server.")
    if not customer_id:
        raise HTTPException(
            status_code=400,
            detail="No Stripe billing profile is attached to this browser yet. Restore your Access Key first if you subscribed on another device.",
        )

    stripe.api_key = cfg.stripe_secret_key
    portal_obj = stripe.billing_portal.Session.create(
        customer=customer_id,
        return_url=f"{cfg.app_url}/",
    )
    portal = portal_obj.to_dict() if hasattr(portal_obj, "to_dict") else dict(portal_obj)
    return {"portal_url": portal["url"]}


def _resolve_session_or_customer_by_receipt_ref(
    clean_ref: str,
    clean_email: str,
    store: AuditStore,
) -> tuple[str, str | None, dict[str, Any] | None]:
    """Match a Stripe Invoice #, Receipt # (e.g. 1234-5678), or PaymentIntent/Charge ID for a verified billing email."""
    customers_resp = stripe.Customer.list(email=clean_email, limit=10)
    customers = getattr(customers_resp, "data", None) or (customers_resp.get("data") if isinstance(customers_resp, dict) else []) or []

    matched_customer_id: str | None = None
    ref_norm = clean_ref.lstrip("#").strip()

    for raw_cus in customers:
        cus = raw_cus.to_dict() if hasattr(raw_cus, "to_dict") else dict(raw_cus)
        cus_email = str(cus.get("email") or "").strip().lower()
        cus_id = str(cus.get("id") or "").strip()
        if not cus_id or cus_email != clean_email:
            continue

        # 1. Check paid Stripe Invoices (e.g. Invoice number 'A1B2C3D4-0001' or 'in_...')
        inv_resp = stripe.Invoice.list(customer=cus_id, limit=15)
        invoices = getattr(inv_resp, "data", None) or (inv_resp.get("data") if isinstance(inv_resp, dict) else []) or []
        for raw_inv in invoices:
            inv = raw_inv.to_dict() if hasattr(raw_inv, "to_dict") else dict(raw_inv)
            if inv.get("status") != "paid" and not inv.get("paid"):
                continue
            inv_num = str(inv.get("number") or "").strip()
            inv_id = str(inv.get("id") or "").strip()
            if (inv_num and inv_num.lower() == ref_norm.lower()) or (inv_id and inv_id == ref_norm):
                matched_customer_id = cus_id
                break

        # 2. Check paid Stripe Charges (e.g. Receipt number '1234-5678', PaymentIntent 'pi_...', or Charge 'ch_...')
        if not matched_customer_id:
            ch_resp = stripe.Charge.list(customer=cus_id, limit=15)
            charges = getattr(ch_resp, "data", None) or (ch_resp.get("data") if isinstance(ch_resp, dict) else []) or []
            for raw_ch in charges:
                ch = raw_ch.to_dict() if hasattr(raw_ch, "to_dict") else dict(raw_ch)
                if not ch.get("paid"):
                    continue
                rcpt_num = str(ch.get("receipt_number") or "").strip()
                pi_id = str(ch.get("payment_intent") or "").strip()
                ch_id = str(ch.get("id") or "").strip()
                if (rcpt_num and rcpt_num == ref_norm) or (pi_id and pi_id == ref_norm) or (ch_id and ch_id == ref_norm):
                    matched_customer_id = cus_id
                    break

        if matched_customer_id:
            break

    if not matched_customer_id:
        raise HTTPException(
            status_code=404,
            detail="No paid Stripe receipt, invoice, or Checkout session matched that email and reference.",
        )

    acct_id = store.find_account_by_stripe_customer(matched_customer_id)
    matched_session: dict[str, Any] | None = None
    sess_resp = stripe.checkout.Session.list(customer=matched_customer_id, limit=5)
    sessions = getattr(sess_resp, "data", None) or (sess_resp.get("data") if isinstance(sess_resp, dict) else []) or []
    for raw_s in sessions:
        s_dict = raw_s.to_dict() if hasattr(raw_s, "to_dict") else dict(raw_s)
        if s_dict.get("payment_status") in {"paid", "no_payment_required"}:
            matched_session = s_dict
            if not acct_id:
                meta = s_dict.get("metadata") or {}
                acct_id = meta.get("account_id") or s_dict.get("client_reference_id")
            break

    if not acct_id:
        raise HTTPException(status_code=404, detail="No CiteGuard account linked to that Stripe customer.")
    return acct_id, matched_customer_id, matched_session


def restore_from_stripe_session(
    *,
    session_id: str,
    email: str,
    settings: Settings | None = None,
    store: AuditStore | None = None,
) -> dict[str, Any]:
    """Restore access to an existing paid account via Stripe Session ID, Receipt #, or Invoice # + matching email."""
    cfg = settings or get_settings()
    s = store or get_store()
    if not cfg.has_stripe:
        raise HTTPException(status_code=503, detail="Stripe lookup unavailable in sandbox mode.")

    clean_ref = (session_id or "").strip()
    clean_email = (email or "").strip().lower()
    if not clean_ref or not clean_email:
        raise HTTPException(status_code=400, detail="Both billing email and Stripe receipt/session reference are required.")

    stripe.api_key = cfg.stripe_secret_key
    if not clean_ref.startswith("cs_"):
        acct_id, cus_id, matched_sess = _resolve_session_or_customer_by_receipt_ref(clean_ref, clean_email, s)
        if matched_sess and matched_sess.get("id"):
            ms_id = str(matched_sess["id"])
            meta = matched_sess.get("metadata") or {}
            plan = meta.get("plan") or ("pro_monthly" if matched_sess.get("mode") == "subscription" else "single_pass")
            audit_id = meta.get("audit_id") or None
            restore_key = f"session_confirm:{ms_id}"
            if s.mark_stripe_event_processed(restore_key, "checkout.session.restore"):
                try:
                    _apply_entitlement(
                        account_id=acct_id,
                        plan=plan,
                        audit_id=audit_id,
                        customer_id=cus_id,
                        subscription_id=matched_sess.get("subscription"),
                        email=clean_email,
                        store=s,
                    )
                    s.save_checkout_session(ms_id, account_id=acct_id, audit_id=audit_id, plan=plan, status="completed")
                except Exception:
                    s.unmark_stripe_event_processed(restore_key)
                    raise
        return s.update_account(acct_id, email=clean_email, stripe_customer_id=cus_id, issue_access_key=True)

    try:
        sess_obj = stripe.checkout.Session.retrieve(clean_ref)
    except Exception as exc:
        raise HTTPException(status_code=404, detail="Stripe Checkout Session not found.") from exc

    sess = sess_obj.to_dict() if hasattr(sess_obj, "to_dict") else dict(sess_obj)
    if sess.get("payment_status") not in {"paid", "no_payment_required"}:
        raise HTTPException(status_code=402, detail="This Checkout session is not paid.")

    cust_email = ((sess.get("customer_details") or {}).get("email") or sess.get("customer_email") or "").strip().lower()
    if not cust_email or cust_email != (email or "").strip().lower():
        raise HTTPException(status_code=403, detail="Email does not match the Stripe receipt email for this session.")

    meta = sess.get("metadata") or {}
    acct_id = meta.get("account_id") or sess.get("client_reference_id")
    if not acct_id:
        raise HTTPException(status_code=404, detail="No CiteGuard account linked to that session.")

    # Idempotently reconcile entitlement if neither webhook nor confirm-session completed earlier
    plan = meta.get("plan") or ("pro_monthly" if sess.get("mode") == "subscription" else "single_pass")
    audit_id = meta.get("audit_id") or None
    clean_sess_id = session_id.strip()
    restore_key = f"session_confirm:{clean_sess_id}"
    if s.mark_stripe_event_processed(restore_key, "checkout.session.restore"):
        try:
            _apply_entitlement(
                account_id=acct_id,
                plan=plan,
                audit_id=audit_id,
                customer_id=sess.get("customer"),
                subscription_id=sess.get("subscription"),
                email=cust_email,
                store=s,
            )
            s.save_checkout_session(clean_sess_id, account_id=acct_id, audit_id=audit_id, plan=plan, status="completed")
        except Exception:
            s.unmark_stripe_event_processed(restore_key)
            raise

    acct = s.update_account(
        acct_id,
        email=cust_email,
        stripe_customer_id=sess.get("customer"),
        issue_access_key=True,
    )
    return acct
