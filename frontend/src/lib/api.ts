import type {
  AccountInfo,
  AuditReportData,
  CitationResult,
  HealthInfo,
  RecentAuditSummary,
} from "./types";

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const STORAGE_ACCOUNT_KEY = "citeguard_account_id_v1";
let memoryAccountId: string | null = null;

export function getOrCreateAccountId(): string {
  if (typeof window === "undefined") {
    return "guest_ssr000";
  }
  try {
    const existing = window.localStorage.getItem(STORAGE_ACCOUNT_KEY);
    if (existing && /^[A-Za-z0-9_-]{6,64}$/.test(existing)) {
      memoryAccountId = existing;
      return existing;
    }
  } catch {
    if (memoryAccountId) return memoryAccountId;
  }
  if (memoryAccountId) {
    return memoryAccountId;
  }
  const generated = `guest_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  memoryAccountId = generated;
  try {
    window.localStorage.setItem(STORAGE_ACCOUNT_KEY, generated);
  } catch {
    // Fallback to in-memory account ID when storage is blocked
  }
  return generated;
}

export function setStoredAccountId(accountId: string): void {
  if (typeof window !== "undefined" && /^[A-Za-z0-9_-]{6,64}$/.test(accountId)) {
    memoryAccountId = accountId;
    try {
      window.localStorage.setItem(STORAGE_ACCOUNT_KEY, accountId);
    } catch {
      // Ignore storage quota/security errors in restricted browsers
    }
  }
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  opts: { retries?: number; retryDelayMs?: number } = {}
): Promise<T> {
  const retries = opts.retries ?? 5;
  const retryDelayMs = opts.retryDelayMs ?? 5000;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const headers = new Headers(init.headers || {});
    headers.set("X-CiteGuard-Account", getOrCreateAccountId());
    try {
      const resp = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers,
      });

      if (resp.status >= 502 && resp.status <= 504 && attempt < retries) {
        await sleep(retryDelayMs);
        continue;
      }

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
    } catch (err) {
      lastError = err;
      const isNetworkWakeup = err instanceof TypeError;
      if (isNetworkWakeup && attempt < retries) {
        await sleep(retryDelayMs);
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Network error.");
}

export async function fetchHealth(): Promise<HealthInfo> {
  return apiFetch<HealthInfo>("/api/health", {}, { retries: 0 });
}

export async function fetchAccount(): Promise<{
  account: AccountInfo;
  recent_audits: RecentAuditSummary[];
}> {
  return apiFetch("/api/account/me", {}, { retries: 0 });
}

export async function runAuditUpload(files: File[], text: string): Promise<AuditReportData> {
  const formData = new FormData();
  for (const f of files) {
    formData.append("files", f);
  }
  if (text.trim()) {
    formData.append("text", text.trim());
  }
  return apiFetch<AuditReportData>("/api/audit", {
    method: "POST",
    body: formData,
  });
}

export async function runDemoAudit(): Promise<AuditReportData> {
  return apiFetch<AuditReportData>("/api/audit/demo", { method: "POST" });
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
  return apiFetch<CitationResult>("/api/verify/single", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function createCheckout(payload: {
  plan: "single_pass" | "pro_monthly";
  audit_id?: string | null;
  email?: string;
}): Promise<{ mode: string; session_id: string; checkout_url: string }> {
  try {
    return await apiFetch(
      "/api/billing/checkout",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      { retries: 10, retryDelayMs: 5000 }
    );
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error("Could not reach the payment server while waking up. Please retry in a few seconds.");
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
  return apiFetch(
    "/api/billing/confirm-session",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId }),
    },
    { retries: 10, retryDelayMs: 5000 }
  );
}

export function getExportUrl(auditId: string, kind: "bibtex" | "pdf" | "json"): string {
  return `${API_BASE}/api/audit/${encodeURIComponent(auditId)}/export/${kind}`;
}

export async function downloadExportFile(auditId: string, kind: "bibtex" | "pdf"): Promise<void> {
  const url = getExportUrl(auditId, kind);
  const retries = 10;
  const retryDelayMs = 5000;
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url, {
        headers: { "X-CiteGuard-Account": getOrCreateAccountId() },
      });
      if (resp.status >= 502 && resp.status <= 504 && attempt < retries) {
        await sleep(retryDelayMs);
        continue;
      }
      if (!resp.ok) {
        let detail = `Export failed (${resp.status})`;
        try {
          const errBody = await resp.json();
          if (errBody?.detail) detail = String(errBody.detail);
        } catch {
          // keep status fallback
        }
        throw new Error(detail);
      }
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download = kind === "bibtex" ? `${auditId}_verified.bib` : `${auditId}_certificate.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
      return;
    } catch (err) {
      lastError = err;
      if (err instanceof TypeError && attempt < retries) {
        await sleep(retryDelayMs);
        continue;
      }
      throw err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Download failed.");
}

export async function searchVerifiedLiterature(
  query: string,
  limit = 6
): Promise<{ query: string; count: number; results: import("./types").SearchLiteratureResult[] }> {
  return apiFetch(`/api/search?query=${encodeURIComponent(query)}&limit=${limit}`);
}

export async function restoreAccount(payload: {
  access_key?: string;
  stripe_session_id?: string;
  email?: string;
}): Promise<{ account: AccountInfo; recent_audits: RecentAuditSummary[] }> {
  const res = await apiFetch<{ account: AccountInfo; recent_audits: RecentAuditSummary[] }>(
    "/api/account/restore",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  setStoredAccountId(res.account.account_id);
  return res;
}

export async function openBillingPortal(): Promise<{ portal_url: string }> {
  return apiFetch("/api/billing/portal", { method: "POST" });
}
