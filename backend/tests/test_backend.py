from __future__ import annotations

import hashlib
import hmac
import io
import json
import os
import sys
import tempfile
import time
from pathlib import Path
from unittest.mock import patch

import docx
import pymupdf
from fastapi.testclient import TestClient

# Configure isolated temporary SQLite DB before importing app singletons
_TMP_DIR = tempfile.mkdtemp(prefix="citeguard_test_")
os.environ["CITEGUARD_LOCAL_DB_PATH"] = str(Path(_TMP_DIR) / "test.db")
os.environ["CITEGUARD_ENV"] = "development"
os.environ["CITEGUARD_FREE_CITATION_LIMIT"] = "3"
os.environ["CITEGUARD_STORAGE_BACKEND"] = "sqlite"
os.environ["UPSTASH_REDIS_REST_URL"] = ""
os.environ["UPSTASH_REDIS_REST_TOKEN"] = ""
os.environ["STRIPE_SECRET_KEY"] = ""
os.environ["STRIPE_WEBHOOK_SECRET"] = ""

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.cache import CacheService
from app.config import Settings
from app.extractor import extract_citations_smart, extract_text_from_upload
from app.main import app


MOCK_ALPHA = {
    "verified": True,
    "verdict": "VERIFIED",
    "identifier_type": "doi",
    "registry": "Crossref",
    "record": {
        "registry": "Crossref",
        "doi": "10.1038/s41586-021-03819-2",
        "title": "Highly accurate protein structure prediction with AlphaFold",
        "authors": ["Jumper, John"],
        "year": 2021,
        "journal": "Nature",
        "url": "https://doi.org/10.1038/s41586-021-03819-2",
        "is_retracted": False,
    },
    "checks": {"title_similarity": 1.0, "author_match": True, "year_delta": 0},
    "issues": [],
    "bibtex": "@article{jumper2021highly,\n  author = {Jumper, John},\n  title = {Highly accurate protein structure prediction with AlphaFold},\n  year = {2021},\n  doi = {10.1038/s41586-021-03819-2}\n}",
    "apa": "Jumper, John (2021). Highly accurate protein structure prediction with AlphaFold.",
}


def _make_fake_verify(ident: str, claimed_title=None, claimed_author=None, claimed_year=None):
    if "9999" in ident:
        return {
            "verified": False,
            "verdict": "FABRICATED_OR_UNRESOLVED",
            "identifier_type": "doi",
            "query": ident,
            "issues": ["Not found in any registry."],
        }
    if claimed_author and "einstein" in claimed_author.lower():
        return {
            **MOCK_ALPHA,
            "verified": False,
            "verdict": "CHIMERA_MISMATCH",
            "issues": ["CHIMERA AUTHOR MISMATCH"],
        }
    return dict(MOCK_ALPHA)


def test_pdf_and_docx_extraction():
    # Create in-memory PDF with wrapped DOI across line break
    pdf = pymupdf.open()
    page = pdf.new_page()
    page.insert_text(
        (72, 72),
        "As shown by Jumper et al. (2021) https://doi.org/10.1038/\ns41586-021-03819-2.",
    )
    pdf_bytes = pdf.tobytes()
    pdf_text, fmt = extract_text_from_upload("manuscript.pdf", pdf_bytes)
    assert fmt == "pdf"
    assert "10.1038/s41586-021-03819-2" in pdf_text
    cites = extract_citations_smart(pdf_text)
    assert len(cites) == 1
    assert cites[0]["identifier"] == "10.1038/s41586-021-03819-2"
    assert cites[0]["claimed_author"] == "Jumper"
    assert cites[0]["claimed_year"] == 2021

    # Create in-memory DOCX with table citation
    doc = docx.Document()
    doc.add_paragraph("References\n1. Fake Author. Quantum Oncology Mirage. Nature. 2025;1:1-9.")
    bio = io.BytesIO()
    doc.save(bio)
    docx_text, dfmt = extract_text_from_upload("paper.docx", bio.getvalue())
    assert dfmt == "docx"
    dcites = extract_citations_smart(docx_text)
    assert len(dcites) == 1
    assert dcites[0]["claimed_year"] == 2025


def test_extract_bibtex_nested_braces_and_prose_chimera():
    sample = """
    As reported by Einstein et al. (2025) doi:10.1038/s41586-021-03819-2.

    @article{nested_key,
      author = {Jumper, John and Evans, Richard},
      title = {Protein structure with {AlphaFold2} and {NMR} restraints},
      year = {2021},
      doi = {10.1000/nested.test.2021}
    }
    """
    items = extract_citations_smart(sample)
    by_id = {i["identifier"]: i for i in items}
    assert "10.1000/nested.test.2021" in by_id
    assert "AlphaFold2" in (by_id["10.1000/nested.test.2021"]["claimed_title"] or "")
    assert by_id["10.1038/s41586-021-03819-2"]["claimed_author"] == "Einstein"
    assert by_id["10.1038/s41586-021-03819-2"]["claimed_year"] == 2025


def test_upstash_and_memory_rate_limiter():
    cache = CacheService(Settings(
        env="development",
        app_url="http://localhost:3000",
        api_url="http://127.0.0.1:8000",
        cors_origins=["http://localhost:3000"],
        max_upload_mb=15,
        free_citation_limit=15,
        rate_limit_per_min=30,
        storage_backend="sqlite",
        local_db_path=str(Path(_TMP_DIR) / "rl.db"),
        upstash_redis_rest_url="",
        upstash_redis_rest_token="",
        stripe_secret_key="",
        stripe_webhook_secret="",
        stripe_price_single_pass="",
        stripe_price_pro_monthly="",
        stripe_single_pass_eur_cents=700,
        stripe_pro_monthly_eur_cents=1500,
        supabase_url="",
        supabase_jwt_secret="",
    ))
    assert cache.backend_name == "memory_ttl"
    cache.set_json("test:k", {"ok": True}, ttl_seconds=60)
    assert cache.get_json("test:k") == {"ok": True}
    ok1, rem1 = cache.check_rate_limit("ip1", limit=2, window_seconds=60)
    ok2, rem2 = cache.check_rate_limit("ip1", limit=2, window_seconds=60)
    ok3, rem3 = cache.check_rate_limit("ip1", limit=2, window_seconds=60)
    assert (ok1, ok2, ok3) == (True, True, False)
    assert rem1 == 1 and rem2 == 0 and rem3 == 0


@patch("app.auditor.verify_citation", side_effect=_make_fake_verify)
def test_freemium_gate_unlock_export_pdf_and_bibtex(mock_ver):
    client = TestClient(app)
    headers = {"X-CiteGuard-Account": "test_user_alpha1"}

    # 5 citations with free limit = 3 -> 3 audited, 2 locked
    sample_text = "\n".join([
        "1. DOI: 10.1038/s41586-021-03819-1",
        "2. DOI: 10.1038/s41586-021-03819-2",
        "3. DOI: 10.9999/fake.citation.003",
        "4. DOI: 10.1038/s41586-021-03819-4",
        "5. Einstein et al. (2025) DOI: 10.1038/s41586-021-03819-5",
    ])
    resp = client.post("/api/audit", data={"text": sample_text}, headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_citations"] == 5
    assert body["audited_citations"] == 3
    assert body["locked_citations"] == 2
    assert body["is_unlocked"] is False
    audit_id = body["audit_id"]

    # Export gated while locked
    assert client.get(f"/api/audit/{audit_id}/export/pdf").status_code == 402
    assert client.get(f"/api/audit/{audit_id}/export/bibtex").status_code == 402

    # Sandbox checkout single pass + confirm unlocks remaining 2 citations
    chk = client.post(
        "/api/billing/checkout",
        json={"plan": "single_pass", "audit_id": audit_id},
        headers=headers,
    )
    assert chk.status_code == 200
    sess_id = chk.json()["session_id"]

    conf = client.post("/api/billing/confirm-session", json={"session_id": sess_id}, headers=headers)
    assert conf.status_code == 200
    unlocked = conf.json()["audit"]
    assert unlocked["is_unlocked"] is True
    assert unlocked["audited_citations"] == 5
    assert unlocked["locked_citations"] == 0
    assert unlocked["chimera_count"] == 1
    assert unlocked["fabricated_count"] == 1

    # Exports work cleanly once unlocked
    bib_res = client.get(f"/api/audit/{audit_id}/export/bibtex")
    assert bib_res.status_code == 200
    assert "@article{" in bib_res.text

    pdf_res = client.get(f"/api/audit/{audit_id}/export/pdf")
    assert pdf_res.status_code == 200
    assert pdf_res.content.startswith(b"%PDF-")


def test_stripe_webhook_hmac_verification():
    from app.billing import handle_stripe_webhook
    from app.main import settings as app_settings

    # Sign synthetic Stripe webhook payload cleanly with HMAC-SHA256
    secret = "whsec_test_secret_123"
    test_settings = Settings(
        **{**app_settings.__dict__, "stripe_webhook_secret": secret, "stripe_secret_key": "sk_test_123"}
    )
    event_payload = json.dumps({
        "id": "evt_test_pro_001",
        "type": "checkout.session.completed",
        "data": {
            "object": {
                "id": "cs_test_123",
                "mode": "subscription",
                "customer": "cus_test_1",
                "subscription": "sub_test_1",
                "metadata": {"account_id": "stripe_user_001", "plan": "pro_monthly", "audit_id": ""},
            }
        },
    }).encode("utf-8")
    ts = int(time.time())
    signed = f"{ts}.{event_payload.decode('utf-8')}".encode("utf-8")
    sig = hmac.new(secret.encode("utf-8"), signed, hashlib.sha256).hexdigest()
    header = f"t={ts},v1={sig}"

    res = handle_stripe_webhook(event_payload, header, settings=test_settings)
    assert res["received"] is True
    assert res["duplicate"] is False

    # Idempotent replay does not duplicate
    replay = handle_stripe_webhook(event_payload, header, settings=test_settings)
    assert replay["duplicate"] is True

    # Invalid signature must be rejected cleanly with HTTP 400
    import pytest
    from fastapi import HTTPException

    with pytest.raises(HTTPException) as exc:
        handle_stripe_webhook(event_payload, "t=123,v1=deadbeef", settings=test_settings)
    assert exc.value.status_code == 400


def test_upstash_rest_client_pipeline_and_store():
    from app.cache import UpstashRestClient

    calls: list[tuple[str, object]] = []

    class DummyResp:
        def __init__(self, data):
            self._data = data

        def raise_for_status(self):
            return None

        def json(self):
            return self._data

    def fake_post(url, headers=None, json=None):
        calls.append((url, json))
        if url.endswith("/pipeline"):
            return DummyResp([{"result": 1}, {"result": 1}])
        if json and json[0] == "SET":
            return DummyResp({"result": "OK"})
        if json and json[0] == "GET":
            return DummyResp({"result": '{"hello": "upstash"}'})
        return DummyResp({"result": None})

    cache = CacheService(Settings(
        env="development",
        app_url="http://localhost:3000",
        api_url="http://127.0.0.1:8000",
        cors_origins=["http://localhost:3000"],
        max_upload_mb=15,
        free_citation_limit=15,
        rate_limit_per_min=30,
        storage_backend="upstash",
        local_db_path=str(Path(_TMP_DIR) / "unused.db"),
        upstash_redis_rest_url="https://fake.upstash.io",
        upstash_redis_rest_token="token_abc",
        stripe_secret_key="",
        stripe_webhook_secret="",
        stripe_price_single_pass="",
        stripe_price_pro_monthly="",
        stripe_single_pass_eur_cents=700,
        stripe_pro_monthly_eur_cents=1500,
        supabase_url="",
        supabase_jwt_secret="",
    ))
    assert cache.backend_name == "upstash_redis"
    assert isinstance(cache.upstash, UpstashRestClient)
    with patch.object(cache.upstash._client, "post", side_effect=fake_post):
        cache.set_json("cg:test", {"hello": "upstash"}, ttl_seconds=60)
        assert cache.get_json("cg:test") == {"hello": "upstash"}
        allowed, rem = cache.check_rate_limit("ip_u", limit=5, window_seconds=60)
        assert allowed is True and rem == 4
    assert len(calls) == 3


def test_access_key_generation_and_cross_device_restore():
    client = TestClient(app)
    from app.store import get_store

    store = get_store()
    upgraded = store.update_account(
        "pro_owner_device1",
        tier="pro",
        stripe_customer_id="cus_portal_test_1",
        email="researcher@example.org",
    )
    key = upgraded.get("access_key")
    assert isinstance(key, str) and key.startswith("cgk_")

    # /api/account/me must expose access_key cleanly without leaking access_key_hash
    me = client.get("/api/account/me", headers={"X-CiteGuard-Account": "pro_owner_device1"})
    assert me.status_code == 200
    assert me.json()["account"]["access_key"] == key
    assert "access_key_hash" not in me.json()["account"]

    # New device restores Pro tier + credits cleanly via Access Key
    restored = client.post("/api/account/restore", json={"access_key": key})
    assert restored.status_code == 200
    assert restored.json()["account"]["account_id"] == "pro_owner_device1"
    assert restored.json()["account"]["tier"] == "pro"

    # Invalid key returns 404
    bad = client.post("/api/account/restore", json={"access_key": "cgk_invalid_key_0000000"})
    assert bad.status_code == 404


def test_pdf_links_docx_footnotes_latex_bibitem_and_overleaf_zip():
    import zipfile
    from app.extractor import extract_text_from_uploads

    # 1. PDF with hidden URI link annotation where visible text only says "[1]"
    pdf = pymupdf.open()
    pg = pdf.new_page()
    pg.insert_text((72, 72), "See AlphaFold [1] and References below.\nReferences\nJumper, J. Nature 2021.\nHighly accurate protein structure prediction.\n596:583-589.")
    pg.insert_link({
        "kind": pymupdf.LINK_URI,
        "from": pymupdf.Rect(70, 60, 140, 82),
        "uri": "https://doi.org/10.1038%2Fs41586-021-03819-2",
    })
    pdf_txt, pfmt = extract_text_from_uploads([("manuscript.pdf", pdf.tobytes())])[0], extract_text_from_uploads([("manuscript.pdf", pdf.tobytes())])[2]
    assert pfmt == "pdf"
    assert "10.1038/s41586-021-03819-2" in pdf_txt

    # 2. DOCX with citation inside word/footnotes.xml
    d = docx.Document()
    d.add_paragraph("Body referencing footnote.")
    bio = io.BytesIO()
    d.save(bio)
    zbio = io.BytesIO()
    with zipfile.ZipFile(bio, "r") as zin, zipfile.ZipFile(zbio, "w") as zout:
        for item in zin.infolist():
            zout.writestr(item, zin.read(item.filename))
        zout.writestr(
            "word/footnotes.xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            '<w:footnote w:id="1"><w:p><w:r><w:t>Vaswani et al. (2017) arXiv:1706.03762</w:t></w:r></w:p></w:footnote>'
            "</w:footnotes>",
        )
    doc_txt, _, dfmt = extract_text_from_uploads([("notes.docx", zbio.getvalue())])
    assert dfmt == "docx" and "arXiv:1706.03762" in doc_txt
    doc_cites = extract_citations_smart(doc_txt)
    assert any(c["identifier"] == "arXiv:1706.03762" for c in doc_cites)

    # 3. Overleaf .zip with main.tex (\bibitem + \_ escaped DOI + orphan \cite) & references.bib
    ozip = io.BytesIO()
    with zipfile.ZipFile(ozip, "w") as zf:
        zf.writestr(
            "main.tex",
            r"""
            As shown in \cite{alphafold2021, nonexistent_key2026}.
            \begin{thebibliography}{9}
            \bibitem{legacy_tex} Jumper, J. \emph{AlphaFold}. Nature 2021. doi:10.1002/1465\_1858
            \end{thebibliography}
            """,
        )
        zf.writestr(
            "references.bib",
            "@article{alphafold2021,\n  author={Jumper, John},\n  title={AlphaFold},\n  year={2021},\n  doi={10.1038/s41586-021-03819-2}\n}",
        )
    zip_txt, _, zfmt = extract_text_from_uploads([("overleaf.zip", ozip.getvalue())])
    assert zfmt == "zip"
    zip_cites = extract_citations_smart(zip_txt)
    ids = {c["identifier"] for c in zip_cites}
    assert "10.1038/s41586-021-03819-2" in ids
    assert "10.1002/1465_1858" in ids
    assert "MISSING_BIBTEX_KEY:nonexistent_key2026" in ids

    # Check end-to-end auditor flags orphan LaTeX key instantaneously without Crossref hit
    from app.auditor import verify_item_cached
    orphan_res = verify_item_cached(next(c for c in zip_cites if c["identifier"].startswith("MISSING_BIBTEX_KEY:")))
    assert orphan_res["verdict"] == "FABRICATED_OR_UNRESOLVED"
    assert "missing from your uploaded .bib" in orphan_res["issues"][0]

    # 4. Scanned/image-only blank PDF raises helpful ValueError instead of silent 0 citations
    import pytest
    blank_pdf = pymupdf.open()
    blank_pdf.new_page()
    with pytest.raises(ValueError) as exc:
        extract_text_from_uploads([("scanned.pdf", blank_pdf.tobytes())])
    assert "scanned image" in str(exc.value).lower()


def test_short_free_audit_gates_exports_until_unlocked(tmp_path):
    """Under free_citation_limit, citations are audited free but Clean .bib / PDF stay gated until Pass/Pro."""
    client = TestClient(app)
    headers = {"X-CiteGuard-Account": "test_short_export_user"}

    with patch("app.auditor.verify_citation", side_effect=_make_fake_verify):
        resp = client.post("/api/audit", data={"text": "DOI: 10.1038/s41586-021-03819-2"}, headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["audited_citations"] == 1
    assert body["is_unlocked"] is True
    assert body["exports_unlocked"] is False
    audit_id = body["audit_id"]

    # Blocked until paid/unlocked
    assert client.get(f"/api/audit/{audit_id}/export/pdf").status_code == 402
    assert client.get(f"/api/audit/{audit_id}/export/bibtex").status_code == 402

    # Unlock via sandbox checkout even though locked_citations == 0
    chk = client.post(
        "/api/billing/checkout",
        json={"plan": "single_pass", "audit_id": audit_id},
        headers=headers,
    )
    assert chk.status_code == 200
    conf = client.post("/api/billing/confirm-session", json={"session_id": chk.json()["session_id"]}, headers=headers)
    assert conf.status_code == 200
    assert conf.json()["audit"]["exports_unlocked"] is True
    assert client.get(f"/api/audit/{audit_id}/export/pdf").status_code == 200
    assert client.get(f"/api/audit/{audit_id}/export/bibtex").status_code == 200


def test_slide_shorthand_extraction_and_two_letter_surname_match():
    """Slide shorthand refs ('Wu et al., NEJM 2020') extract cleanly and heal false 2-letter surname mismatches."""
    from app.extractor import extract_citations_smart
    from app.auditor import verify_item_cached

    slide_text = (
        "Rif.: Wu et al., NEJM 2020; Herbst et al., Nat Med 2025 (MRD ctDNA); "
        "Russo, Crisafulli, Bardelli et al., Science 2019."
    )
    items = extract_citations_smart(slide_text)
    idents = {it["identifier"] for it in items}
    assert "SLIDE_REF:Wu|N Engl J Med|2020" in idents
    assert "SLIDE_REF:Herbst|Nat Med|2025" in idents
    assert "SLIDE_REF:Russo|Science|2019" in idents

    # Mock upstream lookup + verify_citation returning 2-letter false chimera for Wu YL
    wu_item = next(it for it in items if it["identifier"].startswith("SLIDE_REF:Wu|"))
    fake_chimera = {
        "verified": False,
        "verdict": "CHIMERA_MISMATCH",
        "identifier_type": "pmid",
        "registry": "PubMed",
        "record": {
            "doi": "10.1056/NEJMoa2027071",
            "pmid": "32955177",
            "title": "Osimertinib in Resected EGFR-Mutated Non-Small-Cell Lung Cancer",
            "authors": ["Wu YL", "Tsuboi M", "He J"],
            "year": 2020,
            "is_retracted": False,
        },
        "checks": {"author_match": False},
        "issues": ["CHIMERA AUTHOR MISMATCH: Claimed author 'Wu' not found among actual authors (Wu YL, Tsuboi M, He J)."],
    }
    with patch("app.auditor._pubmed_esearch", return_value=["32955177"]), patch(
        "app.auditor.verify_citation", return_value=fake_chimera
    ):
        res = verify_item_cached(wu_item)
    assert res["verdict"] == "VERIFIED"
    assert res["verified"] is True
    assert res["checks"]["author_match"] is True
    assert res["issues"] == []


def test_external_journal_two_column_and_latex_newblock_extraction():
    """Verify real-world journal PDFs (Nature style, acronym titles, non-.the join) and LaTeX \\newblock/CoRR."""
    from app.extractor import _rejoin_pdf_wrapped_dois

    # Sentence-ending '.' before prose 'the copyright holder' must NOT merge into the DOI
    wrapped = _rejoin_pdf_wrapped_dois(
        "available at https://doi.org/10.1038/s41467-021-24912-0.\nthe copyright holder\n"
        "Also wrapped hyphen: 10.1056/\nNEJMoa2027071."
    )
    assert "10.1038/s41467-021-24912-0.the" not in wrapped
    assert "10.1056/NEJMoa2027071" in wrapped

    nature_refs = """
    References
    1.
    Ravi, M., Ranocchiari, M. & van Bokhoven, J. A. The direct catalytic oxidation of methane to methanol. Angew. Chem. Int. Ed. 56, 16464 (2017).
    5.
    Volodin, A. M. & Cherkashin, A. E. ERS spectrum of methyl radicals on ZnO surface. React. Kinet. Catal. Lett. 18, 243 (1982).
    Author contributions
    J.Y. conceived the project. 10.1038/s41467-021-24912-0
    """
    n_items = extract_citations_smart(nature_refs)
    titles = [it.get("claimed_title") or "" for it in n_items]
    assert any("direct catalytic oxidation of methane" in t for t in titles)
    assert any("ERS spectrum of methyl radicals" in t for t in titles)
    assert not any("18, 243" in (it.get("identifier") or "") for it in n_items)

    tex_src = r"""
    \begin{thebibliography}{10}
    \bibitem{bahdanau2014}
    Dzmitry Bahdanau, Kyunghyun Cho, and Yoshua Bengio.
    \newblock Neural machine translation by jointly learning to align and translate.
    \newblock {\em CoRR}, abs/1409.0473, 2014.
    \bibitem{hochreiter1997}
    Sepp Hochreiter and J{\"u}rgen Schmidhuber.
    \newblock Long short-term memory.
    \newblock {\em Neural computation}, 9(8):1735--1780, 1997.
    \end{thebibliography}
    """
    t_items = extract_citations_smart(tex_src)
    by_id = {it["identifier"]: it for it in t_items}
    assert "arXiv:1409.0473" in by_id
    assert by_id["arXiv:1409.0473"]["claimed_author"] == "Bahdanau"
    lstm = next(it for it in t_items if "Long short-term memory" in (it.get("claimed_title") or ""))
    assert lstm["claimed_author"] == "Hochreiter"
    assert "\\newblock" not in lstm["identifier"]

    vancouver_bib = extract_citations_smart(r"\bibitem{hata2016} Hata AN. Nat Med 2016. doi:10.1038/nm.4040")
    assert vancouver_bib[0]["claimed_author"] == "Hata"


def test_security_redactions_checkout_guards_and_zero_citation_document():
    """Public audit payloads never leak owner account_id or access_key_hash; bogus audit_id checkout -> 404."""
    client = TestClient(app)
    headers = {"X-CiteGuard-Account": "sec_audit_owner_999"}

    with patch("app.auditor.verify_citation", side_effect=_make_fake_verify):
        resp = client.post("/api/audit", data={"text": "DOI: 10.1038/s41586-021-03819-2"}, headers=headers)
    assert resp.status_code == 200
    body = resp.json()
    assert "account_id" not in body
    audit_id = body["audit_id"]

    # Export JSON and GET audit must also strip account_id
    jres = client.get(f"/api/audit/{audit_id}/export/json")
    assert jres.status_code == 200 and "account_id" not in jres.json()

    # Sandbox checkout + confirm must strip access_key_hash from returned account
    chk = client.post("/api/billing/checkout", json={"plan": "single_pass", "audit_id": audit_id}, headers=headers)
    assert chk.status_code == 200
    conf = client.post("/api/billing/confirm-session", json={"session_id": chk.json()["session_id"]}, headers=headers)
    assert conf.status_code == 200
    assert "access_key_hash" not in conf.json()["account"]

    # Nonexistent audit_id in checkout fails early with 404 before redirecting to Stripe
    bad_chk = client.post(
        "/api/billing/checkout",
        json={"plan": "single_pass", "audit_id": "aud_does_not_exist_999"},
        headers=headers,
    )
    assert bad_chk.status_code == 404

    # Zero-citation plain manuscript returns clean 200 and numbered '7. References' heading parses
    zero = client.post("/api/audit", data={"text": "Dear Editor, please find attached our cover letter."}, headers=headers)
    assert zero.status_code == 200
    assert zero.json()["total_citations"] == 0 and zero.json()["integrity_score"] == 100.0

    numbered_ref = extract_citations_smart("7. References\n[1] Jumper J. AlphaFold. Nature. 2021. doi:10.1038/s41586-021-03819-2")
    assert any(it["identifier"] == "10.1038/s41586-021-03819-2" for it in numbered_ref)


def test_health_supports_get_and_head():
    """Health endpoint returns 200 for both GET and HEAD uptime probes."""
    client = TestClient(app)
    get_res = client.get("/api/health")
    assert get_res.status_code == 200
    assert get_res.json()["status"] == "ok"
    head_res = client.head("/api/health")
    assert head_res.status_code == 200


def test_vancouver_apa_format_parity_bare_id_flag_and_incomplete_preview():
    """Ensure Vancouver/APA lists catch chimeras, bare IDs flag uncompared metadata, and incomplete previews hide hash."""
    client = TestClient(app)
    headers = {"X-CiteGuard-Account": "user_adam_feedback_v1"}

    # 1. Incomplete free preview (4 citations with free limit 3): must NOT emit certificate hash
    preview_text = "\n".join([
        "1. DOI: 10.1038/s41586-021-03819-1",
        "2. DOI: 10.1038/s41586-021-03819-2",
        "3. DOI: 10.1038/s41586-021-03819-3",
        "4. DOI: 10.1038/s41586-021-03819-4",
    ])
    mock_id_only = {**MOCK_ALPHA, "checks": {"metadata_compared": False, "compared_fields": []}}
    with patch("app.auditor.verify_citation", return_value=mock_id_only):
        prev_res = client.post("/api/audit", data={"text": preview_text}, headers=headers)
    assert prev_res.status_code == 200
    prev_body = prev_res.json()
    assert prev_body["audited_citations"] == 3
    assert prev_body["total_citations"] == 4
    assert prev_body["locked_citations"] == 1
    assert prev_body["preview_incomplete"] is True
    assert prev_body["verification_hash"] is None
    assert "not yet verified" in prev_body["summary"]
    assert prev_body["id_only_count"] == 3
    assert prev_body["metadata_verified_count"] == 0

    # 2. Unheaded Vancouver list with neuroscience text pointing to bean rust PMID must flag Chimera via API
    vanc_text = (
        "1. Pellegrini L, Bonfio C. Brain organoids and choroid plexus development. "
        "Nature Neuroscience. 2020;23(5):612-620. PMID: 98765432\n"
    )
    with patch("app.auditor.verify_citation", side_effect=lambda *a, **kw: {
        **MOCK_ALPHA,
        "verified": False,
        "verdict": "CHIMERA_MISMATCH",
        "checks": {"title_similarity": 0.0, "author_match": False, "year_delta": 16, "metadata_compared": True},
        "issues": ["CHIMERA TITLE MISMATCH"],
    }) as mock_v:
        v_res = client.post("/api/audit", data={"text": vanc_text}, headers=headers)
        assert v_res.status_code == 200
        v_body = v_res.json()
        assert v_body["chimera_count"] == 1
        assert v_body["verified_count"] == 0
        _, kwargs = mock_v.call_args
        assert kwargs["claimed_author"] == "Pellegrini"
        assert kwargs["claimed_year"] == 2020
        assert "Brain organoids" in (kwargs["claimed_title"] or "")

    # 3. Single plain APA line extracts author/year/title identically to BibTeX
    apa_line = (
        "FakeAuthor, M. (2025). Brain organoids in neurodevelopment. "
        "Nature Neuroscience, 23(5), 612-620. https://doi.org/10.1038/s41586-021-03819-2"
    )
    apa_items = extract_citations_smart(apa_line)
    assert len(apa_items) == 1
    assert apa_items[0]["claimed_author"] == "FakeAuthor"
    assert apa_items[0]["claimed_year"] == 2025
    assert "Brain organoids in neurodevelopment" == apa_items[0]["claimed_title"]


def test_single_pass_customer_creation_access_key_and_receipt_reconcile():
    """Single Paper Pass (€7) sets customer_creation=always, issues cgk_ Access Key, and reconciles on receipt restore."""
    from types import SimpleNamespace
    from app.billing import confirm_checkout_session, create_checkout_session, restore_from_stripe_session
    from app.store import get_store

    store = get_store()
    with patch("app.auditor.verify_citation", side_effect=_make_fake_verify):
        client = TestClient(app)
        resp = client.post(
            "/api/audit",
            data={"text": "1. DOI: 10.1038/s41586-021-03819-2\n2. DOI: 10.1038/s41586-021-03819-3\n3. DOI: 10.1038/s41586-021-03819-4\n4. DOI: 10.1038/s41586-021-03819-5"},
            headers={"X-CiteGuard-Account": "pass_buyer_test_01"},
        )
    assert resp.status_code == 200
    audit_id = resp.json()["audit_id"]

    live_settings = Settings(
        **{
            **Settings(
                env="production",
                app_url="https://lucacelebrano.me/citeguard",
                api_url="https://citeguard-web-api.onrender.com",
                cors_origins=["https://lucacelebrano.me"],
                max_upload_mb=15,
                free_citation_limit=3,
                rate_limit_per_min=30,
                storage_backend="sqlite",
                local_db_path=str(Path(_TMP_DIR) / "test.db"),
                upstash_redis_rest_url="",
                upstash_redis_rest_token="",
                stripe_secret_key="sk_test_mocked",
                stripe_webhook_secret="whsec_mocked",
                stripe_price_single_pass="price_123",
                stripe_price_pro_monthly="price_456",
                stripe_single_pass_eur_cents=700,
                stripe_pro_monthly_eur_cents=1500,
                supabase_url="",
                supabase_jwt_secret="",
            ).__dict__
        }
    )

    captured_params = {}

    def fake_create(**kwargs):
        captured_params.update(kwargs)
        return {"id": "cs_live_mock_pass_01", "url": "https://checkout.stripe.com/pay/mock"}

    fake_paid_session = {
        "id": "cs_live_mock_pass_01",
        "mode": "payment",
        "payment_status": "paid",
        "customer": "cus_pass_buyer_01",
        "subscription": None,
        "client_reference_id": "pass_buyer_test_01",
        "customer_details": {"email": "buyer@example.edu"},
        "metadata": {"account_id": "pass_buyer_test_01", "audit_id": audit_id, "plan": "single_pass"},
    }

    with patch("stripe.checkout.Session.create", side_effect=fake_create):
        chk = create_checkout_session(
            plan="single_pass",
            account_id="pass_buyer_test_01",
            audit_id=audit_id,
            settings=live_settings,
            store=store,
        )
    assert captured_params.get("customer_creation") == "always"
    assert chk["session_id"] == "cs_live_mock_pass_01"

    # Simulate direct confirm on return -> audit unlocks AND Access Key + customer_id + email are issued
    with patch("app.auditor.verify_citation", side_effect=_make_fake_verify), patch(
        "stripe.checkout.Session.retrieve", return_value=fake_paid_session
    ):
        conf = confirm_checkout_session(
            session_id="cs_live_mock_pass_01",
            account_id="pass_buyer_test_01",
            settings=live_settings,
            store=store,
        )
    assert conf["audit"]["exports_unlocked"] is True
    assert conf["audit"]["verification_hash"].startswith("CG-")
    assert conf["account"]["stripe_customer_id"] == "cus_pass_buyer_01"
    assert conf["account"]["email"] == "buyer@example.edu"
    assert (conf["account"].get("access_key") or "").startswith("cgk_")

    # Also ensure restore_from_stripe_session reconciles an unconfirmed session cleanly
    fake_unconfirmed = {
        "id": "cs_live_mock_pro_reconcile",
        "mode": "subscription",
        "payment_status": "paid",
        "customer": "cus_pro_reconcile_01",
        "subscription": "sub_pro_01",
        "client_reference_id": "reconcile_user_01",
        "customer_details": {"email": "pi@example.edu"},
        "metadata": {"account_id": "reconcile_user_01", "audit_id": "", "plan": "pro_monthly"},
    }
    with patch("stripe.checkout.Session.retrieve", return_value=fake_unconfirmed):
        restored_acct = restore_from_stripe_session(
            session_id="cs_live_mock_pro_reconcile",
            email="pi@example.edu",
            settings=live_settings,
            store=store,
        )
    assert restored_acct["tier"] == "pro"
    assert (restored_acct.get("access_key") or "").startswith("cgk_")


def test_v018_credit_safety_resync_webhook_demo_and_bibtex_dedup():
    """Verify unlocked-audit credit preservation, credit rollback safety, Pro recovery webhook, Demo, and .bib key dedup."""
    import app.billing as billing
    from app.auditor import DEMO_MANUSCRIPT_TEXT
    from app.exporter import generate_clean_bibtex
    from app.store import get_store
    from citeguard_mcp.verifier import _format_bibtex

    client = TestClient(app)
    store = get_store()
    h = {"X-CiteGuard-Account": "v018_buyer_01"}

    with patch("app.auditor.verify_citation", side_effect=_make_fake_verify):
        a1 = client.post("/api/audit", data={"text": "Jumper et al. (2021) doi:10.1038/s41586-021-03819-2"}, headers=h).json()
    chk1 = client.post("/api/billing/checkout", json={"plan": "single_pass", "audit_id": a1["audit_id"]}, headers=h).json()
    client.post("/api/billing/confirm-session", json={"session_id": chk1["session_id"]}, headers=h)

    # Buying another Single Paper Pass while viewing the ALREADY unlocked audit must grant +1 credit
    chk2 = client.post("/api/billing/checkout", json={"plan": "single_pass", "audit_id": a1["audit_id"]}, headers=h).json()
    conf2 = client.post("/api/billing/confirm-session", json={"session_id": chk2["session_id"]}, headers=h).json()
    assert conf2["account"]["single_pass_credits"] == 1

    # Credit must NOT be consumed if unlock_existing_audit raises during unlock-with-credit
    with patch("app.auditor.verify_citation", side_effect=_make_fake_verify):
        a2 = client.post("/api/audit", data={"text": "1. 10.1038/1\n2. 10.1038/2\n3. 10.1038/3\n4. 10.1038/4"}, headers=h).json()
    with patch("app.main.unlock_existing_audit", side_effect=RuntimeError("Upstream down")):
        import pytest
        with pytest.raises(RuntimeError):
            client.post(f"/api/audit/{a2['audit_id']}/unlock-with-credit", headers=h)
    me = client.get("/api/account/me", headers=h).json()["account"]
    assert me["single_pass_credits"] == 1

    # Webhook invoice.paid restores Pro after invoice.payment_failed downgrade
    secret = "whsec_v018_test"
    from app.main import settings as app_settings
    wh_settings = Settings(**{**app_settings.__dict__, "stripe_webhook_secret": secret, "stripe_secret_key": "sk_test_x"})
    store.update_account("v018_pro_01", tier="pro", stripe_customer_id="cus_v018", stripe_subscription_id="sub_v018")

    def _sign_and_send(evt_obj):
        raw = json.dumps(evt_obj).encode("utf-8")
        ts = int(time.time())
        sig = hmac.new(secret.encode("utf-8"), f"{ts}.{raw.decode('utf-8')}".encode("utf-8"), hashlib.sha256).hexdigest()
        return billing.handle_stripe_webhook(raw, f"t={ts},v1={sig}", settings=wh_settings, store=store)

    _sign_and_send({
        "id": "evt_fail_cycle",
        "type": "invoice.payment_failed",
        "data": {"object": {"id": "in_1", "customer": "cus_v018", "billing_reason": "subscription_cycle", "metadata": {}}},
    })
    assert store.get_or_create_account("v018_pro_01")["tier"] == "free"

    _sign_and_send({
        "id": "evt_paid_recovery",
        "type": "invoice.paid",
        "data": {"object": {"id": "in_2", "customer": "cus_v018", "subscription": "sub_v018", "metadata": {}}},
    })
    assert store.get_or_create_account("v018_pro_01")["tier"] == "pro"

    # DEMO_MANUSCRIPT_TEXT extracts all 4 distinct targets cleanly (Jumper, Vaswani, FakeAuthor Chimera, 10.9999, Retracted DOI without duplicate PMID)
    demo_items = extract_citations_smart(DEMO_MANUSCRIPT_TEXT)
    demo_by_id = {it["identifier"]: it for it in demo_items}
    assert "10.1038/s41586-021-03819-2" in demo_by_id
    assert demo_by_id["10.1038/s41586-021-03819-2"]["claimed_author"] == "Jumper"
    assert demo_by_id["arXiv:1706.03762"]["claimed_author"] == "Vaswani"
    assert "10.1038/nature14539" in demo_by_id and demo_by_id["10.1038/nature14539"]["claimed_author"] == "FakeAuthor"
    assert "PMID:9500322" not in demo_by_id
    assert demo_by_id["10.9999/hallucinated.synthetic.oncology.2026"]["claimed_author"] is None

    # Clean .bib exporter produces unique citation keys on same-author same-year papers
    b1 = _format_bibtex({"authors": ["Smith, J."], "title": "Clinical evaluation part one", "year": 2021, "doi": "10.1/a"})
    b2 = _format_bibtex({"authors": ["Smith, J."], "title": "Clinical evaluation part two", "year": 2021, "doi": "10.1/b"})
    exported = generate_clean_bibtex({
        "audit_id": "aud_dedup",
        "filename": "test.tex",
        "integrity_score": 100.0,
        "results": [
            {"verdict": "VERIFIED", "registry": "Crossref", "bibtex": b1, "checks": {"metadata_compared": True}},
            {"verdict": "VERIFIED", "registry": "Crossref", "bibtex": b2, "checks": {"metadata_compared": True}},
        ],
    })
    assert exported.count("@article{smith2021clinical,") == 1
    assert "@article{smith2021clinicalb," in exported


def test_v019_stripe_rollback_bbl_zip_ownership_and_single_verify():
    """Verify session_confirm rollback on transient error, .bbl + >120-image .zip, ownership transfer, and smart /api/verify/single."""
    import zipfile
    import pytest
    import app.billing as billing
    from app.extractor import extract_text_from_uploads
    from app.main import settings as app_settings
    from app.store import get_store

    client = TestClient(app)
    store = get_store()

    # 1. Transient _apply_entitlement failure must roll back session_confirm so Stripe webhook retry grants entitlement
    secret = "whsec_v019_rollback"
    wh_settings = Settings(**{**app_settings.__dict__, "stripe_webhook_secret": secret, "stripe_secret_key": "sk_test_v019"})
    evt_payload = json.dumps({
        "id": "evt_v019_retry_01",
        "type": "checkout.session.completed",
        "data": {
            "object": {
                "id": "cs_v019_poison_test",
                "mode": "subscription",
                "payment_status": "paid",
                "customer": "cus_v019_1",
                "subscription": "sub_v019_1",
                "metadata": {"account_id": "v019_pro_retry_user", "plan": "pro_monthly", "audit_id": ""},
            }
        },
    }).encode("utf-8")
    ts = int(time.time())
    sig = hmac.new(secret.encode("utf-8"), f"{ts}.{evt_payload.decode('utf-8')}".encode("utf-8"), hashlib.sha256).hexdigest()
    sig_header = f"t={ts},v1={sig}"

    with patch("app.billing._apply_entitlement", side_effect=RuntimeError("Transient Upstash timeout")):
        with pytest.raises(RuntimeError):
            billing.handle_stripe_webhook(evt_payload, sig_header, settings=wh_settings, store=store)

    # Stripe retries the exact same webhook event -> must succeed and upgrade user to 'pro'
    retry_res = billing.handle_stripe_webhook(evt_payload, sig_header, settings=wh_settings, store=store)
    assert retry_res["received"] is True
    assert retry_res["duplicate"] is False
    assert store.get_or_create_account("v019_pro_retry_user")["tier"] == "pro"

    # 2. Overleaf/arXiv .zip with 125 .png figures + main.tex (% \cite{commented}) + main.bbl + CoRR legacy versioned arXiv
    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w") as zf:
        for i in range(125):
            zf.writestr(f"figs/fig_{i:03d}.png", b"PNG")
        zf.writestr(
            "main.tex",
            r"""
            \documentclass{article}
            \begin{document}
            Real citation \cite{perelman2003} % \cite{commented_out_draft_ref}
            See also CoRR, abs/math.GT/0309136v2.
            \end{document}
            """,
        )
        zf.writestr(
            "main.bbl",
            r"""
            \begin{thebibliography}{1}
            \bibitem{perelman2003} G. Perelman. Ricci flow with surgery. doi:10.1038/s41586-021-03819-2
            \end{thebibliography}
            """,
        )
    ztxt, _, zfmt = extract_text_from_uploads([("arxiv_pkg.zip", zbuf.getvalue())])
    assert zfmt == "zip"
    zcites = extract_citations_smart(ztxt)
    zids = {c["identifier"] for c in zcites}
    assert "10.1038/s41586-021-03819-2" in zids
    assert "arXiv:math.GT/0309136v2" in zids
    assert "MISSING_BIBTEX_KEY:commented_out_draft_ref" not in zids

    # 3. Unlocking a guest audit after restoring a paid Pass account transfers ownership into Recent Audits
    with patch("app.auditor.verify_citation", side_effect=_make_fake_verify):
        guest_audit = client.post(
            "/api/audit",
            data={"text": "1. 10.1038/a\n2. 10.1038/b\n3. 10.1038/c\n4. 10.1038/d"},
            headers={"X-CiteGuard-Account": "guest_temp_v019"},
        ).json()
    store.update_account("paid_pass_v019", add_credits=1, issue_access_key=True)
    with patch("app.auditor.verify_citation", side_effect=_make_fake_verify):
        ul = client.post(
            f"/api/audit/{guest_audit['audit_id']}/unlock-with-credit",
            headers={"X-CiteGuard-Account": "paid_pass_v019"},
        )
    assert ul.status_code == 200
    paid_me = client.get("/api/account/me", headers={"X-CiteGuard-Account": "paid_pass_v019"}).json()
    assert any(a["audit_id"] == guest_audit["audit_id"] for a in paid_me["recent_audits"])

    # 4. /api/verify/single parses inline Chimera metadata around DOI and caches repeat call
    with patch("app.auditor.verify_citation", side_effect=_make_fake_verify) as mock_single:
        s1 = client.post(
            "/api/verify/single",
            json={"identifier_or_query": "Einstein et al. (2025). Fake Title. https://doi.org/10.1038/s41586-021-03819-2"},
        )
        assert s1.status_code == 200
        assert s1.json()["verdict"] == "CHIMERA_MISMATCH"
        assert s1.json()["cached"] is False
        s2 = client.post(
            "/api/verify/single",
            json={"identifier_or_query": "Einstein et al. (2025). Fake Title. https://doi.org/10.1038/s41586-021-03819-2"},
        )
        assert s2.status_code == 200
        assert s2.json()["cached"] is True
        assert mock_single.call_count == 1

    # Also test /api/verify/single on a full APA citation WITHOUT a DOI (hits parse_reference_line + _verify_freetext_reference)
    with patch("app.auditor._http_get_json_light", return_value={"results": []}), patch(
        "app.auditor._crossref_get_json",
        return_value={
            "message": {
                "items": [{
                    "DOI": "10.1038/s41586-021-03819-2",
                    "title": ["Highly accurate protein structure prediction with AlphaFold"],
                    "author": [{"family": "Jumper"}],
                }]
            }
        },
    ), patch("app.auditor.verify_citation", side_effect=_make_fake_verify):
        s_nodoi = client.post(
            "/api/verify/single",
            json={"identifier_or_query": "Jumper, J. et al. (2021). Highly accurate protein structure prediction with AlphaFold. Nature, 596, 583-589."},
        )
        assert s_nodoi.status_code == 200
        assert s_nodoi.json()["verdict"] == "VERIFIED"


def test_v020_scanned_pdf_ris_nbib_biblatex_async_jobs_and_receipt_restore():
    import pymupdf
    from app import billing
    from app.extractor import extract_citations_smart, extract_text_from_uploads
    from app.main import settings as app_settings
    from app.store import get_store

    client = TestClient(app)
    store = get_store()

    # 1. Multi-page scanned PDF containing embedded page images + page numbers ('Page 1'..'Page 4') is caught cleanly
    scan_doc = pymupdf.open()
    tiny_png = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
        b"\x00\x00\x03\x01\x01\x00\xc9\xfe\x92\xef\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    for page_num in range(1, 5):
        pg = scan_doc.new_page()
        pg.insert_image(pymupdf.Rect(36, 36, 500, 700), stream=tiny_png)
        pg.insert_text((280, 780), f"{page_num}")
    scan_bytes = scan_doc.tobytes()
    scan_doc.close()

    scan_resp = client.post(
        "/api/audit",
        files=[("files", ("scanned_thesis.pdf", scan_bytes, "application/pdf"))],
        headers={"X-CiteGuard-Account": "scan_tester_v020"},
    )
    assert scan_resp.status_code == 400
    assert "scanned image" in scan_resp.json()["detail"].lower()

    # 2. RIS (.ris) + PubMed (.nbib) + biblatex (\parencite / \parencites / \nocite{*}) + Clean .ris export
    ris_bytes = (
        b"TY  - JOUR\n"
        b"TI  - Highly accurate protein structure prediction with AlphaFold\n"
        b"AU  - Jumper, John\n"
        b"PY  - 2021\n"
        b"DO  - 10.1038/s41586-021-03819-2\n"
        b"ER  - \n"
    )
    tex_bytes = (
        b"\\documentclass{article}\\begin{document}\n"
        b"\\nocite{*}\n"
        b"Cite \\parencite{af2021} and \\parencites{af2021}{ghost_biblatex_key}.\n"
        b"\\end{document}\n"
    )
    bib_bytes = (
        b"@online{af2021,\n"
        b"  author = {Jumper, John},\n"
        b"  title = {Highly accurate protein structure prediction with AlphaFold},\n"
        b"  date = {2021-07-15},\n"
        b"  doi = {10.1038/s41586-021-03819-2}\n"
        b"}\n"
    )
    merged_txt, _, _ = extract_text_from_uploads([("main.tex", tex_bytes), ("refs.bib", bib_bytes), ("extra.ris", ris_bytes)])
    smart_items = {it["identifier"]: it for it in extract_citations_smart(merged_txt)}
    assert "10.1038/s41586-021-03819-2" in smart_items
    assert "MISSING_BIBTEX_KEY:ghost_biblatex_key" in smart_items
    assert "MISSING_BIBTEX_KEY:*" not in smart_items

    # 3. Async Audit Job lifecycle + ownership isolation + Clean .ris export on Pro account
    store.update_account("pro_job_owner_v020", tier="pro", stripe_customer_id="cus_rcpt_v020", email="buyer@example.org")
    with patch("app.auditor.verify_citation", side_effect=_make_fake_verify):
        job_start = client.post(
            "/api/audit/jobs",
            files=[("files", ("zotero.ris", ris_bytes, "application/x-research-info-systems"))],
            headers={"X-CiteGuard-Account": "pro_job_owner_v020"},
        )
        assert job_start.status_code == 200
        job_id = job_start.json()["job_id"]
        assert job_start.json()["target_citations"] == 1

        # Other account cannot read this job
        intruder = client.get(f"/api/audit/jobs/{job_id}", headers={"X-CiteGuard-Account": "other_guest_999"})
        assert intruder.status_code == 404

        # Poll until completed
        final_job = None
        for _ in range(30):
            poll_res = client.get(f"/api/audit/jobs/{job_id}", headers={"X-CiteGuard-Account": "pro_job_owner_v020"})
            assert poll_res.status_code == 200
            if poll_res.json()["status"] == "completed":
                final_job = poll_res.json()
                break
            time.sleep(0.05)
        assert final_job is not None
        assert final_job["audit"]["verified_count"] == 1
        completed_audit_id = final_job["audit_id"]

    ris_exp = client.get(f"/api/audit/{completed_audit_id}/export/ris")
    assert ris_exp.status_code == 200
    assert "TY  - JOUR" in ris_exp.text
    assert "10.1038/s41586-021-03819-2" in ris_exp.text
    assert "CiteGuard #1" in ris_exp.text

    # 4. Restore paid account using Stripe Receipt Number ('#1234-5678') + matching billing email
    rcpt_settings = Settings(**{**app_settings.__dict__, "stripe_secret_key": "sk_test_rcpt"})
    with patch("stripe.Customer.list", return_value={"data": [{"id": "cus_rcpt_v020", "email": "buyer@example.org"}]}), patch(
        "stripe.Invoice.list", return_value={"data": []}
    ), patch(
        "stripe.Charge.list",
        return_value={"data": [{"id": "ch_1", "paid": True, "receipt_number": "1234-5678", "payment_intent": "pi_1"}]},
    ), patch(
        "stripe.checkout.Session.list", return_value={"data": []}
    ):
        restored = billing.restore_from_stripe_session(
            session_id="#1234-5678",
            email="buyer@example.org",
            settings=rcpt_settings,
            store=store,
        )
    assert restored["account_id"] == "pro_job_owner_v020"
    assert restored["tier"] == "pro"
    assert restored["access_key"].startswith("cgk_")

    # 5. Async unlock job (/api/audit/{id}/unlock-job) verifies pending citations and consumes 1 Pass credit only on success
    many_dois = "\n".join(f"{i}. 10.1038/unlock_job_{i}" for i in range(1, 20))
    with patch("app.auditor.verify_citation", side_effect=_make_fake_verify):
        locked_rep = client.post(
            "/api/audit",
            data={"text": many_dois},
            headers={"X-CiteGuard-Account": "pass_holder_v021"},
        ).json()
        assert locked_rep["locked_citations"] == 16
        store.update_account("pass_holder_v021", add_credits=1)

        ul_job = client.post(
            f"/api/audit/{locked_rep['audit_id']}/unlock-job",
            headers={"X-CiteGuard-Account": "pass_holder_v021"},
        )
        assert ul_job.status_code == 200
        ul_jid = ul_job.json()["job_id"]
        assert ul_job.json()["target_citations"] == 16

        ul_done = None
        for _ in range(30):
            pr = client.get(f"/api/audit/jobs/{ul_jid}", headers={"X-CiteGuard-Account": "pass_holder_v021"})
            assert pr.status_code == 200
            if pr.json()["status"] == "completed":
                ul_done = pr.json()
                break
            time.sleep(0.05)
        assert ul_done is not None
        assert ul_done["audit"]["audited_citations"] == 19
        assert ul_done["audit"]["exports_unlocked"] is True
        assert store.get_or_create_account("pass_holder_v021")["single_pass_credits"] == 0


def test_daily_anti_batching_quota_and_small_packs(tmp_path: Path) -> None:
    """Free users cannot bypass limits by pasting chunks; mini/short passes unlock small docs cleanly."""
    from dataclasses import replace
    from fastapi import HTTPException
    from app.auditor import run_document_audit
    from app.billing import confirm_checkout_session, create_checkout_session
    from app.cache import CacheService
    from app.config import get_settings
    from app.store import AuditStore

    base_cfg = get_settings()
    cfg = replace(
        base_cfg,
        env="development",
        storage_backend="sqlite",
        local_db_path=str(tmp_path / "quota_packs.db"),
        upstash_redis_rest_url="",
        upstash_redis_rest_token="",
        stripe_secret_key="",
        free_citation_limit=15,
        free_daily_citation_limit=15,
        mini_pass_citation_limit=25,
        short_pass_citation_limit=40,
    )
    cache = CacheService(cfg)
    store = AuditStore(cfg, cache)

    def _fake_verify(ident: str, **_kwargs):
        return {
            "verified": True,
            "verdict": "VERIFIED",
            "registry": "Crossref",
            "query": ident,
            "record": {"title": f"Paper {ident}", "authors": ["Smith, A."], "year": 2024, "doi": ident},
            "issues": [],
            "checks": {"metadata_compared": True},
        }

    with patch("app.auditor.verify_citation", side_effect=_fake_verify):
        # 1. Chunk #1 (12 citations): allowed within daily 15
        chunk1 = "\n".join(f"{i}. 10.1038/batch_a_{i}" for i in range(1, 13))
        r1 = run_document_audit(
            text=chunk1, filename="c1.txt", file_format="text",
            account_id="batcher_01", client_ip="203.0.113.10",
            settings=cfg, cache=cache, store=store,
        )
        assert r1["audited_citations"] == 12
        assert r1["locked_citations"] == 0
        assert r1["daily_free_remaining"] == 3
        assert r1["daily_quota_exhausted"] is False

        # 2. Chunk #2 (10 citations): only 3 remaining today -> 7 locked!
        chunk2 = "\n".join(f"{i}. 10.1038/batch_b_{i}" for i in range(1, 11))
        r2 = run_document_audit(
            text=chunk2, filename="c2.txt", file_format="text",
            account_id="batcher_01", client_ip="203.0.113.10",
            settings=cfg, cache=cache, store=store,
        )
        assert r2["audited_citations"] == 3
        assert r2["locked_citations"] == 7
        assert r2["daily_free_remaining"] == 0
        assert r2["daily_quota_exhausted"] is True

        # 3. Chunk #3 (5 citations): 0 remaining today -> all 5 locked
        chunk3 = "\n".join(f"{i}. 10.1038/batch_c_{i}" for i in range(1, 6))
        r3 = run_document_audit(
            text=chunk3, filename="c3.txt", file_format="text",
            account_id="batcher_01", client_ip="203.0.113.10",
            settings=cfg, cache=cache, store=store,
        )
        assert r3["audited_citations"] == 0
        assert r3["locked_citations"] == 5
        assert r3["daily_quota_exhausted"] is True

        # 4. Demo bypasses daily quota cleanly
        demo = run_document_audit(
            text="1. 10.1038/demo_1\n2. 10.1038/demo_2",
            filename="demo.md", file_format="md",
            account_id="batcher_01", client_ip="203.0.113.10",
            bypass_daily_quota=True,
            settings=cfg, cache=cache, store=store,
        )
        assert demo["audited_citations"] == 2
        assert demo["locked_citations"] == 0

        # 5. Same IP with new incognito account gets capped at 2x daily limit (30 total; 15 used -> 15 left, then 0)
        chunk4 = "\n".join(f"{i}. 10.1038/incog_a_{i}" for i in range(1, 16))
        r4 = run_document_audit(
            text=chunk4, filename="inc1.txt", file_format="text",
            account_id="incognito_02", client_ip="203.0.113.10",
            settings=cfg, cache=cache, store=store,
        )
        assert r4["audited_citations"] == 15
        chunk5 = "\n".join(f"{i}. 10.1038/incog_b_{i}" for i in range(1, 6))
        r5 = run_document_audit(
            text=chunk5, filename="inc2.txt", file_format="text",
            account_id="incognito_03", client_ip="203.0.113.10",
            settings=cfg, cache=cache, store=store,
        )
        assert r5["audited_citations"] == 0
        assert r5["locked_citations"] == 5
        assert r5["daily_quota_exhausted"] is True

        # 6. Small pack guard: mini_pass (<=25) rejects 30-citation audit
        big_30 = "\n".join(f"{i}. 10.1038/big_{i}" for i in range(1, 31))
        r_big = run_document_audit(
            text=big_30, filename="big30.txt", file_format="text",
            account_id="buyer_small_01", client_ip="203.0.113.99",
            settings=cfg, cache=cache, store=store,
        )
        try:
            create_checkout_session(
                plan="mini_pass",
                account_id="buyer_small_01",
                audit_id=r_big["audit_id"],
                settings=cfg,
                store=store,
            )
            raise AssertionError("Expected HTTPException 400 for mini_pass on 30-ref audit")
        except HTTPException as exc:
            assert exc.status_code == 400

        # 7. short_pass (<=40) works on 30-citation audit and unlocks it on confirm
        sess_short = create_checkout_session(
            plan="short_pass",
            account_id="buyer_small_01",
            audit_id=r_big["audit_id"],
            settings=cfg,
            store=store,
        )
        conf_short = confirm_checkout_session(
            session_id=sess_short["session_id"],
            account_id="buyer_small_01",
            settings=cfg,
            store=store,
        )
        assert conf_short["status"] == "completed"
        assert conf_short["audit"]["exports_unlocked"] is True
        assert conf_short["audit"]["unlock_source"] == "short_pass"
        assert conf_short["audit"]["audited_citations"] == 30

        # 8. mini_pass without audit_id grants 1 mini_pass_credit
        sess_mini = create_checkout_session(
            plan="mini_pass",
            account_id="buyer_small_01",
            settings=cfg,
            store=store,
        )
        conf_mini = confirm_checkout_session(
            session_id=sess_mini["session_id"],
            account_id="buyer_small_01",
            settings=cfg,
            store=store,
        )
        assert conf_mini["account"]["mini_pass_credits"] == 1







