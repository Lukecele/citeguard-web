import type {
  AccountInfo,
  AuditJobStatus,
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

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function formatApiErrorDetail(rawDetail: unknown, fallback: string): string {
  if (typeof rawDetail === "string" && rawDetail.trim()) {
    return rawDetail;
  }
  if (Array.isArray(rawDetail) && rawDetail.length > 0) {
    const formatted = rawDetail
      .map((item) => {
        if (item && typeof item === "object") {
          const rec = item as { loc?: unknown[]; msg?: string };
          const loc = Array.isArray(rec.loc)
            ? rec.loc.filter((p) => p !== "body" && p !== "query").join(".")
            : "";
          const msg = rec.msg ? String(rec.msg) : "Invalid value";
          return loc ? `${loc}: ${msg}` : msg;
        }
        return String(item);
      })
      .filter(Boolean)
      .join("; ");
    if (formatted) return formatted;
  }
  if (rawDetail && typeof rawDetail === "object") {
    return JSON.stringify(rawDetail);
  }
  return fallback;
}

async function readHttpError(resp: Response, prefix: string): Promise<ApiError> {
  let detail = `${prefix} (${resp.status})`;
  try {
    const errBody = await resp.json();
    detail = formatApiErrorDetail(errBody?.detail, detail);
  } catch {
    // keep status fallback
  }
  return new ApiError(detail, resp.status);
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
        throw await readHttpError(resp, "Request failed");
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

function buildAuditFormData(files: File[], text: string): FormData {
  const formData = new FormData();
  for (const f of files) {
    formData.append("files", f);
  }
  if (text.trim()) {
    formData.append("text", text.trim());
  }
  return formData;
}

async function pollAuditJobToReport(
  job: AuditJobStatus,
  onProgress?: (progress: { completed: number; target: number; total: number }) => void
): Promise<AuditReportData> {
  if (onProgress) {
    onProgress({
      completed: job.completed_citations,
      target: job.target_citations,
      total: job.total_citations,
    });
  }
  if (job.status === "completed") {
    if (job.audit) return job.audit;
    if (job.audit_id) return fetchAuditById(job.audit_id);
    throw new Error("Audit completed without report payload.");
  }
  if (job.status === "failed") {
    throw new Error(job.error || "Audit failed.");
  }

  const maxPolls = 360; // up to ~5 minutes for 300+ citation PhD theses
  for (let i = 0; i < maxPolls; i++) {
    await sleep(850);
    const cur = await apiFetch<AuditJobStatus>(
      `/api/audit/jobs/${encodeURIComponent(job.job_id)}`,
      {},
      { retries: 3, retryDelayMs: 2500 }
    );
    if (onProgress) {
      onProgress({
        completed: cur.completed_citations,
        target: cur.target_citations,
        total: cur.total_citations,
      });
    }
    if (cur.status === "completed") {
      if (cur.audit) return cur.audit;
      if (cur.audit_id) return fetchAuditById(cur.audit_id);
      throw new Error("Audit completed without report payload.");
    }
    if (cur.status === "failed") {
      throw new Error(cur.error || "Background citation audit failed.");
    }
  }
  throw new Error("Audit timed out while waiting for upstream registries. Please retry.");
}

export async function runAuditUpload(
  files: File[],
  text: string,
  onProgress?: (progress: { completed: number; target: number; total: number }) => void
): Promise<AuditReportData> {
  try {
    const job = await apiFetch<AuditJobStatus>("/api/audit/jobs", {
      method: "POST",
      body: buildAuditFormData(files, text),
    });
    return await pollAuditJobToReport(job, onProgress);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return apiFetch<AuditReportData>("/api/audit", {
        method: "POST",
        body: buildAuditFormData(files, text),
      });
    }
    throw err;
  }
}

export async function runDemoAudit(): Promise<AuditReportData> {
  return apiFetch<AuditReportData>("/api/audit/demo", { method: "POST" });
}

export async function fetchAuditById(auditId: string): Promise<AuditReportData> {
  return apiFetch<AuditReportData>(`/api/audit/${encodeURIComponent(auditId)}`);
}

export async function unlockAuditWithCredit(
  auditId: string,
  onProgress?: (progress: { completed: number; target: number; total: number }) => void
): Promise<AuditReportData> {
  try {
    const job = await apiFetch<AuditJobStatus>(
      `/api/audit/${encodeURIComponent(auditId)}/unlock-job`,
      { method: "POST" }
    );
    return await pollAuditJobToReport(job, onProgress);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return apiFetch<AuditReportData>(`/api/audit/${encodeURIComponent(auditId)}/unlock-with-credit`, {
        method: "POST",
      });
    }
    throw err;
  }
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

export type BillingPlan = "mini_pass" | "short_pass" | "single_pass" | "pro_monthly";

export async function createCheckout(payload: {
  plan: BillingPlan;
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
  amount_total?: number | null;
  currency?: string | null;
}> {
  const settleDelaysMs = [2000, 3000, 4000, 5000];
  let lastErr: unknown;
  for (let i = 0; i <= settleDelaysMs.length; i++) {
    try {
      return await apiFetch(
        "/api/billing/confirm-session",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: sessionId }),
        },
        { retries: 8, retryDelayMs: 4000 }
      );
    } catch (err) {
      lastErr = err;
      if (err instanceof ApiError && err.status === 402 && i < settleDelaysMs.length) {
        await sleep(settleDelaysMs[i]);
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Could not confirm checkout session.");
}

export function getExportUrl(auditId: string, kind: "bibtex" | "ris" | "pdf" | "json"): string {
  return `${API_BASE}/api/audit/${encodeURIComponent(auditId)}/export/${kind}`;
}

export async function downloadExportFile(auditId: string, kind: "bibtex" | "ris" | "pdf"): Promise<void> {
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
        throw await readHttpError(resp, "Export failed");
      }
      const blob = await resp.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objUrl;
      a.download =
        kind === "bibtex"
          ? `${auditId}_verified.bib`
          : kind === "ris"
            ? `${auditId}_verified.ris`
            : `${auditId}_certificate.pdf`;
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
