import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export default function PrivacyPage() {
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
              Privacy Policy (EU GDPR Compliance)
            </h1>
            <p className="mt-1 text-xs text-slate-500">Last updated: November 30, 2026</p>
          </div>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">1. Data Controller</h2>
            <p>
              Pursuant to Regulation (EU) 2016/679 (General Data Protection Regulation — GDPR), the Data Controller is{" "}
              <strong>Luca Celebrano</strong>, based in Naples, Italy (Contact email:{" "}
              <a href="mailto:luca.celebrano1@gmail.com" className="text-emerald-700 underline">
                luca.celebrano1@gmail.com
              </a>
              ).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">2. Data We Collect &amp; Purpose of Processing</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Manuscript &amp; Citation Data:</strong> Uploaded files (<code className="font-mono text-xs">.pdf</code>, <code className="font-mono text-xs">.docx</code>, <code className="font-mono text-xs">.tex</code>, <code className="font-mono text-xs">.bib</code>) are processed in memory to extract DOIs, PMIDs, arXiv IDs, and bibliographic claims. Extracted citation reports are cached temporarily (up to 30 days) so you can access and export your Audit Report.
              </li>
              <li>
                <strong>Billing &amp; Payment Data:</strong> Payments are processed directly by <strong>Stripe</strong> (PCI-DSS Level 1 certified). CiteGuard Web never receives or stores your raw credit card number or bank credentials. We receive only transaction identifiers, plan status, and billing email from Stripe.
              </li>
              <li>
                <strong>Technical Rate-Limiting Data:</strong> Client IP addresses are processed transiently in rolling 60-second windows solely to prevent automated abuse.
              </li>
              <li>
                <strong>Privacy-First Aggregate Telemetry:</strong> Page navigation and anonymous usage statistics are measured through Google Analytics 4 / Tag Manager without advertising trackers or behavioral profiling (see our{" "}
                <a href="https://lucacelebrano.me/cookie-policy.html" className="text-emerald-700 underline">
                  Cookie Policy
                </a>
                ).
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">3. Third-Party Sub-Processors</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li><strong>Stripe Payments Europe, Ltd.</strong> — Payment processing and invoicing.</li>
              <li><strong>Upstash, Inc.</strong> — Encrypted TLS key-value caching of citation audit records.</li>
              <li><strong>Google Ireland Ltd. (GA4 / GTM)</strong> — Aggregate, non-advertising traffic statistics.</li>
              <li><strong>Public Scientific Registries (Crossref, DataCite, NCBI PubMed, OpenAlex, arXiv)</strong> — Only public bibliographic identifiers/titles are queried to verify citation integrity.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">4. Your GDPR Rights (Arts. 15–22)</h2>
            <p>
              You have the right to request access, rectification, erasure (&ldquo;right to be forgotten&rdquo;), restriction, or portability of your personal data at any time by writing to{" "}
              <a href="mailto:luca.celebrano1@gmail.com" className="text-emerald-700 underline">
                luca.celebrano1@gmail.com
              </a>
              . Requests are fulfilled within 72 hours.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
