"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Loader2, Search } from "lucide-react";
import { verifySingleCitation } from "@/lib/api";
import type { CitationResult } from "@/lib/types";
import { getCheckBadges, getResultPresentation } from "./verdictMeta";

export default function SingleVerifier() {
  const [query, setQuery] = useState("10.1038/s41586-021-03819-2");
  const [claimedAuthor, setClaimedAuthor] = useState("");
  const [claimedYear, setClaimedYear] = useState("");
  const [claimedTitle, setClaimedTitle] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CitationResult | null>(null);
  const [copiedBib, setCopiedBib] = useState(false);
  const [copiedRis, setCopiedRis] = useState(false);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanQuery = query.trim();
    if (cleanQuery.length < 2 || loading) return;
    const rawYear = claimedYear.trim();
    if (rawYear && !/^\d{4}$/.test(rawYear)) {
      setError("Claimed year must be a 4-digit integer (e.g. 2021).");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await verifySingleCitation({
        identifier_or_query: cleanQuery,
        claimed_title: claimedTitle.trim() || undefined,
        claimed_author: claimedAuthor.trim() || undefined,
        claimed_year: rawYear ? Number(rawYear) : undefined,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setLoading(false);
    }
  };

  const meta = result ? getResultPresentation(result) : null;
  const checkBadges = result ? getCheckBadges(result) : [];

  return (
    <div className="space-y-4">
      <form onSubmit={handleVerify} className="space-y-3">
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-500">
            DOI, PMID, arXiv ID, BibTeX, or Full APA / Vancouver Citation
          </label>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. 10.1038/s41586-021-03819-2, PMID:34265844, or 'Jumper et al. (2021). AlphaFold. Nature.'"
            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-mono text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              Claimed Author (optional)
            </label>
            <input
              type="text"
              value={claimedAuthor}
              onChange={(e) => setClaimedAuthor(e.target.value)}
              placeholder="e.g. Jumper"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              Claimed Year (optional)
            </label>
            <input
              type="number"
              value={claimedYear}
              onChange={(e) => setClaimedYear(e.target.value)}
              placeholder="e.g. 2021"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-500">
              Claimed Title (optional)
            </label>
            <input
              type="text"
              value={claimedTitle}
              onChange={(e) => setClaimedTitle(e.target.value)}
              placeholder="Check for Chimera title swap"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading || query.trim().length < 2}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:bg-slate-300"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            Verify Citation
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {result && meta && (
        <div className={`rounded-2xl border border-slate-200 border-l-4 ${meta.borderClass} bg-white p-5 shadow-xs`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${meta.badgeClass}`}>
              <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
              {meta.label}
            </span>
            {result.registry && (
              <span className="text-xs font-medium text-slate-500">
                Registry: <strong className="text-slate-800">{result.registry}</strong>
              </span>
            )}
          </div>

          {result.record ? (
            <div className="mt-3 space-y-1.5">
              <h4 className="text-base font-bold text-slate-900">{result.record.title}</h4>
              <p className="text-xs text-slate-600">
                {(result.record.authors || []).slice(0, 5).join(", ")}
                {result.record.year ? ` (${result.record.year})` : ""}
                {result.record.journal ? ` · ${result.record.journal}` : ""}
              </p>
              {result.record.url && (
                <a
                  href={result.record.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-mono text-emerald-700 hover:underline"
                >
                  {result.record.url}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          ) : null}

          {checkBadges.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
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
              {meta.isIdOnly && (
                <span className="text-[11px] text-slate-500">
                  Add Claimed Author, Year, or Title above to detect chimera swaps.
                </span>
              )}
            </div>
          )}

          {result.issues && result.issues.length > 0 && (
            <ul className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-800">
              {result.issues.map((issue, idx) => (
                <li key={idx} className="font-medium text-red-700">
                  • {issue.replace("RETRACTED ()", "RETRACTED (publisher title notice)")}
                </li>
              ))}
            </ul>
          )}

          {(result.bibtex || result.ris) && result.verdict !== "RETRACTED" && (
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              {result.ris && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(result.ris || "");
                    setCopiedRis(true);
                    setTimeout(() => setCopiedRis(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {copiedRis ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedRis ? "RIS Copied" : "Copy RIS"}
                </button>
              )}
              {result.bibtex && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(result.bibtex || "");
                    setCopiedBib(true);
                    setTimeout(() => setCopiedBib(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {copiedBib ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedBib
                    ? "BibTeX Copied"
                    : result.verdict === "CHIMERA_MISMATCH"
                      ? "Copy Official Record BibTeX (replaces chimera)"
                      : meta.isIdOnly
                        ? "Copy Registry BibTeX"
                        : "Copy Clean BibTeX"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
