import type { CitationResult, Verdict } from "@/lib/types";

export interface VerdictStyle {
  label: string;
  shortLabel: string;
  badgeClass: string;
  borderClass: string;
  dotClass: string;
  isIdOnly?: boolean;
}

export const VERDICT_META: Record<Verdict, VerdictStyle> = {
  VERIFIED: {
    label: "Verified Registry Match",
    shortLabel: "VERIFIED",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    borderClass: "border-l-emerald-500",
    dotClass: "bg-emerald-500",
  },
  CHIMERA_MISMATCH: {
    label: "Chimera Hallucination",
    shortLabel: "CHIMERA",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-300",
    borderClass: "border-l-amber-500",
    dotClass: "bg-amber-500",
  },
  RETRACTED: {
    label: "Retracted Paper",
    shortLabel: "RETRACTED",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-300",
    borderClass: "border-l-rose-600",
    dotClass: "bg-rose-600",
  },
  FABRICATED_OR_UNRESOLVED: {
    label: "Fabricated / Unresolved",
    shortLabel: "FABRICATED",
    badgeClass: "bg-red-50 text-red-800 border-red-300",
    borderClass: "border-l-red-600",
    dotClass: "bg-red-600",
  },
  REGISTRY_UNAVAILABLE: {
    label: "Registry Unavailable",
    shortLabel: "UNAVAILABLE",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
    borderClass: "border-l-slate-400",
    dotClass: "bg-slate-400",
  },
};

function formatIdentifierKind(identifierType?: string): string {
  switch ((identifierType || "").toLowerCase()) {
    case "doi":
      return "DOI";
    case "pmid":
      return "PMID";
    case "arxiv":
      return "arXiv";
    default:
      return "ID";
  }
}

export function getResultPresentation(result: CitationResult): VerdictStyle {
  if (result.verdict === "VERIFIED" && result.checks?.metadata_compared === false) {
    return {
      label: `${formatIdentifierKind(result.identifier_type)} Resolves · Metadata Not Compared`,
      shortLabel: "ID RESOLVES ONLY",
      badgeClass: "bg-sky-50 text-sky-900 border-sky-200",
      borderClass: "border-l-sky-500",
      dotClass: "bg-sky-500",
      isIdOnly: true,
    };
  }
  return VERDICT_META[result.verdict] || VERDICT_META.REGISTRY_UNAVAILABLE;
}

export interface CheckBadgeItem {
  key: string;
  label: string;
  tone: "pass" | "warn" | "neutral";
}

export function getCheckBadges(result: CitationResult): CheckBadgeItem[] {
  const checks = result.checks;
  if (!checks || result.verdict === "FABRICATED_OR_UNRESOLVED" || result.verdict === "REGISTRY_UNAVAILABLE") {
    return [];
  }
  if (checks.metadata_compared === false) {
    return [
      {
        key: "no_metadata",
        label: "No author, year, or title compared",
        tone: "neutral",
      },
    ];
  }
  const items: CheckBadgeItem[] = [];
  if (typeof checks.title_similarity === "number") {
    const pct = Math.round(checks.title_similarity * 100);
    items.push({
      key: "title_sim",
      label: `Title similarity: ${pct}%`,
      tone: checks.title_similarity >= 0.55 ? "pass" : "warn",
    });
  } else if (checks.metadata_compared) {
    items.push({
      key: "no_title",
      label: "No title in text",
      tone: "neutral",
    });
  }
  if (typeof checks.author_match === "boolean") {
    items.push({
      key: "author",
      label: checks.author_match ? "Author ✓" : "Author mismatch ✗",
      tone: checks.author_match ? "pass" : "warn",
    });
  }
  if (typeof checks.year_delta === "number") {
    items.push({
      key: "year",
      label: checks.year_delta <= 1 ? "Year ✓" : `Year mismatch (±${checks.year_delta}y)`,
      tone: checks.year_delta <= 1 ? "pass" : "warn",
    });
  }
  return items;
}
