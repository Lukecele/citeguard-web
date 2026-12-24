# 🛡️ CiteGuard Web

[![Live Web App](https://img.shields.io/badge/Live_App-lucacelebrano.me%2Fciteguard-10b981?logo=googlechrome&logoColor=white)](https://lucacelebrano.me/citeguard/)
[![Run on Apify](https://img.shields.io/badge/Apify_Store-Run_API_%2F_Bulk-00a67e?logo=apify&logoColor=white)](https://apify.com/accessguard-eaa/citeguard-apify)
[![GitHub Release](https://img.shields.io/github/v/release/Lukecele/citeguard-web?color=059669&label=Release)](https://github.com/Lukecele/citeguard-web/releases)
[![Powered by citeguard-mcp](https://img.shields.io/badge/Core-citeguard--mcp_v0.2.1-0284c7?logo=pypi&logoColor=white)](https://github.com/Lukecele/citeguard-mcp)
[![DOI](https://img.shields.io/badge/DOI-10.5281%2Fzenodo.24553129-blue.svg)](https://doi.org/10.5281/zenodo.24553129)
[![bio.tools](https://img.shields.io/badge/bio.tools-citeguard--mcp-0284c7.svg)](https://bio.tools/citeguard-mcp)
[![PyPI](https://img.shields.io/pypi/v/citeguard-mcp?label=citeguard-mcp)](https://pypi.org/project/citeguard-mcp/)

**Live Production Status (`v1.1.1`)** — Forensic scientific citation integrity SaaS built on [`citeguard-mcp v0.2.1`](https://github.com/Lukecele/citeguard-mcp).

> [!TIP]
> **Skip local setup (no Python, `pymupdf`, Docker, or Node required):** audit any manuscript right now at **[https://lucacelebrano.me/citeguard/](https://lucacelebrano.me/citeguard/)** — free preview up to **15 references/24h**, or unlock with **Mini Check (€1.90, up to 25 refs)**, **Short Paper Pass (€3.90, up to 40 refs)**, **Single Paper Pass (€7)**, or **Pro Researcher (€15/mo)** including Clean `.bib`/`.ris` and Vector PDF Citation Integrity Certificates.  
> Direct tools: **[DOI Checker](https://lucacelebrano.me/citeguard/doi-checker/)** · **[BibTeX Verifier](https://lucacelebrano.me/citeguard/bibtex-verifier/)** · **[Retraction Checker](https://lucacelebrano.me/citeguard/retraction-checker/)** · **[For Labs & Teams (€39 / €79)](https://lucacelebrano.me/citeguard/for-labs/)** · **[Apify Store Actor](https://apify.com/accessguard-eaa/citeguard-apify)**

### Cloud Web App vs. Self-Hosted / Local CLI

| Option | Best For | Setup | Formats & Outputs |
| :--- | :--- | :--- | :--- |
| **[CiteGuard Web (Hosted)](https://lucacelebrano.me/citeguard/)** | Researchers, authors, reviewers & teams who want instant verification | **Zero install** — open in browser | Two-column `.pdf`, slides, `.docx` (tables & footnotes), Overleaf `.zip`, `.tex`/`.bib`/`.ris`/`.nbib`/`.enw` + **Clean `.bib`/`.ris` & PDF Certificate** |
| **[`citeguard-mcp` (Open-Source CLI / MCP)](https://github.com/Lukecele/citeguard-mcp)** | AI coding agents (Claude Code, Cursor) & terminal CI/CD pipelines | `uvx citeguard-mcp serve` or `pip install citeguard-mcp` | `.md`, `.txt`, `.tex`, `.bib`, `.ris`, `.nbib`, `.enw` (JSON / Terminal / `.bib` / `.ris`) |
| **Self-Host this Repo** | Custom internal deployments or contributors | Python 3.13 + FastAPI + Next.js 15 + Upstash/SQLite | Full source code below |

Upload a manuscript (`.pdf` single/two-column papers & conference **slides**, `.docx` incl. tables & footnotes, `.tex`, Overleaf `.zip` or multi-file `.tex + .bib`/`.bbl`, `.bib` BibTeX/BibLaTeX, Zotero `.ris`, PubMed `.nbib`, EndNote `.enw`, `.md`, `.txt`) or paste LLM-generated references to detect **fabricated DOIs/PMIDs**, **Chimera metadata mismatches** (including prose `(Author, Year)`, 2-letter surnames, Vancouver `Surname FI.`, and `CoRR abs/` arXiv IDs), **orphan `\cite{}`/`\parencite{}` keys**, and **retracted papers** across **Crossref, DataCite, PubMed (NCBI), OpenAlex, and arXiv**.

## Architecture & Production Stack

- **Live Web App:** [`https://lucacelebrano.me/citeguard/`](https://lucacelebrano.me/citeguard/) (Next.js 15 static export, GA4/GTM telemetry, `1200×630` OpenGraph card, `/terms/`, `/privacy/`, `/refunds/`)
- **Live API:** `https://citeguard-web-api.onrender.com` (Render Docker via `render.yaml`)
- **Upstream Open-Source Core:** [`Lukecele/citeguard-mcp`](https://github.com/Lukecele/citeguard-mcp) (`v0.2.1` · `uvx citeguard-mcp`)
- **Frontend:** Next.js 15 + React 19 + Tailwind CSS v4 (`output: "export"`), async audit job polling with live citation progress bar, Single Citation Inspector, Literature Search, cross-device `cgk_...` Access Key, Stripe Receipt `#` / Invoice `#` restore & Customer Portal management.
- **Backend (`18` verified tests):** Python 3.13 + FastAPI wrapping `citeguard_mcp.verifier` with two-column native PDF order, multi-page scanned-PDF detection & URI link extraction (`pymupdf`), presentation slide shorthand parsing (`Rif.: Author et al., Journal Year`), Word `.docx` hyperlink/table/footnote/endnote parsing (`python-docx`), Overleaf `.zip` & multi-file `.tex + .bib`/`.bbl` (`natbib` & `biblatex`), `.ris`/`.nbib`/`.enw` parsing, Clean `.bib` & Clean `.ris` exports, and vector **Citation Integrity Certificate PDF** generation (`pymupdf.Story`).
- **Cache, Rate Limiter & Serverless Store:** **Upstash Redis REST API** (250 MB storage, 500k commands/month, 10 GB bandwidth), anti-spoof proxy-IP rate limiting, strict public-response redaction (`account_id` / `access_key_hash` stripped), and local SQLite fallback for development.
- **Relational Schema (Optional Long-Term Postgres):** Ready-to-apply Supabase / Neon PostgreSQL migration + strict Row-Level Security (`supabase/migrations/001_init.sql`).
- **Monetization:** Stripe Live Checkout (`€0` Free Check up to 15 citations/24h with individual BibTeX/RIS copy · `€1.90` Mini Check up to 25 refs · `€3.90` Short Paper Pass up to 40 refs · `€7` Single Paper Pass unlimited · `€15/mo` Pro Researcher + Customer Portal) with HMAC-SHA256 webhook verification and idempotent event logging.

## Local Quickstart

### 1. Backend (FastAPI)

```bash
cd backend
.venv/bin/uvicorn app.main:app --reload --port 8000
```

### 2. Frontend (Next.js)

```bash
cd frontend
npm run dev
```

Open `http://localhost:3000` and click **Load Forensic Demo (4 verdicts)** or drop any PDF/DOCX/LaTeX/BibTeX manuscript.

## Running Tests

```bash
backend/.venv/bin/pytest -v backend/tests/test_backend.py
```

## Author

**Luca Celebrano** — Independent Researcher, Naples, Italy (`luca.celebrano1@gmail.com`)
