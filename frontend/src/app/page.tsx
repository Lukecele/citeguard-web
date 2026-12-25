"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Database,
  History,
  Info,
  KeyRound,
  Layers,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import AccountModal from "@/components/AccountModal";
import AuditReport from "@/components/AuditReport";
import LiteratureSearch from "@/components/LiteratureSearch";
import PricingSection from "@/components/PricingSection";
import SingleVerifier from "@/components/SingleVerifier";
import UploadWorkbench from "@/components/UploadWorkbench";
import {
  ApiError,
  type BillingPlan,
  confirmCheckoutSession,
  createCheckout,
  fetchAccount,
  fetchAuditById,
  fetchHealth,
  runAuditUpload,
  runDemoAudit,
  unlockAuditWithCredit,
} from "@/lib/api";
import type {
  AccountInfo,
  AuditReportData,
  HealthInfo,
  RecentAuditSummary,
} from "@/lib/types";

const PENDING_SESSION_KEY = "citeguard_pending_checkout_session";
const PENDING_PLAN_KEY = "citeguard_pending_checkout_plan";

function trackEvent(name: string, params: Record<string, unknown> = {}) {
  const w =
    typeof window !== "undefined"
      ? (window as Window & { gtag?: (...a: unknown[]) => void })
      : null;
  if (w && typeof w.gtag === "function") {
    w.gtag("event", name, params);
  }
}

function getPlanMeta(plan: string) {
  if (plan === "pro_monthly") {
    return { item_id: plan, item_name: "CiteGuard Pro Researcher", price: 15 };
  }
  if (plan === "mini_pass") {
    return { item_id: plan, item_name: "CiteGuard Mini Check (up to 25 refs)", price: 1.9 };
  }
  if (plan === "short_pass") {
    return { item_id: plan, item_name: "CiteGuard Short Paper Pass (up to 40 refs)", price: 3.9 };
  }
  return { item_id: plan, item_name: "CiteGuard Single Paper Pass", price: 7 };
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<"audit" | "single" | "search">("audit");
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [engineWaking, setEngineWaking] = useState(true);
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [recentAudits, setRecentAudits] = useState<RecentAuditSummary[]>([]);
  const [currentAudit, setCurrentAudit] = useState<AuditReportData | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  const [loadingAudit, setLoadingAudit] = useState(false);
  const [auditProgress, setAuditProgress] = useState<{
    completed: number;
    target: number;
    total: number;
  } | null>(null);
  const [copiedBannerKey, setCopiedBannerKey] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: "success" | "error" | "info"; text: string } | null>(null);
  const checkoutRedirectingRef = useRef(false);

  // Reset Stripe redirect button state when users return via browser Back / bfcache
  useEffect(() => {
    const resetCheckoutState = () => {
      checkoutRedirectingRef.current = false;
      setCheckoutLoading((prev) => (prev === "credit" ? prev : null));
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible" && checkoutRedirectingRef.current) {
        resetCheckoutState();
      }
    };
    window.addEventListener("pageshow", resetCheckoutState);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pageshow", resetCheckoutState);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const refreshState = useCallback(async (): Promise<boolean> => {
    try {
      const [h, acc] = await Promise.all([fetchHealth(), fetchAccount()]);
      setHealth(h);
      setAccount(acc.account);
      setRecentAudits(acc.recent_audits);
      setEngineWaking(false);
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    let active = true;
    let attempts = 0;
    const wakePoll = async () => {
      const ok = await refreshState();
      if (!active || ok) return;
      attempts += 1;
      if (attempts < 15) {
        setTimeout(() => {
          if (active) void wakePoll();
        }, 4000);
      } else {
        setEngineWaking(false);
      }
    };
    void wakePoll();
    return () => {
      active = false;
    };
  }, [refreshState]);

  // Handle Stripe or local sandbox Checkout redirects safely without losing session_id before confirmation
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkoutState = params.get("checkout");
    let sessionId = params.get("session_id");
    const auditId = params.get("audit_id");
    const queryPlan = params.get("plan");

    if (checkoutState === "cancelled") {
      let cancelledPlan = queryPlan || "unknown";
      try {
        if (!queryPlan) {
          cancelledPlan = window.sessionStorage.getItem(PENDING_PLAN_KEY) || "unknown";
        }
        window.sessionStorage.removeItem(PENDING_SESSION_KEY);
        window.sessionStorage.removeItem(PENDING_PLAN_KEY);
      } catch {
        // ignore
      }
      trackEvent("checkout_cancelled", { plan: cancelledPlan });
      window.history.replaceState({}, "", window.location.pathname);
      setBanner({ kind: "info", text: "Checkout cancelled. No charges were made." });
      if (auditId) {
        void fetchAuditById(auditId).then(setCurrentAudit).catch(() => {});
      }
      return;
    }

    if ((checkoutState === "success" || checkoutState === "demo_confirm") && sessionId) {
      try {
        window.sessionStorage.setItem(PENDING_SESSION_KEY, sessionId);
      } catch {
        // ignore
      }
    } else if (!checkoutState) {
      try {
        sessionId = window.sessionStorage.getItem(PENDING_SESSION_KEY);
      } catch {
        sessionId = null;
      }
      if (!sessionId) {
        if (auditId) {
          void fetchAuditById(auditId)
            .then((loaded) => {
              setCurrentAudit(loaded);
              window.history.replaceState({}, "", window.location.pathname);
            })
            .catch(() => {
              setBanner({ kind: "info", text: "That saved audit report could not be found or has expired." });
            });
        }
        return;
      }
    } else {
      return;
    }

    setBanner({ kind: "info", text: "Verifying payment & unlocking your full citation audit..." });
    void confirmCheckoutSession(sessionId)
      .then((res) => {
        try {
          window.sessionStorage.removeItem(PENDING_SESSION_KEY);
          window.sessionStorage.removeItem(PENDING_PLAN_KEY);
        } catch {
          // ignore
        }
        const purchaseTrackedKey = `citeguard_purchase_tracked_${sessionId}`;
        let alreadyTracked = false;
        try {
          alreadyTracked = window.sessionStorage.getItem(purchaseTrackedKey) === "1";
          if (!alreadyTracked) {
            window.sessionStorage.setItem(purchaseTrackedKey, "1");
          }
        } catch {
          // ignore
        }
        if (!alreadyTracked && !sessionId.startsWith("demo_cs_")) {
          const item = getPlanMeta(res.plan);
          const value =
            typeof res.amount_total === "number" ? res.amount_total / 100 : item.price;
          const currency = (res.currency || "eur").toUpperCase();
          trackEvent("purchase", {
            transaction_id: sessionId,
            currency,
            value,
            plan: res.plan,
            items: [{ ...item, price: value, quantity: 1 }],
          });
        }
        window.history.replaceState({}, "", window.location.pathname);
        setAccount(res.account);
        if (res.audit) {
          setCurrentAudit(res.audit);
        }
        setBanner({
          kind: "success",
          text:
            res.plan === "pro_monthly"
              ? "CiteGuard Pro is now active! Unlimited manuscript audits and exports unlocked."
              : res.audit
                ? "Payment verified! All citations and Clean .bib / PDF Certificate exports are unlocked."
                : res.plan === "mini_pass"
                  ? "Payment verified! 1 Mini Check credit (up to 25 refs) added to your account."
                  : res.plan === "short_pass"
                    ? "Payment verified! 1 Short Paper credit (up to 40 refs) added to your account."
                    : "Payment verified! 1 Single Paper Pass credit added — paste or upload a paper below and click 'Use 1 Pass Credit'.",
        });
        void refreshState();
      })
      .catch((err) => {
        if (err instanceof ApiError && (err.status === 400 || err.status === 403 || err.status === 404)) {
          try {
            window.sessionStorage.removeItem(PENDING_SESSION_KEY);
            window.sessionStorage.removeItem(PENDING_PLAN_KEY);
          } catch {
            // ignore
          }
          window.history.replaceState({}, "", window.location.pathname);
        } else if (auditId) {
          void fetchAuditById(auditId).then(setCurrentAudit).catch(() => {});
        }
        setBanner({
          kind: "error",
          text:
            (err instanceof Error ? err.message : "Could not confirm checkout session.") +
            " Your Stripe payment can also be synced anytime via Account -> Stripe Receipt.",
        });
      });
  }, [refreshState]);

  const handleRunAudit = async (files: File[], text: string) => {
    setLoadingAudit(true);
    setAuditProgress(null);
    setBanner(null);
    try {
      const report = await runAuditUpload(files, text, (prog) => {
        setAuditProgress(prog);
      });
      setCurrentAudit(report);
      trackEvent("audit_completed", {
        file_format: report.file_format,
        total_citations: report.total_citations,
      });
      void refreshState();
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Audit failed. Check API server connection.",
      });
    } finally {
      setLoadingAudit(false);
      setAuditProgress(null);
    }
  };

  const handleRunDemo = async () => {
    setLoadingAudit(true);
    setBanner(null);
    try {
      const report = await runDemoAudit();
      setCurrentAudit(report);
      void refreshState();
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not load forensic demo.",
      });
    } finally {
      setLoadingAudit(false);
    }
  };

  const handleCheckout = async (plan: BillingPlan, targetAuditId?: string) => {
    setCheckoutLoading(plan);
    setBanner(null);
    const item = getPlanMeta(plan);
    try {
      window.sessionStorage.setItem(PENDING_PLAN_KEY, plan);
    } catch {
      // ignore
    }
    trackEvent("checkout_started", { plan, has_audit_id: targetAuditId ? 1 : 0 });
    trackEvent("begin_checkout", {
      currency: "EUR",
      value: item.price,
      plan,
      items: [{ ...item, quantity: 1 }],
    });
    try {
      const res = await createCheckout({
        plan,
        audit_id: targetAuditId || undefined,
      });
      checkoutRedirectingRef.current = true;
      window.location.href = res.checkout_url;
    } catch (err) {
      checkoutRedirectingRef.current = false;
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not initiate Stripe Checkout.",
      });
      setCheckoutLoading(null);
    }
  };

  const handleUnlockCredit = async () => {
    if (!currentAudit) return;
    setCheckoutLoading("credit");
    try {
      const unlocked = await unlockAuditWithCredit(currentAudit.audit_id, (prog) => {
        if (prog.target > 0) {
          setBanner({
            kind: "info",
            text: `Unlocking remaining citations (${prog.completed} / ${prog.target} checked)...`,
          });
        }
      });
      setCurrentAudit(unlocked);
      setBanner({
        kind: "success",
        text:
          account?.tier === "pro" || unlocked.unlock_source === "pro"
            ? "Full audit & exports unlocked with CiteGuard Pro."
            : "1 Single Paper Pass credit applied — full audit unlocked.",
      });
      void refreshState();
    } catch (err) {
      setBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to apply pass credit.",
      });
    } finally {
      setCheckoutLoading(null);
    }
  };

  const freeLimit = health?.free_citation_limit ?? 15;
  const freeDailyLimit = health?.free_daily_citation_limit ?? freeLimit;
  const totalCredits =
    (account?.single_pass_credits ?? 0) +
    (account?.short_pass_credits ?? 0) +
    (account?.mini_pass_credits ?? 0);

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-emerald-400 shadow-xs">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-slate-900">
                  CiteGuard
                </span>
                <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-mono font-bold text-emerald-700 border border-emerald-200">
                  WEB
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Forensic Citation Integrity · Powered by{" "}
                <a
                  href="https://github.com/Lukecele/citeguard-mcp"
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono underline decoration-slate-300 hover:text-slate-900"
                >
                  citeguard-mcp
                </a>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <a
              href="https://lucacelebrano.me/"
              className="hidden md:inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-slate-300 hover:text-slate-900"
            >
              ← lucacelebrano.me
            </a>
            {health ? (
              <span
                title="Crossref, DataCite, PubMed, OpenAlex & arXiv connected"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-[11px] font-medium text-emerald-800"
              >
                <Database className="h-3 w-3 text-emerald-600" />
                Registries Live
              </span>
            ) : engineWaking ? (
              <span
                title="Connecting to citation verification registries"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800"
              >
                <Loader2 className="h-3 w-3 animate-spin" />
                Connecting...
              </span>
            ) : null}

            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold border transition ${
                account?.tier === "pro"
                  ? "border-slate-900 bg-slate-900 text-white hover:bg-slate-800"
                  : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"
              }`}
            >
              {account?.tier === "pro" ? (
                <>
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  Pro Unlimited
                </>
              ) : (
                <>
                  <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                  Account
                  {totalCredits > 0 && (
                    <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-[10px] text-emerald-800">
                      {totalCredits} credit
                    </span>
                  )}
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {/* Hero Header */}
        <div className="mb-8 text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50/70 px-3 py-1 text-xs font-semibold text-emerald-800">
            <Layers className="h-3.5 w-3.5" />
            5 Official Registries in Real Time: Crossref · DataCite · PubMed · OpenAlex · arXiv
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Stop Hallucinated &amp; Chimera Citations{" "}
            <span className="text-emerald-700">Before Peer Review.</span>
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-600 sm:text-base">
            Drop your <span className="font-mono font-semibold text-slate-800">.pdf</span>,{" "}
            <span className="font-mono font-semibold text-slate-800">.docx</span>,{" "}
            <span className="font-mono font-semibold text-slate-800">.tex + .bib</span>,{" "}
            <span className="font-mono font-semibold text-slate-800">.ris</span> /{" "}
            <span className="font-mono font-semibold text-slate-800">.nbib</span>, or{" "}
            <span className="font-mono font-semibold text-slate-800">.zip</span> (Overleaf) manuscript.
            CiteGuard flags broken DOIs, mismatched authors/titles/years, and retracted papers in seconds.
          </p>
        </div>

        {/* Status Notification Banner */}
        {banner && (
          <div
            className={`mb-6 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium ${
              banner.kind === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : banner.kind === "error"
                  ? "border-red-200 bg-red-50 text-red-900"
                  : "border-slate-200 bg-white text-slate-800"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {banner.kind === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : banner.kind === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0" />
              ) : (
                <Info className="h-4 w-4 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
            {banner.kind === "success" && account?.access_key && (
              <div className="flex items-center gap-2">
                <code className="rounded-md border border-emerald-200 bg-white px-2 py-1 font-mono text-xs text-slate-800">
                  {account.access_key}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    if (navigator.clipboard?.writeText && account.access_key) {
                      navigator.clipboard.writeText(account.access_key).then(() => {
                        setCopiedBannerKey(true);
                        setTimeout(() => setCopiedBannerKey(false), 1800);
                      }).catch(() => {});
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-bold text-emerald-900 hover:bg-emerald-100"
                >
                  {copiedBannerKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedBannerKey ? "Key Copied" : "Save Access Key"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Main Workbench Box */}
        <div id="workbench" className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="grid w-full grid-cols-3 rounded-xl bg-slate-100 p-1 sm:inline-flex sm:w-auto">
              <button
                type="button"
                onClick={() => setActiveTab("audit")}
                className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-bold transition sm:px-4 ${
                  activeTab === "audit"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <UploadCloud className="h-4 w-4 shrink-0" />
                <span className="sm:hidden">Doc Audit</span>
                <span className="hidden sm:inline">Full Document Audit</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("single")}
                className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-bold transition sm:px-4 ${
                  activeTab === "single"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Search className="h-4 w-4 shrink-0" />
                <span className="sm:hidden">Single Ref</span>
                <span className="hidden sm:inline">Single Citation Inspector</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("search")}
                className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-bold transition sm:px-4 ${
                  activeTab === "search"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <BookOpen className="h-4 w-4 shrink-0" />
                <span className="sm:hidden">Find Papers</span>
                <span className="hidden sm:inline">Find Verified Papers</span>
              </button>
            </div>

            <span className="text-xs text-slate-500">
              Free preview: up to <strong className="text-slate-800">{freeLimit} citations / upload</strong> ({freeDailyLimit}/24h) · Zero API key needed
            </span>
          </div>

          {activeTab === "audit" ? (
            <UploadWorkbench
              loading={loadingAudit}
              freeLimit={freeLimit}
              progress={auditProgress}
              onRunAudit={handleRunAudit}
              onRunDemo={handleRunDemo}
            />
          ) : activeTab === "single" ? (
            <SingleVerifier />
          ) : (
            <LiteratureSearch />
          )}
        </div>

        {/* Active Audit Results */}
        {currentAudit && (
          <div className="mt-8">
            <AuditReport
              key={currentAudit.audit_id}
              audit={currentAudit}
              account={account}
              checkoutLoading={checkoutLoading}
              onUnlockCheckout={(plan) =>
                handleCheckout(plan, currentAudit.exports_unlocked ? undefined : currentAudit.audit_id)
              }
              onUnlockCredit={handleUnlockCredit}
            />
          </div>
        )}

        {/* Recent Local / Account Audits */}
        {recentAudits.length > 0 && (
          <section className="mt-10 rounded-2xl border border-slate-200 bg-white p-5">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
              <History className="h-4 w-4" />
              Recent Audits
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {recentAudits.slice(0, 6).map((ra) => (
                <button
                  key={ra.audit_id}
                  type="button"
                  onClick={() => {
                    void fetchAuditById(ra.audit_id).then(setCurrentAudit);
                  }}
                  className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-left text-xs transition hover:border-slate-400 hover:bg-slate-50"
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate font-semibold text-slate-900">{ra.filename}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {ra.locked_citations > 0
                        ? `${ra.audited_citations}/${ra.total_citations} checked · ${ra.locked_citations} not verified`
                        : `${ra.audited_citations}/${ra.total_citations} refs · ${ra.integrity_score}%`}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      ra.exports_unlocked
                        ? "bg-emerald-50 text-emerald-700"
                        : ra.locked_citations > 0
                          ? "bg-amber-50 text-amber-800"
                          : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {ra.exports_unlocked ? "Unlocked" : ra.locked_citations > 0 ? "Preview" : "Free"}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <PricingSection
          currentTier={account?.tier ?? "free"}
          checkoutLoading={checkoutLoading}
          onSelectPlan={(plan) =>
            handleCheckout(
              plan,
              currentAudit && !currentAudit.exports_unlocked ? currentAudit.audit_id : undefined
            )
          }
          activeCitationCount={
            currentAudit && !currentAudit.exports_unlocked ? currentAudit.total_citations : undefined
          }
        />
      </main>

      <AccountModal
        open={accountModalOpen}
        account={account}
        onClose={() => setAccountModalOpen(false)}
        onAccountRestored={(restoredAcct, audits) => {
          setAccount(restoredAcct);
          setRecentAudits(audits);
          if (restoredAcct.tier === "pro" && currentAudit && !currentAudit.exports_unlocked) {
            void unlockAuditWithCredit(currentAudit.audit_id)
              .then((unlocked) => {
                setCurrentAudit(unlocked);
                void refreshState();
              })
              .catch(() => {});
          }
          setBanner({
            kind: "success",
            text:
              restoredAcct.tier === "pro"
                ? "CiteGuard Pro account restored across devices!"
                : "CiteGuard account & credits restored!",
          });
        }}
      />

      <footer className="border-t border-slate-200 bg-white py-6 text-xs text-slate-500">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
          <div>
            <strong className="text-slate-800">CiteGuard Web</strong> · Built on open-source{" "}
            <a
              href="https://github.com/Lukecele/citeguard-mcp"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-slate-900"
            >
              citeguard-mcp
            </a>{" "}
            by{" "}
            <a
              href="https://lucacelebrano.me"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-slate-700 hover:text-slate-900"
            >
              Luca Celebrano
            </a>{" "}
            (Independent Researcher, Naples, Italy)
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/doi-checker" className="hover:text-slate-900">
              DOI Checker
            </Link>
            <Link href="/bibtex-verifier" className="hover:text-slate-900">
              BibTeX Verifier
            </Link>
            <Link href="/retraction-checker" className="hover:text-slate-900">
              Retraction Checker
            </Link>
            <Link href="/for-labs" className="font-semibold text-emerald-700 hover:text-emerald-800">
              For Labs &amp; Teams
            </Link>
            <span className="text-slate-300">|</span>
            <Link href="/terms" className="hover:text-slate-900">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-slate-900">
              Privacy (GDPR)
            </Link>
            <Link href="/refunds" className="hover:text-slate-900">
              Refunds
            </Link>
            <span className="text-slate-300">|</span>
            <a href="https://pypi.org/project/citeguard-mcp/" target="_blank" rel="noreferrer" className="hover:text-slate-900">
              PyPI
            </a>
            <a href="https://apify.com/accessguard-eaa/citeguard-apify" target="_blank" rel="noreferrer" className="font-medium text-emerald-700 hover:text-emerald-800">
              Apify API
            </a>
            <a href="https://github.com/Lukecele/citeguard-mcp" target="_blank" rel="noreferrer" className="hover:text-slate-900">
              GitHub
            </a>
            <a href="https://serverdex.io/server/io-github-lukecele-citeguard-mcp?utm_source=badge" target="_blank" rel="noreferrer" className="hover:text-slate-900">
              <img src="https://serverdex.io/brand/badge.svg" alt="CiteGuard MCP — listed on Serverdex" width="123" height="40" loading="lazy" />
            </a>
            <a href="mailto:luca.celebrano1@gmail.com" className="hover:text-slate-900">
              luca.celebrano1@gmail.com
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
