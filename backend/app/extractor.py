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
    _ARXIV_ID_CORE,
    _CORR_ARXIV_RE,
    _LATEX_DOC_MARKER_RE,
    _NEXT_SECTION_HEADING_RE,
    _REF_HEADING_RE,
    ARXIV_REGEX,
    DOI_REGEX,
    PMID_REGEX,
    _clean_doi,
    _clean_latex_markup,
    _coalesce_numbered_blocks_anywhere,
    _coalesce_numbered_blocks_with_spans,
    _coalesce_unnumbered_reference_lines,
    _coalesce_unnumbered_reference_lines_with_spans,
    _extract_first_author_surname,
    _extract_inline_reference_metadata,
    _extract_prose_context,
    _mask_bibtex_and_thebibliography,
    _split_authors_and_title,
    extract_bibtex_entries,
    extract_latex_cite_keys,
    extract_structured_manager_entries,
    is_same_line_dual_id_alias,
    is_span_covered,
    parse_reference_line,
    strip_latex_comments,
)

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".tex", ".bib", ".bbl", ".ris", ".nbib", ".enw", ".md", ".txt", ".zip"}
_ZIP_TEXT_EXTENSIONS = {".tex", ".bib", ".bbl", ".ris", ".nbib", ".enw", ".md", ".txt"}

_REF_STOP_HEADING_RE = re.compile(
    r"(?im)^\s*(?:#+\s*|\\section\*?\{)?(?:acknowledgements?|funding|author\s+contributions|competing\s+interests|additional\s+information|publisher[’']?s\s+note|open\s+access|appendix|supplementary(?:\s+information)?)\s*\}?\s*$"
)
_NUMBERED_REF_SPLIT_RE = re.compile(r"(?m)^(?:\[\d{1,4}\]|\d{1,4}\.)\s+")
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
        image_pages = 0
        with pymupdf.open(stream=raw_bytes, filetype="pdf") as doc:
            page_count = len(doc)
            for page in doc:
                parts.append(page.get_text("text"))
                if page.get_images(full=False):
                    image_pages += 1
                for link in page.get_links():
                    uri = str(link.get("uri") or "").strip()
                    if any(
                        host in uri.lower()
                        for host in ("doi.org/", "pubmed.ncbi.nlm.nih.gov/", "arxiv.org/abs/", "arxiv.org/pdf/")
                    ):
                        link_uris.append(uri)
        combined = "\n".join(parts)
        non_ws_chars = len(re.sub(r"\s+", "", combined))
        word_count_4 = len(re.findall(r"[A-Za-z]{4,}", combined))
        has_any_id = bool(DOI_REGEX.search(combined) or PMID_REGEX.search(combined) or ARXIV_REGEX.search(combined))
        if page_count > 0 and not link_uris and (
            len(combined.strip()) < 15
            or (image_pages > 0 and not has_any_id and non_ws_chars < page_count * 20 and word_count_4 <= page_count)
        ):
            raise ValueError(
                "This PDF appears to be a scanned image without a selectable text layer. "
                "Run OCR first, or upload a text-based PDF, DOCX, LaTeX (.tex/.bib/.zip), RIS (.ris), or PubMed (.nbib) file."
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
            matching_infos = [
                info
                for info in zf.infolist()
                if not info.is_dir()
                and not info.filename.startswith("__MACOSX/")
                and not Path(info.filename).name.startswith("._")
                and Path(info.filename).suffix.lower() in _ZIP_TEXT_EXTENSIONS
            ][:120]
            for info in matching_infos:
                inner_ext = Path(info.filename).suffix.lower()
                if info.file_size > max_total_bytes or extracted_total + info.file_size > max_total_bytes:
                    raise ValueError("Archive uncompressed text exceeds maximum safety limit.")
                data = zf.read(info.filename)
                extracted_total += len(data)
                decoded = _decode_text_bytes(data)
                if inner_ext in {".tex", ".bbl"}:
                    decoded = strip_latex_comments(decoded)
                texts.append(decoded)
        if not texts:
            raise ValueError("ZIP archive contains no readable .tex, .bib, .bbl, .ris, .nbib, .enw, .md, or .txt files.")
        return "\n\n".join(texts), "zip"

    text = _decode_text_bytes(raw_bytes)
    if ext in {".tex", ".bbl"}:
        text = strip_latex_comments(text)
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
        chunks.append(txt)
    merged_fmt = "tex+bib" if {"tex", "bib"} <= set(formats) or {"tex", "bbl"} <= set(formats) else "+".join(dict.fromkeys(formats))
    label = ", ".join(names[:3]) + (f" (+{len(names) - 3})" if len(names) > 3 else "")
    return "\n\n".join(chunks), label, merged_fmt[:24]


def _extract_bibtex_entries(text: str) -> tuple[list[dict[str, Any]], set[str]]:
    """Delegate BibTeX extraction to shared balanced-brace verifier implementation with raw context."""
    return extract_bibtex_entries(text, include_raw_context=True, fallback_to_key=True)


def _parse_reference_line(ref_text: str, idx_label: str) -> dict[str, Any] | None:
    """Delegate bibliography parsing to the shared verifier implementation with raw context."""
    return parse_reference_line(ref_text, idx_label, include_raw_context=True)


def extract_citations_smart(text: str) -> list[dict[str, Any]]:
    """
    Extract citations cleanly from BibTeX/BibLaTeX, RIS (.ris), PubMed (.nbib), EndNote (.enw),
    LaTeX (\\bibitem, \\cite, \\parencite, \\cites, \\href, \\_), Markdown, PDF/DOCX reference sections,
    unheaded Vancouver/APA lines, and inline prose citations.
    """
    is_latex = bool(_LATEX_DOC_MARKER_RE.search(text))
    work_text = strip_latex_comments(text) if is_latex else text

    extracted: list[dict[str, Any]] = []
    seen: set[str] = set()

    def _add(item: dict[str, Any]) -> None:
        key = item["identifier"].strip().lower()
        if key and key not in seen:
            seen.add(key)
            extracted.append(item)

    # 1. Balanced-brace BibTeX / BibLaTeX entries
    bib_entries, bib_keys = _extract_bibtex_entries(work_text)
    for entry in bib_entries:
        _add(entry)

    # 1b. Structured RIS (.ris), PubMed MEDLINE (.nbib), and EndNote (.enw) records
    mgr_entries, mgr_spans = extract_structured_manager_entries(work_text, include_raw_context=True)
    for entry in mgr_entries:
        _add(entry)

    # 2. LaTeX \bibitem{key} entries inside thebibliography
    bibitem_keys: set[str] = set()
    for m in _BIBITEM_RE.finditer(work_text):
        key = m.group(1).strip()
        bibitem_keys.add(key.lower())
        parsed = _parse_reference_line(m.group(2), f"\\bibitem{{{key}}}")
        if parsed:
            _add(parsed)

    # Flag orphan LaTeX/natbib/biblatex cite keys ONLY if a bibliography dictionary (.bib or \bibitem) exists in input
    known_tex_keys = bib_keys | bibitem_keys
    if known_tex_keys:
        tex_no_comments = work_text if is_latex else strip_latex_comments(work_text)
        for k, raw_snippet in extract_latex_cite_keys(tex_no_comments):
            if k.lower() not in known_tex_keys:
                _add(
                    {
                        "source_label": f"Orphan LaTeX \\cite{{{k}}}",
                        "identifier": f"MISSING_BIBTEX_KEY:{k}",
                        "claimed_title": None,
                        "claimed_author": None,
                        "claimed_year": None,
                        "raw_context": raw_snippet,
                    }
                )

    # Normalize LaTeX markup outside BibTeX/thebibliography/RIS/NBIB/ENW blocks before scanning prose & reference lists
    scan_text = _clean_latex_markup(
        _normalize_url_encoded_dois(_mask_bibtex_and_thebibliography(work_text, extra_spans=mgr_spans))
    )
    covered_spans: list[tuple[int, int]] = []
    ref_section_spans: list[tuple[int, int]] = []

    # 3. References / Bibliography section items (supports multiple chapter/supplementary sections)
    ref_headings = list(_REF_HEADING_RE.finditer(scan_text))
    for h_idx, ref_heading in enumerate(ref_headings):
        ref_base = ref_heading.end()
        hard_cap = min(
            ref_headings[h_idx + 1].start() if h_idx + 1 < len(ref_headings) else len(scan_text),
            ref_base + 500_000,
        )
        next_sec = _NEXT_SECTION_HEADING_RE.search(scan_text, ref_base + 1, hard_cap)
        sec_end = next_sec.start() if next_sec else hard_cap
        ref_section = scan_text[ref_base:sec_end]
        stop_m = _REF_STOP_HEADING_RE.search(ref_section)
        if stop_m:
            ref_section = ref_section[: stop_m.start()]
            sec_end = ref_base + stop_m.start()
        ref_section_spans.append((ref_heading.start(), sec_end))
        num_matches = list(_NUMBERED_REF_SPLIT_RE.finditer(ref_section))
        if num_matches:
            for idx, nm in enumerate(num_matches):
                end_pos = num_matches[idx + 1].start() if idx + 1 < len(num_matches) else len(ref_section)
                chunk = ref_section[nm.end() : end_pos]
                parsed = _parse_reference_line(chunk, nm.group(0).strip())
                if parsed:
                    _add(parsed)
                    covered_spans.append((ref_base + nm.start(), ref_base + end_pos))
        else:
            for line_no, (block, bs, be) in enumerate(_coalesce_unnumbered_reference_lines_with_spans(ref_section), start=1):
                parsed = _parse_reference_line(block, f"#{line_no}")
                if parsed:
                    _add(parsed)
                    covered_spans.append((ref_base + bs, ref_base + be))

    # 3b. Unheaded numbered reference lists (e.g., pasted Vancouver/IEEE bibliographies without a heading)
    for lbl, block, bs, be in _coalesce_numbered_blocks_with_spans(scan_text):
        parsed = parse_reference_line(block, lbl, strict_author_header=True, include_raw_context=True)
        if parsed:
            _add(parsed)
            covered_spans.append((bs, be))

    # 4-6. Inline DOIs, PubMed PMIDs, arXiv IDs & CoRR references (skipping dual-ID aliases in same reference)
    inline_id_spans: list[tuple[int, int]] = []

    def _add_inline(ident: str, source_label: str, start: int, end: int) -> None:
        if is_span_covered(start, end, covered_spans):
            return
        if is_same_line_dual_id_alias(scan_text, start, end, inline_id_spans):
            return
        inline_id_spans.append((start, end))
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
    for m in _SLIDE_SHORTHAND_RE.finditer(scan_text):
        if is_span_covered(m.start(), m.end(), ref_section_spans):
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
