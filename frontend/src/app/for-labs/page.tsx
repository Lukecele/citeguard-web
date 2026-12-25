import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck2,
  Mail,
  ShieldCheck,
} from "lucide-react";

const CANONICAL = "https://lucacelebrano.me/citeguard/for-labs/";

export const metadata: Metadata = {
  title: "24h Citation Audit for Labs & Medical Writers | CiteGuard",
  description:
    "Human-reviewed 24h citation & retraction audit for medical writing agencies, research labs, peer reviewers, and manuscript editors. Clean .bib/.ris exports and signed PDF Citation Integrity Certificates.",
  keywords: [
    "citation audit service",
    "medical writing reference check",
    "manuscript bibliography verification",
    "retraction screening service",
    "lab citation integrity",
    "editorial reference check",
  ],
  alternates: { canonical: CANONICAL },
  openGraph: {
    type: "website",
    url: CANONICAL,
    title: "CiteGuard for Labs, Medical Writers & Editorial Teams",
    description:
      "24h human-reviewed Citation & Retraction Audit (€39/manuscript) and 5-paper Lab & Agency Pack (€79) by Luca Celebrano.",
    images: ["https://lucacelebrano.me/citeguard/og-image.png"],
  },
};

const SERVICE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Service",
  name: "CiteGuard 24h Managed Citation & Retraction Audit",
  provider: {
    "@type": "Person",
    name: "Luca Celebrano",
    url: "https://lucacelebrano.me/",
    email: "luca.celebrano1@gmail.com",
  },
  areaServed: "Worldwide",
  description:
    "Automated 5-registry citation verification plus human review of ambiguous or flagged references for research labs, medical writing agencies, and editorial teams.",
  offers: [
    {
      "@type": "Offer",
      name: "24h Managed Citation Audit (Single Manuscript)",
      price: "39.00",
      priceCurrency: "EUR",
    },
    {
      "@type": "Offer",
      name: "Lab & Agency Pack (5 Manuscripts)",
      price: "79.00",
      priceCurrency: "EUR",
    },
  ],
};

const MAILTO_SINGLE =
  "mailto:luca.celebrano1@gmail.com?subject=CiteGuard%2024h%20Citation%20Audit%20(%E2%82%AC39)&body=Hi%20Luca%2C%0A%0AI%20would%20like%20to%20request%20a%2024h%20Managed%20Citation%20%26%20Retraction%20Audit%20(%E2%82%AC39).%0A%0A-%20Estimated%20references%3A%20%0A-%20File%20format%20(PDF%2FDOCX%2FLaTeX%2FOverleaf%20ZIP%2FBibTeX)%3A%20%0A-%20Target%20deadline%3A%20%0A%0AThanks!";

const MAILTO_PACK =
  "mailto:luca.celebrano1@gmail.com?subject=CiteGuard%20Lab%20%26%20Agency%20Pack%20(5%20Papers%20-%20%E2%82%AC79)&body=Hi%20Luca%2C%0A%0AWe%20are%20interested%20in%20the%20CiteGuard%20Lab%20%26%20Agency%20Pack%20(%E2%82%AC79%20for%205%20manuscripts).%0A%0A-%20Lab%20%2F%20Agency%20name%3A%20%0A-%20Typical%20file%20formats%3A%20%0A-%20Invoice%20%2F%20receipt%20details%20needed%3A%20%0A%0AThanks!";

export default function ForLabsPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(SERVICE_JSON_LD) }}
      />

      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            CiteGuard Web
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Open Self-Serve Auditor
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 space-y-10">
        {/* Hero */}
        <section className="rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-xs sm:p-10">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
            <Building2 className="h-3.5 w-3.5" />
            For Labs, Medical Writers &amp; Editorial Teams
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Zero Hallucinated DOIs &amp; Retracted Papers{" "}
            <span className="text-emerald-700">Across Every Submission.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm text-slate-600 sm:text-base">
            Delegate pre-submission reference verification to{" "}
            <strong className="text-slate-900">Luca Celebrano</strong>. Every manuscript is screened
            with CiteGuard across Crossref, DataCite, PubMed, OpenAlex &amp; arXiv and manually
            reviewed for ambiguous or flagged entries.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <a
              href={MAILTO_SINGLE}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700"
            >
              <Mail className="h-4 w-4" />
              Request 24h Audit (€39)
            </a>
            <Link
              href="/#workbench"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              Try Self-Serve Free (15 refs/24h)
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        {/* B2B Pricing Cards */}
        <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="flex flex-col justify-between rounded-2xl border-2 border-emerald-500 bg-white p-6 shadow-md sm:p-7">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  24h Managed Audit
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                  <Clock className="h-3 w-3" />
                  Turnaround 24h
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="text-4xl font-extrabold text-slate-900">€39</span>
                <span className="text-xs font-medium text-slate-500">/ manuscript one-time</span>
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Ideal for urgent journal submissions, grant proposals, and medical writing deliverables.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  Up to <strong>200 references</strong> per manuscript (PDF, DOCX, LaTeX, Overleaf .zip, BibTeX, RIS)
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  Automated 5-registry check + <strong>human review</strong> of every flagged/chimera entry
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  Annotated issue summary (fabricated DOIs, mismatched authors/years, retractions)
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  Clean <code>.bib</code> / <code>.ris</code> bibliography + hashed PDF Integrity Certificate
                </li>
              </ul>
            </div>
            <a
              href={MAILTO_SINGLE}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white transition hover:bg-emerald-700"
            >
              <Mail className="h-4 w-4" />
              Book Single Audit (€39)
            </a>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-slate-900 bg-slate-900 p-6 text-white shadow-md sm:p-7">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Lab &amp; Agency Pack
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-white">
                  Save €116
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-1.5">
                <span className="text-4xl font-extrabold">€79</span>
                <span className="text-xs font-medium text-slate-400">/ 5 manuscripts</span>
              </div>
              <p className="mt-2 text-xs text-slate-300">
                Built for research groups, editing agencies, and freelance medical writers handling recurring papers.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-slate-200">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <strong>5 full manuscript audit credits</strong> (no expiration date)
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  Single consolidated receipt / invoice for lab or agency budgets
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  Priority email turnaround &amp; custom formatting support
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  Optional GitHub Actions / MCP setup guidance for internal workflows
                </li>
              </ul>
            </div>
            <a
              href={MAILTO_PACK}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-bold text-slate-950 transition hover:bg-slate-100"
            >
              <Mail className="h-4 w-4 text-slate-900" />
              Request Lab Pack (€79)
            </a>
          </div>
        </section>

        {/* Deliverables & Confidentiality */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <FileCheck2 className="h-5 w-5 text-emerald-600" />
            <h2 className="mt-3 text-sm font-bold text-slate-900">Clear Deliverables</h2>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Receive an annotated error breakdown, normalized <code>.bib</code> / <code>.ris</code>{" "}
              ready for LaTeX/Zotero/EndNote, and a vector PDF Citation Integrity Certificate.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            <h2 className="mt-3 text-sm font-bold text-slate-900">Strict Confidentiality</h2>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Unpublished manuscripts stay strictly confidential. Only bibliographic identifiers are
              checked against public registries; files are never published or used for AI training.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <Clock className="h-5 w-5 text-emerald-600" />
            <h2 className="mt-3 text-sm font-bold text-slate-900">No Account Friction</h2>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Email <strong className="text-slate-800">luca.celebrano1@gmail.com</strong> with your
              file or link. You receive a Stripe payment link and your completed audit within 24h.
            </p>
          </div>
        </section>

        {/* Direct Self-Serve Cross-link */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          Need instant automated checks without human review? Use our{" "}
          <Link href="/#pricing" className="font-bold text-emerald-700 hover:underline">
            self-serve web packs
          </Link>{" "}
          starting at <strong>€1.90</strong> (Mini Check) / <strong>€3.90</strong> (Short Paper) /{" "}
          <strong>€7</strong> (Full Paper), or run the free open-source{" "}
          <a
            href="https://github.com/Lukecele/citeguard-mcp"
            target="_blank"
            rel="noreferrer"
            className="font-bold text-slate-900 underline"
          >
            citeguard-mcp
          </a>{" "}
          CLI.
        </section>
      </main>

      <footer className="mt-6 border-t border-slate-200 bg-white py-6 text-xs text-slate-500">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
          <div>
            <strong className="text-slate-800">CiteGuard Web</strong> · Operated by{" "}
            <a href="https://lucacelebrano.me" className="font-medium text-slate-700 hover:text-slate-900">
              Luca Celebrano
            </a>{" "}
            (Naples, Italy)
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/doi-checker" className="hover:text-slate-900">DOI Checker</Link>
            <Link href="/bibtex-verifier" className="hover:text-slate-900">BibTeX Verifier</Link>
            <Link href="/retraction-checker" className="hover:text-slate-900">Retraction Checker</Link>
            <Link href="/terms" className="hover:text-slate-900">Terms</Link>
            <Link href="/privacy" className="hover:text-slate-900">Privacy</Link>
            <a href="https://apify.com/accessguard-eaa/citeguard-apify" target="_blank" rel="noreferrer" className="font-medium text-emerald-700 hover:text-emerald-800">
              Apify API
            </a>
            <a href="mailto:luca.celebrano1@gmail.com" className="hover:text-slate-900">
              luca.celebrano1@gmail.com
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
