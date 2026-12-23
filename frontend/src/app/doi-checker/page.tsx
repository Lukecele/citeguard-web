import type { Metadata } from "next";
import SeoToolPage from "@/components/SeoToolPage";

const CANONICAL = "https://lucacelebrano.me/citeguard/doi-checker/";

export const metadata: Metadata = {
  title: "Free Online DOI Checker & Verifier — Detect Fake or Broken DOIs | CiteGuard",
  description:
    "Verify DOIs in bulk against Crossref, DataCite, PubMed, OpenAlex, and arXiv. Catch hallucinated DOIs, author/title Chimera mismatches, and retracted papers in seconds.",
  keywords: [
    "DOI checker",
    "verify DOI",
    "bulk DOI verifier",
    "fake DOI detector",
    "broken DOI checker",
    "Crossref DOI lookup",
    "AI hallucinated DOI",
  ],
  alternates: { canonical: CANONICAL },
  openGraph: {
    type: "website",
    url: CANONICAL,
    title: "Free Online DOI Checker & Verifier | CiteGuard",
    description:
      "Check DOIs in PDF, DOCX, LaTeX, BibTeX, or pasted text against 5 official registries in seconds.",
    images: ["https://lucacelebrano.me/citeguard/og-image.png"],
  },
};

export default function DoiCheckerPage() {
  return (
    <SeoToolPage
      slug="doi-checker"
      badge="Bulk DOI Verification · Crossref & DataCite"
      h1="Free Online DOI Checker & Fake DOI Detector"
      subtitle="Verify individual or bulk DOIs extracted directly from PDF, DOCX, LaTeX, BibTeX, RIS, or pasted drafts. CiteGuard checks existence, matches claimed authors, titles & years, and flags retracted papers."
      ctaLabel="Check DOIs Now"
      highlights={[
        {
          title: "Real-Time 5-Registry Lookup",
          description:
            "Every DOI is checked live against Crossref, DataCite, PubMed (NCBI), OpenAlex, and arXiv — never guessed by an LLM.",
        },
        {
          title: "Chimera Metadata Diff",
          description:
            "A valid DOI can still point to the wrong paper. CiteGuard compares your claimed title, first author, and year side by side.",
        },
        {
          title: "Clean .bib, .ris & PDF Certificate",
          description:
            "Copy verified BibTeX/RIS entries individually for free or export a full normalized bibliography and vector PDF audit report.",
        },
      ]}
      steps={[
        {
          title: "Paste DOIs or Upload a Paper",
          description:
            "Drop a .pdf, .docx, .tex, .bib, .ris, .nbib, Overleaf .zip, or paste a raw reference list directly into the browser.",
        },
        {
          title: "Deterministic Cross-Check",
          description:
            "CiteGuard extracts every DOI/PMID/arXiv ID, resolves the official record, checks retraction notices, and flags mismatches.",
        },
        {
          title: "Fix & Export Verified Metadata",
          description:
            "Replace broken or mismatched citations with authoritative registry BibTeX/RIS metadata before journal submission.",
        },
      ]}
      faqs={[
        {
          question: "Can CiteGuard detect AI-hallucinated DOIs?",
          answer:
            "Yes. It detects both non-existent DOIs (returning FABRICATED_OR_UNRESOLVED) and 'Chimera' DOIs where an LLM paired a real DOI prefix with a wrong author, title, or publication year.",
        },
        {
          question: "How many DOIs can I verify for free?",
          answer:
            "You can verify up to 15 citations per 24 hours for free with no account required. Larger drafts can be unlocked with one-time passes (€1.90 up to 25 refs, €3.90 up to 40 refs, €7 unlimited) or Pro (€15/mo).",
        },
        {
          question: "Does it support DataCite DOIs (datasets, Zenodo, Figshare)?",
          answer:
            "Yes. When a DOI is not registered with Crossref, CiteGuard checks DataCite and OpenAlex automatically so software, dataset, and preprint DOIs resolve accurately.",
        },
        {
          question: "Is there a free CLI / MCP version for developers?",
          answer:
            "Yes. Developers using Claude Code, Cursor, or CI/CD can run the open-source citeguard-mcp package locally via uvx citeguard-mcp.",
        },
      ]}
    />
  );
}
