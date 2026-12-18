#!/usr/bin/env python3
"""
Zero-AI 100% Ditto Paid Test Series PDF + Live CBT Builder.
Uses the exact verbatim ECA PDF Studio Bot parser & WeasyPrint engine.
Uploads all 3 PDFs (Bilingual Question Paper, Hindi Solution, English Solution)
directly to GitHub Releases (0 MB Supabase Storage) and syncs Live CBT JSON.
Supports sequential batch rebuilds and cleans up superseded old PDFs safely.
"""
import argparse
import json
import zlib
import hmac
import hashlib
import os
import re
import secrets
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import unquote

import requests

THIS_DIR = Path(__file__).resolve().parent
STUDIO_DIR = THIS_DIR / "eca_pdf_studio"
sys.path.insert(0, str(STUDIO_DIR))

# Lazy-imported inside process_job() so --check-only needs only requests

WEBSITE_URL = os.getenv("WEBSITE_URL", "https://www.eternalcivilacademy.com").rstrip("/")
BOT_API_SECRET = os.getenv("BOT_API_SECRET", "").strip()
GITHUB_TOKEN = os.getenv("GITHUB_TOKEN", "").strip()
GITHUB_REPO = os.getenv("GITHUB_REPOSITORY", "saumendrasingh22-boop/eternal-civil-academy-web").strip()
RELEASE_TAG = os.getenv("TS_RELEASE_TAG", "TestSeriesPDFs").strip()


def _api_headers() -> dict:
    return {
        "Authorization": f"Bearer {BOT_API_SECRET}",
        "Content-Type": "application/json",
        "User-Agent": "ECA-Ditto-Builder/1.0",
    }


def fetch_pending_jobs(job_id: str = "") -> list[dict]:
    url = f"{WEBSITE_URL}/api/test-series-txt-build?action=pending_jobs"
    if job_id:
        url += f"&jobId={job_id}"
    r = requests.get(url, headers=_api_headers(), timeout=30)
    r.raise_for_status()
    data = r.json()
    return data.get("jobs", []) if isinstance(data, dict) else []


def ensure_github_release() -> dict:
    headers = {
        "Authorization": f"Bearer {GITHUB_TOKEN}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "ECA-Ditto-Builder/1.0",
    }
    rel_url = f"https://api.github.com/repos/{GITHUB_REPO}/releases/tags/{RELEASE_TAG}"
    r = requests.get(rel_url, headers=headers, timeout=30)
    if r.status_code == 404:
        r = requests.post(
            f"https://api.github.com/repos/{GITHUB_REPO}/releases",
            headers=headers,
            json={
                "tag_name": RELEASE_TAG,
                "name": "ECA Paid Test Series PDFs",
                "body": "Automated 100% Ditto Question Papers & Solutions generated via ECA PDF Studio Engine.",
                "draft": False,
                "prerelease": False,
            },
            timeout=30,
        )
    r.raise_for_status()
    return r.json()


def upload_pdf_to_github(release_obj: dict, pdf_path: Path, asset_name: str) -> str:
    headers = {
        "Authorization": f"Bearer {GITHUB_TOKEN}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "ECA-Ditto-Builder/1.0",
    }
    for asset in release_obj.get("assets", []):
        if asset.get("name") == asset_name:
            requests.delete(
                f"https://api.github.com/repos/{GITHUB_REPO}/releases/assets/{asset['id']}",
                headers=headers,
                timeout=30,
            )

    upload_base = str(release_obj.get("upload_url", "")).split("{")[0]
    with open(pdf_path, "rb") as f:
        data = f.read()
    last_err = None
    for attempt in range(1, 4):
        try:
            up = requests.post(
                f"{upload_base}?name={asset_name}",
                headers={
                    "Authorization": f"Bearer {GITHUB_TOKEN}",
                    "Accept": "application/vnd.github+json",
                    "Content-Type": "application/pdf",
                    "User-Agent": "ECA-Ditto-Builder/1.0",
                },
                data=data,
                timeout=120,
            )
            up.raise_for_status()
            return str(up.json().get("browser_download_url", ""))
        except Exception as exc:
            last_err = exc
            print(f"Upload retry {attempt}/3 for {asset_name}: {exc}", file=sys.stderr)
            if attempt < 3:
                time.sleep(3 * attempt)
    raise last_err


def upload_bytes_to_github(release_obj: dict, data: bytes, asset_name: str, content_type: str = "application/octet-stream") -> str:
    headers = {
        "Authorization": f"Bearer {GITHUB_TOKEN}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "ECA-Ditto-Builder/1.0",
    }
    for asset in release_obj.get("assets", []):
        if asset.get("name") == asset_name:
            requests.delete(
                f"https://api.github.com/repos/{GITHUB_REPO}/releases/assets/{asset['id']}",
                headers=headers,
                timeout=30,
            )

    upload_base = str(release_obj.get("upload_url", "")).split("{")[0]
    last_err = None
    for attempt in range(1, 4):
        try:
            up = requests.post(
                f"{upload_base}?name={asset_name}",
                headers={
                    "Authorization": f"Bearer {GITHUB_TOKEN}",
                    "Accept": "application/vnd.github+json",
                    "Content-Type": content_type,
                    "User-Agent": "ECA-Ditto-Builder/1.0",
                },
                data=data,
                timeout=120,
            )
            up.raise_for_status()
            return str(up.json().get("browser_download_url", ""))
        except Exception as exc:
            last_err = exc
            print(f"Upload retry {attempt}/3 for {asset_name}: {exc}", file=sys.stderr)
            if attempt < 3:
                time.sleep(3 * attempt)
    raise last_err


def _keystream(secret: bytes, nonce: bytes, length: int) -> bytes:
    out = bytearray()
    counter = 0
    while len(out) < length:
        block = hashlib.sha256(secret + nonce + counter.to_bytes(4, "big")).digest()
        out.extend(block)
        counter += 1
    return bytes(out[:length])


def _encode_raw_txt_blob(en_txt: str, hi_txt: str, secret: str) -> bytes:
    """Compresses & encrypts raw EN+HI .txt into an opaque binary blob (ECA1) using BOT_API_SECRET."""
    key = hashlib.sha256((secret or "eca-fallback-key").encode("utf-8")).digest()
    payload = zlib.compress(
        json.dumps({"en": en_txt, "hi": hi_txt}, ensure_ascii=False).encode("utf-8"),
        level=9,
    )
    nonce = os.urandom(16)
    ks = _keystream(key, nonce, len(payload))
    ct = bytes(a ^ b for a, b in zip(payload, ks))
    tag = hmac.new(key, b"ECA1" + nonce + ct, hashlib.sha256).digest()[:16]
    return b"ECA1" + nonce + ct + tag


def _decode_raw_txt_blob(blob: bytes, secret: str) -> tuple[str, str]:
    """Verifies & decodes an ECA1 encrypted binary archive back to (en_txt, hi_txt)."""
    if not blob or len(blob) < 36 or blob[:4] != b"ECA1":
        raise ValueError("Invalid ECA1 encoded archive header")
    key = hashlib.sha256((secret or "eca-fallback-key").encode("utf-8")).digest()
    nonce = blob[4:20]
    tag = blob[-16:]
    ct = blob[20:-16]
    expected_tag = hmac.new(key, b"ECA1" + nonce + ct, hashlib.sha256).digest()[:16]
    if not hmac.compare_digest(tag, expected_tag):
        raise ValueError("ECA1 archive integrity check failed")
    ks = _keystream(key, nonce, len(ct))
    raw_json = zlib.decompress(bytes(a ^ b for a, b in zip(ct, ks))).decode("utf-8")
    obj = json.loads(raw_json)
    return str(obj.get("en") or ""), str(obj.get("hi") or "")


def _opaque_archive_name(program_id: str, test_id: str, secret: str) -> str:
    digest = hmac.new(
        (secret or "eca-fallback-key").encode("utf-8"),
        f"{program_id}:{test_id}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()[:12]
    return f"eca_s_{digest}.bin"


def fetch_encoded_raw_txt(archive_url: str, secret: str) -> tuple[str, str]:
    """Downloads and decodes the opaque .bin source archive from GitHub Releases."""
    try:
        headers = {"User-Agent": "ECA-Ditto-Builder/1.0"}
        if GITHUB_TOKEN:
            headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"
        r = requests.get(archive_url, headers=headers, timeout=45)
        r.raise_for_status()
        return _decode_raw_txt_blob(r.content, secret)
    except Exception as exc:
        print(f"fetch_encoded_raw_txt fallback ({archive_url}): {exc}", file=sys.stderr)
        return "", ""


def delete_old_github_assets(release_obj: dict, old_urls: list[str], keep_names: set[str]) -> None:
    if not old_urls:
        return
    old_names: set[str] = set()
    for u in old_urls:
        if not isinstance(u, str) or f"/releases/download/{RELEASE_TAG}/" not in u:
            continue
        fname = unquote(u.split("?")[0].rsplit("/", 1)[-1]).strip()
        if fname and fname not in keep_names:
            old_names.add(fname)
    if not old_names:
        return

    headers = {
        "Authorization": f"Bearer {GITHUB_TOKEN}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "ECA-Ditto-Builder/1.0",
    }
    for asset in release_obj.get("assets", []):
        aname = str(asset.get("name") or "")
        if aname in old_names and asset.get("id"):
            try:
                requests.delete(
                    f"https://api.github.com/repos/{GITHUB_REPO}/releases/assets/{asset['id']}",
                    headers=headers,
                    timeout=20,
                )
                print(f"Cleaned up superseded GitHub asset: {aname}")
            except Exception as exc:
                print(f"Warning: could not delete old asset {aname}: {exc}")


def build_cbt_quiz_payload(job: dict, merged: list) -> dict:
    meta = job.get("meta") or {}
    code_raw = str(meta.get("code") or job.get("testId") or "ECA-TEST").strip()
    existing_slug = str(job.get("linkedSmartQuizSlug") or "").strip()
    safe_slug = existing_slug or re.sub(r"[^a-z0-9]+", "-", f"ts-{code_raw}-{job.get('testId', '')}".lower()).strip("-")[:64]

    exam_tag_str = str(meta.get("examTag") or meta.get("exam_tag") or "").strip()
    is_bpsc_job = bool(job.get("hasFiveOptions")) or bool(re.search(r"\bbpsc\b", exam_tag_str, re.I))
    questions_json = []
    for idx, q in enumerate(merged, start=1):
        ans_letter = (q.answer or "a").strip().upper()
        if ans_letter not in (("A", "B", "C", "D", "E") if is_bpsc_job else ("A", "B", "C", "D")):
            ans_letter = "A"
        opt_e_en = (q.en_options.get("e") or q.hi_options.get("e") or "").strip()
        opt_e_hi = (q.hi_options.get("e") or q.en_options.get("e") or "").strip()
        opts_en_obj = {
            "A": (q.en_options.get("a") or q.hi_options.get("a") or "").strip(),
            "B": (q.en_options.get("b") or q.hi_options.get("b") or "").strip(),
            "C": (q.en_options.get("c") or q.hi_options.get("c") or "").strip(),
            "D": (q.en_options.get("d") or q.hi_options.get("d") or "").strip(),
        }
        opts_hi_obj = {
            "A": (q.hi_options.get("a") or q.en_options.get("a") or "").strip(),
            "B": (q.hi_options.get("b") or q.en_options.get("b") or "").strip(),
            "C": (q.hi_options.get("c") or q.en_options.get("c") or "").strip(),
            "D": (q.hi_options.get("d") or q.en_options.get("d") or "").strip(),
        }
        if is_bpsc_job:
            opts_en_obj["E"] = opt_e_en or "Not Attempted"
            opts_hi_obj["E"] = opt_e_hi or "प्रयास नहीं किया" 
        questions_json.append({
            "id": q.q_no or idx,
            "subject": str(meta.get("subject") or "General Studies"),
            "questionEn": (q.en_body or q.hi_body or "").strip(),
            "questionHi": (q.hi_body or q.en_body or "").strip(),
            "optionsEn": opts_en_obj,
            "optionsHi": opts_hi_obj,
            "correct": ans_letter,
            "explanationEn": (q.exp_en or q.exp_hi or "").strip(),
            "explanationHi": (q.exp_hi or q.exp_en or "").strip(),
        })

    total_q = max(1, len(questions_json))
    marks_val = float(meta.get("marks") or total_q)
    pos_marks = round(marks_val / total_q, 4)
    neg_frac = str(meta.get("negativeFraction") or "").strip().lower()
    if neg_frac in ("none", "0", "no"):
        neg_marks = 0.0
    elif neg_frac == "1/4":
        neg_marks = round(pos_marks / 4.0, 4)
    elif neg_frac == "1/3":
        neg_marks = round(pos_marks / 3.0, 4)
    elif meta.get("negativeMarks") is not None:
        neg_marks = float(meta.get("negativeMarks"))
    else:
        neg_marks = round(pos_marks / 3.0, 4)
    duration_min = int(meta.get("durationMinutes") or 120)

    return {
        "id": f"ts-cbt-{job.get('testId', safe_slug)}",
        "slug": safe_slug,
        "titleEn": str(meta.get("titleEn") or meta.get("subject") or code_raw),
        "titleHi": str(meta.get("titleHi") or meta.get("titleEn") or code_raw),
        "targetSection": "test_series",
        "commissionOrExam": str(meta.get("series_title") or "Paid Test Series"),
        "yearOrTag": code_raw,
        "pricingType": "free" if job.get("isDemoFree") else "paid",
        "priceInr": int(meta.get("priceInr") or 0),
        "publishMode": "live_now",
        "durationMinutes": duration_min,
        "positiveMarks": pos_marks,
        "negativeMarks": neg_marks,
        "sourceLang": "hi",
        "questions": questions_json,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }


def fetch_quiz_questions(slug: str) -> list[dict]:
    url = f"{WEBSITE_URL}/api/test-series-txt-build"
    last_err = None
    for attempt in range(1, 4):
        try:
            r = requests.get(url, params={"quizSlug": slug}, headers=_api_headers(), timeout=45)
            r.raise_for_status()
            qs = r.json().get("questions") or []
            if isinstance(qs, list):
                return qs
        except Exception as exc:
            last_err = exc
            print(f"Fetch quiz questions retry {attempt}/3 for {slug}: {exc}", file=sys.stderr)
            if attempt < 3:
                time.sleep(2 * attempt)
    if last_err:
        raise last_err
    return []


def report_job_result(payload: dict) -> None:
    url = f"{WEBSITE_URL}/api/test-series-txt-build"
    last_err = None
    for attempt in range(1, 4):
        try:
            r = requests.post(url, headers=_api_headers(), json=payload, timeout=60)
            r.raise_for_status()
            return
        except Exception as exc:
            last_err = exc
            print(f"Report job retry {attempt}/3: {exc}", file=sys.stderr)
            if attempt < 3:
                time.sleep(3 * attempt)
    raise last_err


_SWALLOWED_OPT_LINE_RE = re.compile(r"^\(([A-E])\)\s+(.+)$")


def _sanitize_cbt_question_for_rebuild(body: str, opts: dict[str, str], convert_match_fn) -> tuple[str, dict[str, str]]:
    """
    Heals legacy/pre-v199 CBT questions loaded from Supabase during Rebuild PDFs:
      1. Recovers swallowed uppercase MCQ options like '|  | (A) a-1, b-2, c-4, d-3 |' back into opts
         when a-d are missing/empty, and strips them from the question body.
      2. Collapses accidental 3+ cell pipe rows ('| List-I |  | List-II |' -> '| List-I | List-II |')
         so neither PDF nor CBT ever sees >2 columns.
      3. Converts unconverted List-I / List-II blocks into clean 2-column pipe tables.
    """
    if not body:
        return body, opts

    cleaned_lines: list[str] = []
    recovered: dict[str, str] = {}
    for raw_ln in body.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        s = raw_ln.strip()
        if s.startswith("|") and "|" in s[1:]:
            if all(ch in "|-: " for ch in s):
                continue
            parts = [c.strip() for c in s.strip("|").split("|")]
            non_empty = [p for p in parts if p]
            # Check if this pipe row is a swallowed MCQ option row: e.g. |  | (A) a-1, b-2, c-4, d-3 |
            if len(non_empty) == 1:
                m_opt = _SWALLOWED_OPT_LINE_RE.match(non_empty[0])
                if m_opt:
                    recovered[m_opt.group(1).lower()] = m_opt.group(2).strip()
                    continue
            # Normalize to strictly 2 columns
            if len(parts) > 2:
                if len(non_empty) == 2:
                    l_c, r_c = non_empty[0], non_empty[1]
                elif len(non_empty) == 1:
                    l_c, r_c = (parts[0], "") if parts[0] else ("", non_empty[0])
                elif len(non_empty) == 0:
                    continue
                else:
                    l_c, r_c = non_empty[0], " ".join(non_empty[1:])
                cleaned_lines.append(f"| {l_c} | {r_c} |")
            elif len(parts) == 2:
                cleaned_lines.append(f"| {parts[0]} | {parts[1]} |")
            else:
                cleaned_lines.append(s)
        else:
            # Also catch bare swallowed option lines if options a-d are empty
            m_bare = _SWALLOWED_OPT_LINE_RE.match(s)
            if m_bare and not any(str(opts.get(k) or "").strip() for k in ("a", "b", "c", "d")):
                recovered[m_bare.group(1).lower()] = m_bare.group(2).strip()
                continue
            cleaned_lines.append(raw_ln)

    new_opts = dict(opts)
    missing_core = not all(str(new_opts.get(k) or "").strip() for k in ("a", "b", "c", "d"))
    if missing_core and all(k in recovered for k in ("a", "b", "c", "d")):
        for k in ("a", "b", "c", "d"):
            if not str(new_opts.get(k) or "").strip():
                new_opts[k] = recovered[k]
        if "e" in recovered and "e" in new_opts and not str(new_opts.get("e") or "").strip():
            new_opts["e"] = recovered["e"]

    new_body = "\n".join(cleaned_lines).strip()
    if "|" not in new_body and re.search(r"(?:List|सूची)\s*[-–—:\s]?\s*(?:I|1|१)", new_body, re.I):
        try:
            new_body = convert_match_fn(new_body)
        except Exception:
            pass
    return new_body, new_opts


def process_job(job: dict, release_obj: dict) -> None:
    job_id = str(job.get("jobId") or "")
    program_id = str(job.get("programId") or "")
    test_id = str(job.get("testId") or "")
    en_txt = str(job.get("englishTxt") or "")
    hi_txt = str(job.get("hindiTxt") or "")
    meta_in = job.get("meta") or {}

    try:
        from app.parsers import parse_single_lang_test_txt, merge_hindi_english_tests, QuestionItem, _convert_match_lists_to_pipe_table
        from app.pdf_engine import build_test_question_paper_pdf, build_single_lang_question_paper_pdf, build_test_solution_pdf

        raw_txt_archive_url = str(job.get("rawTxtArchiveUrl") or "").strip()
        if not en_txt.strip() and not hi_txt.strip() and raw_txt_archive_url:
            print(f"[{job_id}] Downloading coded source archive from GitHub Releases for 100% fresh rebuild...")
            en_txt, hi_txt = fetch_encoded_raw_txt(raw_txt_archive_url, BOT_API_SECRET)
            if en_txt.strip() or hi_txt.strip():
                print(f"[{job_id}] Decoded original raw .txt (EN={len(en_txt)} chars, HI={len(hi_txt)} chars) — re-parsing from scratch with latest parser!")
        elif (en_txt.strip() or hi_txt.strip()):
            try:
                enc_blob = _encode_raw_txt_blob(en_txt, hi_txt, BOT_API_SECRET)
                arch_name = _opaque_archive_name(program_id, test_id, BOT_API_SECRET)
                raw_txt_archive_url = upload_bytes_to_github(release_obj, enc_blob, arch_name)
                print(f"[{job_id}] Saved coded source archive on GitHub Releases: {arch_name} ({len(enc_blob)/1024:.1f} KB, 0 KB in Supabase)")
            except Exception as arch_exc:
                print(f"[{job_id}] Warning: could not upload coded source archive: {arch_exc}", file=sys.stderr)

        cbt_questions = job.get("cbtQuestions")
        linked_slug = str(job.get("linkedSmartQuizSlug") or "").strip()
        if (not isinstance(cbt_questions, list) or len(cbt_questions) == 0) and linked_slug and not en_txt.strip() and not hi_txt.strip():
            print(f"[{job_id}] Loading questions on-demand for slug: {linked_slug}")
            cbt_questions = fetch_quiz_questions(linked_slug)
        has_five = bool(job.get("hasFiveOptions"))
        if isinstance(cbt_questions, list) and len(cbt_questions) > 0 and not en_txt.strip() and not hi_txt.strip():
            merged = []
            for idx, item in enumerate(cbt_questions, start=1):
                o_en = item.get("optionsEn") or {}
                o_hi = item.get("optionsHi") or {}
                en_opts = {
                    "a": str(o_en.get("A") or ""),
                    "b": str(o_en.get("B") or ""),
                    "c": str(o_en.get("C") or ""),
                    "d": str(o_en.get("D") or ""),
                }
                hi_opts = {
                    "a": str(o_hi.get("A") or ""),
                    "b": str(o_hi.get("B") or ""),
                    "c": str(o_hi.get("C") or ""),
                    "d": str(o_hi.get("D") or ""),
                }
                if has_five:
                    en_opts["e"] = str(o_en.get("E") or "Not Attempted")
                    hi_opts["e"] = str(o_hi.get("E") or "प्रयास नहीं किया")
                raw_hi_body = str(item.get("questionHi") or item.get("questionEn") or "")
                raw_en_body = str(item.get("questionEn") or item.get("questionHi") or "")
                clean_hi_body, clean_hi_opts = _sanitize_cbt_question_for_rebuild(raw_hi_body, hi_opts, _convert_match_lists_to_pipe_table)
                clean_en_body, clean_en_opts = _sanitize_cbt_question_for_rebuild(raw_en_body, en_opts, _convert_match_lists_to_pipe_table)
                merged.append(QuestionItem(
                    q_no=int(item.get("id") or idx),
                    hi_body=clean_hi_body,
                    hi_options=clean_hi_opts,
                    en_body=clean_en_body,
                    en_options=clean_en_opts,
                    answer=str(item.get("correct") or "A").strip().lower(),
                    exp_hi=str(item.get("explanationHi") or item.get("explanationEn") or ""),
                    exp_en=str(item.get("explanationEn") or item.get("explanationHi") or ""),
                ))
        else:
            en_qs = parse_single_lang_test_txt(en_txt) if en_txt.strip() else []
            hi_qs = parse_single_lang_test_txt(hi_txt) if hi_txt.strip() else []
            if not en_qs and not hi_qs:
                raise ValueError("Could not parse any questions from English or Hindi .txt files.")

            if hi_qs and en_qs:
                res = merge_hindi_english_tests(hi_qs, en_qs)
                merged = res[0] if isinstance(res, tuple) else res
            elif en_qs and not hi_qs:
                merged = [
                    QuestionItem(
                        q_no=q.q_no,
                        hi_body="",
                        hi_options={},
                        en_body=q.en_body or q.hi_body,
                        en_options=q.en_options or q.hi_options,
                        answer=q.answer,
                        exp_hi="",
                        exp_en=q.exp_en or q.exp_hi,
                    )
                    for q in en_qs
                ]
            else:
                merged = hi_qs

        if not merged:
            raise ValueError("Merged question list is empty.")

        # STRICT BPSC-ONLY 5-OPTION ENFORCEMENT (protects UPSC / UPPCS / other State PCS PDFs & Online CBT)
        _exam_tag_raw = str(meta_in.get("examTag") or meta_in.get("exam_tag") or "").strip()
        _is_bpsc_exam = bool(has_five) or bool(re.search(r"\bbpsc\b", _exam_tag_raw, re.I))
        if not _is_bpsc_exam:
            for _q in merged:
                if isinstance(_q.en_options, dict):
                    _q.en_options.pop("e", None)
                if isinstance(_q.hi_options, dict):
                    _q.hi_options.pop("e", None)

        meta = {
            "code": str(meta_in.get("code") or "ECA-TEST").strip(),
            "series_title": str(meta_in.get("series_title") or "ETERNAL CIVIL ACADEMY TEST SERIES").strip(),
            "subject": str(meta_in.get("subject") or meta_in.get("titleEn") or "General Studies").strip(),
            "titleEn": str(meta_in.get("titleEn") or "").strip(),
            "series": str(meta_in.get("series") or "A").strip(),
            "time": str(meta_in.get("time") or "2 Hours").strip(),
            "marks": str(meta_in.get("marks") or len(merged)).strip(),
            "negative_fraction": str(meta_in.get("negativeFraction") or meta_in.get("negative_fraction") or "1/3").strip(),
            "test_type": str(meta_in.get("testType") or meta_in.get("test_type") or "").strip(),
        }

        safe_code = re.sub(r"[^A-Za-z0-9_-]+", "_", meta["code"]).strip("_") or "ECA_TEST"
        rand_hex = secrets.token_hex(4)

        lang_mode = str(meta_in.get("languageMode") or "").strip().lower()
        if lang_mode not in ("bilingual", "hi_only", "en_only"):
            lang_mode = "bilingual"
        # Safety net: if only 1 .txt file was uploaded even in default bilingual mode, auto-use single-language mode
        if lang_mode == "bilingual" and not (isinstance(cbt_questions, list) and len(cbt_questions) > 0):
            if hi_txt.strip() and not en_txt.strip():
                lang_mode = "hi_only"
            elif en_txt.strip() and not hi_txt.strip():
                lang_mode = "en_only"

        with tempfile.TemporaryDirectory(prefix="eca_ditto_") as tmpdir:
            tdir = Path(tmpdir)
            qp_path = tdir / f"{safe_code}_Question_Paper_{rand_hex}.pdf"
            sol_hi_path = tdir / f"{safe_code}_Solution_Hindi_{rand_hex}.pdf"
            sol_en_path = tdir / f"{safe_code}_Solution_English_{rand_hex}.pdf"

            qp_url = ""
            sol_hi_url = ""
            sol_en_url = ""

            if lang_mode == "hi_only":
                print(f"[{job_id}] Building Hindi-Only 2-Column Question Paper PDF ({len(merged)} Qs, Marks={meta['marks']})...")
                build_single_lang_question_paper_pdf(merged, "hi", meta, qp_path)
                print(f"[{job_id}] Building Hindi Solution PDF...")
                build_test_solution_pdf(merged, "hi", meta, sol_hi_path)
                print(f"[{job_id}] Uploading 2 Hindi PDFs to GitHub Releases ({RELEASE_TAG})...")
                qp_url = upload_pdf_to_github(release_obj, qp_path, qp_path.name)
                sol_hi_url = upload_pdf_to_github(release_obj, sol_hi_path, sol_hi_path.name)
            elif lang_mode == "en_only":
                print(f"[{job_id}] Building English-Only 2-Column Question Paper PDF ({len(merged)} Qs, Marks={meta['marks']})...")
                build_single_lang_question_paper_pdf(merged, "en", meta, qp_path)
                print(f"[{job_id}] Building English Solution PDF...")
                build_test_solution_pdf(merged, "en", meta, sol_en_path)
                print(f"[{job_id}] Uploading 2 English PDFs to GitHub Releases ({RELEASE_TAG})...")
                qp_url = upload_pdf_to_github(release_obj, qp_path, qp_path.name)
                sol_en_url = upload_pdf_to_github(release_obj, sol_en_path, sol_en_path.name)
            else:
                print(f"[{job_id}] Building 100% Ditto Question Paper PDF ({len(merged)} Qs, Marks={meta['marks']})...")
                build_test_question_paper_pdf(merged, meta, qp_path)
                print(f"[{job_id}] Building Hindi Solution PDF...")
                build_test_solution_pdf(merged, "hi", meta, sol_hi_path)
                print(f"[{job_id}] Building English Solution PDF...")
                build_test_solution_pdf(merged, "en", meta, sol_en_path)
                print(f"[{job_id}] Uploading 3 PDFs to GitHub Releases ({RELEASE_TAG})...")
                qp_url = upload_pdf_to_github(release_obj, qp_path, qp_path.name)
                sol_hi_url = upload_pdf_to_github(release_obj, sol_hi_path, sol_hi_path.name)
                sol_en_url = upload_pdf_to_github(release_obj, sol_en_path, sol_en_path.name)

            cbt_quiz = build_cbt_quiz_payload(job, merged)
            cbt_quiz["languageMode"] = lang_mode
            cbt_quiz["sourceLang"] = "en" if lang_mode == "en_only" else "hi"
            cbt_quiz["questionPdfEnUrl"] = qp_url
            cbt_quiz["questionPdfHiUrl"] = qp_url
            if sol_en_url:
                cbt_quiz["solutionPdfEnUrl"] = sol_en_url
            if sol_hi_url:
                cbt_quiz["solutionPdfHiUrl"] = sol_hi_url
            cbt_quiz["pdfUrls"] = {
                "questionEn": qp_url,
                "questionHi": qp_url,
                "solutionEn": sol_en_url,
                "solutionHi": sol_hi_url,
            }

            report_job_result({
                "action": "complete_job",
                "jobId": job_id,
                "programId": program_id,
                "testId": test_id,
                "languageMode": lang_mode,
                "questionPdfUrl": qp_url,
                "solutionPdfHiUrl": sol_hi_url,
                "solutionPdfEnUrl": sol_en_url,
                "rawTxtArchiveUrl": raw_txt_archive_url,
                "totalQuestions": len(merged),
                "cbtQuiz": cbt_quiz,
            })

            # Keep previous GitHub Release assets intact so cached/open tabs never hit 404

            print(f"[{job_id}] SUCCESS: 3 Ditto PDFs + Live CBT synced!")
    except Exception as exc:
        print(f"[{job_id}] ERROR: {exc}", file=sys.stderr)
        try:
            report_job_result({
                "action": "complete_job",
                "jobId": job_id,
                "programId": program_id,
                "testId": test_id,
                "errorMessage": str(exc)[:300],
            })
        except Exception as rep_err:
            print(f"[{job_id}] Failed to report error: {rep_err}", file=sys.stderr)
        raise


def trigger_next_batch() -> None:
    """Ask website API (which holds GITHUB_PAT) to dispatch the next 6-test batch cleanly."""
    url = f"{WEBSITE_URL}/api/test-series-txt-build"
    for attempt in range(1, 4):
        try:
            r = requests.post(
                url,
                headers=_api_headers(),
                json={"action": "trigger_next_batch"},
                timeout=30,
            )
            r.raise_for_status()
            data = r.json()
            print(f"Auto-chained next batch: {data}")
            return
        except Exception as exc:
            print(f"Auto-chain retry {attempt}/3 failed: {exc}", file=sys.stderr)
            if attempt < 3:
                time.sleep(3 * attempt)


def run_job_in_isolated_subprocess(job: dict) -> bool:
    """Run 1 test in a fresh OS subprocess so 100% of WeasyPrint/Cairo RAM is freed after every test."""
    jid = str(job.get("jobId") or "").strip()
    program_id = str(job.get("programId") or "")
    test_id = str(job.get("testId") or "")
    per_job_timeout = int(os.getenv("PER_JOB_TIMEOUT_SECONDS", "420") or "420")

    cmd = [sys.executable, str(Path(__file__).resolve()), "--single-job-id", jid]
    try:
        proc = subprocess.run(cmd, timeout=per_job_timeout, check=False)
        if proc.returncode == 0:
            return True
        err_msg = f"Isolated worker exited with code {proc.returncode}"
    except subprocess.TimeoutExpired:
        err_msg = f"PDF build timed out after {per_job_timeout}s"
    except Exception as exc:
        err_msg = str(exc)[:250]

    print(f"[{jid}] Subprocess failure: {err_msg}", file=sys.stderr)
    # Safety net: if subprocess crashed/OOM'd before reporting error, report it now so queue doesn't stall
    try:
        still_pending = fetch_pending_jobs(jid)
        if still_pending:
            report_job_result({
                "action": "complete_job",
                "jobId": jid,
                "programId": program_id,
                "testId": test_id,
                "errorMessage": err_msg,
            })
    except Exception as rep_exc:
        print(f"[{jid}] Fallback error report failed: {rep_exc}", file=sys.stderr)
    return False


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check-only", action="store_true")
    parser.add_argument("--single-job-id", default="", help="Internal: execute exactly one job in this isolated process")
    args = parser.parse_args()

    if not BOT_API_SECRET:
        print("Missing BOT_API_SECRET", file=sys.stderr)
        sys.exit(1)

    # Child subprocess mode: execute exactly 1 job, then exit so OS reclaims 100% native RAM
    if args.single_job_id:
        if not GITHUB_TOKEN:
            print("Missing GITHUB_TOKEN", file=sys.stderr)
            sys.exit(1)
        single_jobs = fetch_pending_jobs(args.single_job_id)
        if not single_jobs:
            print(f"[{args.single_job_id}] Already completed or removed from queue.")
            return
        release_obj = ensure_github_release()
        process_job(single_jobs[0], release_obj)
        return

    job_id = os.getenv("JOB_ID", "").strip()
    jobs = fetch_pending_jobs(job_id)

    if args.check_only:
        print(f"PENDING_JOBS={len(jobs)}")
        print(f"NEEDS_WORK={'true' if jobs else 'false'}")
        return

    if not jobs:
        print("No pending Test Series Ditto PDF jobs.")
        return

    if not GITHUB_TOKEN:
        print("Missing GITHUB_TOKEN", file=sys.stderr)
        sys.exit(1)

    max_per_run = max(1, int(os.getenv("MAX_JOBS_PER_RUN", "6") or "6"))
    batch = jobs[:max_per_run] if not job_id else jobs
    remaining_after_batch = max(0, len(jobs) - len(batch))
    print(f"Queue size: {len(jobs)} | Processing batch of {len(batch)} in isolated subprocesses | Remaining for next run: {remaining_after_batch}")

    failures = 0
    for idx, job in enumerate(batch, start=1):
        print(f"=== [Batch {idx}/{len(batch)}] Isolated build for {job.get('jobId')} ===")
        ok = run_job_in_isolated_subprocess(job)
        if not ok:
            failures += 1

    # Check if more pending jobs remain (either from our batch split or newly queued while we ran)
    if not job_id:
        leftover = fetch_pending_jobs("")
        if leftover:
            print(f"{len(leftover)} pending job(s) remain in queue — auto-chaining next fresh GitHub Actions run...")
            trigger_next_batch()

    if failures and failures == len(batch):
        sys.exit(1)


if __name__ == "__main__":
    main()
