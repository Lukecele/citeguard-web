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

const SITE_URL = "https://lucacelebrano.me/citeguard/";
const OG_IMAGE_URL = "https://lucacelebrano.me/citeguard/og-image.png";

export const metadata: Metadata = {
  metadataBase: new URL("https://lucacelebrano.me"),
  title: "CiteGuard Web — Forensic Scientific Citation Integrity Auditor",
  description:
    "Detect LLM-hallucinated DOIs, Chimera metadata mismatches, prose (Author, Year) hallucinations, and retracted papers across PDF, DOCX, LaTeX, Overleaf .zip, and BibTeX manuscripts via Crossref, PubMed, DataCite, OpenAlex & arXiv.",
  keywords: [
    "citation verification",
    "hallucination detection",
    "DOI checker",
    "BibTeX cleaner",
    "LaTeX Overleaf citation audit",
    "chimera citation detector",
    "retracted paper checker",
    "Crossref",
    "PubMed",
    "CiteGuard",
  ],
  authors: [{ name: "Luca Celebrano", url: "https://lucacelebrano.me/" }],
  creator: "Luca Celebrano",
  alternates: {
    canonical: SITE_URL,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
    },
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "CiteGuard Web",
    title: "CiteGuard Web — Forensic Scientific Citation Integrity Auditor",
    description:
      "Audit PDF, DOCX, LaTeX, Overleaf .zip & BibTeX manuscripts against 5 scholarly registries in seconds. Export cleaned .bib files and vector PDF Citation Integrity Certificates.",
    locale: "en_US",
    images: [
      {
        url: OG_IMAGE_URL,
        width: 1200,
        height: 630,
        alt: "CiteGuard Web — Forensic Citation Integrity Auditor (PDF, DOCX, LaTeX, Overleaf .zip)",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "CiteGuard Web — Forensic Scientific Citation Integrity Auditor",
    description:
      "Catch hallucinated DOIs, Chimera author/year mismatches, and retracted citations across PDF, DOCX, LaTeX & Overleaf .zip manuscripts.",
    images: [OG_IMAGE_URL],
  },
};

const SOFTWARE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "CiteGuard Web",
  applicationCategory: "UtilitiesApplication",
  operatingSystem: "Web Browser",
  url: SITE_URL,
  description:
    "Forensic scientific citation integrity SaaS built on citeguard-mcp. Verifies PDF, DOCX, LaTeX, Overleaf .zip, and BibTeX references against Crossref, PubMed, DataCite, OpenAlex, and arXiv.",
  image: OG_IMAGE_URL,
  author: {
    "@type": "Person",
    name: "Luca Celebrano",
    url: "https://lucacelebrano.me/",
  },
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "EUR",
    description: "Free preview audit up to 15 citations; Single Paper Pass and Pro plans available.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${jakarta.variable} ${jetbrains.variable}`}>
      <body className="min-h-screen bg-slate-50 text-slate-900 selection:bg-emerald-200 selection:text-slate-950">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(SOFTWARE_JSON_LD) }}
        />
        {children}
      </body>
    </html>
  );
}
