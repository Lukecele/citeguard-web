import type {
  AccountInfo,
  AuditReportData,
  CitationResult,
  HealthInfo,
  RecentAuditSummary,
} from "./types";
import {
  getBuiltInForensicDemo,
  runBrowserTextAuditFallback,
  verifySingleBrowserFallback,
} from "./clientFallback";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const STORAGE_ACCOUNT_KEY = "citeguard_account_id_v1";

export function getOrCreateAccountId(): string {
  if (typeof window === "undefined") {
    return "guest_ssr000";
  }
  const existing = window.localStorage.getItem(STORAGE_ACCOUNT_KEY);
  if (existing && /^[A-Za-z0-9_-]{6,64}$/.test(existing)) {
    return existing;
  }
  const generated = `guest_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  window.localStorage.setItem(STORAGE_ACCOUNT_KEY, generated);
  return generated;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  headers.set("X-CiteGuard-Account", getOrCreateAccountId());

  const resp = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (!resp.ok) {
    let detail = `Request failed (${resp.status})`;
    try {
      const errBody = await resp.json();
      if (errBody?.detail) {
        detail = String(errBody.detail);
      }
    } catch {
      // keep status fallback
    }
    throw new Error(detail);
  }
  return (await resp.json()) as T;
}

export async function fetchHealth(): Promise<HealthInfo> {
  return apiFetch<HealthInfo>("/api/health");
}

export async function fetchAccount(): Promise<{
  account: AccountInfo;
  recent_audits: RecentAuditSummary[];
}> {
  return apiFetch("/api/account/me");
}

export async function runAuditUpload(file: File | null, text: string): Promise<AuditReportData> {
  const formData = new FormData();
  if (file) {
    formData.append("file", file);
  }
  if (text.trim()) {
    formData.append("text", text.trim());
  }
  try {
    return await apiFetch<AuditReportData>("/api/audit", {
      method: "POST",
      body: formData,
    });
  } catch (err) {
    if (text.trim()) {
      return runBrowserTextAuditFallback(text.trim(), "pasted-manuscript.txt");
    }
    if (file && /\.(bib|tex|md|txt)$/i.test(file.name)) {
      const raw = await file.text();
      return runBrowserTextAuditFallback(raw, file.name);
    }
    throw err;
  }
}

export async function runDemoAudit(): Promise<AuditReportData> {
  try {
    return await apiFetch<AuditReportData>("/api/audit/demo", { method: "POST" });
  } catch {
    return getBuiltInForensicDemo();
  }
}

export async function fetchAuditById(auditId: string): Promise<AuditReportData> {
  return apiFetch<AuditReportData>(`/api/audit/${encodeURIComponent(auditId)}`);
}

export async function unlockAuditWithCredit(auditId: string): Promise<AuditReportData> {
  return apiFetch<AuditReportData>(`/api/audit/${encodeURIComponent(auditId)}/unlock-with-credit`, {
    method: "POST",
  });
}

export async function verifySingleCitation(payload: {
  identifier_or_query: string;
  claimed_title?: string;
  claimed_author?: string;
  claimed_year?: number;
}): Promise<CitationResult> {
  try {
    return await apiFetch<CitationResult>("/api/verify/single", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    return verifySingleBrowserFallback(payload);
  }
}

export async function createCheckout(payload: {
  plan: "single_pass" | "pro_monthly";
  audit_id?: string | null;
  email?: string;
}): Promise<{ mode: string; session_id: string; checkout_url: string }> {
  try {
    return await apiFetch("/api/billing/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(
        "Stripe Checkout backend is initializing. Use the free preview now or contact luca.celebrano1@gmail.com for early access."
      );
    }
    throw err;
  }
}

export async function confirmCheckoutSession(sessionId: string): Promise<{
  status: string;
  plan: string;
  audit?: AuditReportData | null;
  account: AccountInfo;
}> {
  return apiFetch("/api/billing/confirm-session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: sessionId }),
  });
}

export function getExportUrl(auditId: string, kind: "bibtex" | "pdf" | "json"): string {
  return `${API_BASE}/api/audit/${encodeURIComponent(auditId)}/export/${kind}`;
}
