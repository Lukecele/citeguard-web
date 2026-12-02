"""Export verified BibTeX files and publication-grade PDF Integrity Certificates."""

from __future__ import annotations

import datetime
import html
import re
from typing import Any

import pymupdf
from citeguard_mcp.verifier import _format_ris, deduplicate_bibtex_key


def generate_clean_bibtex(audit: dict[str, Any]) -> str:
    """Generate a clean .bib file with unique cite keys, verified entries, and explicit warnings."""
    lines = [
        f"% CiteGuard Web Clean Bibliography Export",
        f"% Audit ID: {audit.get('audit_id')} | Verification Hash: {audit.get('verification_hash')}",
        f"% Source File: {audit.get('filename')} | Integrity Score: {audit.get('integrity_score')}%",
        f"% Generated UTC: {datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%d %H:%M:%SZ')}",
        "",
    ]
    seen_keys: set[str] = set()
    for idx, r in enumerate(audit.get("results") or [], start=1):
        verdict = r.get("verdict", "UNKNOWN")
        src = r.get("source_label") or f"Citation #{idx}"
        meta_compared = (r.get("checks") or {}).get("metadata_compared")
        if verdict == "VERIFIED" and r.get("bibtex"):
            note = "ID RESOLVED ONLY (metadata not compared)" if meta_compared is False else "VERIFIED"
            lines.append(f"% [{idx}] {note} via {r.get('registry')} ({src})")
            lines.append(deduplicate_bibtex_key(r["bibtex"], seen_keys))
            lines.append("")
        elif r.get("bibtex"):
            issues = " | ".join(r.get("issues") or [verdict])
            lines.append(f"% [{idx}] WARNING — {verdict}: {issues}")
            for bib_line in r["bibtex"].splitlines():
                lines.append(f"% {bib_line}")
            lines.append("")
        else:
            issues = " | ".join(r.get("issues") or [verdict])
            lines.append(f"% [{idx}] EXCLUDED — {verdict} ({src}): {issues}")
            lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def generate_clean_ris(audit: dict[str, Any]) -> str:
    """Generate a clean Zotero/EndNote/Mendeley-compatible .ris export containing verified records."""
    blocks: list[str] = []
    audit_id = audit.get("audit_id") or ""
    v_hash = audit.get("verification_hash") or ""
    for idx, r in enumerate(audit.get("results") or [], start=1):
        if r.get("verdict") != "VERIFIED":
            continue
        rec = r.get("record") or {}
        ris_txt = r.get("ris") or (_format_ris(rec) if rec else "")
        if not ris_txt:
            continue
        meta_compared = (r.get("checks") or {}).get("metadata_compared")
        note_status = "ID-only" if meta_compared is False else "Metadata-verified"
        note_line = f"N1  - CiteGuard #{idx} {note_status} via {r.get('registry') or 'Registry'} ({audit_id} {v_hash})".strip()
        if "\nER  -" in ris_txt:
            ris_txt = ris_txt.replace("\nER  -", f"\n{note_line}\nER  -", 1)
        blocks.append(ris_txt)
    return ("\n\n".join(blocks).rstrip() + "\n") if blocks else ""


def _verdict_badge_html(verdict: str) -> str:
    colors = {
        "VERIFIED": ("#065f46", "#d1fae5", "VERIFIED"),
        "ID_ONLY": ("#075985", "#e0f2fe", "ID ONLY"),
        "CHIMERA_MISMATCH": ("#92400e", "#fef3c7", "CHIMERA"),
        "RETRACTED": ("#991b1b", "#fee2e2", "RETRACTED"),
        "FABRICATED_OR_UNRESOLVED": ("#991b1b", "#fee2e2", "FABRICATED"),
        "REGISTRY_UNAVAILABLE": ("#334155", "#e2e8f0", "UNAVAILABLE"),
    }
    fg, bg, label = colors.get(verdict, ("#334155", "#e2e8f0", verdict))
    return (
        f'<span style="display:inline-block;padding:2px 6px;border-radius:4px;'
        f'background:{bg};color:{fg};font-weight:700;font-size:8pt;">{label}</span>'
    )


def _truncate_clean(text: str, limit: int) -> str:
    s = " ".join((text or "").split()).strip()
    if len(s) <= limit:
        return s
    cut = s[:limit].rsplit(" ", 1)[0]
    return (cut if len(cut) >= limit // 2 else s[:limit]).rstrip(" ,.;:-") + "..."


def _wrap_identifier_html(raw_ident: str) -> str:
    """Allow graceful line breaks inside long bioinformatics DOIs/URLs without overflowing PDF tables."""
    escaped = html.escape(_truncate_clean(raw_ident, 140))
    return re.sub(r"([/\-_.:])", r"\1<wbr/>", escaped)


def generate_pdf_certificate(audit: dict[str, Any]) -> bytes:
    """Render a vector PDF Citation Integrity Certificate using PyMuPDF Story."""
    now_utc = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    filename = _wrap_identifier_html(str(audit.get("filename") or "manuscript"))
    audit_id = html.escape(str(audit.get("audit_id") or ""))
    v_hash = html.escape(str(audit.get("verification_hash") or ""))
    score = audit.get("integrity_score", 0.0)
    score_color = "#059669" if score >= 95 else ("#d97706" if score >= 75 else "#dc2626")

    rows_html: list[str] = []
    for idx, r in enumerate(audit.get("results") or [], start=1):
        rec = r.get("record") or {}
        raw_ident = str(rec.get("doi") or rec.get("pmid") or rec.get("arxiv_id") or r.get("query") or r.get("source_label") or "-")
        ident = _wrap_identifier_html(raw_ident)
        title = html.escape(_truncate_clean(str(rec.get("title") or r.get("source_label") or "Unresolved citation"), 260))
        meta_compared = (r.get("checks") or {}).get("metadata_compared")
        default_msg = "ID resolves; no metadata compared" if meta_compared is False else "All registry checks passed"
        raw_issues = "; ".join(
            str(x).replace("RETRACTED ()", "RETRACTED (publisher title notice)")
            for x in (r.get("issues") or [default_msg])
        )
        issues = html.escape(_truncate_clean(raw_issues, 360))
        verdict = str(r.get("verdict") or "UNKNOWN")
        badge = _verdict_badge_html("ID_ONLY" if verdict == "VERIFIED" and meta_compared is False else verdict)
        reg = html.escape(str(r.get("registry") or "-"))
        rows_html.append(
            f"""
            <tr>
              <td style="font-size:8pt;color:#475569;">{idx}</td>
              <td>{badge}</td>
              <td style="font-size:7.5pt;font-family:monospace;word-break:break-all;">{ident}</td>
              <td style="font-size:8.2pt;word-wrap:break-word;"><b>{title}</b><br/><span style="color:#64748b;font-size:7.4pt;">{reg} — {issues}</span></td>
            </tr>
            """
        )

    doc_html = f"""
    <html>
    <head>
    <style>
      body {{ font-family: Helvetica, Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; }}
      .header {{ background: #0f172a; color: #f8fafc; padding: 18px 22px; border-radius: 8px; margin-bottom: 14px; }}
      .brand {{ font-size: 16pt; font-weight: 700; letter-spacing: -0.3px; }}
      .sub {{ font-size: 9pt; color: #94a3b8; margin-top: 4px; }}
      .kpis {{ width: 100%; border-collapse: separate; border-spacing: 8px 0; margin: 0 -8px 14px -8px; }}
      .kpi {{ background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 12px; width: 20%; }}
      .kpi-label {{ font-size: 7.5pt; text-transform: uppercase; color: #64748b; font-weight: 700; }}
      .kpi-val {{ font-size: 15pt; font-weight: 700; margin-top: 3px; }}
      table.items {{ width: 100%; table-layout: fixed; border-collapse: collapse; margin-top: 8px; }}
      table.items th {{ text-align: left; font-size: 8pt; text-transform: uppercase; color: #475569; background: #f1f5f9; padding: 7px 5px; border-bottom: 1.5px solid #cbd5e1; }}
      table.items td {{ padding: 6px 5px; border-bottom: 1px solid #e2e8f0; vertical-align: top; overflow-wrap: break-word; }}
      .meta {{ font-size: 8.5pt; color: #475569; margin-bottom: 12px; line-height: 1.45; }}
    </style>
    </head>
    <body>
      <div class="header">
        <div class="brand">CiteGuard Citation Integrity Certificate</div>
        <div class="sub">Cross-verified against Crossref · DataCite · PubMed (NCBI) · OpenAlex · arXiv</div>
      </div>

      <div class="meta">
        <b>Document:</b> {filename} &nbsp;|&nbsp;
        <b>Audit ID:</b> {audit_id} &nbsp;|&nbsp;
        <b>Certificate Hash:</b> {v_hash} &nbsp;|&nbsp;
        <b>Issued:</b> {now_utc}
      </div>

      <table class="kpis">
        <tr>
          <td class="kpi"><div class="kpi-label">Integrity Score</div><div class="kpi-val" style="color:{score_color};">{score}%</div></td>
          <td class="kpi"><div class="kpi-label">Verified</div><div class="kpi-val" style="color:#059669;">{audit.get('verified_count', 0)}</div></td>
          <td class="kpi"><div class="kpi-label">Chimera</div><div class="kpi-val" style="color:#d97706;">{audit.get('chimera_count', 0)}</div></td>
          <td class="kpi"><div class="kpi-label">Fabricated</div><div class="kpi-val" style="color:#dc2626;">{audit.get('fabricated_count', 0)}</div></td>
          <td class="kpi"><div class="kpi-label">Retracted</div><div class="kpi-val" style="color:#dc2626;">{audit.get('retracted_count', 0)}</div></td>
        </tr>
      </table>

      <table class="items">
        <thead>
          <tr>
            <th style="width:28px;">#</th>
            <th style="width:68px;">Verdict</th>
            <th style="width:140px;">Identifier</th>
            <th>Canonical Registry Record &amp; Findings</th>
          </tr>
        </thead>
        <tbody>
          {''.join(rows_html) if rows_html else '<tr><td colspan="4">No citations extracted.</td></tr>'}
        </tbody>
      </table>
    </body>
    </html>
    """

    import io

    story = pymupdf.Story(html=doc_html)
    pdf_bytes_io = io.BytesIO()
    writer = pymupdf.DocumentWriter(pdf_bytes_io)
    mediabox = pymupdf.paper_rect("a4")
    where = mediabox + (36, 36, -36, -36)
    more = True
    while more:
        dev = writer.begin_page(mediabox)
        more, _ = story.place(where)
        story.draw(dev, None)
        writer.end_page()
    writer.close()
    return pdf_bytes_io.getvalue()
