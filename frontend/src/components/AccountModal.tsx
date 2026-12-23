"use client";

import { useEffect, useState } from "react";
import { Check, Copy, CreditCard, ExternalLink, KeyRound, Loader2, Sparkles, X } from "lucide-react";
import { openBillingPortal, restoreAccount } from "@/lib/api";
import type { AccountInfo, RecentAuditSummary } from "@/lib/types";

interface AccountModalProps {
  open: boolean;
  account: AccountInfo | null;
  onClose: () => void;
  onAccountRestored: (account: AccountInfo, audits: RecentAuditSummary[]) => void;
}

export default function AccountModal({
  open,
  account,
  onClose,
  onAccountRestored,
}: AccountModalProps) {
  const [restoreMode, setRestoreMode] = useState<"key" | "stripe">("key");
  const [accessKeyInput, setAccessKeyInput] = useState("");
  const [stripeEmail, setStripeEmail] = useState("");
  const [stripeSessionId, setStripeSessionId] = useState("");
  const [loading, setLoading] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);

  useEffect(() => {
    const resetPortal = () => setPortalLoading(false);
    window.addEventListener("pageshow", resetPortal);
    return () => window.removeEventListener("pageshow", resetPortal);
  }, []);

  if (!open) return null;

  const handleOpenPortal = async () => {
    setPortalLoading(true);
    setMessage(null);
    try {
      const { portal_url } = await openBillingPortal();
      window.location.href = portal_url;
    } catch (err) {
      setMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not open Stripe Billing Portal.",
      });
      setPortalLoading(false);
    }
  };

  const handleRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const res = await restoreAccount(
        restoreMode === "key"
          ? { access_key: accessKeyInput.trim() }
          : { email: stripeEmail.trim(), stripe_session_id: stripeSessionId.trim() }
      );
      onAccountRestored(res.account, res.recent_audits);
      setMessage({ kind: "success", text: "Account restored! Your tier, credits, and audits are synced." });
    } catch (err) {
      setMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to restore account.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-emerald-600" />
            <h3 className="text-lg font-bold text-slate-900">Account, Access Key &amp; Billing</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm">
          {/* Active status */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Active Plan
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  account?.tier === "pro"
                    ? "bg-slate-900 text-white"
                    : "bg-white border border-slate-200 text-slate-800"
                }`}
              >
                {account?.tier === "pro" ? (
                  <>
                    <Sparkles className="h-3 w-3 text-amber-400" />
                    Pro Unlimited (€15/mo)
                  </>
                ) : (
                  (() => {
                    const parts: string[] = [];
                    if (account?.single_pass_credits) parts.push(`${account.single_pass_credits} Paper`);
                    if (account?.short_pass_credits) parts.push(`${account.short_pass_credits} Short`);
                    if (account?.mini_pass_credits) parts.push(`${account.mini_pass_credits} Mini`);
                    return parts.length > 0
                      ? `Free Plan · ${parts.join(", ")} Pass${parts.length > 1 || (account?.single_pass_credits || 0) + (account?.short_pass_credits || 0) + (account?.mini_pass_credits || 0) > 1 ? "es" : ""}`
                      : "Free Plan · 0 Passes";
                  })()
                )}
              </span>
            </div>

            {account?.access_key ? (
              <div className="mt-3 border-t border-slate-200 pt-3">
                <div className="text-xs font-semibold text-slate-700">
                  Cross-Device Access Key (save this to restore Pro/Credits on any device):
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <code className="flex-1 truncate rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900">
                    {account.access_key}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(account.access_key || "");
                      setCopiedKey(true);
                      setTimeout(() => setCopiedKey(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {copiedKey ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                An Access Key is issued automatically as soon as you purchase any pass (€1.90 Mini Check, €3.90 Short Paper, €7 Single Paper) or €15/mo Pro plan.
              </p>
            )}

            {account?.stripe_customer_id && (
              <div className="mt-3 pt-2">
                <button
                  type="button"
                  onClick={handleOpenPortal}
                  disabled={portalLoading}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {portalLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CreditCard className="h-3.5 w-3.5 text-emerald-400" />
                  )}
                  Manage Subscription, Cards &amp; Stripe Invoices
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>

          {/* Cross-device restore */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Restore Purchase on This Browser
              </span>
              <div className="inline-flex shrink-0 rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setRestoreMode("key")}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 ${
                    restoreMode === "key" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                  }`}
                >
                  Access Key
                </button>
                <button
                  type="button"
                  onClick={() => setRestoreMode("stripe")}
                  className={`whitespace-nowrap rounded-md px-2.5 py-1 ${
                    restoreMode === "stripe" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                  }`}
                >
                  Stripe Receipt
                </button>
              </div>
            </div>

            <form onSubmit={handleRestore} className="space-y-2.5">
              {restoreMode === "key" ? (
                <input
                  type="text"
                  value={accessKeyInput}
                  onChange={(e) => setAccessKeyInput(e.target.value)}
                  placeholder="Paste your cgk_... Access Key"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                />
              ) : (
                <div className="space-y-2">
                  <input
                    type="email"
                    value={stripeEmail}
                    onChange={(e) => setStripeEmail(e.target.value)}
                    placeholder="Billing email used on Stripe"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={stripeSessionId}
                    onChange={(e) => setStripeSessionId(e.target.value)}
                    placeholder="Receipt # (1234-5678), Invoice #, or Session ID (cs_...)"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={
                  loading ||
                  (restoreMode === "key" ? !accessKeyInput.trim() : !stripeEmail.trim() || !stripeSessionId.trim())
                }
                className="w-full rounded-xl border border-slate-300 bg-white py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                {loading ? "Restoring..." : "Restore Access"}
              </button>
            </form>
          </div>

          {message && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                message.kind === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-red-200 bg-red-50 text-red-800"
              }`}
            >
              {message.text}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
