"""Multi-format manuscript text extraction (.pdf, .docx, .tex, .bib, .md, .txt)
and context-aware citation & prose chimera parser.
"""

from __future__ import annotations

import io
import re
from pathlib import Path
from typing import Any

import docx
import pymupdf
from citeguard_mcp.verifier import (
    ARXIV_REGEX,
    DOI_REGEX,
    PMID_REGEX,
    _clean_doi,
)

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".tex", ".bib", ".md", ".txt"}

_REF_HEADING_RE = re.compile(
    r"^\s*(?:#+\s*|\\section\*?\{)?(?:references|bibliography|works\s+cited|literature\s+cited)\s*\}?\s*$",
    re.IGNORECASE | re.MULTILINE,
)
_NUMBERED_REF_SPLIT_RE = re.compile(r"(?m)^(?:\[\d{1,3}\]|\d{1,3}\.)\s+")
_PROSE_AUTHOR_YEAR_RE = re.compile(
    r"(?:"
    r"([A-Z][A-Za-z\u00C0-\u024F'\-]+)(?:\s+et\s+al\.|\s+(?:&|and)\s+[A-Z][A-Za-z\u00C0-\u024F'\-]+)?\s*\((\d{4})[a-z]?\)"
    r"|"
    r"\(\s*([A-Z][A-Za-z\u00C0-\u024F'\-]+)(?:\s+et\s+al\.|\s+(?:&|and)\s+[A-Z][A-Za-z\u00C0-\u024F'\-]+)?\s*,?\s*(\d{4})[a-z]?\s*\)"
    r")"
)
_REF_ENTRY_YEAR_RE = re.compile(r"(?:^|[\s\.;,(])((?:19|20)\d{2})[a-z]?(?:[\s\.;,):]|$)")


def _rejoin_pdf_wrapped_dois(text: str) -> str:
    """Repair DOIs split across PDF line breaks after '/' or '-'."""
    # Example: "10.1038/\ns41586-021-03819-2" or "10.1038/s41586-\n021-03819-2"
    return re.sub(
        r"(10\.\d{4,9}/(?:[^\s\]\)]*[/-])?)\s*\n\s*([A-Za-z0-9._;()/:-]+)",
        r"\1\2",
        text,
    )


def extract_text_from_upload(filename: str, raw_bytes: bytes) -> tuple[str, str]:
    """Extract normalized plain text and file format tag from uploaded manuscript bytes."""
    ext = Path(filename or "document.txt").suffix.lower() or ".txt"
    if ext not in SUPPORTED_EXTENSIONS:
        raise ValueError(
            f"Unsupported file type '{ext}'. Supported formats: {', '.join(sorted(SUPPORTED_EXTENSIONS))}."
        )

    if ext == ".pdf":
        parts: list[str] = []
        with pymupdf.open(stream=raw_bytes, filetype="pdf") as doc:
            for page in doc:
                parts.append(page.get_text("text"))
        return _rejoin_pdf_wrapped_dois("\n".join(parts)), "pdf"

    if ext == ".docx":
        document = docx.Document(io.BytesIO(raw_bytes))
        blocks: list[str] = [p.text for p in document.paragraphs if p.text and p.text.strip()]
        for table in document.tables:
            for row in table.rows:
                row_txt = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if row_txt:
                    blocks.append(row_txt)
        # Preserve explicit hyperlink targets (often carry doi.org URLs not shown verbatim in text)
        for rel in document.part.rels.values():
            target = getattr(rel, "target_ref", "") or ""
            if "doi.org/" in target or "pubmed.ncbi.nlm.nih.gov/" in target or "arxiv.org/" in target:
                blocks.append(f" [Hyperlink: {target}]")
        return "\n".join(blocks), "docx"

    text = raw_bytes.decode("utf-8", errors="replace")
    return text, ext.lstrip(".")


def _extract_bibtex_entries(text: str) -> list[dict[str, Any]]:
    """Parse @type{key, ...} blocks using balanced brace counting so nested braces do not truncate."""
    entries: list[dict[str, Any]] = []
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

        doi_m = re.search(r"\bdoi\s*=\s*[\{\"]([^\"}]+)[\"\}]", body, re.IGNORECASE)
        eprint_m = re.search(r"\beprint\s*=\s*[\{\"]([^\"}]+)[\"\}]", body, re.IGNORECASE)
        pmid_m = re.search(r"\bpmid\s*=\s*[\{\"]?(\d{4,9})[\"\}]?", body, re.IGNORECASE)
        title_m = re.search(r"\btitle\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|\"([^\"]+)\")", body, re.IGNORECASE)
        author_m = re.search(r"\bauthor\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|\"([^\"]+)\")", body, re.IGNORECASE)
        year_m = re.search(r"\byear\s*=\s*[\{\"]?(\d{4})[\"\}]?", body, re.IGNORECASE)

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
    return entries


def _parse_reference_line(ref_text: str, idx_label: str) -> dict[str, Any] | None:
    """Parse a numbered or bibliography reference line into identifier + claimed metadata."""
    cleaned = " ".join(ref_text.split()).strip()
    if len(cleaned) < 20:
        return None

    doi_m = DOI_REGEX.search(cleaned)
    pmid_m = PMID_REGEX.search(cleaned)
    arxiv_m = ARXIV_REGEX.search(cleaned)

    ident: str | None = None
    if doi_m:
        ident = _clean_doi(doi_m.group(1))
    elif pmid_m:
        ident = f"PMID:{pmid_m.group(1)}"
    elif arxiv_m:
        ident = f"arXiv:{arxiv_m.group(1)}"

    # Heuristic extraction of first surname, year, and probable title
    year_m = _REF_ENTRY_YEAR_RE.search(cleaned)
    claimed_year = int(year_m.group(1)) if year_m else None

    first_author_m = re.match(r"^\s*([A-Z][A-Za-z\u00C0-\u024F'\-]+)(?:[\s,])", cleaned)
    claimed_author = first_author_m.group(1) if first_author_m else None

    # Strip trailing doi/url/pmid noise before extracting candidate sentence-like title
    no_tail = re.sub(r"(?:https?://\S+|doi:\s*\S+|pmid:\s*\d+|arxiv:\s*\S+).*$", "", cleaned, flags=re.IGNORECASE)
    sentences = [s.strip(" \"'.") for s in re.split(r"\.\s+|\?\s+", no_tail) if len(s.strip()) >= 18]
    # Usually index 0 = author block (or "Author (Year)"), index 1 = paper title
    claimed_title: str | None = None
    if len(sentences) >= 2:
        # Pick longest plausible title segment among sentences 1..2 (avoiding pure journal strings)
        candidates = sentences[1:3]
        claimed_title = max(candidates, key=len)
    elif not ident and sentences:
        claimed_title = sentences[0]

    if not ident and claimed_title and len(claimed_title) >= 20:
        ident = f"{claimed_title} ({claimed_year})" if claimed_year else claimed_title

    if not ident:
        return None

    return {
        "source_label": f"Reference {idx_label}" if ident == claimed_title else f"Reference {idx_label} ({ident[:38]})",
        "identifier": ident,
        "claimed_title": claimed_title,
        "claimed_author": claimed_author,
        "claimed_year": claimed_year,
        "raw_context": cleaned[:240],
    }


def _extract_prose_context(text: str, match_start: int) -> tuple[str | None, int | None]:
    """Inspect ~180 characters preceding an inline DOI/PMID/arXiv for '(Author, Year)' cues."""
    window = text[max(0, match_start - 180) : match_start]
    matches = list(_PROSE_AUTHOR_YEAR_RE.finditer(window))
    if not matches:
        return None, None
    last = matches[-1]
    author = last.group(1) or last.group(3)
    year_str = last.group(2) or last.group(4)
    return author, int(year_str) if year_str and year_str.isdigit() else None


def extract_citations_smart(text: str) -> list[dict[str, Any]]:
    """
    Extract citations cleanly from BibTeX, LaTeX, Markdown, PDF/DOCX reference sections,
    and inline prose citations while capturing surrounding (Author, Year) and title cues
    for Chimera hallucination detection.
    """
    extracted: list[dict[str, Any]] = []
    seen: set[str] = set()

    def _add(item: dict[str, Any]) -> None:
        key = item["identifier"].strip().lower()
        if key and key not in seen:
            seen.add(key)
            extracted.append(item)

    # 1. Balanced-brace BibTeX entries
    for entry in _extract_bibtex_entries(text):
        _add(entry)

    # 2. References / Bibliography section items (both linked and unlinked)
    ref_heading = _REF_HEADING_RE.search(text)
    if ref_heading:
        ref_section = text[ref_heading.end() : ref_heading.end() + 60_000]
        chunks = _NUMBERED_REF_SPLIT_RE.split(ref_section)
        num_markers = _NUMBERED_REF_SPLIT_RE.findall(ref_section)
        if len(chunks) > 1:
            for idx, chunk in enumerate(chunks[1:], start=0):
                label = num_markers[idx].strip() if idx < len(num_markers) else f"#{idx + 1}"
                parsed = _parse_reference_line(chunk, label)
                if parsed:
                    _add(parsed)
        else:
            for line_no, line in enumerate(ref_section.splitlines(), start=1):
                if len(line.strip()) >= 25:
                    parsed = _parse_reference_line(line, f"#{line_no}")
                    if parsed:
                        _add(parsed)

    # 3. Inline DOIs (with prose Author/Year chimera context)
    for m in DOI_REGEX.finditer(text):
        doi = _clean_doi(m.group(1))
        author, year = _extract_prose_context(text, m.start())
        _add(
            {
                "source_label": f"DOI {doi}",
                "identifier": doi,
                "claimed_title": None,
                "claimed_author": author,
                "claimed_year": year,
                "raw_context": text[max(0, m.start() - 90) : m.end() + 40].replace("\n", " ").strip(),
            }
        )

    # 4. Inline PubMed PMIDs
    for m in PMID_REGEX.finditer(text):
        pmid = f"PMID:{m.group(1)}"
        author, year = _extract_prose_context(text, m.start())
        _add(
            {
                "source_label": pmid,
                "identifier": pmid,
                "claimed_title": None,
                "claimed_author": author,
                "claimed_year": year,
                "raw_context": text[max(0, m.start() - 90) : m.end() + 40].replace("\n", " ").strip(),
            }
        )

    # 5. Inline arXiv IDs
    for m in ARXIV_REGEX.finditer(text):
        ax = f"arXiv:{m.group(1)}"
        author, year = _extract_prose_context(text, m.start())
        _add(
            {
                "source_label": ax,
                "identifier": ax,
                "claimed_title": None,
                "claimed_author": author,
                "claimed_year": year,
                "raw_context": text[max(0, m.start() - 90) : m.end() + 40].replace("\n", " ").strip(),
            }
        )

    return extracted
