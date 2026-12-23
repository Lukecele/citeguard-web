"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { type BillingPlan, downloadExportFile } from "@/lib/api";
import type { AccountInfo, AuditReportData, Verdict } from "@/lib/types";
import { getCheckBadges, getResultPresentation, VERDICT_META } from "./verdictMeta";

interface AuditReportProps {
  audit: AuditReportData;
  account: AccountInfo | null;
  checkoutLoading: string | null;
  onUnlockCheckout: (plan: BillingPlan) => Promise<void>;
  onUnlockCredit: () => Promise<void>;
}

type FilterKey = "ALL" | Verdict;

const PAGE_SIZE = 50;

const VERDICT_SORT_RANK: Record<Verdict, number> = {
  RETRACTED: 0,
  CHIMERA_MISMATCH: 1,
  FABRICATED_OR_UNRESOLVED: 2,
  REGISTRY_UNAVAILABLE: 3,
  VERIFIED: 4,
};

export default function AuditReport({
  audit,
  account,
  checkoutLoading,
  onUnlockCheckout,
  onUnlockCredit,
}: AuditReportProps) {
  const [filter, setFilter] = useState<FilterKey>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"order" | "flagged">("order");
  const [viewMode, setViewMode] = useState<"cards" | "compact">("cards");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const [exportLoading, setExportLoading] = useState<"bibtex" | "ris" | "pdf" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    setFilter("ALL");
    setSearchQuery("");
    setSortBy("order");
    setVisibleCount(PAGE_SIZE);
    setExportError(null);
    setCopiedId(null);
    setCopiedJson(false);
  }, [audit.audit_id]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filter, searchQuery, sortBy]);

  const handleDownloadExport = async (kind: "bibtex" | "ris" | "pdf") => {
    if (exportLoading) return;
    setExportLoading(kind);
    setExportError(null);
    try {
      await downloadExportFile(audit.audit_id, kind);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Download failed.");
    } finally {
      setExportLoading(null);
    }
  };

  const indexedResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = audit.results.map((item, pos) => ({ item, pos }));
    if (filter !== "ALL") {
      list = list.filter(({ item }) => item.verdict === filter);
    }
    if (q) {
      list = list.filter(({ item, pos }) => {
        const numMatch = `#${pos + 1}` === q || `${pos + 1}` === q;
        if (numMatch) return true;
        const haystack = [
          item.source_label,
          item.query,
          item.registry,
          item.record?.title,
          item.record?.doi,
          item.record?.pmid,
          item.record?.arxiv_id,
          item.record?.journal,
          ...(item.record?.authors || []),
          item.claimed?.title,
          item.claimed?.author,
          ...(item.issues || []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(q);
      });
    }
    if (sortBy === "flagged") {
      list = [...list].sort((a, b) => {
        const diff = (VERDICT_SORT_RANK[a.item.verdict] ?? 9) - (VERDICT_SORT_RANK[b.item.verdict] ?? 9);
        return diff !== 0 ? diff : a.pos - b.pos;
      });
    }
    return list;
  }, [audit.results, filter, searchQuery, sortBy]);

  const visibleResults = useMemo(
    () => indexedResults.slice(0, visibleCount),
    [indexedResults, visibleCount]
  );

  const scoreColor =
    audit.integrity_score >= 95
      ? "text-emerald-600"
      : audit.integrity_score >= 70
        ? "text-amber-600"
        : "text-red-600";

  const copyTextSafely = (text: string, onDone: () => void) => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(onDone).catch(() => {});
    }
  };

  const copyBibtex = (key: string, bib: string) => {
    copyTextSafely(bib, () => {
      setCopiedId(key);
      setTimeout(() => {
        setCopiedId((prev) => (prev === key ? null : prev));
      }, 1800);
    });
  };

  const canExport = Boolean(
    audit.exports_unlocked ?? (audit.is_unlocked && audit.unlock_source !== "free_tier")
  );
  const unlockLabelMap: Record<string, string> = {
    free_tier: `Free Check (${audit.audited_citations}/${audit.total_citations})`,
    mini_pass: "Mini Check Unlocked",
    short_pass: "Short Paper Unlocked",
    single_pass: "Paper Pass Unlocked",
    stripe_checkout: "Paper Pass Unlocked",
    pro: "Pro Unlocked",
  };
  const unlockLabel = unlockLabelMap[audit.unlock_source] || "Unlocked";
  const recommendedPlan: { plan: BillingPlan; price: string; label: string; capLabel: string } =
    audit.total_citations <= 25
      ? { plan: "mini_pass", price: "€1.90", label: "Mini Check", capLabel: "up to 25 refs" }
      : audit.total_citations <= 40
        ? { plan: "short_pass", price: "€3.90", label: "Short Paper Pass", capLabel: "up to 40 refs" }
        : { plan: "single_pass", price: "€7", label: "Single Paper Pass", capLabel: "unlimited refs" };
  const eligibleCreditLabel = (() => {
    if (!account) return null;
    if (audit.total_citations <= 25 && (account.mini_pass_credits ?? 0) > 0) {
      return `Use 1 Mini Credit (${account.mini_pass_credits} left)`;
    }
    if (audit.total_citations <= 40 && (account.short_pass_credits ?? 0) > 0) {
      return `Use 1 Short Paper Credit (${account.short_pass_credits} left)`;
    }
    if (account.single_pass_credits > 0) {
      return `Use 1 Pass Credit (${account.single_pass_credits} left)`;
    }
    return null;
  })();
  const formattedRuntime =
    audit.elapsed_ms >= 1000
      ? `${(audit.elapsed_ms / 1000).toFixed(1)}s`
      : `${Math.round(audit.elapsed_ms)} ms`;
  const isIncompletePreview = audit.locked_citations > 0;
  const idOnlyCount =
    audit.id_only_count ??
    audit.results.filter((r) => r.verdict === "VERIFIED" && r.checks?.metadata_compared === false).length;
  const unavailableCount =
    audit.unavailable_count ??
    audit.results.filter((r) => r.verdict === "REGISTRY_UNAVAILABLE").length;
  const remainingWord = audit.locked_citations === 1 ? "reference" : "references";

  return (
    <section className="space-y-6">
      {/* Executive Summary Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="shrink-0 rounded-md bg-slate-900 px-2.5 py-0.5 text-xs font-mono font-semibold text-white uppercase">
                {audit.file_format}
              </span>
              <h2 className="min-w-0 break-words text-lg font-bold text-slate-900 sm:text-xl">
                {audit.filename}
              </h2>
              {canExport ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                  {unlockLabel}
                </span>
              ) : audit.locked_citations > 0 ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200">
                  Free Preview ({audit.audited_citations}/{audit.total_citations})
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 border border-slate-200">
                  Free Check ({audit.audited_citations}/{audit.total_citations})
                </span>
              )}
            </div>
            {isIncompletePreview ? (
              <p className="mt-1.5 break-words text-xs font-mono font-semibold text-amber-700">
                {audit.audited_citations}/{audit.total_citations} checked · {audit.locked_citations} {remainingWord} not yet verified · Checked in {formattedRuntime}
              </p>
            ) : canExport && audit.verification_hash ? (
              <p className="mt-1.5 break-all text-xs font-mono text-slate-500">
                Certificate Hash: {audit.verification_hash} · Verified in {formattedRuntime}
              </p>
            ) : (
              <p className="mt-1.5 break-words text-xs font-mono text-slate-500">
                {audit.audited_citations}/{audit.total_citations} checked in {formattedRuntime} · Unlock Pass or Pro for signed Certificate Hash &amp; PDF
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {audit.total_citations > 0 && (canExport ? (
              <>
                <button
                  type="button"
                  onClick={() => handleDownloadExport("bibtex")}
                  disabled={exportLoading !== null}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                >
                  {exportLoading === "bibtex" ? (
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
                  ) : (
                    <FileCode2 className="h-4 w-4 text-emerald-700" />
                  )}
                  {exportLoading === "bibtex" ? "Preparing .bib..." : "Clean .bib"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadExport("ris")}
                  disabled={exportLoading !== null}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                >
                  {exportLoading === "ris" ? (
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
                  ) : (
                    <Download className="h-4 w-4 text-emerald-700" />
                  )}
                  {exportLoading === "ris" ? "Preparing .ris..." : "Clean .ris"}
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadExport("pdf")}
                  disabled={exportLoading !== null}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {exportLoading === "pdf" ? (
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                  ) : (
                    <Award className="h-4 w-4 text-emerald-400" />
                  )}
                  {exportLoading === "pdf" ? "Generating PDF..." : "Certificate .pdf"}
                </button>
              </>
            ) : (
              <>
                {account?.tier === "pro" ? (
                  <button
                    type="button"
                    onClick={onUnlockCredit}
                    disabled={checkoutLoading !== null}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {checkoutLoading === "credit" ? "Unlocking..." : "Unlock Full Audit (Pro Included)"}
                  </button>
                ) : eligibleCreditLabel ? (
                  <button
                    type="button"
                    onClick={onUnlockCredit}
                    disabled={checkoutLoading !== null}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {checkoutLoading === "credit" ? "Unlocking..." : eligibleCreditLabel}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onUnlockCheckout(recommendedPlan.plan)}
                    disabled={checkoutLoading !== null}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    {checkoutLoading === recommendedPlan.plan
                      ? "Redirecting..."
                      : isIncompletePreview
                        ? `Unlock ${audit.locked_citations} Unchecked & Exports (${recommendedPlan.price})`
                        : `Unlock .bib / .ris & PDF Certificate (${recommendedPlan.price})`}
                  </button>
                )}
              </>
            ))}

            <button
              type="button"
              onClick={() => {
                copyTextSafely(JSON.stringify(audit, null, 2), () => {
                  setCopiedJson(true);
                  setTimeout(() => setCopiedJson(false), 1800);
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copiedJson ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Download className="h-3.5 w-3.5" />}
              {copiedJson ? "Copied" : "JSON"}
            </button>
          </div>
        </div>

        {exportError && (
          <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
            {exportError}
          </div>
        )}

        {/* Traffic-Light KPI Filter Pills */}
        <div className={`mt-5 grid grid-cols-2 gap-3 ${unavailableCount > 0 ? "sm:grid-cols-7" : "sm:grid-cols-6"}`}>
          {isIncompletePreview ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                Audit Status
              </div>
              <div className="mt-1 text-xl font-extrabold text-amber-800">
                Incomplete
              </div>
              <div className="mt-0.5 text-[11px] font-medium text-amber-700">
                {audit.locked_citations} not yet verified
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Integrity Score
              </div>
              <div className={`mt-1 text-2xl font-extrabold ${scoreColor}`}>
                {audit.integrity_score}%
              </div>
              {idOnlyCount > 0 && (
                <div className="mt-0.5 text-[11px] text-sky-800">
                  {idOnlyCount} ID-only (uncompared)
                </div>
              )}
            </div>
          )}

          {[
            {
              key: "ALL" as FilterKey,
              label: "Checked",
              value: isIncompletePreview ? `${audit.audited_citations}/${audit.total_citations}` : audit.audited_citations,
              sub: isIncompletePreview ? `${audit.locked_citations} pending` : null,
              cls: "text-slate-900",
            },
            {
              key: "VERIFIED" as FilterKey,
              label: "Verified",
              value: audit.verified_count,
              sub: idOnlyCount > 0 ? `${idOnlyCount} ID-only` : null,
              cls: "text-emerald-700",
            },
            { key: "CHIMERA_MISMATCH" as FilterKey, label: "Chimera", value: audit.chimera_count, sub: null, cls: "text-amber-700" },
            { key: "RETRACTED" as FilterKey, label: "Retracted", value: audit.retracted_count, sub: null, cls: "text-rose-700" },
            { key: "FABRICATED_OR_UNRESOLVED" as FilterKey, label: "Fabricated", value: audit.fabricated_count, sub: null, cls: "text-red-700" },
            ...(unavailableCount > 0
              ? [
                  {
                    key: "REGISTRY_UNAVAILABLE" as FilterKey,
                    label: "Unavailable",
                    value: unavailableCount,
                    sub: "retryable",
                    cls: "text-slate-600",
                  },
                ]
              : []),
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
              <div className={`mt-1 text-2xl font-extrabold ${pill.cls}`}>{pill.value}</div>
              {pill.sub && <div className="mt-0.5 text-[11px] text-slate-500">{pill.sub}</div>}
            </button>
          ))}
        </div>
      </div>

      {/* Search, Sort & Density Toolbar for Heavy Bibliographies */}
      {audit.results.length > 5 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${audit.results.length} checked citations by author, title, DOI, journal, or #...`}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:bg-white focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSortBy((prev) => (prev === "order" ? "flagged" : "order"))}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                sortBy === "flagged"
                  ? "border-amber-300 bg-amber-50 text-amber-900"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              {sortBy === "flagged" ? "Issues First" : "Document Order"}
            </button>

            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                  viewMode === "cards" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Cards
              </button>
              <button
                type="button"
                onClick={() => setViewMode("compact")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 ${
                  viewMode === "compact" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Compact
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Results List */}
      {audit.total_citations === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No DOIs, PubMed PMIDs, arXiv IDs, BibTeX/BibLaTeX, RIS/NBIB/ENW entries, or reference lines were detected in this document.
        </div>
      ) : indexedResults.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          <p>No citations match the active filter or search query.</p>
          <button
            type="button"
            onClick={() => {
              setFilter("ALL");
              setSearchQuery("");
            }}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            Show all {audit.results.length} checked citations
          </button>
        </div>
      ) : viewMode === "compact" ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="divide-y divide-slate-100">
            {visibleResults.map(({ item, pos }) => {
              const meta = getResultPresentation(item);
              const cardKey = `${audit.audit_id}_${pos}`;
              const authorCount = item.record?.authors_total ?? (item.record?.authors?.length || 0);
              const leadAuthor = item.record?.authors?.[0];
              return (
                <div
                  key={cardKey}
                  className={`flex flex-col gap-2 border-l-4 ${meta.borderClass} px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-slate-400">#{pos + 1}</span>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                        {meta.label}
                      </span>
                      {item.registry && (
                        <span className="text-[11px] text-slate-500">via {item.registry}</span>
                      )}
                    </div>
                    <div className="break-words font-semibold text-slate-900">
                      {item.record?.title || item.query || item.source_label}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                      {leadAuthor && (
                        <span>
                          {leadAuthor}
                          {authorCount > 1 ? ` et al. (${authorCount})` : ""}
                        </span>
                      )}
                      {item.record?.year && <span>({item.record.year})</span>}
                      {item.record?.journal && <span className="truncate max-w-[260px]">{item.record.journal}</span>}
                      {item.record?.url && (
                        <a
                          href={item.record.url}
                          target="_blank"
                          rel="noreferrer"
                          className="break-all font-mono text-emerald-700 hover:underline"
                        >
                          {item.record.doi || item.record.pmid || item.record.arxiv_id || item.record.url}
                        </a>
                      )}
                    </div>
                    {item.issues && item.issues.length > 0 && (
                      <p className="break-words text-[11px] font-medium text-red-700">
                        {item.issues.map((iss) => iss.replace("RETRACTED ()", "RETRACTED (publisher title notice)")).join(" · ")}
                      </p>
                    )}
                  </div>
                  {(item.bibtex || item.ris) && item.verdict !== "RETRACTED" && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.ris && (
                        <button
                          type="button"
                          onClick={() => copyBibtex(`${cardKey}_ris`, item.ris || "")}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {copiedId === `${cardKey}_ris` ? "Copied" : "RIS"}
                        </button>
                      )}
                      {item.bibtex && (
                        <button
                          type="button"
                          onClick={() => copyBibtex(cardKey, item.bibtex || "")}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          {copiedId === cardKey ? "Copied" : "BibTeX"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleResults.map(({ item, pos }) => {
            const meta = getResultPresentation(item);
            const checkBadges = getCheckBadges(item);
            const cardKey = `${audit.audit_id}_${pos}`;
            const hasChimeraDiff =
              item.verdict === "CHIMERA_MISMATCH" &&
              (item.claimed?.title || item.claimed?.author || item.claimed?.year) &&
              item.record;
            const listedAuthors = item.record?.authors || [];
            const totalAuthors = item.record?.authors_total ?? listedAuthors.length;

            return (
              <div
                key={cardKey}
                className={`overflow-hidden rounded-2xl border border-slate-200 border-l-4 ${meta.borderClass} bg-white p-4 shadow-xs sm:p-5`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="shrink-0 text-xs font-mono font-bold text-slate-400">#{pos + 1}</span>
                    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${meta.badgeClass}`}>
                      <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                      {meta.label}
                    </span>
                    {item.source_label && (
                      <span className="max-w-full break-all rounded-md bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-700">
                        {item.source_label}
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2 text-xs text-slate-500">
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
                  <div className="mt-3 min-w-0 space-y-1">
                    <h3 className="break-words text-base font-bold text-slate-900">{item.record.title}</h3>
                    <p className="break-words text-xs text-slate-600">
                      {listedAuthors.slice(0, 6).join(", ")}
                      {totalAuthors > 6 ? `, et al. (+${totalAuthors - 6} authors)` : ""}
                      {item.record.year ? ` (${item.record.year})` : ""}
                      {item.record.journal ? ` · ${item.record.journal}` : ""}
                    </p>
                    {item.record.url && (
                      <a
                        href={item.record.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex max-w-full items-start gap-1 break-all text-xs font-mono text-emerald-700 hover:underline"
                      >
                        <span className="break-all">{item.record.url}</span>
                        <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" />
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="mt-3 min-w-0">
                    <p className="break-all font-mono text-sm font-semibold text-red-800">
                      {item.query || item.source_label}
                    </p>
                  </div>
                )}

                {hasChimeraDiff && item.record && (
                  <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs sm:grid-cols-2">
                    <div className="min-w-0">
                      <div className="font-bold uppercase tracking-wider text-amber-900">
                        Claimed in Manuscript
                      </div>
                      <p className="mt-1 break-words text-slate-800">
                        {item.claimed?.title || "—"}
                      </p>
                      <p className="mt-0.5 break-words font-mono text-slate-600">
                        Author: {item.claimed?.author || "—"} · Year: {item.claimed?.year || "—"}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold uppercase tracking-wider text-emerald-900">
                        Official Registry Record
                      </div>
                      <p className="mt-1 break-words text-slate-800">{item.record.title || "—"}</p>
                      <p className="mt-0.5 break-words font-mono text-slate-600">
                        Author: {item.record.authors?.[0] || "—"} · Year: {item.record.year || "—"}
                      </p>
                    </div>
                  </div>
                )}

                {checkBadges.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {checkBadges.map((b) => (
                      <span
                        key={b.key}
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          b.tone === "pass"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : b.tone === "warn"
                              ? "border-red-200 bg-red-50 text-red-800"
                              : "border-slate-200 bg-slate-100 text-slate-600"
                        }`}
                      >
                        {b.label}
                      </span>
                    ))}
                  </div>
                )}

                {item.issues && item.issues.length > 0 && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl bg-red-50/80 px-3.5 py-2.5 text-xs text-red-900">
                    {item.verdict === "RETRACTED" ? (
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    )}
                    <div className="min-w-0 space-y-1">
                      {item.issues.map((iss, i) => (
                        <p key={i} className="break-words font-medium">
                          {iss.replace("RETRACTED ()", "RETRACTED (publisher title notice)")}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {(item.bibtex || item.ris) && item.verdict !== "RETRACTED" && (
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    {item.ris && (
                      <button
                        type="button"
                        onClick={() => copyBibtex(`${cardKey}_ris`, item.ris || "")}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {copiedId === `${cardKey}_ris` ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === `${cardKey}_ris` ? "Copied RIS" : "Copy RIS"}
                      </button>
                    )}
                    {item.bibtex && (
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
                        {copiedId === cardKey
                          ? "Copied BibTeX"
                          : item.verdict === "CHIMERA_MISMATCH"
                            ? "Copy Official Record BibTeX (replaces chimera)"
                            : meta.isIdOnly
                              ? "Copy Registry BibTeX"
                              : "Copy Verified BibTeX"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Windowed Pagination Controls for 50–500+ Citation Reports */}
      {indexedResults.length > visibleCount && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-xs shadow-xs">
          <span className="font-medium text-slate-600">
            Showing <strong className="text-slate-900">{visibleResults.length}</strong> of{" "}
            <strong className="text-slate-900">{indexedResults.length}</strong> matching citations
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-800 hover:bg-slate-50"
            >
              Show {Math.min(PAGE_SIZE, indexedResults.length - visibleCount)} more
            </button>
            <button
              type="button"
              onClick={() => setVisibleCount(indexedResults.length)}
              className="rounded-xl bg-slate-900 px-3.5 py-2 font-semibold text-white hover:bg-slate-800"
            >
              Show all {indexedResults.length}
            </button>
          </div>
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
                  {audit.daily_quota_exhausted
                    ? `Daily free limit reached (${audit.daily_free_limit ?? audit.free_limit} citations/24h) · ${audit.locked_citations} ${remainingWord} pending`
                    : `${audit.audited_citations}/${audit.total_citations} checked · ${audit.locked_citations} ${remainingWord} not yet verified`}
                </span>
                <h3 className="mt-3 text-2xl font-extrabold tracking-tight">
                  {audit.locked_citations} {remainingWord} not yet verified — unlock full audit + clean .bib / .ris &amp; PDF Certificate
                </h3>
                <p className="mt-1.5 max-w-2xl text-sm text-slate-300">
                  {audit.daily_quota_exhausted
                    ? `You've used today's free quota (${audit.daily_free_limit ?? audit.free_limit} citations per 24h). Unlock this document now with a one-time ${recommendedPlan.label} (${recommendedPlan.price}, ${recommendedPlan.capLabel}), go Pro for unlimited papers, or return tomorrow (UTC).`
                    : `Free preview checks up to ${audit.free_limit} citations per 24h. Unlock this paper with a one-time ${recommendedPlan.label} (${recommendedPlan.price}, ${recommendedPlan.capLabel}), or go Pro for unlimited papers.`}{" "}
                  Secure checkout via Stripe (Cards, Apple Pay, Google Pay, Link).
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
            {audit.locked_citations > 6 && (
              <p className="mt-2.5 text-xs font-mono text-slate-400">
                + {audit.locked_citations - 6} more extracted references queued — unlock to verify all{" "}
                {audit.total_citations} citations.
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {account?.tier === "pro" ? (
                <button
                  type="button"
                  onClick={onUnlockCredit}
                  disabled={checkoutLoading !== null}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" />
                  {checkoutLoading === "credit"
                    ? "Unlocking Audit..."
                    : "Unlock Full Audit (Pro Included)"}
                </button>
              ) : eligibleCreditLabel ? (
                <button
                  type="button"
                  onClick={onUnlockCredit}
                  disabled={checkoutLoading !== null}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  <Sparkles className="h-4 w-4" />
                  {checkoutLoading === "credit" ? "Unlocking Audit..." : eligibleCreditLabel}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onUnlockCheckout(recommendedPlan.plan)}
                  disabled={checkoutLoading !== null}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-sm transition hover:bg-emerald-400 disabled:opacity-60"
                >
                  <Lock className="h-4 w-4" />
                  {checkoutLoading === recommendedPlan.plan
                    ? "Opening Checkout..."
                    : `Unlock This Paper — ${recommendedPlan.price} one-time (${recommendedPlan.capLabel})`}
                </button>
              )}

              {account?.tier !== "pro" && recommendedPlan.plan !== "single_pass" && (
                <button
                  type="button"
                  onClick={() => onUnlockCheckout("single_pass")}
                  disabled={checkoutLoading !== null}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-600 bg-slate-800 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-60"
                >
                  {checkoutLoading === "single_pass"
                    ? "Opening Checkout..."
                    : "Full Paper Pass — €7"}
                </button>
              )}

              {account?.tier !== "pro" && (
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
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
