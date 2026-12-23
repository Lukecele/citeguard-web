import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            CiteGuard Web
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Auditor
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-10 space-y-6 text-sm leading-relaxed text-slate-700">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
              Terms and Conditions of Service
            </h1>
            <p className="mt-1 text-xs text-slate-500">Last updated: November 30, 2026</p>
          </div>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">1. Service Provider &amp; Scope</h2>
            <p>
              <strong>CiteGuard Web</strong> is a software-as-a-service (SaaS) application operated by{" "}
              <strong>Luca Celebrano</strong> (Independent Researcher &amp; Software Developer, Naples, Italy — Support email:{" "}
              <a href="mailto:luca.celebrano1@gmail.com" className="text-emerald-700 underline">
                luca.celebrano1@gmail.com
              </a>
              ). CiteGuard Web provides automated bibliographic verification, Chimera metadata mismatch detection,
              retraction screening, normalized BibTeX generation, and PDF Citation Integrity Certificates against
              public scholarly registries (Crossref, DataCite, PubMed/NCBI, OpenAlex, and arXiv).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">2. Plans, Pricing &amp; Fulfilment</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Free Preview (€0.00):</strong> Instant verification of up to 15 citations per 24 hours (per account; 30/24h per shared IP).
              </li>
              <li>
                <strong>Mini Check (€1.90 one-time, EUR):</strong> Unlocks 1 short document or reference batch up to 25 citations with clean <code className="font-mono text-xs">.bib</code>/<code className="font-mono text-xs">.ris</code> and PDF Certificate.
              </li>
              <li>
                <strong>Short Paper Pass (€3.90 one-time, EUR):</strong> Unlocks 1 draft or paper up to 40 citations with clean <code className="font-mono text-xs">.bib</code>/<code className="font-mono text-xs">.ris</code> and PDF Certificate.
              </li>
              <li>
                <strong>Single Paper Pass (€7.00 one-time, EUR):</strong> Immediate digital unlock of 1 full manuscript with unlimited citations, downloadable clean <code className="font-mono text-xs">.bib</code>/<code className="font-mono text-xs">.ris</code> files, and vector PDF Citation Integrity Certificate.
              </li>
              <li>
                <strong>Pro Researcher (€15.00 / month, EUR):</strong> Recurring monthly subscription granting unlimited manuscript audits, unlimited citations per document, and unlimited BibTeX/RIS and PDF Certificate exports.
              </li>
            </ul>
            <p>
              All payments are processed securely in Euros (EUR) via <strong>Stripe Checkout</strong> (payment cards, Apple Pay, Google Pay, Link). Fulfilment is immediate upon payment confirmation.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">3. Intellectual Property &amp; Manuscript Confidentiality</h2>
            <p>
              Users retain 100% ownership and copyright over all manuscripts, PDFs, DOCX files, LaTeX files, and bibliographies uploaded to CiteGuard Web. Uploaded documents are parsed solely to extract bibliographic identifiers and verify citation accuracy; manuscripts are never sold, published, or used to train language models.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">4. Disclaimer of Warranties</h2>
            <p>
              CiteGuard Web queries official upstream scientific databases (Crossref, DataCite, PubMed, OpenAlex, arXiv) in real time. While CiteGuard Web applies deterministic cross-registry checks, final editorial responsibility for manuscript references remains with the author.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">5. Governing Law &amp; Contact</h2>
            <p>
              These Terms are governed by Italian and European Union law. For any support inquiry, billing assistance, or legal notice, contact{" "}
              <a href="mailto:luca.celebrano1@gmail.com" className="text-emerald-700 underline">
                luca.celebrano1@gmail.com
              </a>
              .
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
