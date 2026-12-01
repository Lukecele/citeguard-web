"""Multi-format manuscript text extraction (.pdf, .docx, .tex, .bib, .md, .txt, .zip)
and context-aware citation, LaTeX \bibitem, footnote, hyperlink & prose chimera parser.
"""

from __future__ import annotations

import io
import re
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any

import docx
import pymupdf
from citeguard_mcp.verifier import (
    ARXIV_REGEX,
    DOI_REGEX,
    PMID_REGEX,
    _clean_doi,
    _clean_latex_markup,
    _coalesce_numbered_blocks_anywhere,
    _coalesce_unnumbered_reference_lines,
    _extract_first_author_surname,
    _extract_inline_reference_metadata,
    _extract_prose_context,
    _mask_bibtex_and_thebibliography,
    _split_authors_and_title,
    parse_reference_line,
)

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".tex", ".bib", ".md", ".txt", ".zip"}
_ZIP_TEXT_EXTENSIONS = {".tex", ".bib", ".md", ".txt"}

_REF_HEADING_RE = re.compile(
    r"^\s*(?:#+\s*|\\section\*?\{|\\chapter\*?\{)?(?:\d+\.?\s+)?(?:references(?:\s+and\s+notes)?|bibliography|works\s+cited|literature\s+cited)\s*\}?\s*$",
    re.IGNORECASE | re.MULTILINE,
)
_REF_STOP_HEADING_RE = re.compile(
    r"(?im)^\s*(?:#+\s*|\\section\*?\{)?(?:acknowledgements?|funding|author\s+contributions|competing\s+interests|additional\s+information|publisher[’']?s\s+note|open\s+access|appendix|supplementary(?:\s+information)?)\s*\}?\s*$"
)
_NUMBERED_REF_SPLIT_RE = re.compile(r"(?m)^(?:\[\d{1,3}\]|\d{1,3}\.)\s+")
_CORR_ARXIV_RE = re.compile(r"\bCoRR\s*,?\s*abs/(\d{4}\.\d{4,5}(?:v\d+)?|[a-z-]+/\d{7})\b", re.IGNORECASE)
_BIBITEM_RE = re.compile(
    r"\\bibitem(?:\s*\[[^\]]*\])?\s*\{([^}]+)\}([\s\S]*?)(?=\\bibitem|\\end\{thebibliography\}|$)",
    re.IGNORECASE,
)
_TEX_CITE_CMD_RE = re.compile(r"\\(?:no)?cite[tp]?\*?(?:\[[^\]]*\])*\{([^}]+)\}")

_JOURNAL_ABBREV_MAP: dict[str, str] = {
    "nejm": "N Engl J Med",
    "n engl j med": "N Engl J Med",
    "new engl j med": "N Engl J Med",
    "nat med": "Nat Med",
    "nature medicine": "Nat Med",
    "nat rev cancer": "Nat Rev Cancer",
    "nat rev clin oncol": "Nat Rev Clin Oncol",
    "nat genet": "Nat Genet",
    "nat commun": "Nat Commun",
    "nat biotechnol": "Nat Biotechnol",
    "nat cell biol": "Nat Cell Biol",
    "sci adv": "Sci Adv",
    "sci transl med": "Sci Transl Med",
    "cancer res": "Cancer Res",
    "clin cancer res": "Clin Cancer Res",
    "cancer discov": "Cancer Discov",
    "cancer cell": "Cancer Cell",
    "j clin oncol": "J Clin Oncol",
    "jco": "J Clin Oncol",
    "ann oncol": "Ann Oncol",
    "lancet oncol": "Lancet Oncol",
    "eur j cancer": "Eur J Cancer",
    "jama oncol": "JAMA Oncol",
    "pnas": "Proc Natl Acad Sci U S A",
    "cell": "Cell",
    "nature": "Nature",
    "science": "Science",
    "lancet": "Lancet",
    "jama": "JAMA",
    "bmj": "BMJ",
    "blood": "Blood",
    "gut": "Gut",
    "gastroenterology": "Gastroenterology",
    "hepatology": "Hepatology",
    "ann thorac cardiovasc surg": "Ann Thorac Cardiovasc Surg",
    "j thorac oncol": "J Thorac Oncol",
    "thorax": "Thorax",
    "chest": "Chest",
}

_SLIDE_PREFIX_LINE_RE = re.compile(
    r"(?im)^\s*(?:rif\.?|refs?\.?|references?|fonte|sources?)\s*:\s*(.+)$"
)
_SLIDE_SHORTHAND_RE = re.compile(
    r"\b([A-Z][A-Za-z\u00C0-\u024F'\-]+)"
    r"((?:\s*,\s*[A-Z][A-Za-z\u00C0-\u024F'\-]+){0,4})"
    r"\s+et\s+al\.?\s*,\s*"
    r"([A-Z][A-Za-z0-9.&'\-\s]{1,42}?)\s+"
    r"((?:19|20)\d{2})[a-z]?"
    r"(?:\s*\(([^)]{2,80})\))?"
)


def _normalize_journal_name(raw_journal: str) -> str:
    """Normalize common biomedical/scientific journal acronyms to MEDLINE form."""
    cleaned = " ".join(raw_journal.replace(".", " ").split()).strip()
    return _JOURNAL_ABBREV_MAP.get(cleaned.lower(), " ".join(raw_journal.split()).strip())


def _decode_text_bytes(raw_bytes: bytes) -> str:
    """Decode UTF-8 (stripping BOM) or Latin-1 fallback and normalize line endings."""
    text = raw_bytes.decode("utf-8-sig", errors="replace")
    return text.replace("\r\n", "\n").replace("\r", "\n")


def _normalize_url_encoded_dois(text: str) -> str:
    """Decode %2F inside doi.org URLs (common in PDF link annotations)."""
    return re.sub(
        r"(https?://(?:dx\.)?doi\.org/)(10\.\d{4,9}[^\s\]\)]+)",
        lambda m: f"{m.group(1)}{urllib.parse.unquote(m.group(2))}",
        text,
        flags=re.IGNORECASE,
    )


def _rejoin_pdf_wrapped_dois(text: str) -> str:
    """Repair DOIs split across PDF line breaks after '/' or '-' (never across sentence-ending '.')."""
    text = _normalize_url_encoded_dois(text)
    return re.sub(
        r"(10\.\d{4,9}/(?:[^\s\]\)]*[/-])?)\s*\n\s*([A-Za-z0-9._;()/:-]+)",
        r"\1\2",
        text,
    )


def _clean_latex_markup(text: str) -> str:
    """Strip common LaTeX inline formatting while preserving BibTeX blocks & identifier characters."""
    out = text.replace("\\_", "_").replace("\\&", "&").replace("~", " ")
    out = re.sub(r"\\newblock\b", " ", out)
    out = re.sub(r"\\href\{([^}]+)\}\{([^}]*)\}", r"\2 (\1)", out)
    out = re.sub(r"\\url\{([^}]+)\}", r"\1", out)
    out = re.sub(r"\\doi\{([^}]+)\}", r"doi:\1", out)
    out = re.sub(r"\\(?:emph|textit|textbf|texttt|textrm)\{([^{}]*)\}", r"\1", out)
    out = re.sub(r"\{\\(?:em|it|bf|rm|sc)\s+([^{}]*)\}", r"\1", out)
    out = re.sub(r"\{(?:\\[`'\"^~=.c])\{?([A-Za-z])\}?\}", r"\1", out)
    return out


def _extract_docx_notes_xml(raw_bytes: bytes) -> list[str]:
    """Extract text from Word footnotes.xml and endnotes.xml inside a .docx archive."""
    notes: list[str] = []
    try:
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            for member in ("word/footnotes.xml", "word/endnotes.xml"):
                if member not in zf.namelist():
                    continue
                root = ET.fromstring(zf.read(member))
                # Collect text paragraphs inside w:footnote / w:endnote excluding separator entries
                for elem in root.iter():
                    tag = elem.tag.rsplit("}", 1)[-1]
                    if tag in {"footnote", "endnote"}:
                        note_type = next(
                            (v for k, v in elem.attrib.items() if k.endswith("type")),
                            "",
                        )
                        if note_type in {"separator", "continuationSeparator"}:
                            continue
                        chunks = [
                            t.text
                            for t in elem.iter()
                            if t.tag.rsplit("}", 1)[-1] == "t" and t.text
                        ]
                        joined = " ".join("".join(chunks).split()).strip()
                        if joined:
                            notes.append(joined)
    except Exception:
        pass
    return notes


def extract_text_from_upload(
    filename: str,
    raw_bytes: bytes,
    *,
    max_total_bytes: int = 20 * 1024 * 1024,
) -> tuple[str, str]:
    """Extract normalized plain text and file format tag from uploaded manuscript bytes."""
    ext = Path(filename or "document.txt").suffix.lower() or ".txt"
    if ext not in SUPPORTED_EXTENSIONS:
        raise ValueError(
            f"Unsupported file type '{ext}'. Supported formats: {', '.join(sorted(SUPPORTED_EXTENSIONS))}."
        )

    if ext == ".pdf":
        parts: list[str] = []
        link_uris: list[str] = []
        with pymupdf.open(stream=raw_bytes, filetype="pdf") as doc:
            page_count = len(doc)
            for page in doc:
                parts.append(page.get_text("text"))
                for link in page.get_links():
                    uri = str(link.get("uri") or "").strip()
                    if any(
                        host in uri.lower()
                        for host in ("doi.org/", "pubmed.ncbi.nlm.nih.gov/", "arxiv.org/abs/", "arxiv.org/pdf/")
                    ):
                        link_uris.append(uri)
        combined = "\n".join(parts)
        if page_count > 0 and len(combined.strip()) < 15 and not link_uris:
            raise ValueError(
                "This PDF appears to be a scanned image without a selectable text layer. "
                "Please upload a text-based PDF, DOCX, LaTeX (.tex/.bib/.zip), or Markdown file."
            )
        if link_uris:
            combined += "\n" + "\n".join(f"[PDF Link: {u}]" for u in dict.fromkeys(link_uris))
        return _rejoin_pdf_wrapped_dois(combined), "pdf"

    if ext == ".docx":
        document = docx.Document(io.BytesIO(raw_bytes))
        blocks: list[str] = [p.text for p in document.paragraphs if p.text and p.text.strip()]
        for table in document.tables:
            for row in table.rows:
                row_txt = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if row_txt:
                    blocks.append(row_txt)
        blocks.extend(_extract_docx_notes_xml(raw_bytes))
        for rel in document.part.rels.values():
            target = getattr(rel, "target_ref", "") or ""
            if "doi.org/" in target or "pubmed.ncbi.nlm.nih.gov/" in target or "arxiv.org/" in target:
                blocks.append(f" [Hyperlink: {target}]")
        return _normalize_url_encoded_dois("\n".join(blocks)), "docx"

    if ext == ".zip":
        texts: list[str] = []
        extracted_total = 0
        with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
            for info in zf.infolist()[:120]:
                if info.is_dir():
                    continue
                inner_ext = Path(info.filename).suffix.lower()
                if inner_ext not in _ZIP_TEXT_EXTENSIONS:
                    continue
                if info.file_size > max_total_bytes or extracted_total + info.file_size > max_total_bytes:
                    raise ValueError("Archive uncompressed text exceeds maximum safety limit.")
                data = zf.read(info.filename)
                extracted_total += len(data)
                texts.append(f"\n% === {Path(info.filename).name} ===\n{_decode_text_bytes(data)}")
        if not texts:
            raise ValueError("ZIP archive contains no readable .tex, .bib, .md, or .txt files.")
        return "\n".join(texts), "zip"

    text = _decode_text_bytes(raw_bytes)
    return text, ext.lstrip(".")


def extract_text_from_uploads(files: list[tuple[str, bytes]]) -> tuple[str, str, str]:
    """Merge multiple uploaded files (e.g., manuscript.tex + references.bib) cleanly."""
    if not files:
        raise ValueError("No files uploaded.")
    if len(files) == 1:
        name, raw = files[0]
        txt, fmt = extract_text_from_upload(name, raw)
        return txt, name, fmt

    chunks: list[str] = []
    formats: list[str] = []
    names: list[str] = []
    for name, raw in files[:10]:
        txt, fmt = extract_text_from_upload(name, raw)
        names.append(name)
        formats.append(fmt)
        chunks.append(f"\n% === {name} ===\n{txt}")
    merged_fmt = "tex+bib" if {"tex", "bib"} <= set(formats) else "+".join(dict.fromkeys(formats))
    label = ", ".join(names[:3]) + (f" (+{len(names) - 3})" if len(names) > 3 else "")
    return "\n".join(chunks), label, merged_fmt[:24]


def _extract_bibtex_entries(text: str) -> tuple[list[dict[str, Any]], set[str]]:
    """Parse @type{key, ...} blocks using balanced brace counting so nested braces do not truncate."""
    entries: list[dict[str, Any]] = []
    bib_keys: set[str] = set()
    start_re = re.compile(r"@(\w+)\s*\{\s*([^,\s]+)\s*,", re.IGNORECASE)
    pos = 0
    while True:
        m = start_re.search(text, pos)
        if not m:
            break
        entry_type = m.group(1).lower()
        key = m.group(2).strip()
        if entry_type in {"comment", "preamble", "string"}:
            pos = m.end()
            continue
        depth = 1
        idx = m.end()
        n = len(text)
        while idx < n and depth > 0:
            ch = text[idx]
            if ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
            idx += 1
        body = text[m.end() : idx - 1]
        pos = idx
        bib_keys.add(key.lower())

        clean_body = _clean_latex_markup(body)
        doi_m = re.search(r"\bdoi\s*=\s*[\{\"]([^\"}]+)[\"\}]", clean_body, re.IGNORECASE)
        eprint_m = re.search(r"\beprint\s*=\s*[\{\"]([^\"}]+)[\"\}]", clean_body, re.IGNORECASE)
        pmid_m = re.search(r"\bpmid\s*=\s*[\{\"]?(\d{4,9})[\"\}]?", clean_body, re.IGNORECASE)
        title_m = re.search(r"\btitle\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|\"([^\"]+)\")", clean_body, re.IGNORECASE)
        author_m = re.search(r"\bauthor\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|\"([^\"]+)\")", clean_body, re.IGNORECASE)
        year_m = re.search(r"\byear\s*=\s*[\{\"]?(\d{4})[\"\}]?", clean_body, re.IGNORECASE)

        raw_title = (title_m.group(1) or title_m.group(2) or "").strip() if title_m else None
        raw_author = (author_m.group(1) or author_m.group(2) or "").strip() if author_m else None
        cleaned_title = re.sub(r"[{}]", "", raw_title).strip() if raw_title else None
        first_author = (
            re.sub(r"[{}]", "", raw_author.split(" and ")[0]).split(",")[0].strip()
            if raw_author
            else None
        )
        ident: str | None = None
        if doi_m:
            ident = _clean_doi(doi_m.group(1))
        elif pmid_m:
            ident = f"PMID:{pmid_m.group(1)}"
        elif eprint_m and re.match(r"^\d{4}\.\d{4,5}(?:v\d+)?$", eprint_m.group(1).strip()):
            ident = f"arXiv:{eprint_m.group(1).strip()}"
        elif cleaned_title:
            ident = cleaned_title

        if ident:
            entries.append(
                {
                    "source_label": f"BibTeX @{key}",
                    "identifier": ident,
                    "claimed_title": cleaned_title,
                    "claimed_author": first_author,
                    "claimed_year": int(year_m.group(1)) if year_m else None,
                    "raw_context": body[:240].strip(),
                }
            )
    return entries, bib_keys


def _parse_reference_line(ref_text: str, idx_label: str) -> dict[str, Any] | None:
    """Delegate bibliography parsing to the shared verifier implementation with raw context."""
    return parse_reference_line(ref_text, idx_label, include_raw_context=True)


def extract_citations_smart(text: str) -> list[dict[str, Any]]:
    """
    Extract citations cleanly from BibTeX, LaTeX (\\bibitem, \\cite, \\href, \\_),
    Markdown, PDF/DOCX reference sections, unheaded Vancouver/APA lines, and inline prose citations.
    """
    extracted: list[dict[str, Any]] = []
    seen: set[str] = set()

    def _add(item: dict[str, Any]) -> None:
        key = item["identifier"].strip().lower()
        if key and key not in seen:
            seen.add(key)
            extracted.append(item)

    # 1. Balanced-brace BibTeX entries
    bib_entries, bib_keys = _extract_bibtex_entries(text)
    for entry in bib_entries:
        _add(entry)

    # 2. LaTeX \bibitem{key} entries inside thebibliography
    bibitem_keys: set[str] = set()
    for m in _BIBITEM_RE.finditer(text):
        key = m.group(1).strip()
        bibitem_keys.add(key.lower())
        parsed = _parse_reference_line(m.group(2), f"\\bibitem{{{key}}}")
        if parsed:
            _add(parsed)

    # Flag orphan LaTeX \cite{missing_key} ONLY if a bibliography dictionary (.bib or \bibitem) exists in input
    known_tex_keys = bib_keys | bibitem_keys
    if known_tex_keys:
        for cm in _TEX_CITE_CMD_RE.finditer(text):
            for raw_key in cm.group(1).split(","):
                k = raw_key.strip()
                if k and k.lower() not in known_tex_keys:
                    _add(
                        {
                            "source_label": f"Orphan LaTeX \\cite{{{k}}}",
                            "identifier": f"MISSING_BIBTEX_KEY:{k}",
                            "claimed_title": None,
                            "claimed_author": None,
                            "claimed_year": None,
                            "raw_context": cm.group(0),
                        }
                    )

    # Normalize LaTeX markup outside BibTeX/thebibliography blocks before scanning prose & reference lists
    scan_text = _clean_latex_markup(_normalize_url_encoded_dois(_mask_bibtex_and_thebibliography(text)))

    # 3. References / Bibliography section items (both linked and unlinked)
    ref_heading = _REF_HEADING_RE.search(scan_text)
    if ref_heading:
        ref_section = scan_text[ref_heading.end() : ref_heading.end() + 80_000]
        stop_m = _REF_STOP_HEADING_RE.search(ref_section)
        if stop_m:
            ref_section = ref_section[: stop_m.start()]
        chunks = _NUMBERED_REF_SPLIT_RE.split(ref_section)
        num_markers = _NUMBERED_REF_SPLIT_RE.findall(ref_section)
        if len(chunks) > 1:
            for idx, chunk in enumerate(chunks[1:], start=0):
                label = num_markers[idx].strip() if idx < len(num_markers) else f"#{idx + 1}"
                parsed = _parse_reference_line(chunk, label)
                if parsed:
                    _add(parsed)
        else:
            for line_no, block in enumerate(_coalesce_unnumbered_reference_lines(ref_section), start=1):
                parsed = _parse_reference_line(block, f"#{line_no}")
                if parsed:
                    _add(parsed)

    # 3b. Unheaded numbered reference lists (e.g., pasted Vancouver/IEEE bibliographies without a heading)
    for lbl, block in _coalesce_numbered_blocks_anywhere(scan_text):
        parsed = parse_reference_line(block, lbl, strict_author_header=True, include_raw_context=True)
        if parsed:
            _add(parsed)

    # 4-6. Inline DOIs, PubMed PMIDs, arXiv IDs & CoRR references (with plain-text ref or prose context)
    def _add_inline(ident: str, source_label: str, start: int, end: int) -> None:
        title, author, year = _extract_inline_reference_metadata(scan_text, start, end)
        _add(
            {
                "source_label": source_label,
                "identifier": ident,
                "claimed_title": title,
                "claimed_author": author,
                "claimed_year": year,
                "raw_context": scan_text[max(0, start - 90) : end + 40].replace("\n", " ").strip(),
            }
        )

    for m in DOI_REGEX.finditer(scan_text):
        doi = _clean_doi(m.group(1))
        _add_inline(doi, f"DOI {doi}", m.start(), m.end())

    for m in PMID_REGEX.finditer(scan_text):
        pmid = f"PMID:{m.group(1)}"
        _add_inline(pmid, pmid, m.start(), m.end())

    for m in ARXIV_REGEX.finditer(scan_text):
        ax = f"arXiv:{m.group(1)}"
        _add_inline(ax, ax, m.start(), m.end())

    for m in _CORR_ARXIV_RE.finditer(scan_text):
        ax = f"arXiv:{m.group(1)}"
        _add_inline(ax, ax, m.start(), m.end())

    # 7. Slide / conference shorthand references (e.g. 'Rif.: Wu et al., NEJM 2020; Sharma et al., Cell 2010')
    ref_section_start = ref_heading.start() if ref_heading else len(scan_text)
    for m in _SLIDE_SHORTHAND_RE.finditer(scan_text):
        if m.start() >= ref_section_start:
            continue
        snippet = m.group(0)
        if DOI_REGEX.search(snippet) or PMID_REGEX.search(snippet) or ARXIV_REGEX.search(snippet):
            continue
        first_author = m.group(1).strip()
        coauthors_raw = m.group(2) or ""
        coauthors = [c.strip() for c in coauthors_raw.split(",") if c.strip()]
        journal_raw = m.group(3).strip(" ,.;:")
        journal_words = journal_raw.split()
        if not journal_words or len(journal_words) > 6:
            continue
        year = int(m.group(4))
        if not (1950 <= year <= 2030):
            continue
        hint = (m.group(5) or "").strip()
        journal_ta = _normalize_journal_name(journal_raw)
        ctx = scan_text[max(0, m.start() - 100) : min(len(scan_text), m.end() + 80)].replace("\n", " ").strip()
        ident = f"SLIDE_REF:{first_author}|{journal_ta}|{year}"
        label_extra = f" ({hint})" if hint else ""
        _add(
            {
                "source_label": f"{first_author} et al., {journal_raw} {year}{label_extra}",
                "identifier": ident,
                "claimed_title": None,
                "claimed_author": first_author,
                "claimed_year": year,
                "raw_context": ctx,
                "slide_meta": {
                    "author": first_author,
                    "coauthors": coauthors,
                    "journal": journal_ta,
                    "raw_journal": journal_raw,
                    "year": year,
                    "hint": hint,
                },
            }
        )

    return extracted
