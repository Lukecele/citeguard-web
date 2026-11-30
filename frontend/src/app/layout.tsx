import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["400", "500", "600", "700", "800"],
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "CiteGuard Web — Forensic Scientific Citation Integrity Auditor",
  description:
    "Detect LLM-hallucinated DOIs, Chimera metadata mismatches, and retracted papers across PDF, DOCX, LaTeX, and BibTeX manuscripts via Crossref, PubMed, DataCite, OpenAlex & arXiv.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${jakarta.variable} ${jetbrains.variable}`}>
      <body className="min-h-screen bg-slate-50 text-slate-900 selection:bg-emerald-200 selection:text-slate-950">
        {children}
      </body>
    </html>
  );
}
