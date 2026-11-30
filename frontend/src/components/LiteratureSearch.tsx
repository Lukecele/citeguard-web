"use client";

import { useState } from "react";
import { BookOpen, Check, Copy, ExternalLink, Loader2, Search, ShieldAlert } from "lucide-react";
import { searchVerifiedLiterature } from "@/lib/api";
import type { SearchLiteratureResult } from "@/lib/types";

export default function LiteratureSearch() {
  const [query, setQuery] = useState("ctDNA minimal residual disease colorectal");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SearchLiteratureResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || query.trim().length < 3 || loading) return;
    setLoading(true);
    setError(null);
    setHasSearched(true);
    try {
      const data = await searchVerifiedLiterature(query.trim(), 6);
      setResults(data.results || []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Search failed while connecting to CiteGuard API."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSearch} className="flex flex-wrap gap-2.5">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search OpenAlex, Europe PMC, PubMed & arXiv for verified citations..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading || query.trim().length < 3}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:bg-slate-300"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <BookOpen className="h-4 w-4 text-emerald-400" />}
          {loading ? "Searching registries..." : "Search Verified Papers"}
        </button>
      </form>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {hasSearched && !loading && results.length === 0 && !error && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
          No registry matches found. Try broader scientific keywords.
        </div>
      )}

      {results.length > 0 && (
        <div className="space-y-3">
          {results.map((paper, idx) => {
            const metrics = [
              ...(paper.clinical_metrics?.sample_sizes || []),
              ...(paper.clinical_metrics?.hazard_ratios || []),
              ...(paper.clinical_metrics?.p_values || []),
              ...(paper.clinical_metrics?.targets || []),
            ].slice(0, 6);

            return (
              <div
                key={`${paper.doi || paper.pmid || paper.title}-${idx}`}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                      {paper.registry}
                    </span>
                    {paper.year && (
                      <span className="text-xs font-mono text-slate-500">{paper.year}</span>
                    )}
                    {typeof paper.citation_count === "number" && paper.citation_count > 0 && (
                      <span className="text-xs text-slate-500">
                        {paper.citation_count.toLocaleString()} citations
                      </span>
                    )}
                    {paper.is_retracted && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-bold text-rose-700">
                        <ShieldAlert className="h-3 w-3" />
                        RETRACTED
                      </span>
                    )}
                  </div>

                  {paper.bibtex && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(paper.bibtex || "");
                        setCopiedIdx(idx);
                        setTimeout(() => setCopiedIdx(null), 1800);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {copiedIdx === idx ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedIdx === idx ? "Copied" : "Copy BibTeX"}
                    </button>
                  )}
                </div>

                <h4 className="mt-2 text-sm font-bold text-slate-900">{paper.title}</h4>
                <p className="mt-1 text-xs text-slate-600">
                  {(paper.authors || []).slice(0, 5).join(", ")}
                  {paper.journal ? ` · ${paper.journal}` : ""}
                </p>

                {metrics.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {metrics.map((m, i) => (
                      <span
                        key={i}
                        className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-mono text-slate-700"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-mono">
                  {paper.url && (
                    <a
                      href={paper.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-emerald-700 hover:underline"
                    >
                      {paper.doi || paper.url}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {paper.open_access_url && (
                    <a
                      href={paper.open_access_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 underline"
                    >
                      Open Access PDF
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
