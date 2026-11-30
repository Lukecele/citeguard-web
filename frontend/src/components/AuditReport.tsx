"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Lock,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { getExportUrl } from "@/lib/api";
import type { AccountInfo, AuditReportData, Verdict } from "@/lib/types";
import { VERDICT_META } from "./verdictMeta";

interface AuditReportProps {
  audit: AuditReportData;
  account: AccountInfo | null;
  checkoutLoading: string | null;
  onUnlockCheckout: (plan: "single_pass" | "pro_monthly") => Promise<void>;
  onUnlockCredit: () => Promise<void>;
}

type FilterKey = "ALL" | Verdict;

export default function AuditReport({
  audit,
  account,
  checkoutLoading,
  onUnlockCheckout,
  onUnlockCredit,
}: AuditReportProps) {
  const [filter, setFilter] = useState<FilterKey>("ALL");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  const filteredResults = useMemo(() => {
    if (filter === "ALL") return audit.results;
    return audit.results.filter((r) => r.verdict === filter);
  }, [audit.results, filter]);

  const scoreColor =
    audit.integrity_score >= 95
      ? "text-emerald-600"
      : audit.integrity_score >= 70
        ? "text-amber-600"
        : "text-red-600";

  const copyBibtex = (key: string, bib: string) => {
    navigator.clipboard.writeText(bib);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const isClientFallbackAudit =
    audit.audit_id.startsWith("aud_forensic_demo") || audit.audit_id.startsWith("aud_edge_");

  const downloadLocalBibtex = () => {
    const blocks = audit.results
      .map((r, i) =>
        r.verdict === "VERIFIED" && r.bibtex
          ? `% [${i + 1}] VERIFIED via ${r.registry}\n${r.bibtex}`
          : `% [${i + 1}] FLAGGED (${r.verdict}): ${(r.issues || []).join(" | ")}`
      )
      .join("\n\n");
    const blob = new Blob([`% CiteGuard Web Verified BibTeX\n\n${blocks}\n`], {
      type: "application/x-bibtex;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${audit.audit_id}_verified.bib`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const unlockLabelMap: Record<string, string> = {
    free_tier: "Complete",
    single_pass: "Paper Pass Unlocked",
    stripe_checkout: "Paper Pass Unlocked",
    pro: "Pro Unlocked",
  };
  const unlockLabel = unlockLabelMap[audit.unlock_source] || "Unlocked";
  const formattedRuntime =
    audit.elapsed_ms >= 1000
      ? `${(audit.elapsed_ms / 1000).toFixed(1)}s`
      : `${Math.round(audit.elapsed_ms)} ms`;

  return (
    <section className="space-y-6">
      {/* Executive Summary Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-900 px-2.5 py-0.5 text-xs font-mono font-semibold text-white uppercase">
                {audit.file_format}
              </span>
              <h2 className="text-xl font-bold text-slate-900">{audit.filename}</h2>
              {audit.is_unlocked ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                  {unlockLabel}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200">
                  Free Preview ({audit.audited_citations}/{audit.total_citations})
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs font-mono text-slate-500">
              Certificate Hash: {audit.verification_hash} · Verified in {formattedRuntime}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {audit.is_unlocked ? (
              <>
                {isClientFallbackAudit ? (
                  <button
                    type="button"
                    onClick={downloadLocalBibtex}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <FileCode2 className="h-4 w-4 text-emerald-700" />
                    Download Clean .bib
                  </button>
                ) : (
                  <>
                    <a
                      href={getExportUrl(audit.audit_id, "bibtex")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <FileCode2 className="h-4 w-4 text-emerald-700" />
                      Download Clean .bib
                    </a>
                    <a
                      href={getExportUrl(audit.audit_id, "pdf")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      <Award className="h-4 w-4 text-emerald-400" />
                      Certificate .pdf
                    </a>
                  </>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => onUnlockCheckout("single_pass")}
                disabled={checkoutLoading !== null}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
              >
                <Lock className="h-3.5 w-3.5" />
                Unlock Exports &amp; Full Audit (€7)
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(JSON.stringify(audit, null, 2));
                setCopiedJson(true);
                setTimeout(() => setCopiedJson(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copiedJson ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Download className="h-3.5 w-3.5" />}
              {copiedJson ? "Copied" : "JSON"}
            </button>
          </div>
        </div>

        {/* Traffic-Light KPI Filter Pills */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-6">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Integrity Score
            </div>
            <div className={`mt-1 text-2xl font-extrabold ${scoreColor}`}>
              {audit.integrity_score}%
            </div>
          </div>

          {[
            { key: "ALL" as FilterKey, label: "Audited", count: audit.audited_citations, cls: "text-slate-900" },
            { key: "VERIFIED" as FilterKey, label: "Verified", count: audit.verified_count, cls: "text-emerald-700" },
            { key: "CHIMERA_MISMATCH" as FilterKey, label: "Chimera", count: audit.chimera_count, cls: "text-amber-700" },
            { key: "RETRACTED" as FilterKey, label: "Retracted", count: audit.retracted_count, cls: "text-rose-700" },
            { key: "FABRICATED_OR_UNRESOLVED" as FilterKey, label: "Fabricated", count: audit.fabricated_count, cls: "text-red-700" },
          ].map((pill) => (
            <button
              key={pill.key}
              type="button"
              onClick={() => setFilter(pill.key)}
              className={`rounded-xl border p-3.5 text-left transition ${
                filter === pill.key
                  ? "border-slate-900 bg-slate-900/5 ring-1 ring-slate-900"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {pill.label}
              </div>
              <div className={`mt-1 text-2xl font-extrabold ${pill.cls}`}>{pill.count}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Results List */}
      {audit.total_citations === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No DOIs, PubMed PMIDs, arXiv IDs, BibTeX entries, or reference lines were detected in this document.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredResults.map((item, idx) => {
            const meta = VERDICT_META[item.verdict] || VERDICT_META.REGISTRY_UNAVAILABLE;
            const cardKey = `${audit.audit_id}_${idx}`;
            const hasChimeraDiff =
              item.verdict === "CHIMERA_MISMATCH" &&
              (item.claimed?.title || item.claimed?.author || item.claimed?.year) &&
              item.record;

            return (
              <div
                key={cardKey}
                className={`rounded-2xl border border-slate-200 border-l-4 ${meta.borderClass} bg-white p-5 shadow-xs`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono font-bold text-slate-400">#{idx + 1}</span>
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${meta.badgeClass}`}>
                      <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                      {meta.label}
                    </span>
                    {item.source_label && (
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-700">
                        {item.source_label}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    {item.cached && (
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] text-emerald-700">
                        cached
                      </span>
                    )}
                    {item.registry && (
                      <span>
                        via <strong className="text-slate-800">{item.registry}</strong>
                      </span>
                    )}
                  </div>
                </div>

                {item.record ? (
                  <div className="mt-3 space-y-1">
                    <h3 className="text-base font-bold text-slate-900">{item.record.title}</h3>
                    <p className="text-xs text-slate-600">
                      {(item.record.authors || []).slice(0, 6).join(", ")}
                      {item.record.year ? ` (${item.record.year})` : ""}
                      {item.record.journal ? ` · ${item.record.journal}` : ""}
                    </p>
                    {item.record.url && (
                      <a
                        href={item.record.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-mono text-emerald-700 hover:underline"
                      >
                        {item.record.url}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="mt-3">
                    <p className="font-mono text-sm font-semibold text-red-800">
                      {item.query || item.source_label}
                    </p>
                  </div>
                )}

                {hasChimeraDiff && item.record && (
                  <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs sm:grid-cols-2">
                    <div>
                      <div className="font-bold uppercase tracking-wider text-amber-900">
                        Claimed in Manuscript
                      </div>
                      <p className="mt-1 text-slate-800">
                        {item.claimed?.title || "—"}
                      </p>
                      <p className="mt-0.5 font-mono text-slate-600">
                        Author: {item.claimed?.author || "—"} · Year: {item.claimed?.year || "—"}
                      </p>
                    </div>
                    <div>
                      <div className="font-bold uppercase tracking-wider text-emerald-900">
                        Official Registry Record
                      </div>
                      <p className="mt-1 text-slate-800">{item.record.title || "—"}</p>
                      <p className="mt-0.5 font-mono text-slate-600">
                        Author: {item.record.authors?.[0] || "—"} · Year: {item.record.year || "—"}
                      </p>
                    </div>
                  </div>
                )}

                {item.issues && item.issues.length > 0 && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl bg-red-50/80 px-3.5 py-2.5 text-xs text-red-900">
                    {item.verdict === "RETRACTED" ? (
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    )}
                    <div className="space-y-1">
                      {item.issues.map((iss, i) => (
                        <p key={i} className="font-medium">
                          {iss}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {item.bibtex && (
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => copyBibtex(cardKey, item.bibtex || "")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {copiedId === cardKey ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedId === cardKey ? "Copied BibTeX" : "Copy Verified BibTeX"}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Freemium Conversion Paywall Card */}
      {!audit.is_unlocked && audit.locked_citations > 0 && (
        <div className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-slate-900 text-white shadow-lg">
          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-bold text-amber-300">
                  <Lock className="h-3.5 w-3.5" />
                  {audit.locked_citations} additional citations locked in Free Preview
                </span>
                <h3 className="mt-3 text-2xl font-extrabold tracking-tight">
                  Audit the remaining {audit.locked_citations} references + export clean BibTeX &amp; PDF Certificate
                </h3>
                <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                  Free preview checks up to {audit.free_limit} citations per paper. Unlock this complete
                  manuscript with a one-time €7 Single Paper Pass, or go Pro for unlimited papers.
                  Secure checkout via Stripe (Cards, SEPA, Apple Pay, Google Pay).
                </p>
              </div>
            </div>

            {audit.locked_previews.length > 0 && (
              <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {audit.locked_previews.slice(0, 6).map((lp) => (
                  <div
                    key={lp.index}
                    className="flex items-center justify-between rounded-xl border border-slate-700/80 bg-slate-800/70 px-3.5 py-2.5 text-xs"
                  >
                    <div className="truncate pr-2">
                      <span className="font-mono text-slate-400">#{lp.index}</span>{" "}
                      <span className="font-mono text-slate-200 blur-[2px] select-none">
                        {lp.identifier_preview}
                      </span>
                    </div>
                    <Lock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {account && account.single_pass_credits > 0 && (
                <button
                  type="button"
                  onClick={onUnlockCredit}
                  disabled={checkoutLoading !== null}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" />
                  Use 1 Pass Credit ({account.single_pass_credits} left)
                </button>
              )}

              <button
                type="button"
                onClick={() => onUnlockCheckout("single_pass")}
                disabled={checkoutLoading !== null}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-emerald-400 disabled:opacity-60"
              >
                <Lock className="h-4 w-4" />
                {checkoutLoading === "single_pass"
                  ? "Opening Checkout..."
                  : "Unlock This Paper — €7 one-time"}
              </button>

              <button
                type="button"
                onClick={() => onUnlockCheckout("pro_monthly")}
                disabled={checkoutLoading !== null}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-600 bg-slate-800 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4 text-amber-300" />
                {checkoutLoading === "pro_monthly"
                  ? "Opening Checkout..."
                  : "Go Pro Unlimited — €15/month"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
