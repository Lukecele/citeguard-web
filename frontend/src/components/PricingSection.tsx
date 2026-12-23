"use client";

import { CheckCircle2, CreditCard, ShieldCheck, Sparkles, Zap } from "lucide-react";
import type { BillingPlan } from "@/lib/api";

interface PricingSectionProps {
  currentTier: "free" | "pro";
  checkoutLoading: string | null;
  onSelectPlan: (plan: BillingPlan) => Promise<void>;
  activeCitationCount?: number;
}

export default function PricingSection({
  currentTier,
  checkoutLoading,
  onSelectPlan,
  activeCitationCount,
}: PricingSectionProps) {
  const miniDisabled =
    checkoutLoading !== null ||
    (typeof activeCitationCount === "number" && activeCitationCount > 25);
  const shortDisabled =
    checkoutLoading !== null ||
    (typeof activeCitationCount === "number" && activeCitationCount > 40);
  return (
    <section id="pricing" className="py-12">
      <div className="mb-8 text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700">
          <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
          Simple Transparent Pricing · Stripe Checkout (Cards, Apple Pay, Google Pay, Link)
        </span>
        <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-slate-900">
          Start free, pay only when submitting a full paper
        </h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
          CLI &amp; MCP Server (<code className="rounded bg-slate-200 px-1.5 py-0.5 text-xs">citeguard-mcp</code>) stay 100% open source. CiteGuard Web adds drag-and-drop PDF/DOCX parsing, cached verification, and signed PDF Integrity Certificates.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {/* Free Tier */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div>
            <div className="text-sm font-bold uppercase tracking-wider text-slate-500">Free Preview</div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-slate-900">€0</span>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Instant citation check for abstracts, LLM drafts, and short bibliographies.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Up to 15 citations audited / 24h
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Chimera &amp; Retraction detection
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>PDF, Slides, DOCX, LaTeX/BibLaTeX, .ris, .nbib &amp; Overleaf .zip</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>Copy verified BibTeX &amp; RIS cards</span>
              </li>
            </ul>
          </div>
          <a
            href="#workbench"
            className="mt-6 block rounded-xl border border-slate-200 py-2.5 text-center text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Audit a Draft Free
          </a>
        </div>

        {/* Single Paper Pass */}
        <div className="flex flex-col justify-between rounded-2xl border-2 border-emerald-500 bg-white p-6 shadow-md">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold uppercase tracking-wider text-emerald-700">
                Single Paper Pass
              </span>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                Most Popular
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-slate-900">€7</span>
              <span className="text-xs font-medium text-slate-500">/ paper one-time</span>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Built for thesis deadlines and journal submissions — no recurring subscription needed.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Unlimited citations unlocked for 1 full paper
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>
                  Download clean <code className="font-mono text-xs">.bib</code> &amp;{" "}
                  <code className="font-mono text-xs">.ris</code> files (Zotero / EndNote)
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Vector PDF Citation Integrity Certificate
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                Full prose &amp; reference list chimera diff
              </li>
            </ul>
          </div>
          <button
            type="button"
            onClick={() => onSelectPlan("single_pass")}
            disabled={checkoutLoading !== null}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" />
            {checkoutLoading === "single_pass" ? "Redirecting..." : "Buy Single Paper Pass (€7)"}
          </button>
        </div>

        {/* Pro Researcher */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-900 bg-slate-900 p-6 text-white shadow-md">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold uppercase tracking-wider text-amber-300">
                Pro Researcher
              </span>
              {currentTier === "pro" && (
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  Active Plan
                </span>
              )}
            </div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold">€15</span>
              <span className="text-xs font-medium text-slate-400">/ month</span>
            </div>
            <p className="mt-2 text-xs text-slate-300">
              For PIs, labs, peer reviewers, medical writers, and frequent manuscript authors.
            </p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-200">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                Unlimited manuscripts &amp; unlimited citations
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                High-speed verified DOI &amp; metadata cache
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>
                  Unlimited Clean <code className="font-mono text-xs">.bib</code> /{" "}
                  <code className="font-mono text-xs">.ris</code> &amp; PDF Certificates
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                Cancel anytime in 1 click
              </li>
            </ul>
          </div>
          <button
            type="button"
            onClick={() => onSelectPlan("pro_monthly")}
            disabled={checkoutLoading !== null || currentTier === "pro"}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white py-2.5 text-sm font-bold text-slate-950 hover:bg-slate-100 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4 text-amber-600" />
            {currentTier === "pro"
              ? "Pro Plan Active"
              : checkoutLoading === "pro_monthly"
                ? "Redirecting..."
                : "Upgrade to Pro (€15/mo)"}
          </button>
        </div>
      </div>

      {/* Compact Micro-Packs for Short Papers / Few Citations */}
      <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-emerald-700" />
            <h3 className="text-sm font-extrabold text-slate-900">
              Just checking a short draft or a few extra citations?
            </h3>
          </div>
          <span className="text-[11px] font-medium text-emerald-800">
            One-time packs · Includes Clean .bib/.ris &amp; PDF Certificate
          </span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3.5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold text-slate-900">Mini Check</span>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  Up to 25 refs
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                <strong className="text-slate-900">€1.90</strong> one-time · Letters, abstracts &amp; small reference checks
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectPlan("mini_pass")}
              disabled={miniDisabled}
              title={
                typeof activeCitationCount === "number" && activeCitationCount > 25
                  ? `Your active paper has ${activeCitationCount} citations (above 25). Choose Short Paper or Single Paper Pass.`
                  : undefined
              }
              className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {checkoutLoading === "mini_pass" ? "Redirecting..." : "Buy €1.90"}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3.5">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-extrabold text-slate-900">Short Paper Pass</span>
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                  Up to 40 refs
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600">
                <strong className="text-slate-900">€3.90</strong> one-time · Conference papers &amp; concise reviews
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectPlan("short_pass")}
              disabled={shortDisabled}
              title={
                typeof activeCitationCount === "number" && activeCitationCount > 40
                  ? `Your active paper has ${activeCitationCount} citations (above 40). Choose Single Paper Pass.`
                  : undefined
              }
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {checkoutLoading === "short_pass" ? "Redirecting..." : "Buy €3.90"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
