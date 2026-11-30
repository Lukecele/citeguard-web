# CiteGuard Web

Forensic scientific citation integrity SaaS built on [`citeguard-mcp`](https://github.com/Lukecele/citeguard-mcp).

Upload a manuscript (`.pdf`, `.docx`, `.tex`, `.bib`, `.md`, `.txt`) or paste LLM-generated references to detect **fabricated DOIs/PMIDs**, **Chimera metadata mismatches** (real DOI paired with fabricated author/title/year), and **retracted papers** across **Crossref, DataCite, PubMed (NCBI), OpenAlex, and arXiv**.

## Architecture & Zero-Cost Commercial Free-Tier Stack

- **Frontend:** Next.js 15 + React 19 + Tailwind CSS v4 (`output: "export"`, commercial-friendly deployment on **Cloudflare Pages Free** with unlimited static bandwidth, or Netlify Free).
- **Backend:** Python 3.13 + FastAPI wrapping `citeguard_mcp.verifier` with PDF line-wrap DOI healing (`pymupdf`), Word `.docx` hyperlink & table parsing (`python-docx`), balanced-brace BibTeX & prose `(Author, Year)` chimera extraction, Clean `.bib` export, and vector **Citation Integrity Certificate PDF** generation (`pymupdf.Story`). Deployable via Docker on **Koyeb** or **Render**.
- **Cache, Rate Limiter & Serverless Store:** **Upstash Redis REST API** (Free tier: 250 MB storage, 500k commands/month, 10 GB bandwidth, zero idle sleep), with local in-memory TTL + SQLite zero-config fallback for local development.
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
