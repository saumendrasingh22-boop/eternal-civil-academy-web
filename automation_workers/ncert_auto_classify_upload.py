#!/usr/bin/env python3
"""
ETERNAL CIVIL ACADEMY — Pro NCERT 500+ Auto-Classifier, Deduplicator & GitHub Uploader (v2)
===========================================================================================
Handles 500+ mixed NCERT PDFs automatically:
  - Auto-removes DOUBLE & TRIPLE duplicates (SHA-256 exact hash + book-identity dedup)
  - Auto-separates OLD NCERT (RS Sharma, Satish Chandra, Bipan Chandra, Arjun Dev, Romila Thapar, etc.)
    vs NEW NCERT
  - Auto-detects Class (6–12), Subject (History, Geography, Polity, Economy, Science,
    Environment, Art & Culture, Sociology), and Medium (English / Hindi)
  - Reads official NCERT codes + filenames + first 5 pages of PDF text (via pypdf)
  - Saves `ncert_classification_report.csv` during --dry-run so you can inspect all books in Excel
  - Uploads directly to GitHub Releases (`NCERT_Books`) with 0 MB Supabase Storage
  - Auto-resumes if internet drops (saves checkpoint to Supabase every 15 books & skips already-uploaded assets)
"""

import csv
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

try:
    from pypdf import PdfReader  # type: ignore
except Exception:
    PdfReader = None

REPO_DEFAULT = "saumendrasingh22-boop/eternal-civil-academy-web"
RELEASE_TAG = "NCERT_Books"
STATE_KEY = "ncert_catalog_v1"

NCERT_CODE_MAP = {
    # Class 6
    "fess1": ("Class 6", "History", "en", "Our Pasts - I (History)"),
    "fhss1": ("Class 6", "History", "hi", "हमारे अतीत - I (इतिहास)"),
    "fess2": ("Class 6", "Geography", "en", "The Earth Our Habitat (Geography)"),
    "fhss2": ("Class 6", "Geography", "hi", "पृथ्वी हमारा आवास (भूगोल)"),
    "fess3": ("Class 6", "Polity", "en", "Social and Political Life - I (Polity)"),
    "fhss3": ("Class 6", "Polity", "hi", "सामाजिक एवं राजनीतिक जीवन - I (राजनीति)"),
    "fesc1": ("Class 6", "Science", "en", "Science - Class 6"),
    "fhsc1": ("Class 6", "Science", "hi", "विज्ञान - कक्षा 6"),
    "fees1": ("Class 6", "History", "en", "Exploring Society: India and Beyond"),
    "fhes1": ("Class 6", "History", "hi", "समाज का अध्ययन: भारत और उसके आगे"),
    # Class 7
    "gess1": ("Class 7", "History", "en", "Our Pasts - II (History)"),
    "ghss1": ("Class 7", "History", "hi", "हमारे अतीत - II (इतिहास)"),
    "gess2": ("Class 7", "Geography", "en", "Our Environment (Geography)"),
    "ghss2": ("Class 7", "Geography", "hi", "हमारा पर्यावरण (भूगोल)"),
    "gess3": ("Class 7", "Polity", "en", "Social and Political Life - II (Polity)"),
    "ghss3": ("Class 7", "Polity", "hi", "सामाजिक एवं राजनीतिक जीवन - II (राजनीति)"),
    "gesc1": ("Class 7", "Science", "en", "Science - Class 7"),
    "ghsc1": ("Class 7", "Science", "hi", "विज्ञान - कक्षा 7"),
    # Class 8
    "hess1": ("Class 8", "History", "en", "Our Pasts - III (History)"),
    "hhss1": ("Class 8", "History", "hi", "हमारे अतीत - III (इतिहास)"),
    "hess2": ("Class 8", "Geography", "en", "Resources and Development (Geography)"),
    "hhss2": ("Class 8", "Geography", "hi", "संसाधन एवं विकास (भूगोल)"),
    "hess3": ("Class 8", "Polity", "en", "Social and Political Life - III (Polity)"),
    "hhss3": ("Class 8", "Polity", "hi", "सामाजिक एवं राजनीतिक जीवन - III (राजनीति)"),
    "hesc1": ("Class 8", "Science", "en", "Science - Class 8"),
    "hhsc1": ("Class 8", "Science", "hi", "विज्ञान - कक्षा 8"),
    # Class 9
    "iess1": ("Class 9", "Geography", "en", "Contemporary India - I (Geography)"),
    "ihss1": ("Class 9", "Geography", "hi", "समकालीन भारत - I (भूगोल)"),
    "iess2": ("Class 9", "Economy", "en", "Economics - Class 9"),
    "ihss2": ("Class 9", "Economy", "hi", "अर्थशास्त्र - कक्षा 9"),
    "iess3": ("Class 9", "History", "en", "India and the Contemporary World - I (History)"),
    "ihss3": ("Class 9", "History", "hi", "भारत और समकालीन विश्व - I (इतिहास)"),
    "iess4": ("Class 9", "Polity", "en", "Democratic Politics - I (Polity)"),
    "ihss4": ("Class 9", "Polity", "hi", "लोकतांत्रिक राजनीति - I (राजनीति)"),
    "iesc1": ("Class 9", "Science", "en", "Science - Class 9"),
    "ihsc1": ("Class 9", "Science", "hi", "विज्ञान - कक्षा 9"),
    # Class 10
    "jess1": ("Class 10", "Geography", "en", "Contemporary India - II (Geography)"),
    "jhss1": ("Class 10", "Geography", "hi", "समकालीन भारत - II (भूगोल)"),
    "jess2": ("Class 10", "Economy", "en", "Understanding Economic Development (Economy)"),
    "jhss2": ("Class 10", "Economy", "hi", "आर्थिक विकास की समझ (अर्थशास्त्र)"),
    "jess3": ("Class 10", "History", "en", "India and the Contemporary World - II (History)"),
    "jhss3": ("Class 10", "History", "hi", "भारत और समकालीन विश्व - II (इतिहास)"),
    "jess4": ("Class 10", "Polity", "en", "Democratic Politics - II (Polity)"),
    "jhss4": ("Class 10", "Polity", "hi", "लोकतांत्रिक राजनीति - II (राजनीति)"),
    "jesc1": ("Class 10", "Science", "en", "Science - Class 10"),
    "jhsc1": ("Class 10", "Science", "hi", "विज्ञान - कक्षा 10"),
    # Class 11
    "kehs1": ("Class 11", "History", "en", "Themes in World History"),
    "khhs1": ("Class 11", "History", "hi", "विश्व इतिहास के कुछ विषय"),
    "kegy1": ("Class 11", "Geography", "en", "Fundamentals of Physical Geography"),
    "khgy1": ("Class 11", "Geography", "hi", "भौतिक भूगोल के मूल सिद्धांत"),
    "kegy2": ("Class 11", "Geography", "en", "India: Physical Environment"),
    "khgy2": ("Class 11", "Geography", "hi", "भारत: भौतिक पर्यावरण"),
    "keps1": ("Class 11", "Polity", "en", "Political Theory"),
    "khps1": ("Class 11", "Polity", "hi", "राजनीतिक सिद्धांत"),
    "keps2": ("Class 11", "Polity", "en", "Indian Constitution at Work"),
    "khps2": ("Class 11", "Polity", "hi", "भारत का संविधान: सिद्धांत और व्यवहार"),
    "keec1": ("Class 11", "Economy", "en", "Indian Economic Development"),
    "khec1": ("Class 11", "Economy", "hi", "भारतीय अर्थव्यवस्था का विकास"),
    "kefa1": ("Class 11", "Art & Culture", "en", "An Introduction to Indian Art - Part I"),
    "khfa1": ("Class 11", "Art & Culture", "hi", "भारतीय कला का परिचय - भाग 1"),
    "kesy1": ("Class 11", "Sociology", "en", "Introducing Sociology"),
    "khsy1": ("Class 11", "Sociology", "hi", "समाजशास्त्र परिचय"),
    "kesy2": ("Class 11", "Sociology", "en", "Understanding Society"),
    "khsy2": ("Class 11", "Sociology", "hi", "समाज का बोध"),
    "kebo1": ("Class 11", "Science", "en", "Biology - Class 11"),
    "khbo1": ("Class 11", "Science", "hi", "जीव विज्ञान - कक्षा 11"),
    # Class 12
    "lehs1": ("Class 12", "History", "en", "Themes in Indian History - Part I"),
    "lhhs1": ("Class 12", "History", "hi", "भारतीय इतिहास के कुछ विषय - भाग 1"),
    "lehs2": ("Class 12", "History", "en", "Themes in Indian History - Part II"),
    "lhhs2": ("Class 12", "History", "hi", "भारतीय इतिहास के कुछ विषय - भाग 2"),
    "lehs3": ("Class 12", "History", "en", "Themes in Indian History - Part III"),
    "lhhs3": ("Class 12", "History", "hi", "भारतीय इतिहास के कुछ विषय - भाग 3"),
    "legy1": ("Class 12", "Geography", "en", "Fundamentals of Human Geography"),
    "lhgy1": ("Class 12", "Geography", "hi", "मानव भूगोल के मूल सिद्धांत"),
    "legy2": ("Class 12", "Geography", "en", "India: People and Economy"),
    "lhgy2": ("Class 12", "Geography", "hi", "भारत: लोग और अर्थव्यवस्था"),
    "leps1": ("Class 12", "Polity", "en", "Contemporary World Politics"),
    "lhps1": ("Class 12", "Polity", "hi", "समकालीन विश्व राजनीति"),
    "leps2": ("Class 12", "Polity", "en", "Politics in India Since Independence"),
    "lhps2": ("Class 12", "Polity", "hi", "स्वतंत्र भारत में राजनीति"),
    "leec1": ("Class 12", "Economy", "en", "Introductory Microeconomics"),
    "lhec1": ("Class 12", "Economy", "hi", "व्यष्टि अर्थशास्त्र: एक परिचय"),
    "leec2": ("Class 12", "Economy", "en", "Introductory Macroeconomics"),
    "lhec2": ("Class 12", "Economy", "hi", "समष्टि अर्थशास्त्र: एक परिचय"),
    "lebo1": ("Class 12", "Environment", "en", "Biology & Ecology - Class 12"),
    "lhbo1": ("Class 12", "Environment", "hi", "जीव विज्ञान एवं पारिस्थितिकी - कक्षा 12"),
    "lesy1": ("Class 12", "Sociology", "en", "Indian Society"),
    "lhsy1": ("Class 12", "Sociology", "hi", "भारतीय समाज"),
    "lesy2": ("Class 12", "Sociology", "en", "Social Change and Development in India"),
    "lhsy2": ("Class 12", "Sociology", "hi", "भारत में सामाजिक परिवर्तन एवं विकास"),
    "lefa1": ("Class 12", "Art & Culture", "en", "An Introduction to Indian Art - Part II"),
    "lhfa1": ("Class 12", "Art & Culture", "hi", "भारतीय कला का परिचय - भाग 2"),
}

ROMAN_CLASS_MAP = {
    "vi": "Class 6", "vii": "Class 7", "viii": "Class 8",
    "ix": "Class 9", "x": "Class 10", "xi": "Class 11", "xii": "Class 12",
}

OLD_NCERT_PATTERNS = [
    r"\bold\s*ncert\b",
    r"\bold\b.*\b(history|geography|polity|economy|science|ancient|medieval|modern)\b",
    r"\br\.?\s*s\.?\s*sharma\b",
    r"\bram\s*sharan\s*sharma\b",
    r"\bsatish\s*chandra\b",
    r"\bbipan\s*chandra\b",
    r"\barjun\s*dev\b",
    r"\bromila\s*thapar\b",
    r"\bmakhan\s*lal\b",
    r"\bmeenakshi\s*jain\b",
    r"\bstory\s*of\s*civilization\b",
    r"\bancient\s*india\b",
    r"\bmedieval\s*india\b",
    r"\bmodern\s*india\b",
    r"पुरानी\s*(एनसीईआरटी|ncert)",
    r"राम\s*शरण\s*शर्मा",
    r"सतीश\s*चंद्र",
    r"बिपिन\s*चंद्र",
    r"प्राचीन\s*भारत",
    r"मध्यकालीन\s*भारत",
    r"आधुनिक\s*भारत",
]

SUBJECT_PATTERNS = [
    ("Art & Culture", [r"\bfine\s*art", r"\bindian\s*art", r"\bart\s*(&|and)\s*culture", r"\bkala\b", r"कला\s*का\s*परिचय", r"ललित\s*कला", r"हस्तकला"]),
    ("Sociology", [r"\bsociolog", r"\bsamajshastra\b", r"indian\s*society", r"understanding\s*society", r"समाजशास्त्र", r"भारतीय\s*समाज"]),
    ("Environment", [r"\benvironment", r"\becolog", r"\bbiodiversity", r"\bparyavaran\b", r"पर्यावरण", r"पारिस्थितिकी"]),
    ("Mathematics", [r"\bmath(?:ematics|s)?\b", r"\bganit\b", r"गणित"]),
    ("History", [r"\bhistor", r"\bitihas\b", r"our\s*pasts?", r"themes\s*in.*history", r"contemporary\s*world", r"ancient\s*india", r"medieval\s*india", r"modern\s*india", r"r\.?\s*s\.?\s*sharma", r"satish\s*chandra", r"bipan\s*chandra", r"arjun\s*dev", r"romila\s*thapar", r"इतिहास", r"हमारे\s*अतीत", r"प्राचीन\s*भारत", r"मध्यकालीन\s*भारत", r"आधुनिक\s*भारत"]),
    ("Geography", [r"\bgeograph", r"\bbhugol\b", r"prayogatmak", r"earth.*habitat", r"resources.*development", r"contemporary\s*india", r"physical\s*geography", r"physical\s*environment", r"human\s*geography", r"people\s*and\s*economy", r"भूगोल", r"पृथ्वी", r"समकालीन\s*भारत", r"संसाधन\s*एवं\s*विकास"]),
    ("Polity", [r"\bpolit", r"\bcivics", r"\brajniti", r"\bsamvidhan", r"\bswatantra", r"\bnagrik\b", r"constitution", r"democratic\s*politics", r"social\s*and\s*political", r"राजनीति", r"राजव्यवस्था", r"संविधान", r"लोकतांत्रिक"]),
    ("Economy", [r"\beconom", r"\barthshastra\b", r"\barthashastra\b", r"\barthvyavastha\b", r"microeconom", r"macroeconom", r"अर्थशास्त्र", r"अर्थव्यवस्था", r"आर्थिक\s*विकास"]),
    ("Science", [r"\bscience", r"\bvigyan\b", r"\bphysics", r"\bchemistry", r"\bbiology", r"विज्ञान", r"भौतिकी", r"रसायन", r"जीव\s*विज्ञान"]),
]


def load_env_file():
    for fname in [".env.local", ".env"]:
        p = Path.cwd() / fname
        if not p.exists():
            continue
        for line in p.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and v and not os.environ.get(k):
                os.environ[k] = v


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def extract_pdf_head_text(pdf_path: Path) -> tuple[str, int]:
    if PdfReader is None:
        return "", 0
    try:
        reader = PdfReader(str(pdf_path))
        pages_count = len(reader.pages)
        chunks = []
        if reader.metadata and reader.metadata.title:
            chunks.append(str(reader.metadata.title))
        for page in reader.pages[:5]:
            try:
                t = page.extract_text() or ""
                if t:
                    chunks.append(t[:1200])
            except Exception:
                continue
        return "\n".join(chunks), pages_count
    except Exception:
        return "", 0


def detect_class(text: str) -> str:
    # 0. Combined multi-class compilations (e.g. "6th to 12th", "6 to 10", "Class 11 12", "11th & 12th")
    if re.search(r"\b(?:6|7|8|9|10|11)(?:th)?\s*(?:to|-)\s*(?:10|11|12)(?:th)?\b", text, re.I):
        return "Combined"
    if re.search(r"\bclass\s*11\s*(?:&|and|\s)\s*12\b", text, re.I):
        return "Combined"
    # 1. Explicit ordinal like "6th", "7th", "8th", "9th", "10th", "11th", "12th"
    m_ord = re.search(r"\b(1[0-2]|[6-9])(?:th)\b", text, re.I)
    if m_ord:
        return f"Class {m_ord.group(1)}"
    # 2. Explicit "Class 6..12" / "कक्षा 6..12"
    m = re.search(r"(?:class|std|standard|grade|कक्षा)\s*[-:.]?\s*(1[0-2]|[6-9])\b", text, re.I)
    if m:
        return f"Class {m.group(1)}"
    m2 = re.search(r"\b(1[0-2]|[6-9])(?:th)?\s*(?:class|std|ncert|कक्षा)\b", text, re.I)
    if m2:
        return f"Class {m2.group(1)}"
    # 3. Roman numerals (Class VI .. XII)
    m3 = re.search(r"(?:class|कक्षा)\s*[-:.]?\s*(xii|xi|x|ix|viii|vii|vi)\b", text, re.I)
    if m3:
        return ROMAN_CLASS_MAP.get(m3.group(1).lower(), "General")
    # 4. Famous Old NCERT authors with fixed classes
    if re.search(r"r\.?\s*s\.?\s*sharma|ram\s*sharan\s*sharma|satish\s*chandra|ancient\s*india|medieval\s*india", text, re.I):
        return "Class 11"
    if re.search(r"bipan\s*chandra|modern\s*india", text, re.I):
        return "Class 12"
    # 5. Standalone 6..12 in filename
    m4 = re.search(r"(?:^|[\s_\-])(1[0-2]|[6-9])(?:[\s_\-]|$)", text)
    if m4:
        return f"Class {m4.group(1)}"
    return "General"


def detect_subject(text: str) -> str:
    for subject, patterns in SUBJECT_PATTERNS:
        for pat in patterns:
            if re.search(pat, text, re.I):
                return subject
    return "General"


def detect_edition(text: str) -> str:
    for pat in OLD_NCERT_PATTERNS:
        if re.search(pat, text, re.I):
            return "Old NCERT"
    return "New NCERT"


def detect_medium(hint: str, head_text: str) -> str:
    low = " " + hint.lower() + " "
    hinglish_hi = [
        "hindi", "हिन्दी", "हिंदी", " hi ", "bhugol", "prayogatmak", "karya",
        "swatantra", "itihas", "vigyan", "rajniti", "samvidhan", "arthshastra",
        "arthashastra", "samajshastra", "ganit", "bhautiki", "rasayan", "paryavaran"
    ]
    if any(tok in low for tok in hinglish_hi):
        return "hi"
    if any(tok in low for tok in ["english", " eng ", " en "]):
        return "en"
    devanagari_count = len(re.findall(r"[\u0900-\u097F]", hint + " " + head_text))
    if devanagari_count >= 12:
        return "hi"
    return "en"


def clean_title_from_filename(stem: str, cls: str, subject: str, edition: str) -> str:
    s = re.sub(r"\.pdf\b.*$", "", stem, flags=re.I)
    s = re.sub(r"[_\-]+", " ", s).strip()
    s = re.sub(r"\s*\(\d+\)\s*", " ", s)
    s = re.sub(r"\bcopy\b", "", s, flags=re.I)
    s = re.sub(r"\s+", " ", s).strip()
    if len(s) < 4 or re.fullmatch(r"[a-z]{4}\d+", s.lower()):
        return f"{subject} — {cls} ({edition})"
    return s[:95]


def normalize_dedup_key(cls: str, subj: str, med: str, edition: str, title: str, code: str) -> str:
    if code:
        return f"code:{code}:{edition}"
    norm_title = re.sub(r"[^a-z0-9\u0900-\u097F]+", "", title.lower())
    return f"{cls}|{subj}|{med}|{edition}|{norm_title}"


def classify_pdf(pdf_path: Path) -> dict:
    stem = pdf_path.stem
    low_stem = stem.lower()
    parent_chain = " ".join(p.name for p in list(pdf_path.parents)[:2])
    path_hint = re.sub(r"[_\-]+", " ", f"{parent_chain} {stem}")

    code_match = re.search(r"\b([fghijkl][eh][a-z]{2}\d)\b", low_stem)
    if not code_match:
        code_match = re.match(r"^([fghijkl][eh][a-z]{2}\d)", low_stem)
    if code_match:
        code = code_match.group(1)
        if code in NCERT_CODE_MAP:
            cls, subj, med, title = NCERT_CODE_MAP[code]
            edition = detect_edition(path_hint)
            return {
                "className": cls,
                "subject": subj,
                "medium": med,
                "edition": edition,
                "title": title,
                "sourceCode": code,
                "pages": 0,
            }

    cls = detect_class(path_hint)
    subj = detect_subject(path_hint)
    edition = detect_edition(path_hint)
    head_text = ""
    pages = 0

    if cls == "General" or subj == "General" or edition == "New NCERT":
        head_text, pages = extract_pdf_head_text(pdf_path)
        combined = f"{path_hint}\n{head_text}"
        if cls == "General":
            cls = detect_class(combined)
        if subj == "General":
            subj = detect_subject(combined)
        if edition == "New NCERT":
            edition = detect_edition(combined)

    med = detect_medium(path_hint, head_text)
    title = clean_title_from_filename(stem, cls, subj, edition)
    return {
        "className": cls,
        "subject": subj,
        "medium": med,
        "edition": edition,
        "title": title,
        "sourceCode": "",
        "pages": pages,
    }


def gh_request(url: str, token: str, method="GET", data=None, content_type="application/json"):
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "User-Agent": "ECA-NCERT-Uploader/2.0",
    }
    if data is not None:
        headers["Content-Type"] = content_type
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=240) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get_or_create_release(repo: str, token: str) -> dict:
    try:
        return gh_request(f"https://api.github.com/repos/{repo}/releases/tags/{RELEASE_TAG}", token)
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        payload = json.dumps({
            "tag_name": RELEASE_TAG,
            "name": "ECA NCERT Full Books Library (Old & New)",
            "draft": False,
            "prerelease": False,
        }).encode("utf-8")
        return gh_request(f"https://api.github.com/repos/{repo}/releases", token, method="POST", data=payload)


def upload_asset(upload_base: str, token: str, asset_name: str, pdf_path: Path) -> str:
    url = f"{upload_base}?name={urllib.parse.quote(asset_name)}"
    raw = pdf_path.read_bytes()
    res = gh_request(url, token, method="POST", data=raw, content_type="application/pdf")
    return str(res.get("browser_download_url") or "")


def sync_to_supabase(supabase_url: str, service_key: str, new_items: list):
    base = supabase_url.rstrip("/")
    headers = {
        "apikey": service_key,
        "Authorization": f"Bearer {service_key}",
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates",
    }
    existing = []
    try:
        get_url = f"{base}/rest/v1/site_cms_state?state_key=eq.{STATE_KEY}&select=state_value"
        req = urllib.request.Request(get_url, headers=headers, method="GET")
        with urllib.request.urlopen(req, timeout=30) as resp:
            rows = json.loads(resp.read().decode("utf-8"))
            if rows and isinstance(rows[0].get("state_value"), list):
                existing = rows[0]["state_value"]
    except Exception:
        existing = []

    by_id = {str(x.get("id")): x for x in existing if isinstance(x, dict) and x.get("id")}
    for item in new_items:
        by_id[item["id"]] = item

    merged = sorted(
        by_id.values(),
        key=lambda x: (
            str(x.get("subject", "")),
            int(re.sub(r"\D", "", str(x.get("className", "99"))) or "99"),
            str(x.get("edition", "New NCERT")),
            str(x.get("medium", "")),
            str(x.get("title", "")),
        ),
    )

    payload = json.dumps([{
        "state_key": STATE_KEY,
        "state_value": merged,
    }]).encode("utf-8")
    post_url = f"{base}/rest/v1/site_cms_state?on_conflict=state_key"
    req = urllib.request.Request(post_url, data=payload, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=30) as resp:
        resp.read()
    return len(merged)


def main():
    load_env_file()
    if len(sys.argv) < 2:
        print('Usage: python automation_workers\\ncert_auto_classify_upload.py "E:\\NCERT_ALL" [--dry-run]')
        sys.exit(1)

    folder = Path(sys.argv[1]).expanduser().resolve()
    dry_run = "--dry-run" in sys.argv[2:]
    if not folder.exists() or not folder.is_dir():
        print(f"ERROR: Folder not found: {folder}")
        sys.exit(1)

    pdfs = sorted(folder.rglob("*.pdf"))
    if not pdfs:
        print(f"No .pdf files found inside: {folder}")
        sys.exit(1)

    print(f"\nScanning {len(pdfs)} PDFs in {folder} (deduplicating + classifying Old/New + Hindi/English)...")
    if PdfReader is None:
        print("TIP: Run `pip install pypdf` once so I can also read inside generic PDFs!\n")

    seen_hashes = {}
    seen_logical = {}
    unique_books = []
    skipped_dups = []

    for p in pdfs:
        size_bytes = p.stat().st_size
        if size_bytes < 1024:
            skipped_dups.append((str(p), "Empty/corrupt (<1 KB)"))
            continue

        file_hash = sha256_file(p)
        if file_hash in seen_hashes:
            skipped_dups.append((str(p), f"Exact duplicate of {seen_hashes[file_hash]}"))
            continue
        seen_hashes[file_hash] = p.name

        info = classify_pdf(p)
        info["path"] = p
        info["sizeMb"] = round(size_bytes / (1024 * 1024), 2)
        info["sha12"] = file_hash[:12]

        logical_key = normalize_dedup_key(
            info["className"], info["subject"], info["medium"], info["edition"], info["title"], info["sourceCode"]
        )
        if logical_key in seen_logical:
            prev_idx = seen_logical[logical_key]
            prev = unique_books[prev_idx]
            # Keep the larger/more complete file if same book appears twice
            if info["sizeMb"] > prev["sizeMb"] and info["sizeMb"] <= 150:
                skipped_dups.append((str(prev["path"]), f"Smaller duplicate replaced by {p.name}"))
                unique_books[prev_idx] = info
            else:
                skipped_dups.append((str(p), f"Duplicate book of {prev['path'].name}"))
            continue

        seen_logical[logical_key] = len(unique_books)
        unique_books.append(info)

    # Save CSV review report
    report_path = Path.cwd() / "ncert_classification_report.csv"
    with report_path.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["Status", "Class", "Subject", "Edition", "Medium", "Size_MB", "Title", "FilePath"])
        for b in unique_books:
            w.writerow(["UNIQUE", b["className"], b["subject"], b["edition"], b["medium"].upper(), b["sizeMb"], b["title"], str(b["path"])])
        for dup_path, reason in skipped_dups:
            w.writerow(["SKIPPED_DUPLICATE", "", "", "", "", "", reason, dup_path])

    old_cnt = sum(1 for b in unique_books if b["edition"] == "Old NCERT")
    new_cnt = sum(1 for b in unique_books if b["edition"] == "New NCERT")
    hi_cnt = sum(1 for b in unique_books if b["medium"] == "hi")
    en_cnt = sum(1 for b in unique_books if b["medium"] == "en")
    gen_cnt = sum(1 for b in unique_books if b["className"] == "General" or b["subject"] == "General")

    print("\n================ CLASSIFICATION & DEDUP SUMMARY ================")
    print(f"Total PDFs scanned        : {len(pdfs)}")
    print(f"Double/Triple dups skipped: {len(skipped_dups)}")
    print(f"Unique NCERT books kept   : {len(unique_books)}")
    print(f"  -> New NCERT: {new_cnt} | Old NCERT: {old_cnt}")
    print(f"  -> English  : {en_cnt}  | Hindi    : {hi_cnt}")
    print(f"  -> Needs review (General): {gen_cnt}")
    print(f"Full Excel report saved   : {report_path}")
    print("================================================================\n")

    for idx, b in enumerate(unique_books[:40], 1):
        print(f"{idx:<3} {b['className']:<8} {b['subject']:<13} {b['edition']:<9} {b['medium'].upper():<3} {b['sizeMb']:<6}M {b['title'][:40]}")
    if len(unique_books) > 40:
        print(f"... and {len(unique_books) - 40} more unique books (open ncert_classification_report.csv to see all).")

    if dry_run:
        print("\n[DRY-RUN COMPLETE] Review ncert_classification_report.csv, then run without --dry-run to upload!")
        return

    gh_token = (os.environ.get("GITHUB_PAT") or os.environ.get("GITHUB_TOKEN") or "").strip()
    if not gh_token:
        gh_token = input("\nEnter your GITHUB_PAT: ").strip()
    repo = (os.environ.get("GITHUB_REPO") or REPO_DEFAULT).strip()

    sb_url = (os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or "").strip()
    sb_key = (os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if not sb_url:
        sb_url = input("Enter NEXT_PUBLIC_SUPABASE_URL: ").strip()
    if not sb_key:
        sb_key = input("Enter SUPABASE_SERVICE_ROLE_KEY: ").strip()

    print(f"\nConnecting to GitHub Release `{RELEASE_TAG}` on {repo}...")
    rel = get_or_create_release(repo, gh_token)
    upload_base = str(rel.get("upload_url") or "").split("{")[0]
    existing_assets = {a["name"]: a["browser_download_url"] for a in rel.get("assets", [])}

    catalog_entries = []
    for idx, item in enumerate(unique_books, 1):
        p: Path = item["path"]
        cls_slug = re.sub(r"[^a-zA-Z0-9]+", "", item["className"])
        subj_slug = re.sub(r"[^a-zA-Z0-9]+", "", item["subject"])
        ed_slug = "OLD" if item["edition"] == "Old NCERT" else "NEW"
        base_slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", p.stem)[:45]
        asset_name = f"NCERT_{ed_slug}_{cls_slug}_{subj_slug}_{item['medium'].upper()}_{base_slug}_{item['sha12'][:6]}.pdf"

        if asset_name in existing_assets:
            url = existing_assets[asset_name]
            print(f"[{idx}/{len(unique_books)}] Already on GitHub: {asset_name}")
        else:
            print(f"[{idx}/{len(unique_books)}] Uploading ({item['sizeMb']} MB): {asset_name} ...")
            try:
                url = upload_asset(upload_base, gh_token, asset_name, p)
            except Exception as e:
                print(f"  !! Upload failed for {p.name}: {e} (will continue with next)")
                continue

        book_id = re.sub(r"[^a-z0-9]+", "-", asset_name.lower()).strip("-")
        catalog_entries.append({
            "id": book_id,
            "className": item["className"],
            "subject": item["subject"],
            "edition": item["edition"],
            "medium": item["medium"],
            "title": item["title"],
            "pdfUrl": url,
            "sizeMb": item["sizeMb"],
            "fileName": asset_name,
        })

        # Checkpoint sync every 15 books so progress is never lost
        if idx % 15 == 0:
            total = sync_to_supabase(sb_url, sb_key, catalog_entries)
            print(f"  [Checkpoint Saved] {total} NCERT books live on website so far...")

    total = sync_to_supabase(sb_url, sb_key, catalog_entries)
    print(f"\nALL DONE! {total} unique NCERT books (Old + New, Hindi + English) are LIVE on eternalcivilacademy.com!")


if __name__ == "__main__":
    main()
