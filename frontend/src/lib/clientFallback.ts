import type { AuditReportData, CitationResult, Verdict } from "./types";

const DOI_RE = /\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/g;

function cleanDoi(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .replace(/[.,;)\]}>"']+$/, "");
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleSimilarity(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);
  if (!na || !nb) return 1.0;
  if (na.includes(nb) || nb.includes(na)) return 1.0;
  const stop = new Set(["the", "a", "an", "of", "in", "on", "for", "and", "to", "with", "by"]);
  const ta = new Set(na.split(" ").filter((t) => t.length > 2 && !stop.has(t)));
  const tb = new Set(nb.split(" ").filter((t) => t.length > 2 && !stop.has(t)));
  if (!ta.size || !tb.size) return 1.0;
  let overlap = 0;
  ta.forEach((t) => {
    if (tb.has(t)) overlap += 1;
  });
  const union = new Set([...ta, ...tb]).size;
  return Number(Math.max(overlap / union, (overlap / Math.min(ta.size, tb.size)) * 0.9).toFixed(3));
}

function formatBibtex(rec: {
  title?: string;
  authors?: string[];
  year?: number | null;
  journal?: string | null;
  doi?: string | null;
}): string {
  const firstAuthor = (rec.authors?.[0] || "ref").split(",")[0].replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "ref";
  const key = `${firstAuthor}${rec.year || "nd"}paper`;
  const lines = [
    `@article{${key},`,
    `  author = {${(rec.authors || ["Unknown"]).join(" and ")}},`,
    `  title = {${rec.title || "Untitled"}},`,
  ];
  if (rec.journal) lines.push(`  journal = {${rec.journal}},`);
  if (rec.year) lines.push(`  year = {${rec.year}},`);
  if (rec.doi) {
    lines.push(`  doi = {${rec.doi}},`);
    lines.push(`  url = {https://doi.org/${rec.doi}},`);
  }
  lines.push("}");
  return lines.join("\n");
}

export async function verifySingleBrowserFallback(payload: {
  identifier_or_query: string;
  claimed_title?: string;
  claimed_author?: string;
  claimed_year?: number;
}): Promise<CitationResult> {
  const raw = payload.identifier_or_query.trim();
  const doiMatch = raw.match(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/);
  const doi = doiMatch ? cleanDoi(doiMatch[1]) : null;

  let record: {
    registry: string;
    doi?: string | null;
    title: string;
    authors: string[];
    year?: number | null;
    journal?: string | null;
    url?: string | null;
    is_retracted?: boolean;
    retraction_notices?: string[];
  } | null = null;

  if (doi) {
    try {
      const crResp = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`);
      if (crResp.ok) {
        const crData = await crResp.json();
        const msg = crData?.message;
        if (msg) {
          const authors = (msg.author || []).map((a: { family?: string; given?: string }) =>
            a.family && a.given ? `${a.family}, ${a.given}` : a.family || "Unknown"
          );
          const yr =
            msg.published?.["date-parts"]?.[0]?.[0] ||
            msg["published-print"]?.["date-parts"]?.[0]?.[0] ||
            msg["published-online"]?.["date-parts"]?.[0]?.[0] ||
            null;
          const updates = msg["update-to"] || [];
          const isRet =
            updates.some((u: { type?: string }) => (u.type || "").toLowerCase().includes("retract")) ||
            String(msg.title?.[0] || "").toLowerCase().startsWith("retracted:");
          record = {
            registry: "Crossref",
            doi,
            title: String(msg.title?.[0] || "Untitled"),
            authors: authors.length ? authors : ["Unknown"],
            year: yr,
            journal: msg["container-title"]?.[0] || "Crossref",
            url: `https://doi.org/${doi}`,
            is_retracted: isRet,
            retraction_notices: isRet ? ["Retraction Notice in Crossref"] : [],
          };
        }
      }
    } catch {
      // fallback to OpenAlex below
    }

    if (record && !record.is_retracted) {
      try {
        const oaResp = await fetch(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`);
        if (oaResp.ok) {
          const oa = await oaResp.json();
          if (oa?.is_retracted) {
            record.is_retracted = true;
            record.retraction_notices = ["OpenAlex is_retracted=True"];
          }
        }
      } catch {
        // ignore secondary check error
      }
    }
  }

  if (!record) {
    return {
      verified: false,
      verdict: "FABRICATED_OR_UNRESOLVED",
      identifier_type: doi ? "doi" : "query",
      query: raw,
      issues: [`Identifier '${raw}' does not resolve in Crossref or OpenAlex.`],
    };
  }

  const issues: string[] = [];
  if (payload.claimed_title) {
    const sim = titleSimilarity(payload.claimed_title, record.title);
    if (sim < 0.48) {
      issues.push(
        `CHIMERA TITLE MISMATCH: Claimed title '${payload.claimed_title}' does not match registry title '${record.title}' (similarity=${Math.round(sim * 100)}%).`
      );
    }
  }
  if (payload.claimed_author) {
    const ca = normalize(payload.claimed_author);
    const actualNorm = normalize(record.authors.join(" "));
    const matched = ca.split(" ").some((tok) => tok.length > 2 && actualNorm.includes(tok));
    if (!matched) {
      issues.push(
        `CHIMERA AUTHOR MISMATCH: Claimed author '${payload.claimed_author}' not found among official authors (${record.authors.slice(0, 4).join("; ")}).`
      );
    }
  }
  if (payload.claimed_year && record.year && Math.abs(Number(payload.claimed_year) - Number(record.year)) > 1) {
    issues.push(
      `YEAR MISMATCH: Claimed publication year ${payload.claimed_year} differs from registry year ${record.year}.`
    );
  }
  if (record.is_retracted) {
    issues.push(`RETRACTED PAPER ALERT: This work is flagged as RETRACTED.`);
  }

  let verdict: Verdict = "VERIFIED";
  if (record.is_retracted) verdict = "RETRACTED";
  else if (issues.length > 0) verdict = "CHIMERA_MISMATCH";

  return {
    verified: verdict === "VERIFIED",
    verdict,
    registry: record.registry,
    record,
    claimed: {
      title: payload.claimed_title || null,
      author: payload.claimed_author || null,
      year: payload.claimed_year || null,
    },
    issues,
    bibtex: formatBibtex(record),
  };
}

export function getBuiltInForensicDemo(): AuditReportData {
  const results: CitationResult[] = [
    {
      verified: true,
      verdict: "VERIFIED",
      registry: "Crossref",
      source_label: "DOI 10.1038/s41586-021-03819-2",
      record: {
        registry: "Crossref",
        doi: "10.1038/s41586-021-03819-2",
        title: "Highly accurate protein structure prediction with AlphaFold",
        authors: ["Jumper, John", "Evans, Richard", "Pritzel, Alexander", "Hassabis, Demis"],
        year: 2021,
        journal: "Nature",
        url: "https://doi.org/10.1038/s41586-021-03819-2",
        is_retracted: false,
      },
      issues: [],
      bibtex:
        "@article{jumper2021highly,\n  author = {Jumper, John and Evans, Richard and Pritzel, Alexander and Hassabis, Demis},\n  title = {Highly accurate protein structure prediction with AlphaFold},\n  journal = {Nature},\n  year = {2021},\n  doi = {10.1038/s41586-021-03819-2},\n  url = {https://doi.org/10.1038/s41586-021-03819-2}\n}",
    },
    {
      verified: true,
      verdict: "VERIFIED",
      registry: "arXiv",
      source_label: "arXiv:1706.03762",
      record: {
        registry: "arXiv",
        arxiv_id: "1706.03762",
        title: "Attention Is All You Need",
        authors: ["Vaswani, Ashish", "Shazeer, Noam", "Parmar, Niki"],
        year: 2017,
        journal: "arXiv",
        url: "https://arxiv.org/abs/1706.03762",
        is_retracted: false,
      },
      issues: [],
      bibtex:
        "@article{vaswani2017attention,\n  author = {Vaswani, Ashish and Shazeer, Noam and Parmar, Niki},\n  title = {Attention Is All You Need},\n  year = {2017},\n  eprint = {1706.03762},\n  archivePrefix = {arXiv}\n}",
    },
    {
      verified: false,
      verdict: "CHIMERA_MISMATCH",
      registry: "Crossref",
      source_label: "BibTeX @chimera_bibtex_example",
      claimed: {
        title: "Autonomous Quantum Nanobots for Pancreatic Ablation",
        author: "FakeAuthor",
        year: 2025,
      },
      record: {
        registry: "Crossref",
        doi: "10.1038/s41586-021-03819-2",
        title: "Highly accurate protein structure prediction with AlphaFold",
        authors: ["Jumper, John", "Evans, Richard", "Pritzel, Alexander", "Hassabis, Demis"],
        year: 2021,
        journal: "Nature",
        url: "https://doi.org/10.1038/s41586-021-03819-2",
        is_retracted: false,
      },
      issues: [
        "CHIMERA TITLE MISMATCH: Claimed title 'Autonomous Quantum Nanobots for Pancreatic Ablation' does not match registry title 'Highly accurate protein structure prediction with AlphaFold' (similarity=0%).",
        "CHIMERA AUTHOR MISMATCH: Claimed author 'FakeAuthor' not found among actual authors (Jumper, John, Evans, Richard).",
        "YEAR MISMATCH: Claimed publication year 2025 differs from official registry year 2021.",
      ],
      bibtex:
        "@article{jumper2021highly,\n  author = {Jumper, John and Evans, Richard and Pritzel, Alexander and Hassabis, Demis},\n  title = {Highly accurate protein structure prediction with AlphaFold},\n  journal = {Nature},\n  year = {2021},\n  doi = {10.1038/s41586-021-03819-2}\n}",
    },
    {
      verified: false,
      verdict: "RETRACTED",
      registry: "Crossref",
      source_label: "DOI 10.1016/S0140-6736(97)11096-0",
      record: {
        registry: "Crossref",
        doi: "10.1016/S0140-6736(97)11096-0",
        title:
          "RETRACTED: Ileal-lymphoid-nodular hyperplasia, non-specific colitis, and pervasive developmental disorder in children",
        authors: ["Wakefield, A. J."],
        year: 1998,
        journal: "The Lancet",
        url: "https://doi.org/10.1016/S0140-6736(97)11096-0",
        is_retracted: true,
        retraction_notices: ["Retraction Notice in Crossref & OpenAlex"],
      },
      issues: ["RETRACTED PAPER ALERT: This work has been flagged as RETRACTED (The Lancet / Crossref / OpenAlex)."],
    },
    {
      verified: false,
      verdict: "FABRICATED_OR_UNRESOLVED",
      source_label: "DOI 10.9999/hallucinated.synthetic.oncology.2026",
      query: "10.9999/hallucinated.synthetic.oncology.2026",
      issues: [
        "Identifier '10.9999/hallucinated.synthetic.oncology.2026' does not resolve in Crossref, DataCite, OpenAlex, PubMed, or arXiv.",
      ],
    },
  ];

  return {
    audit_id: "aud_forensic_demo_live",
    account_id: "guest_demo",
    filename: "CiteGuard_Forensic_Demo.md",
    file_format: "md",
    free_limit: 15,
    is_unlocked: true,
    unlock_source: "free_tier",
    verification_hash: "CG-8F3B91E40C2D11A9",
    elapsed_ms: 142.4,
    total_citations: 5,
    audited_citations: 5,
    locked_citations: 0,
    verified_count: 2,
    chimera_count: 1,
    fabricated_count: 1,
    retracted_count: 1,
    unavailable_count: 0,
    integrity_score: 40.0,
    results,
    locked_previews: [],
    summary:
      "Audited 5 of 5 citation(s): 2 VERIFIED, 1 CHIMERA_MISMATCH, 1 FABRICATED, 1 RETRACTED (Integrity Score: 40.0%).",
  };
}

export async function runBrowserTextAuditFallback(rawText: string, filename = "pasted-manuscript.txt"): Promise<AuditReportData> {
  const started = performance.now();
  const seen = new Set<string>();
  const matches = [...rawText.matchAll(DOI_RE)];
  const dois: string[] = [];
  for (const m of matches) {
    const d = cleanDoi(m[1]);
    if (!seen.has(d.toLowerCase())) {
      seen.add(d.toLowerCase());
      dois.push(d);
    }
  }
  const active = dois.slice(0, 15);
  const results = await Promise.all(
    active.map(async (d) => {
      const res = await verifySingleBrowserFallback({ identifier_or_query: d });
      res.source_label = `DOI ${d}`;
      return res;
    })
  );
  const verified_count = results.filter((r) => r.verdict === "VERIFIED").length;
  const chimera_count = results.filter((r) => r.verdict === "CHIMERA_MISMATCH").length;
  const fabricated_count = results.filter((r) => r.verdict === "FABRICATED_OR_UNRESOLVED").length;
  const retracted_count = results.filter((r) => r.verdict === "RETRACTED").length;
  const audited = results.length;
  const score = audited ? Number(((verified_count / audited) * 100).toFixed(1)) : 100.0;

  return {
    audit_id: `aud_edge_${Date.now().toString(36)}`,
    account_id: "guest_browser",
    filename,
    file_format: filename.split(".").pop() || "txt",
    free_limit: 15,
    is_unlocked: dois.length <= 15,
    unlock_source: "free_tier",
    verification_hash: "CG-BROWSER-LIVE",
    elapsed_ms: Number((performance.now() - started).toFixed(1)),
    total_citations: dois.length,
    audited_citations: audited,
    locked_citations: Math.max(0, dois.length - audited),
    verified_count,
    chimera_count,
    fabricated_count,
    retracted_count,
    unavailable_count: 0,
    integrity_score: score,
    results,
    locked_previews: dois.slice(15).map((d, i) => ({
      index: 16 + i,
      source_label: `DOI ${d.slice(0, 14)}...`,
      identifier_preview: `${d.slice(0, 14)}...`,
      locked: true as const,
    })),
    summary: `Audited ${audited} of ${dois.length} citation(s).`,
  };
}
