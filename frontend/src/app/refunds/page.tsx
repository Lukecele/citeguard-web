import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export default function RefundsPage() {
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
              Refund, Cancellation &amp; Withdrawal Policy
            </h1>
            <p className="mt-1 text-xs text-slate-500">Last updated: November 30, 2026</p>
          </div>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">1. Subscription Cancellation (Pro Researcher — €15/month)</h2>
            <p>
              You may cancel your <strong>CiteGuard Pro Researcher</strong> monthly subscription at any time without penalty. Upon cancellation, your Pro access remains active until the end of the current paid billing period, and no further recurring charges will be made.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">2. 14-Day Refund Policy &amp; EU Right of Withdrawal</h2>
            <p>
              In accordance with EU Consumer Rights Directive 2011/83/EU and the Italian Consumer Code (D.Lgs. 206/2005):
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>Unused Single Paper Pass (€7.00):</strong> You are entitled to a full 100% refund within <strong>14 days</strong> of purchase if the Single Paper Pass credit has not yet been consumed to unlock a full report.
              </li>
              <li>
                <strong>Technical Issue Guarantee:</strong> If a technical error prevents CiteGuard Web from parsing your manuscript or generating your Clean <code className="font-mono text-xs">.bib</code> / PDF Certificate, we issue a full 100% refund via Stripe upon request within 14 days.
              </li>
              <li>
                <strong>Pro Subscription First-Time Purchase:</strong> If you request cancellation within 14 days of your initial Pro subscription charge and have audited 1 or fewer manuscripts, you may request a full refund of that charge.
              </li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-bold text-slate-900">3. How to Request a Refund or Cancellation</h2>
            <p>
              Email{" "}
              <a href="mailto:luca.celebrano1@gmail.com" className="text-emerald-700 underline">
                luca.celebrano1@gmail.com
              </a>{" "}
              with the email address used during Stripe Checkout or your Audit ID. Approved refunds are issued directly back to your original payment method via Stripe within 2 business days (typically appearing on bank/card statements within 5–10 business days).
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
