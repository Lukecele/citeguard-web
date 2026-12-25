import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck } from "lucide-react";

export interface SeoFaqItem {
  question: string;
  answer: string;
}

interface SeoToolPageProps {
  slug: string;
  badge: string;
  h1: string;
  subtitle: string;
  ctaLabel: string;
  highlights: { title: string; description: string }[];
  steps: { title: string; description: string }[];
  faqs: SeoFaqItem[];
}

const RELATED_TOOLS = [
  { href: "/doi-checker", label: "DOI Checker" },
  { href: "/bibtex-verifier", label: "BibTeX Verifier" },
  { href: "/retraction-checker", label: "Retraction Checker" },
  { href: "/for-labs", label: "For Labs & Teams" },
];

export default function SeoToolPage({
  slug,
  badge,
  h1,
  subtitle,
  ctaLabel,
  highlights,
  steps,
  faqs,
}: SeoToolPageProps) {
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: f.answer,
      },
    })),
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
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
            Open Full Auditor
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 space-y-10">
        {/* Hero */}
        <section className="rounded-3xl border border-slate-200 bg-white p-7 shadow-xs sm:p-10 text-center">
          <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
            {badge}
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            {h1}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm text-slate-600 sm:text-base">
            {subtitle}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/#workbench"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-700"
            >
              {ctaLabel}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/#pricing"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
            >
              View Pricing (from €0)
            </Link>
          </div>
          <p className="mt-4 text-xs text-slate-500">
            Free check up to <strong>15 citations / 24h</strong> · One-time packs from{" "}
            <strong>€1.90</strong> (25 refs), <strong>€3.90</strong> (40 refs),{" "}
            <strong>€7</strong> (full paper) · No signup or API key needed
          </p>
        </section>

        {/* Highlights */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {highlights.map((h) => (
            <div
              key={h.title}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              <h2 className="mt-3 text-base font-bold text-slate-900">{h.title}</h2>
              <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{h.description}</p>
            </div>
          ))}
        </section>

        {/* How it works */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="text-xl font-extrabold text-slate-900">How it works</h2>
          <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-3">
            {steps.map((s, idx) => (
              <div key={s.title} className="space-y-1.5">
                <div className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-xs font-extrabold text-emerald-400">
                  {idx + 1}
                </div>
                <h3 className="text-sm font-bold text-slate-900">{s.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{s.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h2 className="text-xl font-extrabold text-slate-900">Frequently asked questions</h2>
          <div className="mt-4 divide-y divide-slate-100">
            {faqs.map((faq) => (
              <div key={faq.question} className="py-4 first:pt-2 last:pb-0">
                <h3 className="text-sm font-bold text-slate-900">{faq.question}</h3>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{faq.answer}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Related tools */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-6 py-4 text-xs">
          <span className="font-bold uppercase tracking-wider text-slate-500">
            More CiteGuard Tools
          </span>
          <div className="flex flex-wrap items-center gap-3">
            {RELATED_TOOLS.filter((t) => t.href !== `/${slug}`).map((t) => (
              <Link
                key={t.href}
                href={t.href}
                className="font-semibold text-emerald-700 hover:underline"
              >
                {t.label} →
              </Link>
            ))}
            <Link href="/" className="font-semibold text-slate-700 hover:underline">
              Full Manuscript Auditor →
            </Link>
          </div>
        </section>
      </main>

      <footer className="mt-6 border-t border-slate-200 bg-white py-6 text-xs text-slate-500">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6">
          <div>
            <strong className="text-slate-800">CiteGuard Web</strong> · Powered by open-source{" "}
            <a
              href="https://github.com/Lukecele/citeguard-mcp"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-slate-900"
            >
              citeguard-mcp
            </a>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/terms" className="hover:text-slate-900">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-slate-900">
              Privacy
            </Link>
            <Link href="/refunds" className="hover:text-slate-900">
              Refunds
            </Link>
            <a href="https://apify.com/accessguard-eaa/citeguard-apify" target="_blank" rel="noreferrer" className="font-medium text-emerald-700 hover:text-emerald-800">
              Apify API
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
