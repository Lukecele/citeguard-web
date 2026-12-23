import type { Metadata } from "next";
import SeoToolPage from "@/components/SeoToolPage";

const CANONICAL = "https://lucacelebrano.me/citeguard/bibtex-verifier/";

export const metadata: Metadata = {
  title: "BibTeX & Overleaf Citation Verifier — Clean Your .bib File | CiteGuard",
  description:
    "Audit BibTeX, BibLaTeX, and Overleaf .zip projects automatically. Verify every entry against Crossref, PubMed & arXiv, catch wrong metadata, and export a clean .bib file.",
  keywords: [
    "BibTeX verifier",
    "BibTeX checker",
    "clean bib file",
    "Overleaf citation checker",
    "BibLaTeX verifier",
    "LaTeX bibliography checker",
    "fix BibTeX entries",
  ],
  alternates: { canonical: CANONICAL },
  openGraph: {
    type: "website",
    url: CANONICAL,
    title: "BibTeX & Overleaf Citation Verifier | CiteGuard",
    description:
      "Upload your .bib, .tex + .bib, or Overleaf .zip to verify every reference and download a clean bibliography.",
    images: ["https://lucacelebrano.me/citeguard/og-image.png"],
  },
};

export default function BibtexVerifierPage() {
  return (
    <SeoToolPage
      slug="bibtex-verifier"
      badge="LaTeX · BibTeX · BibLaTeX · Overleaf .zip"
      h1="BibTeX & Overleaf Citation Verifier"
      subtitle="Upload your .bib file, multi-file .tex + .bib/.bbl project, or full Overleaf .zip archive. CiteGuard verifies every entry against Crossref, DataCite, PubMed, OpenAlex & arXiv and exports a clean, submission-ready bibliography."
      ctaLabel="Verify Your .bib File"
      highlights={[
        {
          title: "Native Overleaf .zip & Multi-File Support",
          description:
            "Parses nested braces, BibLaTeX fields, .bbl files, natbib/biblatex cite commands, and multi-file LaTeX archives with zero setup.",
        },
        {
          title: "Catch Wrong Titles, Authors & Years",
          description:
            "Detects fabricated entries, mismatched author surnames, shifted publication years, and retracted articles hiding inside legacy .bib files.",
        },
        {
          title: "One-Click Clean .bib & .ris Export",
          description:
            "Copy corrected BibTeX cards for free or download an entire verified .bib / .ris file plus a vector PDF Integrity Certificate.",
        },
      ]}
      steps={[
        {
          title: "Drop .bib, .tex or Overleaf .zip",
          description:
            "Export your Overleaf project as a .zip (or upload your standalone .bib / .ris / .nbib / .enw bibliography file).",
        },
        {
          title: "Audit Every Entry Against Official Registries",
          description:
            "CiteGuard checks DOIs, PMIDs, arXiv IDs, and title/author queries concurrently and flags mismatches in a traffic-light report.",
        },
        {
          title: "Download Your Clean Bibliography",
          description:
            "Export normalized BibTeX (.bib) or Zotero/EndNote RIS (.ris) ready to drop back into your thesis or journal submission.",
        },
      ]}
      faqs={[
        {
          question: "Does CiteGuard support BibLaTeX and Zotero/EndNote exports?",
          answer:
            "Yes. In addition to standard BibTeX (.bib), CiteGuard parses BibLaTeX, Zotero (.ris), PubMed (.nbib), EndNote (.enw), and LaTeX .bbl files.",
        },
        {
          question: "Are my uploaded LaTeX files kept private?",
          answer:
            "Yes. Uploaded manuscripts are parsed solely to extract bibliographic references and verify them against public registries. They are never published or used to train AI models.",
        },
        {
          question: "How much does it cost to verify a full Overleaf thesis bibliography?",
          answer:
            "Up to 15 citations per 24h are free. One-time packs cover small drafts (€1.90 up to 25 refs, €3.90 up to 40 refs) and unlimited full papers/theses (€7 one-time), or go Pro for €15/month.",
        },
        {
          question: "Can I also run BibTeX checks in GitHub Actions?",
          answer:
            "Yes. The open-source citeguard-mcp repository includes an action.yml for automated citation checks inside CI/CD pipelines.",
        },
      ]}
    />
  );
}
