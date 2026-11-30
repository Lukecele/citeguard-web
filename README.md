# 🛡️ CiteGuard Web

[![Live Web App](https://img.shields.io/badge/Live_App-lucacelebrano.me%2Fciteguard-10b981?logo=googlechrome&logoColor=white)](https://lucacelebrano.me/citeguard/)
[![Powered by citeguard-mcp](https://img.shields.io/badge/Core-citeguard--mcp_v0.1.5-0284c7?logo=pypi&logoColor=white)](https://github.com/Lukecele/citeguard-mcp)
[![PyPI](https://img.shields.io/pypi/v/citeguard-mcp?label=citeguard-mcp)](https://pypi.org/project/citeguard-mcp/)

Forensic scientific citation integrity SaaS built on [`citeguard-mcp v0.1.5`](https://github.com/Lukecele/citeguard-mcp).

Upload a manuscript (`.pdf`, `.docx`, `.tex`, Overleaf `.zip`, `.bib`, `.md`, `.txt`) or paste LLM-generated references to detect **fabricated DOIs/PMIDs**, **Chimera metadata mismatches** (real DOI paired with fabricated author/title/year, plus prose `(Author, Year)` and LaTeX `\bibitem`/orphan `\cite{}` checks), and **retracted papers** across **Crossref, DataCite, PubMed (NCBI), OpenAlex, and arXiv**.

## Architecture

- **Live Web App:** `https://lucacelebrano.me/citeguard/` (Pages static export, `/terms/`, `/privacy/`, `/refunds/`)
- **Live API:** `https://citeguard-web-api.onrender.com` (Render Docker via `render.yaml`)
- **Upstream Open-Source Engine:** [`Lukecele/citeguard-mcp`](https://github.com/Lukecele/citeguard-mcp) (`uvx citeguard-mcp`)
- **Frontend:** Next.js 15 + React 19 + Tailwind CSS v4 (`output: "export"`), cold-start wake-up polling & retries, plus cross-device `cgk_...` Access Key & Stripe Customer Portal management.
- **Backend:** Python 3.13 + FastAPI wrapping `citeguard_mcp.verifier` with PDF line-wrap DOI healing & URI hyperlink extraction (`pymupdf`), Word `.docx` hyperlink/table/footnote/endnote parsing (`python-docx`), Overleaf `.zip` archive assembly, balanced-brace BibTeX & prose `(Author, Year)` chimera extraction, Clean `.bib` export, and vector **Citation Integrity Certificate PDF** generation (`pymupdf.Story`). Deployable via Docker on **Render** or **Koyeb**.
- **Cache, Rate Limiter & Serverless Store:** **Upstash Redis REST API** (250 MB storage, 500k commands/month, 10 GB bandwidth), with local in-memory TTL + SQLite fallback for local development.
- **Relational Schema (Optional Long-Term Postgres):** Ready-to-apply Supabase / Neon PostgreSQL migration + strict Row-Level Security (`supabase/migrations/001_init.sql`).
- **Monetization:** Stripe Checkout (`€0` Free preview up to 15 citations · `€7` Single Paper Pass · `€15/mo` Pro Researcher) with HMAC-SHA256 webhook verification and idempotent event logging.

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
