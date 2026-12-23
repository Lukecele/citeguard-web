import type { Metadata } from "next";
import SeoToolPage from "@/components/SeoToolPage";

const CANONICAL = "https://lucacelebrano.me/citeguard/retraction-checker/";

export const metadata: Metadata = {
  title: "Retraction Checker — Screen Papers & Bibliographies for Retracted Citations | CiteGuard",
  description:
    "Check manuscripts, PDFs, Word docs, and BibTeX files for retracted papers using Crossref, PubMed, and OpenAlex retraction metadata before peer review.",
  keywords: [
    "retraction checker",
    "check retracted papers",
    "retracted citation detector",
    "PubMed retraction check",
    "Crossref retraction lookup",
    "manuscript retraction audit",
  ],
  alternates: { canonical: CANONICAL },
  openGraph: {
    type: "website",
    url: CANONICAL,
    title: "Retraction Checker for Manuscripts & Bibliographies | CiteGuard",
    description:
      "Automatically screen PDF, DOCX, LaTeX & BibTeX reference lists for retracted papers before submission.",
    images: ["https://lucacelebrano.me/citeguard/og-image.png"],
  },
};

export default function RetractionCheckerPage() {
  return (
    <SeoToolPage
      slug="retraction-checker"
      badge="Crossref · PubMed · OpenAlex Retraction Screening"
      h1="Screen Your Bibliography for Retracted Papers"
      subtitle="Legacy reference lists and AI-generated drafts frequently include retracted studies. Upload your PDF, DOCX, LaTeX, or BibTeX file to flag retracted citations before peer review or publication."
      ctaLabel="Screen for Retractions"
      highlights={[
        {
          title: "Multi-Registry Retraction Signals",
          description:
            "Combines Crossref update notices, PubMed publication types, OpenAlex is_retracted flags, and publisher title notices.",
        },
        {
          title: "Document-Order & Issues-First View",
          description:
            "Filter instantly to RETRACTED entries inside 50–500+ reference manuscripts and review notice links directly.",
        },
        {
          title: "PDF Citation Integrity Certificate",
          description:
            "Generate a timestamped, hashed vector PDF report documenting your manuscript's verification status for co-authors, PIs, or editors.",
        },
      ]}
      steps={[
        {
          title: "Upload Manuscript or Reference List",
          description:
            "Drop a .pdf (including two-column journals), .docx (with tables & footnotes), .tex/.bib/.ris, or paste text directly.",
        },
        {
          title: "Automated Retraction & Integrity Check",
          description:
            "Every extracted reference is queried in parallel against Crossref, PubMed, DataCite, OpenAlex, and arXiv.",
        },
        {
          title: "Review Flagged Notices & Export",
          description:
            "Remove or replace retracted papers before reviewers catch them, and download your clean bibliography + integrity certificate.",
        },
      ]}
      faqs={[
        {
          question: "Why do retracted papers end up in new manuscripts?",
          answer:
            "They commonly linger in reused Zotero/EndNote libraries, review articles cited second-hand, or LLM-assisted drafts trained on older pre-retraction literature.",
        },
        {
          question: "Does CiteGuard catch both retracted DOIs and PubMed PMIDs?",
          answer:
            "Yes. It screens DOIs, PubMed PMIDs, arXiv IDs, and free-text references across Crossref, PubMed, and OpenAlex.",
        },
        {
          question: "Is it free to screen a manuscript?",
          answer:
            "Checking up to 15 citations per 24 hours is free. Larger bibliographies can be unlocked with one-time passes (€1.90 up to 25 refs, €3.90 up to 40 refs, €7 full paper) or Pro (€15/month).",
        },
        {
          question: "Does a clean report guarantee zero future retractions?",
          answer:
            "No — it reflects the live retraction status reported by upstream scholarly registries at the moment of verification.",
        },
      ]}
    />
  );
}
