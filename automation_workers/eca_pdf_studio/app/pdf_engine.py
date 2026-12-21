import base64
import html
import io
import logging
import re
import tempfile
from pathlib import Path
from PIL import Image
from pypdf import PdfReader, PdfWriter
from weasyprint import HTML

import app.config as _cfg
from app.config import (
    ACADEMY_NAME,
    ASSETS_DIR,
    CHUNK_SIZE_QUESTIONS,
    COPYRIGHT_TEXT,
    LOGO_PATH,
    MOBILE_NUMBERS,
    TELEGRAM_URL,
    TMP_DIR,
    WATERMARK_OPACITY_SETTING,
    WEBSITE_URL,
    WHATSAPP_NUMBER,
)

EMAIL_ADDRESS: str = getattr(_cfg, "EMAIL_ADDRESS", "eternalcivilacademy@gmail.com")
QR_PATH: Path = getattr(_cfg, "QR_PATH", ASSETS_DIR / "telegram_qr.png")
_FOOTER_MOBILES: str = ", ".join(
    [n.strip() for n in MOBILE_NUMBERS.split(",") if n.strip()][:2]
)
from app.parsers import NotesChapter, QuestionItem

logger = logging.getLogger(__name__)

_ASSET_CACHE: dict[str, str] = {}

# Clean inline SVG Telegram icon (100% vector, zero external fetch, works offline & on Render)
_TELEGRAM_SVG_URI = (
    "data:image/svg+xml;base64,"
    + base64.b64encode(
        b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
        b'<circle cx="12" cy="12" r="12" fill="#229ED9"/>'
        b'<path fill="#FFFFFF" d="M5.4 11.8l11.6-4.5c.5-.2 1 .1.8.9l-2 9.3c-.1.6-.5.8-1.1.5l-3-2.2-1.4 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5.1c.2-.2-.1-.3-.4-.1l-6.9 4.4-3-.9c-.6-.2-.6-.6.2-.9z"/>'
        b"</svg>"
    ).decode("ascii")
)


def _to_english_meta_value(val: str) -> str:
    """Converts common Hindi default metadata strings to clean English for English pages."""
    if not val:
        return ""
    s = val.strip()
    replacements = [
        ("सामान्य अध्ययन–I", "GENERAL STUDIES–I"),
        ("सामान्य अध्ययन-I", "GENERAL STUDIES–I"),
        ("सामान्य अध्ययन–II", "GENERAL STUDIES–II"),
        ("सामान्य अध्ययन-II", "GENERAL STUDIES–II"),
        ("सामान्य अध्ययन (GS)", "GENERAL STUDIES (GS)"),
        ("सामान्य अध्ययन", "GENERAL STUDIES"),
        ("सीसैट", "CSAT"),
        ("घंटे", "Hours"),
        ("घंटा", "Hour"),
        ("मिनट", "Minutes"),
    ]
    for hi_k, en_v in replacements:
        s = s.replace(hi_k, en_v)
    return s


def _resolve_test_type_label(subject: str) -> str:
    """Returns 'Full Length Test' for GS-I / GS-II / CSAT / General Studies / General Knowledge, else 'Sectional Test'."""
    s = (subject or "").strip().lower()
    if not s:
        return "Full Length Test"
    full_length_markers = (
        "सामान्य अध्ययन",
        "सीसैट",
        "general studies",
        "general knowledge",
        "csat",
        "full length",
        "gs-i",
        "gs–i",
        "gs i",
        "gs-1",
        "gs 1",
        "gs-ii",
        "gs–ii",
        "gs ii",
        "gs-2",
        "gs 2",
    )
    if any(m in s for m in full_length_markers):
        return "Full Length Test"
    return "Sectional Test"


def _resolve_cover_test_type(meta: dict, fallback_subject: str) -> str:
    """Uses explicit Admin Panel testType ('full'/'sectional') when available; falls back to subject keyword inference."""
    raw_tt = str(meta.get("test_type") or meta.get("testType") or "").strip().lower()
    if raw_tt in ("full", "full length", "full length test", "flt", "mock"):
        return "Full Length Test"
    if raw_tt in ("sectional", "sectional test", "subject", "topic"):
        return "Sectional Test"
    return _resolve_test_type_label(fallback_subject)


def _normalize_neg_fraction(meta: dict) -> str:
    raw = str(meta.get("negative_fraction") or meta.get("negativeFraction") or "").strip().lower()
    if raw in ("none", "0", "no", "nil"):
        return "none"
    if raw in ("1/4", "0.25", "1/4th", "one-fourth"):
        return "1/4"
    return "1/3"


def _penalty_clause_hi(neg_frac: str, pen_opt_hi: str) -> tuple[str, str]:
    if neg_frac == "none":
        return (
            "<b>गलत उत्तरों के लिये दण्ड:</b> इस परीक्षा में गलत उत्तरों के लिये <b>कोई नकारात्मक अंकन (Negative Marking) नहीं</b> है।",
            f"(i) प्रत्येक प्रश्न के लिये {pen_opt_hi} हैं। गलत उत्तर के लिये कोई अंक नहीं काटा जाएगा।<br/>"
            "(ii) यदि कोई उम्मीदवार एक से अधिक उत्तर देता है, तो उस प्रश्न का मूल्यांकन नहीं किया जाएगा।<br/>"
            "(iii) यदि कोई प्रश्न अनुत्तरित छोड़ा जाता है, तो उस पर कोई दण्ड नहीं होगा।",
        )
    frac_hi = "एक-चौथाई (1/4)" if neg_frac == "1/4" else "एक-तिहाई (1/3)"
    return (
        "<b>गलत उत्तरों के लिये दण्ड:</b> ओ.एम.आर. उत्तर-पत्रक में उम्मीदवार द्वारा दिये गए गलत उत्तरों के लिये दण्ड दिया जाएगा।",
        f"(i) प्रत्येक प्रश्न के लिये {pen_opt_hi} हैं। उम्मीदवार द्वारा प्रत्येक गलत उत्तर के लिये प्रश्न हेतु नियत किये गए अंकों का <b>{frac_hi} दण्ड</b> के रूप में काटा जाएगा।<br/>"
        "(ii) यदि कोई उम्मीदवार एक से अधिक उत्तर देता है, तो इसे गलत उत्तर माना जाएगा, यद्यपि दिये गए उत्तरों में से एक उत्तर सही होता है, फिर भी उस प्रश्न के लिये उपर्युक्तानुसार ही दण्ड दिया जाएगा।<br/>"
        "(iii) यदि उम्मीदवार द्वारा कोई प्रश्न हल नहीं किया जाता है अर्थात् उत्तर नहीं दिया जाता है, तो उस प्रश्न के लिये कोई दण्ड नहीं दिया जाएगा।",
    )


def _penalty_clause_en(neg_frac: str) -> tuple[str, str]:
    if neg_frac == "none":
        return (
            "<b>Penalty for wrong answers:</b> THERE IS <b>NO NEGATIVE MARKING</b> FOR WRONG ANSWERS IN THIS TEST.",
            "(i) No marks will be deducted for any wrong answer marked on the OMR Answer-Sheet.<br/>"
            "(ii) Marking more than one circle for a single question will invalidate that response.<br/>"
            "(iii) Leaving a question blank carries <b>no penalty</b>.",
        )
    frac_en = "one-fourth (1/4)" if neg_frac == "1/4" else "one-third (1/3)"
    return (
        "<b>Penalty for wrong answers:</b> THERE WILL BE PENALTY FOR WRONG ANSWERS MARKED ON THE OMR ANSWER-SHEET.",
        f"(i) For each question for which a wrong answer has been given by the candidate, <b>{frac_en}</b> of the marks assigned to that question will be deducted as penalty.<br/>"
        "(ii) If a candidate marks more than one answer, it will be treated as a wrong answer even if one of the given answers happens to be correct, and the same penalty will apply.<br/>"
        "(iii) If a question is left blank (or marked Not Attempted), there will be <b>no penalty</b> for that question.",
    )


def _get_asset_uris() -> dict[str, str]:
    if _ASSET_CACHE:
        return _ASSET_CACHE

    if LOGO_PATH.exists():
        with Image.open(LOGO_PATH) as im:
            im_rgb = im.convert("RGB")
            im_small = im_rgb.copy()
            im_small.thumbnail((420, 140), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            im_small.save(buf, format="JPEG", quality=82, optimize=True)
            _ASSET_CACHE["logo"] = "data:image/jpeg;base64," + base64.b64encode(
                buf.getvalue()
            ).decode("ascii")

            im_bw = im_small.convert("L").convert("RGB")
            bw_buf = io.BytesIO()
            im_bw.save(bw_buf, format="JPEG", quality=85, optimize=True)
            _ASSET_CACHE["logo_bw"] = "data:image/jpeg;base64," + base64.b64encode(
                bw_buf.getvalue()
            ).decode("ascii")

            wm_gray = im_rgb.convert("L")
            wm_gray.thumbnail((680, 240), Image.Resampling.LANCZOS)
            alpha_strength = min(
                0.18, max(0.08, (WATERMARK_OPACITY_SETTING / 100.0) * 0.18)
            )
            # True transparent RGBA watermark: white background -> alpha 0 (100% transparent),
            # darker logo pixels -> semi-transparent dark ink so it overlays cleanly ON TOP of
            # explanation boxes, tables, and all content without obscuring text.
            alpha_band = wm_gray.point(
                lambda p: int(round((255 - p) * alpha_strength))
            )
            wm_rgba = Image.new("RGBA", wm_gray.size, (0, 0, 0, 0))
            wm_rgba.putalpha(alpha_band)
            wm_buf = io.BytesIO()
            wm_rgba.save(wm_buf, format="PNG", optimize=True)
            _ASSET_CACHE["watermark"] = "data:image/png;base64," + base64.b64encode(
                wm_buf.getvalue()
            ).decode("ascii")
    else:
        _ASSET_CACHE["logo"] = ""
        _ASSET_CACHE["logo_bw"] = ""
        _ASSET_CACHE["watermark"] = ""

    qr_uri = ""
    if QR_PATH.exists():
        qr_uri = "data:image/png;base64," + base64.b64encode(
            QR_PATH.read_bytes()
        ).decode("ascii")
    else:
        try:
            import qrcode

            qr = qrcode.QRCode(box_size=4, border=2)
            qr.add_data(TELEGRAM_URL)
            qr.make(fit=True)
            img = qr.make_image(fill_color="black", back_color="white")
            qbuf = io.BytesIO()
            img.save(qbuf, format="PNG")
            qr_uri = "data:image/png;base64," + base64.b64encode(qbuf.getvalue()).decode(
                "ascii"
            )
        except Exception:
            qr_uri = ""
    _ASSET_CACHE["qr"] = qr_uri
    return _ASSET_CACHE


def _common_page_css() -> str:
    return f"""
    @page {{
        size: A4;
        margin: 22.5mm 15mm 21mm 15mm;
        @top-center {{
            content: element(runningHeader);
            width: 100%;
            vertical-align: bottom;
            padding-bottom: 1.5mm;
        }}
        @bottom-center {{
            content: element(runningFooter);
            width: 100%;
            vertical-align: top;
            padding-top: 1.5mm;
        }}
        @bottom-right {{
            content: "";
            width: 6.5mm;
            height: 6.5mm;
            margin-bottom: 5.5mm;
            margin-right: 0.5mm;
        }}
    }}
    body {{
        font-family: "Noto Sans", "Noto Sans Devanagari", "DejaVu Sans", sans-serif;
        color: #111111;
        margin: 0;
        padding: 0;
    }}
    /* === RUNNING HEADER (ALL INNER PAGES):
       Left: Name + Tagline | Center: Dead-Center Logo | Right: Empty === */
    .running-header {{
        position: running(runningHeader);
        width: 100%;
        border-bottom: 1.1pt solid #111111;
        padding-bottom: 1.5mm;
        box-sizing: border-box;
    }}
    .hdr-table {{
        width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
    }}
    .hdr-left-cell {{
        width: 39%;
        vertical-align: middle;
        text-align: left;
        line-height: 1.3;
        padding-right: 2mm;
    }}
    .hdr-center-logo {{
        width: 22%;
        vertical-align: middle;
        text-align: center;
    }}
    .hdr-center-logo img {{
        height: 10.6mm;
        width: auto;
        display: block;
        margin: 0 auto;
        border: 0.45pt solid #111111;
    }}
    .hdr-right-cell {{
        width: 39%;
        vertical-align: middle;
        text-align: right;
    }}
    .hdr-brand {{
        font-size: 9.4pt;
        font-weight: 800;
        letter-spacing: 0.2pt;
        color: #111111;
        white-space: nowrap;
    }}
    .hdr-tagline {{
        font-size: 8.4pt;
        font-style: italic;
        font-weight: 500;
        color: #222222;
        white-space: nowrap;
        margin-top: 0.4mm;
    }}

    /* === RUNNING FOOTER: Black Bar (White Text) + Website & Copyright Below === */
    .running-footer {{
        position: running(runningFooter);
        width: 100%;
        box-sizing: border-box;
    }}
    .footer-bar-wrap {{
        position: relative;
        width: 100%;
        height: 10.2mm;
        display: table;
        border-collapse: collapse;
    }}
    .fb-logo-cell {{
        display: table-cell;
        width: 1%;
        vertical-align: middle;
        padding: 0;
        white-space: nowrap;
    }}
    .fb-logo-cell img {{
        height: 10.2mm;
        width: auto;
        display: block;
        border: 0.7pt solid #111111;
        border-radius: 1.2mm;
        box-sizing: border-box;
    }}
    .fb-bar-cell {{
        display: table-cell;
        vertical-align: middle;
        padding: 0;
    }}
    .footer-black-bar {{
        background: #111111;
        color: #ffffff;
        padding: 1.6mm 9mm 1.6mm 2.2mm;
        border-radius: 0 1.5mm 1.5mm 0;
        font-size: 6.9pt;
        font-weight: 700;
        line-height: 1.25;
        text-align: center;
        white-space: nowrap;
        margin-left: -0.4mm;
    }}
    .footer-black-bar a {{
        color: #ffffff;
        font-weight: 700;
        text-decoration: none;
    }}
    .footer-copy-web {{
        text-align: center;
        margin-top: 0.2mm;
        font-size: 7.6pt;
        font-weight: 700;
        color: #111111;
    }}
    .footer-copy-web a {{
        color: #111111;
        text-decoration: none;
    }}
    """


def _running_chrome_html(right_title: str = "") -> str:
    uris = _get_asset_uris()
    hdr_logo_uri = uris.get("logo", "")
    ftr_logo_uri = uris.get("logo_bw") or hdr_logo_uri
    hdr_logo_img = (
        f'<img src="{hdr_logo_uri}" alt="{html.escape(ACADEMY_NAME)}" />'
        if hdr_logo_uri
        else ""
    )
    ftr_logo_cell = (
        f'<div class="fb-logo-cell"><img src="{ftr_logo_uri}" alt="{html.escape(ACADEMY_NAME)}" /></div>'
        if ftr_logo_uri
        else ""
    )
    web_href = WEBSITE_URL if WEBSITE_URL.startswith("http") else f"https://{WEBSITE_URL}"

    return f"""
    <div class="running-header">
        <table class="hdr-table">
            <tr>
                <td class="hdr-left-cell">&nbsp;</td>
                <td class="hdr-center-logo">
                    {hdr_logo_img}
                </td>
                <td class="hdr-right-cell">&nbsp;</td>
            </tr>
        </table>
    </div>
    <div class="running-footer">
        <div class="footer-bar-wrap">
            {ftr_logo_cell}
            <div class="fb-bar-cell">
                <div class="footer-black-bar">
                    <b>Mob:</b> {html.escape(_FOOTER_MOBILES)} &nbsp;|&nbsp;
                    <b>WhatsApp:</b> {html.escape(WHATSAPP_NUMBER)} &nbsp;|&nbsp;
                    <b>Email:</b> <a href="mailto:{html.escape(EMAIL_ADDRESS)}">{html.escape(EMAIL_ADDRESS)}</a>
                </div>
            </div>
        </div>
        <div class="footer-copy-web">&copy; <a href="{html.escape(web_href)}">{html.escape(WEBSITE_URL)}</a></div>
    </div>
    """


def _merge_pdfs(
    pdf_paths: list[Path],
    out_path: Path,
    stamp_numbers: bool = True,
    skip_first: int = 0,
    skip_last: int = 0,
    start_num: int = 1,
    bookmarks: list[tuple[str, int]] | None = None,
    pdf_meta: dict[str, str] | None = None,
) -> Path:
    writer = PdfWriter()
    for p in pdf_paths:
        reader = PdfReader(str(p))
        for page in reader.pages:
            writer.add_page(page)

    total = len(writer.pages)
    if stamp_numbers and total > (skip_first + skip_last):
        stamp_indices = list(range(skip_first, total - skip_last))
        divs = []
        for idx, _ in enumerate(stamp_indices):
            num = start_num + idx
            pb = "page-break-before: always;" if idx > 0 else ""
            divs.append(f'<div style="{pb} string-set: pgno \'{num}\';">&nbsp;</div>')
        wm_uri = _get_asset_uris().get("watermark", "")
        wm_overlay_rule = (
            f'background-image: url("{wm_uri}"); '
            "background-repeat: no-repeat; "
            "background-position: center center; "
            "background-size: 118mm auto;"
            if wm_uri
            else ""
        )
        ov_html = f"""<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
        @page {{
            size: A4;
            margin: 22.5mm 15mm 21mm 15mm;
            background-color: transparent;
            {wm_overlay_rule}
            @bottom-right {{
                content: string(pgno);
                font-family: "Noto Sans", "Noto Sans Devanagari", sans-serif;
                font-size: 7.8pt;
                font-weight: 700;
                color: #111111;
                background: #ffffff;
                border: 0.9pt solid #111111;
                border-radius: 50%;
                width: 6mm;
                height: 6mm;
                line-height: 6mm;
                text-align: center;
                margin-bottom: 9.0mm;
                margin-right: 1.5mm;
            }}
        }}
        body {{ margin: 0; color: transparent; font-size: 1pt; }}
        </style></head><body>{"".join(divs)}</body></html>"""
        ov_path = TMP_DIR / f"{out_path.stem}_pg_overlay.pdf"
        HTML(string=ov_html).write_pdf(str(ov_path))
        ov_reader = PdfReader(str(ov_path))
        for i, target_idx in enumerate(stamp_indices):
            if i < len(ov_reader.pages):
                writer.pages[target_idx].merge_page(ov_reader.pages[i])
        ov_path.unlink(missing_ok=True)

    if bookmarks:
        for bm_title, bm_idx in bookmarks:
            if 0 <= bm_idx < len(writer.pages):
                try:
                    writer.add_outline_item(bm_title, bm_idx)
                except Exception:
                    pass

    if pdf_meta:
        try:
            writer.add_metadata(pdf_meta)
        except Exception:
            pass

    try:
        for pg in writer.pages:
            try:
                pg.compress_content_streams()
            except Exception:
                pass
        if hasattr(writer, "compress_identical_objects"):
            writer.compress_identical_objects(remove_identicals=True, remove_orphans=True)
    except Exception:
        pass

    with open(out_path, "wb") as f:
        writer.write(f)
    return out_path


_STMT_LINE_RE = re.compile(r"^(\d+\.)\s+(.+)$")
_AR_LABEL_RE = re.compile(
    r"^(Assertion\s*\(A\)\s*:|Reason\s*\(R\)\s*:|अभिकथन\s*\(A\)\s*:|कारण\s*\(R\)\s*:|कथन\s*\(A\)\s*:)\s*(.+)$",
    flags=re.IGNORECASE,
)
_CODE_LINE_RE = re.compile(r"^(Codes?\s*[:\-–—]?|कूट\s*[:\-–—]?)\s*$", flags=re.IGNORECASE)


_SWALLOWED_MCQ_OPT_RE = re.compile(r"^\([A-E]\)\s+.+$")


def _normalize_pipe_table_rows(t_lines: list[str]) -> list[tuple[str, str]]:
    """
    Normalizes any pipe-delimited table lines into strict 2-column (left, right) rows:
      - Skips markdown divider rows (|---|---|)
      - Collapses accidental 3+ column empty middle cells (| List-I |  | List-II | -> (List-I, List-II))
      - Drops stale swallowed uppercase MCQ option rows (|  | (A) a-1, b-2... |) so they never pollute the table
    Guarantees .match-row NEVER receives >2 cells (preventing 150% width overflow across the bilingual divider).
    """
    rows: list[tuple[str, str]] = []
    for tl in t_lines:
        if all(ch in "|-: " for ch in tl):
            continue
        raw_parts = [c.strip() for c in tl.strip("|").split("|")]
        if len(raw_parts) > 2:
            non_empty = [p for p in raw_parts if p]
            if len(non_empty) == 2:
                parts = non_empty
            elif len(non_empty) == 1:
                # Preserve left vs right placement
                parts = (raw_parts[0], "") if raw_parts[0] else ("", non_empty[0])
            elif len(non_empty) == 0:
                continue
            else:
                parts = (non_empty[0], " ".join(non_empty[1:]))
        elif len(raw_parts) == 2:
            parts = (raw_parts[0], raw_parts[1])
        elif len(raw_parts) == 1:
            parts = (raw_parts[0], "")
        else:
            continue

        left_c, right_c = parts[0], parts[1]
        # Skip stale swallowed MCQ options like "(A) a-1, b-2, c-4, d-3" or "(E) Not Attempted"
        if (not left_c and _SWALLOWED_MCQ_OPT_RE.match(right_c)) or (not right_c and _SWALLOWED_MCQ_OPT_RE.match(left_c)):
            continue
        if not left_c and not right_c:
            continue
        rows.append((left_c, right_c))
    return rows


_MATCH_LBL_PREFIX_RE = re.compile(r"^(?:\(?[a-eA-E0-9ivxIVXक-ङ]{1,4}[.)]|\([a-eA-E0-9ivxIVXक-ङ]{1,4}\))\s*")


def _should_stack_match_rows(rows: list[tuple[str, str]], max_side_len: int = 14, max_words: int = 2) -> bool:
    """
    Default-stacked Match-the-Following layout (List-I on top, List-II below, then Code):
      - Side-by-side 2-column ONLY when EVERY item is ultra-short (<= 3 words AND <= 18 visual chars after label, e.g. River/City/Number)
      - Everything else -> clean stacked List-I then List-II.
    """
    if len(rows) < 2:
        return False
    data_rows = rows[1:]
    for l_raw, r_raw in data_rows:
        for cell in (l_raw.strip(), r_raw.strip()):
            if not cell:
                continue
            body = _MATCH_LBL_PREFIX_RE.sub("", cell).strip()
            if len(body.split()) > max_words or _visual_char_len(body) > max_side_len:
                return True
    hdr_l, hdr_r = rows[0]
    if max(_visual_char_len(hdr_l.strip()), _visual_char_len(hdr_r.strip())) > max_side_len + 8:
        return True
    return False


def _render_stacked_match_blocks(rows: list[tuple[str, str]]) -> list[str]:
    """Renders List-I (header + each item on its own line) followed by List-II (header + each item on its own line)."""
    if not rows:
        return []
    hdr_l, hdr_r = rows[0]
    left_items = [l.strip() for l, _ in rows[1:] if l and l.strip()]
    right_items = [r.strip() for _, r in rows[1:] if r and r.strip()]
    blks: list[str] = []
    if hdr_l.strip():
        blks.append(f'<div class="match-stack-hdr">{html.escape(hdr_l.strip())}</div>')
    for it in left_items:
        blks.append(f'<div class="match-stack-item">{html.escape(it)}</div>')
    if hdr_r.strip():
        blks.append(f'<div class="match-stack-hdr match-stack-hdr2">{html.escape(hdr_r.strip())}</div>')
    for it in right_items:
        blks.append(f'<div class="match-stack-item">{html.escape(it)}</div>')
    return blks


def _format_question_body(text: str) -> str:
    """
    Formats question body to authentic UPSC/BPSC/Drishti exam-paper standards:
      - Pipe-delimited Match List-I / List-II -> crisp aligned 2-column table
      - Numbered statements (1., 2., 3.) -> clean left-indented statement blocks
      - Assertion (A): / Reason (R): / अभिकथन (A): / कारण (R): -> bold labels
      - Code: / कूट: -> bold sub-label
    """
    if not text:
        return ""
    lines = _unwrap_accidental_linebreaks(text.strip().split("\n"))
    out: list[str] = []
    i = 0
    while i < len(lines):
        ln = lines[i].strip()
        if not ln:
            i += 1
            continue

        # Stacked सूची-I / सूची-II (or List-I / List-II) -> adaptive 2-column or clean stacked
        stacked = _try_consume_stacked_match_lists(lines, i)
        if stacked is not None:
            m_rows, next_i = stacked
            if _should_stack_match_rows(m_rows, max_side_len=14):
                out.append(f'<div class="match-stack-wrap">{"".join(_render_stacked_match_blocks(m_rows))}</div>')
            else:
                rows_html = []
                for r_idx, (c_left, c_right) in enumerate(m_rows):
                    cls = "match-cell match-hdr" if r_idx == 0 else "match-cell"
                    rows_html.append(
                        f'<div class="match-row"><div class="{cls}">{html.escape(c_left)}</div><div class="{cls}">{html.escape(c_right)}</div></div>'
                    )
                out.append(f'<div class="match-table">{"".join(rows_html)}</div>')
            i = next_i
            continue

        # Match List table -> strict 2-col normalization + adaptive 2-column (short) or clean stacked (long)
        if ln.startswith("|") and "|" in ln[1:]:
            t_lines = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                t_lines.append(lines[i].strip())
                i += 1
            parsed_rows = _normalize_pipe_table_rows(t_lines)
            if len(parsed_rows) >= 2 and _should_stack_match_rows(parsed_rows, max_side_len=14):
                out.append(f'<div class="match-stack-wrap">{"".join(_render_stacked_match_blocks(parsed_rows))}</div>')
            elif parsed_rows:
                rows_html = []
                for r_idx, (c_left, c_right) in enumerate(parsed_rows):
                    cls = "match-cell match-hdr" if r_idx == 0 else "match-cell"
                    rows_html.append(
                        f'<div class="match-row"><div class="{cls}">{html.escape(c_left)}</div><div class="{cls}">{html.escape(c_right)}</div></div>'
                    )
                out.append(f'<div class="match-table">{"".join(rows_html)}</div>')
            continue

        # Numbered statements inside question (1. ..., 2. ..., 3. ...)
        sm = _STMT_LINE_RE.match(ln)
        if sm and i > 0:
            out.append(
                f'<div class="q-stmt"><span class="stmt-num">{html.escape(sm.group(1))}</span> {html.escape(sm.group(2))}</div>'
            )
            i += 1
            continue

        # Assertion (A) / Reason (R) lines
        arm = _AR_LABEL_RE.match(ln)
        if arm:
            out.append(
                f'<div class="q-ar"><b>{html.escape(arm.group(1))}</b> {html.escape(arm.group(2))}</div>'
            )
            i += 1
            continue

        # Standalone Code: / कूट: line
        if _CODE_LINE_RE.match(ln):
            out.append(f'<div class="q-code-lbl"><b>{html.escape(ln)}</b></div>')
            i += 1
            continue

        # Regular question line
        if i == 0:
            out.append(f'<div class="q-stem">{html.escape(ln)}</div>')
        else:
            out.append(f'<div class="q-cont">{html.escape(ln)}</div>')
        i += 1

    return "".join(out)


_CLOSING_Q_START_RE = re.compile(
    r"^(?:Which\s+of\s+the|Select\s+the|Choose\s+the|How\s+many|Match\s+List|Arrange\s+the|"
    r"उपर्युक्त|उपरोक्त|निम्नलिखित|नीचे\s+दिए|सही\s+उत्तर|सही\s+कूट|कूट\s*:)",
    re.IGNORECASE,
)

# Match-list headers (e.g. सूची-I, सूची-II, सूची - I (शब्द), सूची-II : विशेषताएँ, List-I, List-II (Author), List-II - River)
_LIST_HDR_RE = re.compile(
    r"^(?:सूची|List)\s*[-–—:\s]?\s*(?:I{1,2}|1|2|१|२)(?:\s*\([^)]{1,60}\)|\s*[:\-–—]\s*[^:\n]{1,55})?\s*[:\-–—]?\s*$",
    re.IGNORECASE,
)
_LIST_HDR_PREFIX_RE = re.compile(
    r"^((?:सूची|List)\s*[-–—:\s]?\s*(?:I{1,2}|1|2|१|२)(?:\s*\([^)]{1,60}\))?\s*[:\-–—]?)\s+(?=\(?[ivxIVX]{1,4}[.)]|\(?\d{1,2}[.)]|\(?[a-eA-Eक-ङ][.)])",
    re.IGNORECASE,
)
_INLINE_LIST2_SPLIT_RE = re.compile(
    r"\s+(?=(?:सूची|List)\s*[-–—:\s]?\s*(?:II|2|२)(?:\s*\([^)]{1,60}\))?(?:\s*[:\-–—]?\s*$|\s+(?:\(?[ivxIVX]{1,4}[.)]|\(?\d{1,2}[.)]|\(?[a-eA-Eक-ङ][.)])))",
    re.IGNORECASE,
)
_ROMAN_ITEM_RE = re.compile(r"^(\([ivxIVX]{1,4}\)|[ivxIVX]{1,4}[.)])\s+(.+)$")
_ALPHA_LIST_ITEM_RE = re.compile(r"^(\([a-eA-E]\)|[a-eA-E][.)])\s+(.+)$")
_NUM_PAREN_ITEM_RE = re.compile(r"^(\(\d{1,2}\)|\d{1,2}\))\s+(.+)$")
_HI_ALPHA_ITEM_RE = re.compile(r"^(\([क-ङ]\)|[क-ङ][.)])\s+(.+)$")
_INLINE_ROMAN_SPLIT_RE = re.compile(r"\s+(?=(?:\((?:ii|iii|iv|v|vi|II|III|IV|V|VI)\)|(?:ii|iii|iv|v|vi|II|III|IV|V|VI)[.)])\s+)")
_INLINE_ALPHA_SPLIT_RE = re.compile(r"\s+(?=(?:\([B-Eb-e]\)|[B-Eb-e][.)]|\([ख-ङ]\)|[ख-ङ][.)])\s+)")
_INLINE_NUM_SPLIT_RE = re.compile(r"\s+(?=(?:\([2-5]\)|[2-5][.)])\s+)")


def _is_match_list_item(ln: str) -> bool:
    return bool(
        _STMT_LINE_RE.match(ln)
        or _NUM_PAREN_ITEM_RE.match(ln)
        or _ROMAN_ITEM_RE.match(ln)
        or _ALPHA_LIST_ITEM_RE.match(ln)
        or _HI_ALPHA_ITEM_RE.match(ln)
    )


def _expand_inline_match_lists(lines: list[str]) -> list[str]:
    """Splits inline-merged सूची-II / List-II headers and inline (i)...(ii)...(iii)...(iv) items onto clean lines without touching normal prose stems."""
    out: list[str] = []
    in_list_section = False
    for raw in lines:
        ln = raw.strip()
        if not ln:
            continue
        # Only split inline सूची-II / List-II when it is NOT the opening stem sentence
        if out and _INLINE_LIST2_SPLIT_RE.search(ln):
            parts = _INLINE_LIST2_SPLIT_RE.split(ln)
        else:
            parts = [ln]
        for part in parts:
            part = part.strip()
            if not part:
                continue
            # Split "सूची-II (i) अपव्ययी ..." into ["सूची-II", "(i) अपव्ययी ..."]
            m_pref = _LIST_HDR_PREFIX_RE.match(part)
            if m_pref:
                hdr = m_pref.group(1).strip()
                rest = part[m_pref.end():].strip()
                out.append(hdr)
                in_list_section = True
                part = rest
            elif _LIST_HDR_RE.match(part):
                out.append(part)
                in_list_section = True
                continue
            # Inside a सूची-I / सूची-II section, split inline Roman (i)..(iv), Alpha A..D / (A)..(D), or Numbered 1..4 items
            if in_list_section and _ROMAN_ITEM_RE.match(part) and _INLINE_ROMAN_SPLIT_RE.search(part):
                for sub in _INLINE_ROMAN_SPLIT_RE.split(part):
                    sub = sub.strip()
                    if sub:
                        out.append(sub)
            elif in_list_section and (_ALPHA_LIST_ITEM_RE.match(part) or _HI_ALPHA_ITEM_RE.match(part)) and len(_INLINE_ALPHA_SPLIT_RE.findall(part)) >= 2:
                for sub in _INLINE_ALPHA_SPLIT_RE.split(part):
                    sub = sub.strip()
                    if sub:
                        out.append(sub)
            elif in_list_section and (_STMT_LINE_RE.match(part) or _NUM_PAREN_ITEM_RE.match(part)) and _INLINE_NUM_SPLIT_RE.search(part):
                for sub in _INLINE_NUM_SPLIT_RE.split(part):
                    sub = sub.strip()
                    if sub:
                        out.append(sub)
            else:
                out.append(part)
    return out


def _unwrap_accidental_linebreaks(lines: list[str]) -> list[str]:
    """Merges accidental mid-sentence hard newlines inside a plain stem/statement while preserving intentional statements, tables, match-lists, A/R, Code, and closing lines."""
    lines = _expand_inline_match_lists(lines)
    merged: list[str] = []
    in_list_section = False
    for raw in lines:
        ln = raw.strip()
        if not ln:
            continue
        if _LIST_HDR_RE.match(ln):
            in_list_section = True
        elif _CLOSING_Q_START_RE.match(ln) or _CODE_LINE_RE.match(ln):
            in_list_section = False
        is_special = (
            (ln.startswith("|") and "|" in ln[1:])
            or bool(_LIST_HDR_RE.match(ln))
            or bool(_STMT_LINE_RE.match(ln))
            or bool(_ROMAN_ITEM_RE.match(ln))
            or (in_list_section and bool(_ALPHA_LIST_ITEM_RE.match(ln) or _NUM_PAREN_ITEM_RE.match(ln) or _HI_ALPHA_ITEM_RE.match(ln)))
            or bool(_AR_LABEL_RE.match(ln))
            or bool(_CODE_LINE_RE.match(ln))
            or bool(_CLOSING_Q_START_RE.match(ln))
        )
        if merged and not is_special:
            prev = merged[-1]
            prev_is_table = prev.startswith("|") and "|" in prev[1:]
            prev_is_code = bool(_CODE_LINE_RE.match(prev))
            prev_is_list_hdr = bool(_LIST_HDR_RE.match(prev))
            prev_ends_sentence = prev.endswith(("?", ":", "।", "."))
            if not prev_is_table and not prev_is_code and not prev_is_list_hdr and not prev_ends_sentence:
                merged[-1] = prev + " " + ln
                continue
        merged.append(ln)
    return merged


def _try_consume_stacked_match_lists(lines: list[str], start_idx: int) -> tuple[list[tuple[str, str]], int] | None:
    """Detects stacked सूची-I + items followed by सूची-II + items and returns [(left, right), ...] rows + new index."""
    if start_idx >= len(lines) or not _LIST_HDR_RE.match(lines[start_idx]):
        return None
    hdr1 = lines[start_idx].rstrip(":-–— ").strip()
    j = start_idx + 1
    items1: list[str] = []
    while j < len(lines) and _is_match_list_item(lines[j]):
        items1.append(lines[j])
        j += 1
    if len(items1) < 2 or j >= len(lines) or not _LIST_HDR_RE.match(lines[j]):
        return None
    hdr2 = lines[j].rstrip(":-–— ").strip()
    j += 1
    items2: list[str] = []
    while j < len(lines) and _is_match_list_item(lines[j]):
        items2.append(lines[j])
        j += 1
    if len(items2) < 2:
        return None
    n_rows = max(len(items1), len(items2))
    rows: list[tuple[str, str]] = [(hdr1, hdr2)]
    for k in range(n_rows):
        l_val = items1[k] if k < len(items1) else ""
        r_val = items2[k] if k < len(items2) else ""
        rows.append((l_val, r_val))
    return rows, j


def _format_question_body_blocks(text: str, max_side_len: int = 14) -> list[str]:
    """Splits a question body into clean full-width logical HTML blocks (stem, each match row, each statement, A/R, closing line) so WeasyPrint wraps naturally across the full column width while splitting questions smoothly across page boundaries."""
    if not text:
        return [""]
    lines = _unwrap_accidental_linebreaks(text.strip().split("\n"))
    blocks: list[str] = []
    i = 0
    while i < len(lines):
        ln = lines[i].strip()
        if not ln:
            i += 1
            continue

        # Stacked सूची-I / सूची-II (or List-I / List-II) -> adaptive 2-column (short) or clean stacked (long)!
        stacked = _try_consume_stacked_match_lists(lines, i)
        if stacked is not None:
            m_rows, next_i = stacked
            if _should_stack_match_rows(m_rows, max_side_len=max_side_len):
                blocks.extend(_render_stacked_match_blocks(m_rows))
            else:
                for r_idx, (c_left, c_right) in enumerate(m_rows):
                    cls = "match-cell match-hdr" if r_idx == 0 else "match-cell"
                    row_divs = f'<div class="{cls}">{html.escape(c_left)}</div><div class="{cls}">{html.escape(c_right)}</div>'
                    blocks.append(f'<div class="match-table-row"><div class="match-row">{row_divs}</div></div>')
            i = next_i
            continue

        # Match List table -> strict 2-col normalization + adaptive 2-column (short) or clean stacked (long)
        if ln.startswith("|") and "|" in ln[1:]:
            t_lines = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                t_lines.append(lines[i].strip())
                i += 1
            parsed_rows = _normalize_pipe_table_rows(t_lines)
            if len(parsed_rows) >= 2 and _should_stack_match_rows(parsed_rows, max_side_len=max_side_len):
                blocks.extend(_render_stacked_match_blocks(parsed_rows))
            elif parsed_rows:
                for r_idx, (c_left, c_right) in enumerate(parsed_rows):
                    cls = "match-cell match-hdr" if r_idx == 0 else "match-cell"
                    row_divs = f'<div class="{cls}">{html.escape(c_left)}</div><div class="{cls}">{html.escape(c_right)}</div>'
                    blocks.append(f'<div class="match-table-row"><div class="match-row">{row_divs}</div></div>')
            continue

        # Standalone List header (fallback if only 1 list is present)
        if _LIST_HDR_RE.match(ln):
            blocks.append(f'<div class="q-code-lbl"><b>{html.escape(ln)}</b></div>')
            i += 1
            continue

        # Numbered statements (1., 2., 3.) -> each statement is its own full-width block
        sm = _STMT_LINE_RE.match(ln)
        if sm and i > 0:
            blocks.append(
                f'<div class="q-stmt"><span class="stmt-num">{html.escape(sm.group(1))}</span> {html.escape(sm.group(2))}</div>'
            )
            i += 1
            continue

        # Roman numeral list items ((i), (ii), ...) fallback
        rm = _ROMAN_ITEM_RE.match(ln)
        if rm and i > 0:
            blocks.append(
                f'<div class="q-stmt"><span class="stmt-num">{html.escape(rm.group(1))}</span> {html.escape(rm.group(2))}</div>'
            )
            i += 1
            continue

        # Assertion (A) / Reason (R) -> each is its own full-width block
        arm = _AR_LABEL_RE.match(ln)
        if arm:
            blocks.append(
                f'<div class="q-ar"><b>{html.escape(arm.group(1))}</b> {html.escape(arm.group(2))}</div>'
            )
            i += 1
            continue

        # Standalone Code: / कूट:
        if _CODE_LINE_RE.match(ln):
            blocks.append(f'<div class="q-code-lbl"><b>{html.escape(ln)}</b></div>')
            i += 1
            continue

        # Regular question line (stem or closing instruction) -> full natural column width
        if i == 0:
            blocks.append(f'<div class="q-stem">{html.escape(ln)}</div>')
        else:
            blocks.append(f'<div class="q-cont">{html.escape(ln)}</div>')
        i += 1

    return blocks or [""]

def _fmt_multiline(text: str) -> str:
    if not text:
        return ""
    return html.escape(text.strip()).replace("\n", "<br/>")


_PAIR_OPT_SPLIT_RE = re.compile(r"\s+(—|–|-)\s+")
_DEVANAGARI_COMBINING_RE = re.compile(r"[\u0901-\u0903\u093a-\u094f\u0951-\u0957\u0962-\u0963]")


def _visual_char_len(text: str) -> int:
    """Approximates rendered width in characters by excluding zero-width Devanagari combining marks."""
    return len(_DEVANAGARI_COMBINING_RE.sub("", text or ""))


def _render_options_html(options: dict[str, str]) -> str:
    """
    Renders options to authentic exam-paper standards:
      1. Paired options (all a-d follow "Left — Right"): straight vertically aligned columns!
      2. Short options (all a-d <= 14 chars at 12pt): compact 2x2 exam-paper grid (+ (e) row if present).
      3. Standard options: clean 1 per line with hanging indent (splits cleanly across pages if needed).
    """
    if not options:
        return ""
    base_keys = ["a", "b", "c", "d"]
    has_all_four = all(k in options for k in base_keys)

    # 1. Paired options ("Left — Right") render cleanly as full-width single-line options (step 3 below),
    #    avoiding narrow fixed-% left columns that break words like "किलिमंजा / रो".
    has_paired_dash = has_all_four and all(
        "\n" not in options[k] and len(_PAIR_OPT_SPLIT_RE.findall(options[k])) == 1
        for k in base_keys
    )

    # 2. Short options -> compact 2x2 grid (pure flex divs, zero nested table!)
    if has_all_four and not has_paired_dash and all(
        _visual_char_len(options[k].strip()) <= 3 and "\n" not in options[k] for k in base_keys
    ):
        extra_row = ""
        if "e" in options:
            extra_row = (
                f'<div class="opt-grid-row"><div class="opt-grid-full">'
                f'<span class="opt-lbl">(e)</span> {html.escape(options["e"])}</div></div>'
            )
        return (
            '<div class="opt-grid">'
            f'<div class="opt-grid-row">'
            f'<div class="opt-grid-cell"><span class="opt-lbl">(a)</span> {html.escape(options["a"])}</div>'
            f'<div class="opt-grid-cell"><span class="opt-lbl">(b)</span> {html.escape(options["b"])}</div>'
            f'</div>'
            f'<div class="opt-grid-row">'
            f'<div class="opt-grid-cell"><span class="opt-lbl">(c)</span> {html.escape(options["c"])}</div>'
            f'<div class="opt-grid-cell"><span class="opt-lbl">(d)</span> {html.escape(options["d"])}</div>'
            f'</div>'
            f"{extra_row}"
            "</div>"
        )

    # 3. Standard single-column options with hanging indent
    def _fmt_opt_val(val: str) -> str:
        s = val.strip()
        if len(_PAIR_OPT_SPLIT_RE.findall(s)) >= 2:
            s = _PAIR_OPT_SPLIT_RE.sub(" – ", s)
        return _fmt_multiline(s)

    return "".join(
        f'<div class="opt-row"><span class="opt-lbl">({k})</span> {_fmt_opt_val(v)}</div>'
        for k, v in sorted(options.items())
    )


def _is_short_grid_eligible(options: dict[str, str]) -> bool:
    base_keys = ["a", "b", "c", "d"]
    return all(k in options for k in base_keys) and all(
        _visual_char_len(options[k].strip()) <= 3 and "\n" not in options[k] for k in base_keys
    )


def _render_option_blocks(options: dict[str, str], allow_grid: bool = True) -> list[str]:
    """Splits options into clean full-width logical option blocks (each option or 2x2 grid row is its own <tr>) so WeasyPrint wraps naturally across the full column width while still splitting cleanly across pages."""
    if not options:
        return []
    base_keys = ["a", "b", "c", "d"]
    has_all_four = all(k in options for k in base_keys)

    # 1. Paired options ("Left — Right") render cleanly as full-width single-line options (step 3 below),
    #    keeping short pairs on 1 line and wrapping long pairs smoothly with clean hanging indent.
    has_paired_dash = has_all_four and all(
        "\n" not in options[k] and len(_PAIR_OPT_SPLIT_RE.findall(options[k])) == 1
        for k in base_keys
    )

    # 2. Short options -> 2x2 grid emitted as 2-3 separate rows
    if allow_grid and not has_paired_dash and _is_short_grid_eligible(options):
        rows = [
            (
                '<div class="opt-grid-row">'
                f'<div class="opt-grid-cell"><span class="opt-lbl">(a)</span> {html.escape(options["a"])}</div>'
                f'<div class="opt-grid-cell"><span class="opt-lbl">(b)</span> {html.escape(options["b"])}</div>'
                '</div>'
            ),
            (
                '<div class="opt-grid-row">'
                f'<div class="opt-grid-cell"><span class="opt-lbl">(c)</span> {html.escape(options["c"])}</div>'
                f'<div class="opt-grid-cell"><span class="opt-lbl">(d)</span> {html.escape(options["d"])}</div>'
                '</div>'
            ),
        ]
        if "e" in options:
            rows.append(
                f'<div class="opt-grid-row"><div class="opt-grid-full">'
                f'<span class="opt-lbl">(e)</span> {html.escape(options["e"])}</div></div>'
            )
        return rows

    # 3. Standard single-column options -> each option is its own full-width row
    def _fmt_opt_val(val: str) -> str:
        s = val.strip()
        if len(_PAIR_OPT_SPLIT_RE.findall(s)) >= 2:
            s = _PAIR_OPT_SPLIT_RE.sub(" – ", s)
        return _fmt_multiline(s)

    return [
        f'<div class="opt-row"><span class="opt-lbl">({k})</span> {_fmt_opt_val(v)}</div>'
        for k, v in sorted(options.items())
    ]

# ==============================================================================
# 1. TEST SERIES: BILINGUAL QUESTION PAPER PDF (Left=Hindi, Right=English)
# ==============================================================================
def _build_hindi_cover_html(
    meta: dict, total_q: int, has_five_opts: bool = False
) -> str:
    uris = _get_asset_uris()
    logo_uri = uris["logo"]
    logo_bw_uri = uris.get("logo_bw") or logo_uri
    qr_uri = uris["qr"]
    logo_tag = (
        f'<img src="{logo_uri}" style="height:10.5mm; width:auto; border:0.5pt solid #111;" />'
        if logo_uri
        else ""
    )
    qr_block = (
        f'<div style="text-align:center; line-height:1.1;"><img src="{qr_uri}" style="width:19mm; height:19mm; display:block; margin:0 auto;" />'
        f'<div style="font-size:6.5pt; font-weight:700; margin-top:0.5mm;">SCAN FOR TELEGRAM</div></div>'
        if qr_uri
        else f'<div style="font-size:7pt; border:0.6pt solid #111; padding:1.5mm; text-align:center;">{html.escape(TELEGRAM_URL)}</div>'
    )

    series_title = html.escape(meta.get("series_title", "UP-PCS Prelims Test Series–2026"))
    code = html.escape(meta.get("code", "ECA-TS-01"))
    raw_subject = meta.get("subject", "सामान्य अध्ययन–I")
    subject = html.escape(raw_subject)
    test_type_label = html.escape(_resolve_cover_test_type(meta, raw_subject))
    series = html.escape(meta.get("series", "A"))
    time_str = html.escape(meta.get("time", "2 घंटे"))
    marks = html.escape(meta.get("marks", "200"))
    bottom_note = "Note: English version of the instructions is printed on the back cover of this Booklet."
    web_href = WEBSITE_URL if WEBSITE_URL.startswith("http") else f"https://{WEBSITE_URL}"

    opt_cnt_hi = "(5) वैकल्पिक उत्तर (जिनमें (e) 'प्रयास नहीं किया' शामिल है)" if has_five_opts else "(4) वैकल्पिक उत्तर"
    opt_word_hi = "पाँचों" if has_five_opts else "चारों"
    pen_opt_hi = "चार मुख्य वैकल्पिक उत्तर तथा एक पाँचवाँ विकल्प" if has_five_opts else "चार वैकल्पिक उत्तर"
    neg_frac = _normalize_neg_fraction(meta)
    pen_head_hi, pen_body_hi = _penalty_clause_hi(neg_frac, pen_opt_hi)

    return f"""<!DOCTYPE html>
<html lang="hi">
<head>
<meta charset="utf-8" />
<style>
@page {{
    size: A4;
    margin: 9mm 15mm 9mm 15mm;
}}
body {{
    font-family: "Noto Sans Devanagari", "Noto Sans", sans-serif;
    color: #111111;
    margin: 0;
    padding: 0;
}}
.cover-top {{
    display: table;
    width: 100%;
    margin-bottom: 1.8mm;
}}
.cover-top-cell {{
    display: table-cell;
    vertical-align: middle;
}}
.cover-box {{
    border: 1.2pt solid #111111;
    padding: 2.8mm 4mm;
    box-sizing: border-box;
}}
.meta-table {{
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    margin-bottom: 1mm;
}}
.meta-table td {{
    box-sizing: border-box;
}}
.series-box {{
    display: inline-block;
    border: 1pt solid #111111;
    width: 20mm;
    text-align: center;
    margin: 0 auto;
}}
.roll-row {{
    border-top: 0.9pt solid #111111;
    border-bottom: 0.9pt solid #111111;
    padding: 2mm 0;
    margin: 1.8mm 0;
}}
.roll-digit-box {{
    display: inline-block;
    width: 6.4mm;
    height: 6.2mm;
    border: 0.8pt solid #111111;
    margin-right: -0.8pt;
}}
.pen-invig-table {{
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 1.5mm;
}}
.invig-box {{
    border: 0.8pt solid #111111;
    height: 14mm;
    text-align: center;
    vertical-align: bottom;
    font-size: 8pt;
    font-weight: 700;
    padding-bottom: 1mm;
}}
.inst-title {{
    text-align: center;
    font-weight: 700;
    font-size: 12.2pt;
    margin: 1.5mm 0 1.2mm 0;
    text-decoration: underline;
}}
.inst-list {{
    font-size: 11.0pt;
    line-height: 1.26;
    padding-left: 5mm;
    margin: 0;
}}
.inst-list li {{
    margin-bottom: 0.85mm;
    text-align: left;
}}
.note-strip {{
    font-size: 9.8pt;
    line-height: 1.24;
    margin-top: 1mm;
    padding-top: 1mm;
    border-top: 0.6pt dashed #666666;
}}
.bottom-bar {{
    border: 1.1pt solid #111111;
    text-align: center;
    font-size: 8.8pt;
    margin-top: 1.8mm;
}}
.bottom-bar-top {{
    font-weight: 700;
    padding: 1.1mm;
    border-bottom: 0.8pt solid #111111;
}}
.bottom-bar-sub {{
    padding: 0.9mm;
    font-size: 8.2pt;
}}
.cover-footer-wrap {{
    margin-top: 1.4mm;
    width: 100%;
    height: 9.4mm;
    display: table;
    border-collapse: collapse;
}}
.cover-fb-logo {{
    display: table-cell;
    width: 1%;
    vertical-align: middle;
    padding: 0;
    white-space: nowrap;
}}
.cover-fb-logo img {{
    height: 9.4mm;
    width: auto;
    display: block;
    border: 0.7pt solid #111111;
    border-radius: 1.2mm;
    box-sizing: border-box;
}}
.cover-fb-bar {{
    display: table-cell;
    vertical-align: middle;
    padding: 0;
}}
.cover-black-footer {{
    background: #111111;
    color: #ffffff;
    border-radius: 0 1.5mm 1.5mm 0;
    padding: 1.5mm 2.5mm;
    text-align: center;
    font-size: 7.0pt;
    font-weight: 700;
    line-height: 1.25;
    white-space: nowrap;
    margin-left: -0.4mm;
}}
</style>
</head>
<body>
<div class="cover-top">
    <div class="cover-top-cell" style="width: 44mm;">{logo_tag}</div>
    <div class="cover-top-cell" style="text-align: center; font-size: 14pt; font-weight: 700;">{series_title}</div>
    <div class="cover-top-cell" style="width: 44mm; text-align: right; line-height: 1.25;">
        <div style="font-size: 8.6pt; font-weight: 800; letter-spacing: 0.15pt; white-space: nowrap;">{html.escape(ACADEMY_NAME)}</div>
        <div style="font-size: 7.5pt; font-style: italic; font-weight: 600; white-space: nowrap; margin-top: 0.3mm;">Your Success, Our Commitment</div>
    </div>
</div>

<div class="cover-box">
    <table class="meta-table">
        <tr>
            <td style="width:36%; vertical-align:top; font-size:10.5pt; font-weight:700; line-height:1.48; padding-top:4.5mm; padding-right:1.5mm; word-wrap:break-word;">
                <div>कोड: {code}</div>
                <div>विषय: {subject}</div>
            </td>
            <td style="width:28%; vertical-align:top; text-align:center;">
                <div style="text-align:center; font-size:10pt; font-weight:700; margin-bottom:1.6mm; white-space:nowrap;">{test_type_label}</div>
                <div class="series-box">
                    <div style="font-size:8.5pt; font-weight:700; border-bottom:0.8pt solid #111; padding:0.5mm;">सीरीज़</div>
                    <div style="font-size:14.5pt; font-weight:700; padding:0.8mm;">{series}</div>
                </div>
            </td>
            <td style="width:36%; vertical-align:top; text-align:right; font-size:8.6pt; font-weight:700; padding-top:4.5mm; padding-left:1.5mm;">
                <div>प्रश्न पुस्तिका संख्या</div>
                <div style="margin-top:1mm; border:0.8pt solid #111; display:inline-block; width:28mm; height:6.5mm;"></div>
            </td>
        </tr>
    </table>
    <div style="display:table; width:100%; font-size:10.2pt; font-weight:700; margin-top:0.8mm;">
        <div style="display:table-cell;">समय: {time_str}</div>
        <div style="display:table-cell; text-align:right;">पूर्णांक: {marks}</div>
    </div>

    <div class="roll-row">
        <table style="width:100%; border-collapse:collapse; font-size:8.6pt;">
            <tr>
                <td style="width:30%;">अपना अनुक्रमांक सामने बॉक्स में<br/>अंदर लिखें</td>
                <td style="width:18%; text-align:right; padding-right:2.5mm;">अंकों में &rarr;<br/>शब्दों में</td>
                <td style="width:52%;">
                    <div>{"".join('<span class="roll-digit-box"></span>' for _ in range(8))}</div>
                    <div style="border:0.8pt solid #111; height:5.8mm; width:51.2mm; margin-top:1mm;"></div>
                </td>
            </tr>
        </table>
    </div>

    <table class="pen-invig-table">
        <tr>
            <td style="width:74%; vertical-align:top; font-size:9.9pt; line-height:1.28; padding-right:2.5mm;">
                प्रश्नों के उत्तर के लिये केवल काले बॉल-प्वॉइंट पेन का प्रयोग करें।<br/>
                अभ्यर्थी ओ.एम.आर. उत्तर-पत्रक पर उत्तर देने से पहले सभी अनुदेशों को सावधानीपूर्वक पढ़ लें।<br/>
                आपको अपने सभी उत्तर केवल ओ.एम.आर. उत्तर-पत्रक पर ही देने हैं। परीक्षा के उपरांत मूल प्रति निरीक्षक को सौंप दें तथा अभ्यर्थी प्रति प्राप्त कर लें।
            </td>
            <td style="width:26%; vertical-align:middle;">
                <table style="width:100%; border-collapse:collapse;">
                    <tr><td class="invig-box">अन्तरीक्षक के हस्ताक्षर</td></tr>
                </table>
            </td>
        </tr>
    </table>

    <div class="inst-title">महत्त्वपूर्ण अनुदेश</div>
    <ol class="inst-list">
        <li><b>सभी प्रश्नों के उत्तर दें।</b> सभी प्रश्नों के अंक समान हैं। ओ.एम.आर. उत्तर-पत्रक और प्रश्न-पुस्तिका की क्रम संख्या एकसमान होनी चाहिए।</li>
        <li>उत्तर-पत्रक पर अभ्यर्थी अपना अनुक्रमांक, विषय, प्रश्न-पत्र का सही कोड एवं सीरीज़ निर्धारित स्थान पर अंकित करें अन्यथा उत्तर-पत्रक का मूल्यांकन नहीं किया जाएगा और उसकी ज़िम्मेदारी स्वयं अभ्यर्थी की होगी।</li>
        <li>इस परीक्षण पुस्तिका में <b>{total_q} प्रश्न</b> हैं। प्रत्येक प्रश्न के {opt_cnt_hi} प्रश्न के नीचे दिये गए हैं। इन {opt_word_hi} में से केवल एक ही सही उत्तर है। जिस उत्तर को आप सही या सबसे उचित समझते हैं, उत्तर-पत्रक में उसके अक्षर वाले वृत्त को काले बॉल-प्वॉइंट पेन से पूरा काला कर दें।</li>
        <li>अनुक्रमांक के अलावा परीक्षण पुस्तिका के कवर पेज पर कुछ न लिखें। रफ कार्य के लिये परीक्षण पुस्तिका के अंत में दिये गए दो पृष्ठों का प्रयोग करें।</li>
        <li>परीक्षण पुस्तिका खोलने के तुरंत बाद जाँच करके देख लें कि सभी पृष्ठ भली-भाँति छपे हुए हैं। यदि पुस्तिका में कोई कमी या विसंगति हो, तो निरीक्षक को दिखाकर उसी सीरीज़ व कोड की दूसरी पुस्तिका प्राप्त कर लें।</li>
        <li>इस प्रश्न-पुस्तिका में सभी प्रश्न अंग्रेजी व हिन्दी दोनों भाषाओं में मुद्रित हैं। <b>द्विभाषी (अंग्रेजी/हिन्दी) में किसी भी प्रश्न में अस्पष्टता के मामले में प्रश्न का अंग्रेजी संस्करण प्रभावी होगा।</b></li>
        <li>
            {pen_head_hi}
            <table style="width:100%; margin-top:0.6mm;">
                <tr>
                    <td style="width:76%; vertical-align:top; font-size:10.0pt; line-height:1.24;">
                        {pen_body_hi}
                    </td>
                    <td style="width:24%; vertical-align:middle; text-align:center;">
                        {qr_block}
                    </td>
                </tr>
            </table>
        </li>
    </ol>
    <div class="note-strip">
        <b>नोट:</b> कृपया प्रश्न-पुस्तिका एवं ओ.एम.आर. उत्तर-पत्रक पर मुद्रित क्रम संख्या के एकसमान होने की जाँच कर लें तथा विसंगति की दशा में निरीक्षक से दूसरी पुस्तिका प्राप्त कर लें।
    </div>
</div>

<div class="bottom-bar">
    <div class="bottom-bar-top">जब तक आपको यह परीक्षण पुस्तिका खोलने को न कहा जाए तब तक न खोलें</div>
    <div class="bottom-bar-sub">{bottom_note}</div>
</div>

<div class="cover-footer-wrap">
    <div class="cover-fb-logo">{f'<img src="{logo_bw_uri}" alt="{html.escape(ACADEMY_NAME)}" />' if logo_bw_uri else ""}</div>
    <div class="cover-fb-bar">
        <div class="cover-black-footer">
            <b>Mob:</b> {html.escape(_FOOTER_MOBILES)} &nbsp;|&nbsp; <b>WhatsApp:</b> {html.escape(WHATSAPP_NUMBER)} &nbsp;|&nbsp;
            <b>Email:</b> {html.escape(EMAIL_ADDRESS)}
        </div>
    </div>
</div>
<div style="text-align:center; margin-top:0.3mm; font-size:7.6pt; font-weight:700; color:#111111;">&copy; <a href="{html.escape(web_href)}" style="color:#111111; text-decoration:none;">{html.escape(WEBSITE_URL)}</a></div>
</body>
</html>"""


def _build_english_back_cover_html(
    meta: dict, total_q: int, has_five_opts: bool = False
) -> str:
    uris = _get_asset_uris()
    logo_uri = uris["logo"]
    logo_bw_uri = uris.get("logo_bw") or logo_uri
    qr_uri = uris["qr"]
    logo_tag = (
        f'<img src="{logo_uri}" style="height:10.5mm; width:auto; border:0.5pt solid #111;" />'
        if logo_uri
        else ""
    )
    qr_block = (
        f'<div style="text-align:center; line-height:1.1;"><img src="{qr_uri}" style="width:19mm; height:19mm; display:block; margin:0 auto;" />'
        f'<div style="font-size:6.5pt; font-weight:700; margin-top:0.5mm;">SCAN FOR TELEGRAM</div></div>'
        if qr_uri
        else ""
    )

    series_title = html.escape(meta.get("series_title", "UP-PCS Prelims Test Series–2026"))
    code = html.escape(meta.get("code", "ECA-TS-01"))
    raw_subject_en = meta.get("subject", "GENERAL STUDIES–I")
    subject_en = html.escape(_to_english_meta_value(raw_subject_en))
    if re.search(r"[\u0900-\u097F]", subject_en):
        cand_en = str(meta.get("titleEn") or "").strip()
        if cand_en and not re.search(r"[\u0900-\u097F]", cand_en):
            subject_en = html.escape(cand_en)
    test_type_label = html.escape(_resolve_cover_test_type(meta, raw_subject_en))
    neg_frac = _normalize_neg_fraction(meta)
    pen_head_en, pen_body_en = _penalty_clause_en(neg_frac)
    series = html.escape(meta.get("series", "A"))
    time_en = html.escape(_to_english_meta_value(meta.get("time", "2 Hours")))
    marks = html.escape(meta.get("marks", "200"))
    web_href = WEBSITE_URL if WEBSITE_URL.startswith("http") else f"https://{WEBSITE_URL}"

    opt_cnt_en = "five (5) options (including (e) Not Attempted)" if has_five_opts else "four (4) options"

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
@page {{
    size: A4;
    margin: 9mm 15mm 9mm 15mm;
}}
body {{
    font-family: "Noto Sans", "Noto Sans Devanagari", sans-serif;
    color: #111111;
    margin: 0;
    padding: 0;
}}
.cover-top {{
    display: table;
    width: 100%;
    margin-bottom: 1.8mm;
}}
.cover-top-cell {{
    display: table-cell;
    vertical-align: middle;
}}
.cover-box {{
    border: 1.2pt solid #111111;
    padding: 2.8mm 4mm;
    box-sizing: border-box;
}}
.meta-table {{
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    margin-bottom: 1mm;
}}
.meta-table td {{
    box-sizing: border-box;
}}
.series-box {{
    display: inline-block;
    border: 1pt solid #111111;
    width: 20mm;
    text-align: center;
    margin: 0 auto;
}}
.roll-row {{
    border-top: 0.9pt solid #111111;
    border-bottom: 0.9pt solid #111111;
    padding: 2mm 0;
    margin: 1.8mm 0;
}}
.roll-digit-box {{
    display: inline-block;
    width: 6.4mm;
    height: 6.2mm;
    border: 0.8pt solid #111111;
    margin-right: -0.8pt;
}}
.pen-invig-table {{
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 1.5mm;
}}
.invig-box {{
    border: 0.8pt solid #111111;
    height: 14mm;
    text-align: center;
    vertical-align: bottom;
    font-size: 7.8pt;
    font-weight: 700;
    padding-bottom: 1mm;
}}
.inst-title {{
    text-align: center;
    font-weight: 700;
    font-size: 11.2pt;
    margin: 1.6mm 0 1.3mm 0;
    text-decoration: underline;
}}
.inst-list {{
    font-size: 10.0pt;
    line-height: 1.28;
    padding-left: 5mm;
    margin: 0;
}}
.inst-list li {{
    margin-bottom: 0.9mm;
    text-align: left;
}}
.note-strip {{
    font-size: 8.8pt;
    line-height: 1.24;
    margin-top: 1.1mm;
    padding-top: 1.1mm;
    border-top: 0.6pt dashed #666666;
}}
.bottom-bar {{
    border: 1.1pt solid #111111;
    text-align: center;
    font-size: 8.6pt;
    margin-top: 1.8mm;
}}
.bottom-bar-top {{
    font-weight: 700;
    padding: 1.1mm;
    border-bottom: 0.8pt solid #111111;
}}
.bottom-bar-sub {{
    padding: 0.9mm;
    font-size: 8.2pt;
}}
.cover-footer-wrap {{
    margin-top: 1.4mm;
    width: 100%;
    height: 9.4mm;
    display: table;
    border-collapse: collapse;
}}
.cover-fb-logo {{
    display: table-cell;
    width: 1%;
    vertical-align: middle;
    padding: 0;
    white-space: nowrap;
}}
.cover-fb-logo img {{
    height: 9.4mm;
    width: auto;
    display: block;
    border: 0.7pt solid #111111;
    border-radius: 1.2mm;
    box-sizing: border-box;
}}
.cover-fb-bar {{
    display: table-cell;
    vertical-align: middle;
    padding: 0;
}}
.cover-black-footer {{
    background: #111111;
    color: #ffffff;
    border-radius: 0 1.5mm 1.5mm 0;
    padding: 1.5mm 2.5mm;
    text-align: center;
    font-size: 7.0pt;
    font-weight: 700;
    line-height: 1.25;
    white-space: nowrap;
    margin-left: -0.4mm;
}}
</style>
</head>
<body>
<div class="cover-top">
    <div class="cover-top-cell" style="width: 44mm;">{logo_tag}</div>
    <div class="cover-top-cell" style="text-align: center; font-size: 14pt; font-weight: 700;">{series_title}</div>
    <div class="cover-top-cell" style="width: 44mm; text-align: right; line-height: 1.25;">
        <div style="font-size: 8.6pt; font-weight: 800; letter-spacing: 0.15pt; white-space: nowrap;">{html.escape(ACADEMY_NAME)}</div>
        <div style="font-size: 7.5pt; font-style: italic; font-weight: 600; white-space: nowrap; margin-top: 0.3mm;">Your Success, Our Commitment</div>
    </div>
</div>

<div class="cover-box">
    <table class="meta-table">
        <tr>
            <td style="width:36%; vertical-align:top; font-size:10.4pt; font-weight:700; line-height:1.48; padding-top:4.5mm; padding-right:1.5mm; word-wrap:break-word;">
                <div>CODE: {code}</div>
                <div>SUB: {subject_en}</div>
            </td>
            <td style="width:28%; vertical-align:top; text-align:center;">
                <div style="text-align:center; font-size:10pt; font-weight:700; margin-bottom:1.6mm; white-space:nowrap;">{test_type_label}</div>
                <div class="series-box">
                    <div style="font-size:8.5pt; font-weight:700; border-bottom:0.8pt solid #111; padding:0.5mm;">Series</div>
                    <div style="font-size:14.5pt; font-weight:700; padding:0.8mm;">{series}</div>
                </div>
            </td>
            <td style="width:36%; vertical-align:top; text-align:right; font-size:8.6pt; font-weight:700; padding-top:4.5mm; padding-left:1.5mm;">
                <div>Question Booklet No.</div>
                <div style="margin-top:1mm; border:0.8pt solid #111; display:inline-block; width:28mm; height:6.5mm;"></div>
            </td>
        </tr>
    </table>
    <div style="display:table; width:100%; font-size:10pt; font-weight:700; margin-top:0.8mm;">
        <div style="display:table-cell;">Time: {time_en}</div>
        <div style="display:table-cell; text-align:right;">Max. Marks: {marks}</div>
    </div>

    <div class="roll-row">
        <table style="width:100%; border-collapse:collapse; font-size:8.6pt;">
            <tr>
                <td style="width:30%;">Write your Roll Number<br/>in the box</td>
                <td style="width:18%; text-align:right; padding-right:2.5mm;">In Numbers &rarr;<br/>In Words</td>
                <td style="width:52%;">
                    <div>{"".join('<span class="roll-digit-box"></span>' for _ in range(8))}</div>
                    <div style="border:0.8pt solid #111; height:5.8mm; width:51.2mm; margin-top:1mm;"></div>
                </td>
            </tr>
        </table>
    </div>

    <table class="pen-invig-table">
        <tr>
            <td style="width:74%; vertical-align:top; font-size:8.9pt; line-height:1.28; padding-right:2.5mm;">
                To mark answers use Black Ball-point Pen only.<br/>
                Candidate must read all instructions carefully before marking answers on the OMR Answer-Sheet.<br/>
                Mark all answers on the OMR Answer-Sheet only. After the examination, handover the original OMR Answer-Sheet to the invigilator and collect the candidate copy.
            </td>
            <td style="width:26%; vertical-align:middle;">
                <table style="width:100%; border-collapse:collapse;">
                    <tr><td class="invig-box">Invigilator's Signature</td></tr>
                </table>
            </td>
        </tr>
    </table>

    <div class="inst-title">IMPORTANT INSTRUCTIONS</div>
    <ol class="inst-list">
        <li><b>Answer all questions.</b> All questions carry equal marks. Ensure the Question Booklet and OMR Answer-Sheet bear identical serial numbers.</li>
        <li>The candidate must enter the correct Roll Number, Subject, Paper Code and Series at the designated place on the OMR Answer-Sheet, failing which the Answer-Sheet will not be evaluated and the candidate will be solely responsible.</li>
        <li>This Test Booklet contains <b>{total_q} questions</b>. Each question has {opt_cnt_en} printed below it. Only one option is correct. Darken the circle corresponding to the most appropriate option completely with a Black Ball-point Pen.</li>
        <li>Do not write anything on the cover page of the Test Booklet except Roll Number. Use the two pages provided at the end of this Booklet for rough work.</li>
        <li>Immediately after opening the Booklet, verify that all pages are properly printed. In case of any defect or discrepancy, report immediately to the invigilator for replacement with another Booklet of the same Series and Code.</li>
        <li>All questions in this Booklet are printed in both English and Hindi. <b>In case of any ambiguity or discrepancy in any bilingual question, the English version shall prevail.</b></li>
        <li>
            {pen_head_en}
            <table style="width:100%; margin-top:0.5mm;">
                <tr>
                    <td style="width:76%; vertical-align:top; font-size:9.0pt; line-height:1.25;">
                        {pen_body_en}
                    </td>
                    <td style="width:24%; vertical-align:middle; text-align:center;">
                        {qr_block}
                    </td>
                </tr>
            </table>
        </li>
    </ol>
    <div class="note-strip">
        <b>Note:</b> Please verify that the serial number printed on the Question Booklet matches the OMR Answer-Sheet before starting the test; report any mismatch immediately to the invigilator.
    </div>
</div>

<div class="bottom-bar">
    <div class="bottom-bar-top">DO NOT OPEN THIS TEST BOOKLET UNTIL YOU ARE TOLD TO DO SO.</div>
    <div class="bottom-bar-sub">ध्यान दें: अनुदेशों का हिन्दी रूपांतर इस पुस्तिका के प्रथम पृष्ठ पर छपा है।</div>
</div>

<div class="cover-footer-wrap">
    <div class="cover-fb-logo">{f'<img src="{logo_bw_uri}" alt="{html.escape(ACADEMY_NAME)}" />' if logo_bw_uri else ""}</div>
    <div class="cover-fb-bar">
        <div class="cover-black-footer">
            <b>Mob:</b> {html.escape(_FOOTER_MOBILES)} &nbsp;|&nbsp; <b>WhatsApp:</b> {html.escape(WHATSAPP_NUMBER)} &nbsp;|&nbsp;
            <b>Email:</b> {html.escape(EMAIL_ADDRESS)}
        </div>
    </div>
</div>
<div style="text-align:center; margin-top:0.3mm; font-size:7.6pt; font-weight:700; color:#111111;">&copy; <a href="{html.escape(web_href)}" style="color:#111111; text-decoration:none;">{html.escape(WEBSITE_URL)}</a></div>
</body>
</html>"""


def _build_rough_pages_html(right_title: str, count: int = 2) -> str:
    pages = []
    for idx in range(count):
        pb = 'style="page-break-before: always;"' if idx > 0 else ""
        pages.append(
            f'<div {pb}><div style="text-align:center; font-size:11pt; font-weight:700; margin-top:2mm; letter-spacing:0.3pt;">रफ कार्य हेतु / SPACE FOR ROUGH WORK</div></div>'
        )
    return f"""<!DOCTYPE html>
<html lang="hi">
<head><meta charset="utf-8" /><style>{_common_page_css()}</style></head>
<body>{_running_chrome_html(right_title)}{"".join(pages)}</body>
</html>"""


def _build_omr_sheet_html(meta: dict, total_q: int, has_five_opts: bool = False) -> str:
    """Builds a crisp, authentic 1-page printable OMR Answer Sheet matching exact total_q & 4/5 options."""
    series_title = html.escape(meta.get("series_title", "UP-PCS Prelims Test Series–2026"))
    code = html.escape(meta.get("code", "ECA-TS-01"))
    series = html.escape(meta.get("series", "A"))
    opt_letters = ["A", "B", "C", "D", "E"] if has_five_opts else ["A", "B", "C", "D"]
    total_q = max(1, min(200, int(total_q or 150)))

    num_cols = 5 if total_q > 120 else 4
    rows_per_col = (total_q + num_cols - 1) // num_cols
    col_w = round(100.0 / num_cols, 2)
    bub_sz = "3.4mm" if (num_cols == 5 and has_five_opts) else ("3.7mm" if num_cols == 5 else "4.2mm")
    row_pad = "0.62mm" if rows_per_col > 28 else ("0.85mm" if rows_per_col > 24 else "1.15mm")

    cols_html = []
    for c in range(num_cols):
        start_q = c * rows_per_col + 1
        end_q = min(total_q, (c + 1) * rows_per_col)
        if start_q > total_q:
            break
        r_html = []
        for qn in range(start_q, end_q + 1):
            bubs = "".join(f'<span class="omr-b">{ol}</span>' for ol in opt_letters)
            r_html.append(f'<div class="omr-r"><span class="omr-n">{qn}.</span>{bubs}</div>')
        cols_html.append(f'<td class="omr-col" style="width:{col_w}%;">{"".join(r_html)}</td>')

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
@page {{
    size: A4;
    margin: 10mm 11mm 10mm 11mm;
}}
body {{
    font-family: "Noto Sans", "Noto Sans Devanagari", sans-serif;
    color: #111111;
    margin: 0;
    padding: 0;
}}
.omr-frame {{
    border: 1.4pt solid #111111;
    padding: 3.2mm 3.6mm;
    box-sizing: border-box;
}}
.omr-hdr {{
    display: table;
    width: 100%;
    border-bottom: 1.2pt solid #111111;
    padding-bottom: 2mm;
    margin-bottom: 2.2mm;
}}
.omr-hdr-l {{ display: table-cell; vertical-align: middle; }}
.omr-hdr-r {{ display: table-cell; vertical-align: middle; text-align: right; }}
.omr-brand {{ font-size: 12.5pt; font-weight: 800; letter-spacing: 0.4pt; }}
.omr-sub {{ font-size: 8.2pt; font-weight: 700; margin-top: 0.4mm; }}
.omr-badge {{
    display: inline-block;
    border: 1pt solid #111111;
    padding: 0.9mm 2.5mm;
    font-size: 8.5pt;
    font-weight: 800;
    letter-spacing: 0.4pt;
}}
.omr-meta-grid {{
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 2.2mm;
    font-size: 7.8pt;
}}
.omr-meta-grid td {{
    border: 0.7pt solid #333333;
    padding: 1.3mm 2mm;
    vertical-align: middle;
}}
.omr-digit {{
    display: inline-block;
    width: 4.5mm;
    height: 4.5mm;
    border: 0.7pt solid #111111;
    margin-right: 0.6mm;
    vertical-align: middle;
}}
.omr-inst {{
    font-size: 7.2pt;
    background: #f5f5f5;
    border: 0.6pt solid #444444;
    padding: 1.1mm 2.2mm;
    margin-bottom: 2.4mm;
    text-align: center;
}}
table.omr-grid {{
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
}}
td.omr-col {{
    vertical-align: top;
    border: 0.7pt solid #333333;
    padding: 1.4mm 1.2mm;
    box-sizing: border-box;
}}
.omr-r {{ padding: {row_pad} 0; white-space: nowrap; line-height: 1; }}
.omr-n {{
    display: inline-block;
    width: 6.4mm;
    font-size: 7.3pt;
    font-weight: 700;
    text-align: right;
    padding-right: 1.1mm;
    vertical-align: middle;
}}
.omr-b {{
    display: inline-block;
    width: {bub_sz};
    height: {bub_sz};
    line-height: {bub_sz};
    border: 0.7pt solid #111111;
    border-radius: 50%;
    text-align: center;
    font-size: 5.8pt;
    font-weight: 700;
    margin-right: 0.85mm;
    vertical-align: middle;
}}
.omr-ftr {{
    width: 100%;
    border-collapse: collapse;
    margin-top: 2.6mm;
    font-size: 7.6pt;
}}
.omr-ftr td {{
    border: 0.7pt solid #333333;
    padding: 1.6mm 2.2mm;
    width: 33.33%;
    text-align: center;
    height: 8mm;
    vertical-align: bottom;
}}
.omr-web {{
    text-align: center;
    font-size: 7.4pt;
    font-weight: 700;
    margin-top: 1.6mm;
    color: #222222;
}}
</style>
</head>
<body>
<div class="omr-frame">
    <div class="omr-hdr">
        <div class="omr-hdr-l">
            <div class="omr-brand">{html.escape(ACADEMY_NAME)}</div>
            <div class="omr-sub">{series_title} &nbsp;|&nbsp; Code: {code} &nbsp;|&nbsp; Series: {series}</div>
        </div>
        <div class="omr-hdr-r">
            <span class="omr-badge">OMR ANSWER SHEET ({total_q} Qs)</span>
        </div>
    </div>
    <table class="omr-meta-grid">
        <tr>
            <td style="width:38%;"><b>Candidate Name:</b></td>
            <td style="width:36%; white-space:nowrap;"><b>Roll No.:</b> {"".join('<span class="omr-digit"></span>' for _ in range(8))}</td>
            <td style="width:26%; white-space:nowrap;"><b>Series:</b> <span class="omr-b">A</span><span class="omr-b">B</span><span class="omr-b">C</span><span class="omr-b" style="margin-right:0;">D</span></td>
        </tr>
    </table>
    <div class="omr-inst">
        <b>Instructions:</b> Use <b>Black Ball-Point Pen</b> only. Darken the circle completely &#9679;. Do not tick (&#10003;) or cross (&#10007;). Printable Practice OMR Sheet.
    </div>
    <table class="omr-grid">
        <tr>{"".join(cols_html)}</tr>
    </table>
    <table class="omr-ftr">
        <tr>
            <td><b>Candidate's Signature</b></td>
            <td><b>Score / Correct / Wrong</b></td>
            <td><b>Invigilator's Signature</b></td>
        </tr>
    </table>
    <div class="omr-web">www.eternalcivilacademy.com &nbsp;|&nbsp; Telegram: @EternalCivilAcademy</div>
</div>
</body>
</html>"""


def _est_lines(body: str, options: dict[str, str], chars_per_line: int) -> float:
    """Accurately estimates visual line height (including paired-option & match-list wraps) to equalize HI/EN heights."""
    lines = 0.0
    for ln in (body or "").strip().split("\n"):
        s = ln.strip()
        if not s:
            continue
        if s.startswith("|"):
            cells = [c.strip() for c in s.strip("|").split("|")]
            half_c = max(10, chars_per_line // 2)
            lines += max(1.0, max((len(c) + half_c - 1) // half_c for c in cells))
        else:
            lines += max(1.0, (len(s) + chars_per_line - 1) // chars_per_line)
    if options:
        base_keys = ["a", "b", "c", "d"]
        has_four = all(k in options for k in base_keys)
        # Check paired options ("Left — Right")
        pairs = []
        if has_four:
            for k in base_keys:
                if "\n" not in options[k]:
                    m = _PAIR_OPT_SPLIT_RE.split(options[k], maxsplit=1)
                    if len(m) == 3 and m[0].strip() and m[2].strip():
                        pairs.append((m[0].strip(), m[2].strip()))
        if len(pairs) == 4:
            half_c = max(9, int(chars_per_line * 0.42))
            for lt, rt in pairs:
                l_lns = max(1, (len(lt) + half_c - 1) // half_c)
                r_lns = 1 if len(rt) <= 15 else max(1, (len(rt) + half_c - 1) // half_c)
                lines += max(l_lns, r_lns)
            if "e" in options:
                lines += 1.0
        elif has_four and all(
            len(options[k]) <= 14 and "\n" not in options[k] for k in base_keys
        ):
            lines += 2.0 + (1.0 if "e" in options else 0.0)
        else:
            opt_c = max(10, chars_per_line - 4)
            for v in options.values():
                lines += max(1.0, (len(v) + opt_c - 1) // opt_c)
    return max(1.0, lines)


def _render_question_chunk_html(questions: list[QuestionItem], right_title: str) -> str:
    rows_html = []
    for q in questions:
        # Base rule: Hindi is +1pt larger than English (13pt HI vs 12pt EN) + subtle line-height equalizer
        hi_est = _est_lines(q.hi_body, q.hi_options, chars_per_line=26)
        en_est = _est_lines(q.en_body, q.en_options, chars_per_line=29)
        ratio = en_est / hi_est
        if ratio > 1.22:
            en_fs, en_lh = 11.4, 1.26
            hi_fs, hi_lh = 13.0, 1.52
        elif ratio > 1.08:
            en_fs, en_lh = 11.7, 1.30
            hi_fs, hi_lh = 13.0, 1.46
        elif ratio < 0.85:
            en_fs, en_lh = 12.0, 1.44
            hi_fs, hi_lh = 12.8, 1.32
        else:
            en_fs, en_lh = 12.0, 1.34
            hi_fs, hi_lh = 13.0, 1.42

        # RO/ARO Full-Length 200-Q guard: if a question has Hindi text ONLY (no English),
        # render it cleanly full-width (colspan=2) in Hindi instead of leaving a blank left column.
        has_en_q = bool((q.en_body or "").strip()) or any(bool(str(v or "").strip()) for v in (q.en_options or {}).values())
        has_hi_q = bool((q.hi_body or "").strip()) or any(bool(str(v or "").strip()) for v in (q.hi_options or {}).values())
        if has_hi_q and not has_en_q:
            display_q_no = q.q_no - 140 if q.q_no > 140 else q.q_no
            if q.q_no == 141:
                rows_html.append(
                    """
                    <tr class="q-row">
                        <td colspan="2" style="width:100%; padding:2.6mm 0 1.8mm 0; text-align:center; border-top:1.2pt solid #0B1B3D; border-bottom:1.2pt solid #0B1B3D; background:#f8fafc; font-size:13.0pt; font-weight:700; color:#0B1B3D; letter-spacing:0.3px;">
                            भाग 2 : सामान्य हिंदी (प्रश्न संख्या 1 से 60)
                        </td>
                    </tr>
                    """
                )
            hi_only_blks = _format_question_body_blocks(q.hi_body)
            hi_grid = _is_short_grid_eligible(q.hi_options)
            hi_only_opts = _render_option_blocks(q.hi_options, allow_grid=hi_grid)
            single_micro: list[tuple[str, str]] = [(b, "body") for b in hi_only_blks] + [
                (o, "opt_first" if idx == 0 else "opt") for idx, o in enumerate(hi_only_opts)
            ]
            total_sm = len(single_micro)
            for s_idx, (h_part, kind) in enumerate(single_micro):
                is_first = s_idx == 0
                is_last = s_idx == total_sm - 1
                extra_cls = " q-row-last" if is_last else ""
                if kind == "opt_first":
                    extra_cls += " q-row-optfirst"
                num_hi = f'<div class="q-num-col">{display_q_no}.</div>' if is_first else ""
                rows_html.append(
                    f"""
                    <tr class="q-row{extra_cls}">
                        <td colspan="2" class="col-hi" style="width:100%; border-left:none; padding:0 0 0.45mm 0; font-size:13.0pt; line-height:1.42;">
                            <div class="q-wrap">{num_hi}<div class="q-content-col">{h_part}</div></div>
                        </td>
                    </tr>
                    """
                )
            continue

        # Decompose every question into clean full-width logical micro-rows
        # (Stem, each Statement/Match/AR row, each Option) so WeasyPrint wraps naturally
        # across 100% column width AND splits questions cleanly across page boundaries!
        en_body_blks = _format_question_body_blocks(q.en_body)
        hi_body_blks = _format_question_body_blocks(q.hi_body)
        max_b = max(len(en_body_blks), len(hi_body_blks))
        paired_micro: list[tuple[str, str, str]] = []
        for idx in range(max_b):
            eb = en_body_blks[idx] if idx < len(en_body_blks) else ""
            hb = hi_body_blks[idx] if idx < len(hi_body_blks) else ""
            paired_micro.append((eb, hb, "body"))

        both_grid = _is_short_grid_eligible(q.en_options) and _is_short_grid_eligible(q.hi_options)
        en_opt_blks = _render_option_blocks(q.en_options, allow_grid=both_grid)
        hi_opt_blks = _render_option_blocks(q.hi_options, allow_grid=both_grid)
        max_o = max(len(en_opt_blks), len(hi_opt_blks))
        for idx in range(max_o):
            eo = en_opt_blks[idx] if idx < len(en_opt_blks) else ""
            ho = hi_opt_blks[idx] if idx < len(hi_opt_blks) else ""
            paired_micro.append((eo, ho, "opt_first" if idx == 0 else "opt"))

        total_m = len(paired_micro)
        for m_idx, (en_part, hi_part, kind) in enumerate(paired_micro):
            is_first = m_idx == 0
            is_last = m_idx == total_m - 1
            extra_cls = " q-row-last" if is_last else ""
            if kind == "opt_first":
                extra_cls += " q-row-optfirst"
            num_en = f'<div class="q-num-col">{q.q_no}.</div>' if is_first else ""
            num_hi = f'<div class="q-num-col">{q.q_no}.</div>' if is_first else ""
            rows_html.append(
                f"""
                <tr class="q-row{extra_cls}">
                    <td class="col-en" style="font-size:{en_fs}pt; line-height:{en_lh};">
                        <div class="q-wrap">{num_en}<div class="q-content-col">{en_part}</div></div>
                    </td>
                    <td class="col-hi" style="font-size:{hi_fs}pt; line-height:{hi_lh};">
                        <div class="q-wrap">{num_hi}<div class="q-content-col">{hi_part}</div></div>
                    </td>
                </tr>
                """
            )

    return f"""<!DOCTYPE html>
<html lang="hi">
<head>
<meta charset="utf-8" />
<style>
{_common_page_css()}
table.bilingual-grid {{
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    margin: 0;
    padding: 0;
    break-inside: auto;
    page-break-inside: auto;
}}
tr.q-row {{
    break-inside: auto;
    page-break-inside: auto;
}}
td.col-en {{
    width: 50%;
    orphans: 1;
    widows: 1;
    vertical-align: top;
    padding: 0 2.8mm 0.45mm 0;
    border-right: 0.75pt solid #222222;
    font-size: 12pt;
    line-height: 1.34;
    word-wrap: break-word;
    text-align: left;
    box-sizing: border-box;
    break-inside: auto;
}}
td.col-hi {{
    width: 50%;
    orphans: 1;
    widows: 1;
    vertical-align: top;
    padding: 0 0 0.45mm 2.8mm;
    font-size: 13pt;
    line-height: 1.42;
    word-wrap: break-word;
    text-align: left;
    box-sizing: border-box;
    break-inside: auto;
}}
tr.q-row-optfirst td.col-en,
tr.q-row-optfirst td.col-hi {{
    padding-top: 0.9mm;
}}
tr.q-row-cont td.col-en,
tr.q-row-cont td.col-hi {{
    padding-top: 0;
    padding-bottom: 0;
}}
tr.q-row-last td.col-en,
tr.q-row-last td.col-hi {{
    padding-bottom: 2.8mm;
}}
.match-table-row {{
    width: 100%;
    font-size: 0.90em;
    line-height: 1.3;
    text-align: left;
    break-inside: auto;
}}
.q-wrap {{
    padding-left: 8.8mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.q-num-col {{
    float: left;
    margin-left: -8.8mm;
    width: 8.2mm;
    font-weight: 700;
    text-align: left;
    white-space: nowrap;
}}
.q-content-col {{
    padding: 0;
    break-inside: auto;
}}
.q-body {{
    margin-bottom: 1.1mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.q-stem {{
    margin: 0;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.q-stem-cont {{
    margin: 0;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.q-cont {{
    margin-top: 0.7mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.q-stmt {{
    margin: 0.45mm 0 0 1mm;
    padding-left: 4.5mm;
    text-indent: -4.5mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.q-stmt-cont {{
    margin: 0 0 0 1mm;
    padding-left: 4.5mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.stmt-num {{
    font-weight: 600;
}}
.q-ar {{
    margin: 0.5mm 0 0 0;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.q-ar-cont {{
    margin: 0;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.q-code-lbl {{
    margin-top: 0.7mm;
}}
.match-table {{
    width: 100%;
    margin: 1.1mm 0 1.1mm 0;
    font-size: 0.90em;
    line-height: 1.3;
    text-align: left;
    break-inside: auto;
}}
.match-row {{
    display: table;
    table-layout: fixed;
    width: 100%;
    border-collapse: collapse;
    break-inside: avoid;
}}
.match-cell {{
    display: table-cell;
    vertical-align: top;
    width: 50%;
    padding: 0.55mm 1.8mm 0.55mm 0.8mm;
    box-sizing: border-box;
    text-align: left;
    word-wrap: break-word;
    overflow-wrap: break-word;
}}
.match-cell + .match-cell {{
    border-left: 0.45pt solid #cbd5e1;
    padding-left: 2.0mm;
}}
.match-hdr {{
    font-weight: 700;
    padding-bottom: 0.85mm;
    border-bottom: 0.55pt solid #94a3b8;
}}
.match-stack-wrap {{
    margin: 0.9mm 0 1.0mm 0;
    break-inside: auto;
}}
.match-stack-hdr {{
    font-weight: 700;
    font-size: 0.94em;
    margin: 1.0mm 0 0.45mm 0;
    padding-bottom: 0.35mm;
    border-bottom: 0.45pt solid #cbd5e1;
    break-after: avoid;
}}
.match-stack-hdr2 {{
    margin-top: 1.8mm;
}}
.match-stack-item {{
    font-size: 0.92em;
    line-height: 1.35;
    margin: 0.35mm 0 0.35mm 1.2mm;
    padding-left: 4.5mm;
    text-indent: -4.5mm;
    text-align: left;
    break-inside: avoid;
}}
.q-opts {{
    margin-top: 0.7mm;
    text-align: left;
    break-inside: auto;
}}
.opt-grid {{
    width: 100%;
    break-inside: auto;
}}
.opt-grid-row {{
    display: block;
    width: 100%;
    break-inside: auto;
}}
.opt-grid-cell {{
    display: inline-block;
    vertical-align: top;
    width: 49%;
    padding: 0.35mm 1mm 0.35mm 0;
    box-sizing: border-box;
}}
.opt-grid-full {{
    width: 100%;
    padding: 0.35mm 0;
}}
.opt-pair-table {{
    width: 100%;
    break-inside: auto;
}}
.pair-row {{
    display: flex;
    width: 100%;
    align-items: flex-start;
    padding: 0.35mm 0;
    break-inside: auto;
}}
.pair-lbl {{
    width: 6.8mm;
    flex-shrink: 0;
    font-weight: 700;
    white-space: nowrap;
    padding-right: 1mm;
    box-sizing: border-box;
}}
.pair-left {{
    flex-shrink: 0;
    padding-right: 0;
    box-sizing: border-box;
}}
.pair-dash {{
    width: 8.5mm;
    flex-shrink: 0;
    text-align: center;
    padding: 0;
    white-space: nowrap;
    box-sizing: border-box;
}}
.pair-right {{
    flex: 1;
    padding-left: 0;
    box-sizing: border-box;
}}
.pair-nowrap {{
    white-space: nowrap;
}}
.pair-e {{
    flex: 1;
}}
.opt-row {{
    margin-bottom: 0.55mm;
    padding-left: 6.8mm;
    text-indent: -6.8mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.opt-row-cont {{
    margin: 0;
    padding-left: 6.8mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.opt-lbl {{
    font-weight: 700;
    margin-right: 0.6mm;
}}
</style>
</head>
<body>
{_running_chrome_html(right_title)}
<table class="bilingual-grid">
    <tbody>
        {"".join(rows_html)}
    </tbody>
</table>
</body>
</html>"""


def build_test_question_paper_pdf(
    questions: list[QuestionItem], meta: dict, out_path: Path
) -> Path:
    right_title = meta.get("series_title", "UP-PCS Prelims Test Series–2026")
    has_five_opts = any(
        "e" in q.hi_options or "e" in q.en_options for q in questions
    )
    part_files: list[Path] = []

    p_front = TMP_DIR / f"{out_path.stem}_front.pdf"
    HTML(
        string=_build_hindi_cover_html(meta, len(questions), has_five_opts=has_five_opts)
    ).write_pdf(str(p_front))
    part_files.append(p_front)

    def _is_hi_only_q(item: QuestionItem) -> bool:
        has_en = bool((item.en_body or "").strip()) or any(bool(str(v or "").strip()) for v in (item.en_options or {}).values())
        has_hi = bool((item.hi_body or "").strip()) or any(bool(str(v or "").strip()) for v in (item.hi_options or {}).values())
        return has_hi and not has_en

    # Detect trailing Hindi-only section (e.g. RO/ARO Full-Length Part 2: Q.141-200)
    # so it renders in authentic 2-column Hindi booklet flow (13.0pt, 1-60) with ZERO empty column!
    hi_split_idx = len(questions)
    while hi_split_idx > 0 and _is_hi_only_q(questions[hi_split_idx - 1]):
        hi_split_idx -= 1

    bilingual_qs = questions[:hi_split_idx] if hi_split_idx > 0 else questions
    trailing_hi_qs = questions[hi_split_idx:] if hi_split_idx > 0 and hi_split_idx < len(questions) else []

    for idx in range(0, len(bilingual_qs), CHUNK_SIZE_QUESTIONS):
        chunk = bilingual_qs[idx : idx + CHUNK_SIZE_QUESTIONS]
        p_chunk = TMP_DIR / f"{out_path.stem}_chunk_{idx}.pdf"
        HTML(string=_render_question_chunk_html(chunk, right_title)).write_pdf(
            str(p_chunk)
        )
        part_files.append(p_chunk)

    if trailing_hi_qs:
        renumbered_hi = [
            QuestionItem(
                q_no=i + 1,
                hi_body=q.hi_body,
                hi_options=q.hi_options,
                en_body="",
                en_options={},
                answer=q.answer,
                exp_hi=q.exp_hi,
                exp_en="",
            )
            for i, q in enumerate(trailing_hi_qs)
        ]
        hi_banner = f"भाग 2 : सामान्य हिंदी (प्रश्न संख्या 1 से {len(renumbered_hi)})"
        p_hi_part = TMP_DIR / f"{out_path.stem}_part2_hindi.pdf"
        HTML(
            string=_render_single_lang_question_chunk_html(
                renumbered_hi, "hi", right_title, section_banner=hi_banner
            )
        ).write_pdf(str(p_hi_part))
        part_files.append(p_hi_part)

    p_rough = TMP_DIR / f"{out_path.stem}_rough.pdf"
    HTML(string=_build_rough_pages_html(right_title, count=2)).write_pdf(str(p_rough))
    part_files.append(p_rough)

    p_omr = TMP_DIR / f"{out_path.stem}_omr.pdf"
    HTML(string=_build_omr_sheet_html(meta, len(questions), has_five_opts=has_five_opts)).write_pdf(str(p_omr))
    part_files.append(p_omr)

    p_back = TMP_DIR / f"{out_path.stem}_back.pdf"
    HTML(
        string=_build_english_back_cover_html(
            meta, len(questions), has_five_opts=has_five_opts
        )
    ).write_pdf(str(p_back))
    part_files.append(p_back)

    qp_bookmarks: list[tuple[str, int]] = []
    cur_pg = 0
    for pf_idx, pf in enumerate(part_files):
        pg_cnt = len(PdfReader(str(pf)).pages)
        if pf_idx == 0:
            qp_bookmarks.append(("Cover (Hindi)", cur_pg))
        elif pf == p_rough:
            qp_bookmarks.append(("Rough Work", cur_pg))
        elif pf == p_omr:
            qp_bookmarks.append((f"OMR Answer Sheet ({len(questions)} Qs)", cur_pg))
        elif pf == p_back:
            qp_bookmarks.append(("Back Cover (English)", cur_pg))
        elif pf_idx == 1:
            qp_bookmarks.append((f"Question Paper (1-{len(questions)})", cur_pg))
        cur_pg += pg_cnt

    qp_meta = {
        "/Title": f"{right_title} - {meta.get('code', 'ECA')} Question Paper",
        "/Author": "Eternal Civil Academy",
        "/Subject": str(meta.get("subject", "General Studies")),
        "/Creator": "Eternal Civil Academy PDF Studio",
    }

    _merge_pdfs(
        part_files,
        out_path,
        stamp_numbers=True,
        skip_first=1,
        skip_last=2,
        start_num=2,
        bookmarks=qp_bookmarks,
        pdf_meta=qp_meta,
    )
    for pf in part_files:
        pf.unlink(missing_ok=True)
    return out_path


# ==============================================================================
# 2. TEST SERIES: SINGLE-COLUMN SOLUTION PDF (Hindi OR English)
# ==============================================================================
_SUBHEAD_PATTERNS = [
    (
        re.compile(
            r"^(?:Option-by-Option Analysis|विकल्प-दर-विकल्प विश्लेषण)\s*[:\-–—]?\s*$",
            re.IGNORECASE,
        ),
        "opt_analysis",
    ),
    (
        re.compile(
            r"^(?:Key Additional Facts(?:\s*\(Value-Add\))?|महत्वपूर्ण अतिरिक्त तथ्य(?:\s*\(Value-Add\))?)\s*[:\-–—]?\s*$",
            re.IGNORECASE,
        ),
        "value_add",
    ),
    (
        re.compile(
            r"^(?:Authentic Sources(?:\s*\(References\))?|प्रामाणिक स्रोत(?:\s*\(References\))?)\s*[:\-–—]?\s*$",
            re.IGNORECASE,
        ),
        "references",
    ),
]


_STMT_SPLIT_RE = re.compile(
    r"(?<=\S)\s+(?=(?:कथन\s*\d+[^:।]{0,28}:|अभिकथन\s*\(A\)[^:।]{0,18}:|कारण\s*\(R\)[^:।]{0,18}:|Statement\s*\d+[^:.]{0,28}:|Assertion\s*\(A\)[^:.]{0,18}:|Reason\s*\(R\)[^:.]{0,18}:))",
    flags=re.IGNORECASE,
)
_LEAD_BOLD_RE = re.compile(
    r"^((?:कथन\s*\d+[^:।]{0,28}:|अभिकथन\s*\(A\)[^:।]{0,18}:|कारण\s*\(R\)[^:।]{0,18}:|Statement\s*\d+[^:.]{0,28}:|Assertion\s*\(A\)[^:.]{0,18}:|Reason\s*\(R\)[^:.]{0,18}:))\s*(.*)$",
    flags=re.IGNORECASE,
)
_OPT_VERDICT_PREFIX_RE = re.compile(
    r"^(?:\([A-Ea-e]\)\s*)?(?:"
    r"(?:सही\s+सुमेलित\s+है|बेमेल\s+युग्म\s+है(?:\s*\([^)]*\))?|सही\s+है|गलत\s+है|असत्य\s+है|सत्य\s+है)"
    r"|(?:Correctly\s+matched(?:\s+pair)?(?:\s*\([^)]*\))?|Incorrectly\s+matched(?:\s+pair)?(?:\s*\([^)]*\))?|Correct|Incorrect)"
    r")\s*[;:,—–-]+\s*",
    flags=re.IGNORECASE,
)
_TAUTOLOGY_OPT_RE = re.compile(
    r"^(?:(?:क्योंकि\s+)?(?:कथन|दोनों\s+कथन|तीनों\s+कथन|केवल\s+कथन|अभिकथन|कारण|\([AR]\))|(?:because\s+)?(?:statement|both\s+statement|all\s+statement|only\s+statement|assertion|reason|\([AR]\)))",
    flags=re.IGNORECASE,
)


def _render_single_lang_question_chunk_html(
    questions: list[QuestionItem], lang: str, right_title: str = "", section_banner: str = ""
) -> str:
    """Renders authentic 2-column continuous booklet pages for Hindi-Only (Samanya Hindi) or English-Only (CSAT) papers."""
    is_hi = lang == "hi"
    blocks = []
    for q in questions:
        body = (q.hi_body or q.en_body) if is_hi else (q.en_body or q.hi_body)
        opts = (q.hi_options or q.en_options) if is_hi else (q.en_options or q.hi_options)
        body_blocks = _format_question_body_blocks(body)
        body_html = "".join(body_blocks)
        opt_blocks = _render_option_blocks(opts, allow_grid=True)
        opts_html = "".join(opt_blocks)
        blocks.append(
            f'<div class="sl-q">'
            f'<div class="sl-q-row"><span class="sl-q-num">{q.q_no}.</span><div class="sl-q-body">{body_html}</div></div>'
            f'<div class="sl-q-opts">{opts_html}</div>'
            f'</div>'
        )

    lang_attr = "hi" if is_hi else "en"
    font_fam = '"Noto Sans Devanagari", "Noto Sans", sans-serif' if is_hi else '"Noto Sans", "Noto Sans Devanagari", sans-serif'
    sl_fs = "13.0pt" if is_hi else "12.0pt"
    sl_lh = "1.42" if is_hi else "1.34"
    return f"""<!DOCTYPE html>
<html lang="{lang_attr}">
<head>
<meta charset="utf-8" />
<style>
{_common_page_css()}
body {{
    font-family: {font_fam};
    font-size: {sl_fs};
    line-height: {sl_lh};
    color: #111111;
}}
.sl-flow {{
    column-count: 2;
    column-gap: 7.5mm;
    column-rule: 0.7pt solid #444444;
    width: 100%;
}}
.sl-q {{
    margin-bottom: 3.6mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.sl-q-row {{
    display: flex;
    align-items: flex-start;
}}
.sl-q-num {{
    font-weight: 800;
    min-width: 7mm;
    padding-right: 1.2mm;
    flex-shrink: 0;
}}
.sl-q-body {{
    flex: 1;
    min-width: 0;
    text-align: left;
    overflow-wrap: break-word;
}}
.sl-q-opts {{
    margin-left: 7mm;
    margin-top: 1.1mm;
}}
.q-stem, .q-stem-cont, .q-cont, .q-ar, .q-ar-cont {{
    margin: 0;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.q-cont {{ margin-top: 0.7mm; }}
.q-stmt {{
    margin: 0.45mm 0 0 1mm;
    padding-left: 4.5mm;
    text-indent: -4.5mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.q-stmt-cont {{
    margin: 0 0 0 1mm;
    padding-left: 4.5mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.stmt-num {{ font-weight: 600; }}
.q-code-lbl {{ margin-top: 0.7mm; }}
.match-table, .match-table-row {{
    width: 100%;
    margin: 1.1mm 0;
    font-size: 0.90em;
    line-height: 1.3;
    text-align: left;
    break-inside: auto;
}}
.match-row {{
    display: table;
    table-layout: fixed;
    width: 100%;
    border-collapse: collapse;
    break-inside: avoid;
}}
.match-cell {{
    display: table-cell;
    vertical-align: top;
    width: 50%;
    padding: 0.55mm 1.8mm 0.55mm 0.8mm;
    box-sizing: border-box;
    text-align: left;
    word-wrap: break-word;
    overflow-wrap: break-word;
}}
.match-cell + .match-cell {{
    border-left: 0.45pt solid #cbd5e1;
    padding-left: 2.0mm;
}}
.match-hdr {{
    font-weight: 700;
    padding-bottom: 0.85mm;
    border-bottom: 0.55pt solid #94a3b8;
}}
.match-stack-wrap {{
    margin: 0.9mm 0 1.0mm 0;
    break-inside: auto;
}}
.match-stack-hdr {{
    font-weight: 700;
    font-size: 0.94em;
    margin: 1.0mm 0 0.45mm 0;
    padding-bottom: 0.35mm;
    border-bottom: 0.45pt solid #cbd5e1;
    break-after: avoid;
}}
.match-stack-hdr2 {{
    margin-top: 1.8mm;
}}
.match-stack-item {{
    font-size: 0.92em;
    line-height: 1.35;
    margin: 0.35mm 0 0.35mm 1.2mm;
    padding-left: 4.5mm;
    text-indent: -4.5mm;
    text-align: left;
    break-inside: avoid;
}}
.opt-grid {{ width: 100%; break-inside: auto; }}
.opt-grid-row {{ display: block; width: 100%; break-inside: auto; }}
.opt-grid-cell {{
    display: inline-block;
    vertical-align: top;
    width: 49%;
    padding: 0.35mm 1mm 0.35mm 0;
    box-sizing: border-box;
}}
.opt-grid-full {{ width: 100%; padding: 0.35mm 0; }}
.opt-pair-table {{ width: 100%; break-inside: auto; }}
.pair-row {{
    display: flex;
    width: 100%;
    align-items: flex-start;
    padding: 0.35mm 0;
    break-inside: auto;
}}
.pair-lbl {{
    width: 6.8mm;
    flex-shrink: 0;
    font-weight: 700;
    white-space: nowrap;
    padding-right: 1mm;
    box-sizing: border-box;
}}
.pair-left {{ flex-shrink: 0; padding-right: 0; box-sizing: border-box; }}
.pair-dash {{
    width: 8.5mm;
    flex-shrink: 0;
    text-align: center;
    padding: 0;
    white-space: nowrap;
    box-sizing: border-box;
}}
.pair-right {{ flex: 1; padding-left: 0; box-sizing: border-box; }}
.pair-nowrap {{ white-space: nowrap; }}
.pair-e {{ flex: 1; }}
.opt-row {{
    margin-bottom: 0.55mm;
    padding-left: 6.8mm;
    text-indent: -6.8mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.opt-row-cont {{
    margin: 0;
    padding-left: 6.8mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.opt-lbl {{ font-weight: 700; margin-right: 0.6mm; }}
</style>
</head>
<body>
{_running_chrome_html(right_title)}
{f'<div style="width:100%; text-align:center; padding:2.2mm 3mm; margin:0 0 3.5mm 0; border-top:1.3pt solid #0B1B3D; border-bottom:1.3pt solid #0B1B3D; background:#f8fafc; font-size:13.5pt; font-weight:800; color:#0B1B3D; letter-spacing:0.3px;">{html.escape(section_banner)}</div>' if section_banner else ''}
<div class="sl-flow">
{"".join(blocks)}
</div>
</body>
</html>"""


def build_single_lang_question_paper_pdf(
    questions: list[QuestionItem],
    lang: str,
    meta: dict,
    output_path: Path,
    progress_cb=None,
) -> Path:
    """Generates a clean single-language (Hindi-Only or English-Only) 2-column continuous Question Paper PDF with Cover, Rough Work & 1-page OMR."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    is_hi = lang == "hi"
    has_five = any(("e" in (q.hi_options or {}) or "e" in (q.en_options or {})) for q in questions)
    total_q = len(questions)
    right_title = f"{meta.get('code', '')} • {meta.get('subject', '')}".strip(" •")

    with tempfile.TemporaryDirectory(prefix="eca_sl_qp_") as tmpdir:
        tmp = Path(tmpdir)
        part_files: list[Path] = []
        section_bookmarks: list[tuple[str, int]] = []
        cur_page = 0

        if progress_cb:
            progress_cb("🎨 Single-Language Cover तैयार हो रहा है...")
        cover_html = (
            _build_hindi_cover_html(meta, total_q, has_five)
            if is_hi
            else _build_english_back_cover_html(meta, total_q, has_five)
        )
        cover_pdf = tmp / "00_cover.pdf"
        HTML(string=cover_html).write_pdf(str(cover_pdf))
        part_files.append(cover_pdf)
        section_bookmarks.append(("Cover (Hindi)" if is_hi else "Cover (English)", cur_page))
        cur_page += len(PdfReader(str(cover_pdf)).pages)

        if progress_cb:
            progress_cb(f"📝 {total_q} प्रश्नों का 2-कॉलम पेपर बन रहा है...")
        q_html = _render_single_lang_question_chunk_html(questions, lang, right_title)
        q_pdf = tmp / "01_questions.pdf"
        HTML(string=q_html).write_pdf(str(q_pdf))
        part_files.append(q_pdf)
        section_bookmarks.append((f"Question Paper (1-{total_q})", cur_page))
        cur_page += len(PdfReader(str(q_pdf)).pages)

        rough_html = _build_rough_pages_html(right_title, count=1)
        rough_pdf = tmp / "02_rough.pdf"
        HTML(string=rough_html).write_pdf(str(rough_pdf))
        part_files.append(rough_pdf)
        section_bookmarks.append(("Rough Work", cur_page))
        cur_page += len(PdfReader(str(rough_pdf)).pages)

        omr_html = _build_omr_sheet_html(meta, total_q, has_five)
        omr_pdf = tmp / "03_omr.pdf"
        HTML(string=omr_html).write_pdf(str(omr_pdf))
        part_files.append(omr_pdf)
        section_bookmarks.append((f"OMR Answer Sheet ({total_q} Qs)", cur_page))
        cur_page += len(PdfReader(str(omr_pdf)).pages)

        lang_label = "Hindi Question Paper" if is_hi else "English Question Paper"
        pdf_meta = {
            "/Title": f"{meta.get('series_title', 'Test Series')} - {meta.get('code', '')} {lang_label}".strip(),
            "/Author": ACADEMY_NAME,
            "/Subject": f"{meta.get('subject', 'General Studies')} ({total_q} Questions)",
            "/Creator": f"{ACADEMY_NAME} PDF Engine",
        }
        _merge_pdfs(part_files, output_path, stamp_numbers=True, skip_first=1, skip_last=1, bookmarks=section_bookmarks, pdf_meta=pdf_meta)
    return output_path


_MD_BOLD_RE = re.compile(r"\*\*([^*\n]+?)\*\*")


def _escape_with_bold(text: str) -> str:
    """Safely HTML-escapes text and converts Markdown **bold** spans to <b>bold</b>."""
    return _MD_BOLD_RE.sub(r"<b>\1</b>", html.escape(text or ""))


def _format_exp_para(text: str) -> str:
    """Bolds structured lead-in labels like 'कथन 1 सही है:' or 'Statement 1 is correct:' and converts **bold**."""
    m = _LEAD_BOLD_RE.match(text.strip())
    if m:
        return f"<b>{_escape_with_bold(m.group(1))}</b> {_escape_with_bold(m.group(2))}"
    return _escape_with_bold(text.strip())


def _format_explanation_html(exp_text: str, is_hi: bool) -> str:
    """
    Renders book-quality structured explanation inside the rounded explanation box:
      - Breaks distinct important points (Statement 1/2/3, Assertion/Reason, paragraphs) onto clean new lines with bold lead-ins
      - Extracts substantive factual insights from option analysis as crisp bullet points (stripping robotic (A)/(B) and tautological filler)
      - Renders Key Additional Facts as clean bullets and Authentic Sources cleanly below
    """
    if not exp_text or not exp_text.strip():
        return ""

    lines = [ln.strip() for ln in exp_text.strip().split("\n")]
    main_paras: list[str] = []
    opt_facts: list[str] = []
    value_items: list[str] = []
    ref_lines: list[str] = []
    cur_kind = "main"

    for ln in lines:
        if not ln:
            continue
        matched_kind = None
        for pat, kind in _SUBHEAD_PATTERNS:
            if pat.match(ln):
                matched_kind = kind
                break
        if matched_kind:
            cur_kind = matched_kind
            continue

        if cur_kind == "main":
            # Split inline multi-statement explanations onto clean separate lines
            sub_chunks = _STMT_SPLIT_RE.split(ln)
            for sc in sub_chunks:
                sc = sc.strip()
                if sc:
                    main_paras.append(sc)
        elif cur_kind == "opt_analysis":
            # Strip (A)-(E) and robotic 'गलत है;' / 'Incorrect;' prefixes; keep only substantive facts
            no_lbl = re.sub(r"^\([A-Ea-e]\)\s*", "", ln).strip()
            cleaned = _OPT_VERDICT_PREFIX_RE.sub("", no_lbl).strip()
            if not cleaned or _TAUTOLOGY_OPT_RE.match(cleaned):
                continue
            cleaned = re.sub(r"^(?:क्योंकि|because)\s+", "", cleaned, flags=re.IGNORECASE).strip()
            if not cleaned or len(cleaned) < 20:
                continue
            # Skip short purely meta summaries like "both statements are authentic"
            if re.search(r"(?:दोनों कथन|तीनों कथन|both statements|all statements).{0,25}(?:सही|सत्य|प्रामाणिक|सत्यापित|correct|true|accurate|authentic|verified)", cleaned, re.IGNORECASE) and len(cleaned) < 95:
                continue
            # Capitalize first letter for English if needed
            if not is_hi and cleaned and cleaned[0].islower():
                cleaned = cleaned[0].upper() + cleaned[1:]
            opt_facts.append(cleaned)
        elif cur_kind == "value_add":
            cleaned_v = re.sub(r"^[-*•]\s*", "", ln).strip()
            if cleaned_v:
                value_items.append(cleaned_v)
        elif cur_kind == "references":
            ref_lines.append(ln)

    exp_word = "व्याख्या:" if is_hi else "Explanation:"
    val_heading = "महत्वपूर्ण अतिरिक्त तथ्य:" if is_hi else "Key Additional Facts:"
    ref_heading = "प्रामाणिक स्रोत:" if is_hi else "Authentic Sources:"

    parts: list[str] = []
    if main_paras:
        first_p = _format_exp_para(main_paras[0])
        parts.append(
            f'<div class="sol-exp-main"><span class="sol-lbl">{exp_word}</span> {first_p}</div>'
        )
        for extra_p in main_paras[1:]:
            parts.append(f'<div class="sol-exp-para">{_format_exp_para(extra_p)}</div>')
    if opt_facts:
        lis = "".join(f"<li>{_escape_with_bold(f)}</li>" for f in opt_facts)
        parts.append(f'<ul class="sol-fact-list">{lis}</ul>')
    if value_items:
        lis = "".join(f"<li>{_escape_with_bold(item)}</li>" for item in value_items)
        parts.append(
            f'<div class="sol-val-title">{val_heading}</div>'
            f'<ul class="sol-value-list">{lis}</ul>'
        )
    if ref_lines:
        refs = "<br/>".join(_escape_with_bold(r) for r in ref_lines)
        parts.append(
            f'<div class="sol-refs"><b>{ref_heading}</b><br/>{refs}</div>'
        )

    return "".join(parts)


def _render_solution_chunk_html(
    questions: list[QuestionItem],
    lang: str,
    meta: dict,
    include_header_key: bool,
    all_questions: list[QuestionItem],
) -> str:
    is_hi = lang == "hi"
    sol_fs = 13.0 if is_hi else 12.0
    title = meta.get("series_title", "UP-PCS Prelims Test Series–2026")
    raw_subject = meta.get("subject", "सामान्य अध्ययन–I")
    subject = html.escape(raw_subject if is_hi else _to_english_meta_value(raw_subject))
    code = html.escape(meta.get("code", "ECA-TS-01"))
    sub_heading = (
        "उत्तर कुंजी एवं विस्तृत व्याख्या (हिन्दी)"
        if is_hi
        else "Answer Key & Detailed Explanations (English)"
    )
    code_lbl = "कोड" if is_hi else "Code"
    sub_lbl = "विषय" if is_hi else "Subject"

    header_block = ""
    if include_header_key:
        key_cells = []
        for q in all_questions:
            ans = html.escape(q.answer.upper() if q.answer else "-")
            key_cells.append(f'<td><a class="key-link" href="#sol-q-{q.q_no}"><b>{q.q_no}.</b> ({ans})</a></td>')
        key_rows = []
        for r_idx in range(0, len(key_cells), 10):
            row_slice = key_cells[r_idx : r_idx + 10]
            while len(row_slice) < 10:
                row_slice.append("<td></td>")
            key_rows.append("<tr>" + "".join(row_slice) + "</tr>")

        key_title = "उत्तर कुंजी (Answer Key)" if is_hi else "Answer Key"
        header_block = f"""
        <div class="sol-banner">
            <div class="sol-title">{html.escape(title)}</div>
            <div class="sol-meta">{code_lbl}: {code} &nbsp;|&nbsp; {sub_lbl}: {subject} &nbsp;|&nbsp; {sub_heading}</div>
        </div>
        <div class="key-heading" id="answer-key-top">{key_title}</div>
        <table class="key-table">
            <tbody>{"".join(key_rows)}</tbody>
        </table>
        """

    sol_items = []
    for q in questions:
        q_text = (q.hi_body or q.en_body) if is_hi else (q.en_body or q.hi_body)
        q_opts = (q.hi_options or q.en_options) if is_hi else (q.en_options or q.hi_options)
        exp_text = (q.exp_hi or q.exp_en) if is_hi else (q.exp_en or q.exp_hi)
        ans_lbl = q.answer.upper() if q.answer else "-"
        ans_word = "सही विकल्प" if is_hi else "Correct Option"
        opts_html = _render_options_html(q_opts)
        exp_html = _format_explanation_html(exp_text, is_hi=is_hi)
        sol_items.append(
            f"""
            <div class="sol-item" id="sol-q-{q.q_no}">
                <div class="sol-q-wrap">
                    <div class="sol-qnum-col">{q.q_no}.</div>
                    <div class="sol-qbody-col">
                        <div class="sol-q-body">{_format_question_body(q_text)}</div>
                        <div class="sol-q-opts">{opts_html}</div>
                    </div>
                </div>
                <div class="sol-exp-box">
                    <div class="sol-ans"><b>{ans_word}: ({ans_lbl})</b></div>
                    {exp_html}
                </div>
            </div>
            """
        )

    return f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="utf-8" />
<style>
{_common_page_css()}
.sol-banner {{
    border: 1.1pt solid #111111;
    padding: 2.2mm 4mm;
    text-align: center;
    margin-bottom: 3mm;
}}
.sol-title {{
    font-size: 13pt;
    font-weight: 700;
}}
.sol-meta {{
    font-size: 9pt;
    margin-top: 0.8mm;
}}
.key-heading {{
    font-size: 10.5pt;
    font-weight: 700;
    margin-bottom: 1.5mm;
    border-bottom: 0.8pt solid #111111;
    padding-bottom: 0.8mm;
    break-after: avoid;
}}
table.key-table {{
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 4mm;
    font-size: 8.2pt;
}}
table.key-table td {{
    border: 0.5pt solid #444444;
    padding: 0.9mm 1mm;
    text-align: center;
}}
a.key-link {{
    color: inherit;
    text-decoration: none;
    display: block;
}}
.match-table {{
    width: 100%;
    margin: 1mm 0;
    font-size: {sol_fs - 0.8}pt;
    break-inside: auto;
}}
.match-row {{
    display: table;
    table-layout: fixed;
    width: 100%;
    border-collapse: collapse;
    break-inside: avoid;
}}
.match-cell {{
    display: table-cell;
    vertical-align: top;
    width: 50%;
    padding: 0.55mm 2.0mm 0.55mm 0.8mm;
    box-sizing: border-box;
    text-align: left;
    word-wrap: break-word;
    overflow-wrap: break-word;
}}
.match-cell + .match-cell {{
    border-left: 0.45pt solid #cbd5e1;
    padding-left: 2.2mm;
}}
.match-hdr {{
    font-weight: 700;
    padding-bottom: 0.85mm;
    border-bottom: 0.55pt solid #94a3b8;
}}
.match-stack-wrap {{
    margin: 0.9mm 0 1.0mm 0;
    break-inside: auto;
}}
.match-stack-hdr {{
    font-weight: 700;
    font-size: 0.94em;
    margin: 1.0mm 0 0.45mm 0;
    padding-bottom: 0.35mm;
    border-bottom: 0.45pt solid #cbd5e1;
    break-after: avoid;
}}
.match-stack-hdr2 {{
    margin-top: 1.8mm;
}}
.match-stack-item {{
    font-size: 0.92em;
    line-height: 1.35;
    margin: 0.35mm 0 0.35mm 1.2mm;
    padding-left: 4.5mm;
    text-indent: -4.5mm;
    text-align: left;
    break-inside: avoid;
}}
.sol-item {{
    margin-bottom: 3.2mm;
    padding-bottom: 0.5mm;
    font-size: {sol_fs}pt;
    line-height: 1.42;
    break-inside: auto;
    page-break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.sol-q-body {{
    break-inside: auto;
    page-break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.sol-q-opts {{
    margin-top: 1mm;
    font-weight: 400;
    break-inside: auto;
}}
.opt-grid {{
    width: 100%;
    break-inside: auto;
}}
.opt-grid-row {{
    display: block;
    width: 100%;
    break-inside: auto;
}}
.opt-grid-cell {{
    display: inline-block;
    vertical-align: top;
    width: 49%;
    padding: 0.35mm 1.5mm 0.35mm 0;
    box-sizing: border-box;
}}
.opt-grid-full {{
    width: 100%;
    padding: 0.35mm 0;
}}
.opt-pair-table {{
    width: 100%;
    break-inside: auto;
}}
.pair-row {{
    display: flex;
    width: 100%;
    align-items: flex-start;
    padding: 0.35mm 0;
    break-inside: auto;
}}
.pair-lbl {{
    width: 6.8mm;
    flex-shrink: 0;
    font-weight: 700;
    white-space: nowrap;
    padding-right: 1mm;
    box-sizing: border-box;
}}
.pair-left {{
    flex-shrink: 0;
    padding-right: 0;
    box-sizing: border-box;
}}
.pair-dash {{
    width: 8.5mm;
    flex-shrink: 0;
    text-align: center;
    padding: 0;
    white-space: nowrap;
    box-sizing: border-box;
}}
.pair-right {{
    flex: 1;
    padding-left: 0;
    box-sizing: border-box;
}}
.pair-nowrap {{
    white-space: nowrap;
}}
.pair-e {{
    flex: 1;
}}
.opt-row {{
    margin-bottom: 0.55mm;
    padding-left: 6.8mm;
    text-indent: -6.8mm;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.opt-lbl {{
    font-weight: 700;
    margin-right: 0.6mm;
}}
.sol-exp-box {{
    border: 0.9pt solid #222222;
    border-radius: 3mm;
    padding: 2.4mm 3.4mm;
    margin-top: 1.8mm;
    background: #ffffff;
    break-inside: auto;
    page-break-inside: auto;
    box-decoration-break: clone;
    orphans: 1;
    widows: 1;
}}
.sol-val-title {{
    font-weight: 700;
    font-size: {sol_fs - 0.5}pt;
    margin: 1.5mm 0 0.6mm 0;
    break-after: auto;
    break-inside: auto;
}}
.sol-q-wrap {{
    padding-left: 9mm;
    margin-bottom: 1mm;
    break-inside: auto;
    page-break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.sol-qnum-col {{
    float: left;
    margin-left: -9mm;
    width: 8.5mm;
    font-weight: 700;
    text-align: left;
    white-space: nowrap;
}}
.sol-qbody-col {{
    font-weight: 600;
    padding: 0;
    text-align: left;
    break-inside: auto;
    page-break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.q-stem {{
    margin: 0;
}}
.q-cont {{
    margin-top: 0.6mm;
}}
.q-stmt {{
    font-weight: 400;
    margin: 0.45mm 0 0.45mm 1.2mm;
    padding-left: 4.5mm;
    text-indent: -4.5mm;
}}
.q-ar {{
    font-weight: 400;
    margin: 0.5mm 0;
}}
.q-code-lbl {{
    margin-top: 0.5mm;
}}
.sol-ans {{
    margin-bottom: 1mm;
    font-size: {sol_fs}pt;
    color: #111111;
    break-after: auto;
    break-inside: auto;
}}
.sol-lbl {{
    font-weight: 700;
}}
.sol-exp-main {{
    text-align: left;
    margin-bottom: 1.2mm;
    orphans: 1;
    widows: 1;
    break-inside: auto;
}}
.sol-exp-para {{
    text-align: left;
    margin-bottom: 1.2mm;
    orphans: 1;
    widows: 1;
    break-inside: auto;
}}
.sol-fact-list {{
    margin: 0.6mm 0 1.4mm 0;
    padding-left: 5mm;
    line-height: 1.38;
    break-inside: auto;
}}
.sol-fact-list li {{
    margin-bottom: 0.6mm;
}}
.sol-subhead {{
    font-weight: 700;
    font-size: 11.5pt;
    margin: 1.2mm 0 0.6mm 0;
    break-after: auto;
    break-inside: auto;
}}
.sol-opt-wrap {{
    margin-bottom: 1.4mm;
    padding-left: 1.5mm;
    break-inside: auto;
}}
.sol-opt-line {{
    margin-bottom: 0.5mm;
    padding-left: 6.5mm;
    text-indent: -6.5mm;
    text-align: left;
    font-size: 11.5pt;
    line-height: 1.38;
    break-inside: auto;
}}
.sol-value-box {{
    background: #f5f5f5;
    border-left: 2pt solid #222222;
    padding: 1.3mm 2.5mm;
    margin: 1.4mm 0;
    break-inside: auto;
    page-break-inside: auto;
    box-decoration-break: clone;
    orphans: 1;
    widows: 1;
}}
.sol-box-title {{
    font-weight: 700;
    font-size: 11pt;
    margin-bottom: 0.5mm;
    break-after: auto;
    break-inside: auto;
}}
.sol-value-list {{
    margin: 0;
    padding-left: 5mm;
    font-size: {sol_fs - 1.0}pt;
    line-height: 1.36;
    break-inside: auto;
}}
.sol-value-list li {{
    margin-bottom: 0.4mm;
}}
.sol-refs {{
    font-size: {sol_fs - 2.0}pt;
    color: #333333;
    margin-top: 1mm;
    line-height: 1.34;
    break-inside: auto;
}}
</style>
</head>
<body>
{_running_chrome_html(title)}
{header_block}
{"".join(sol_items)}
</body>
</html>"""


def build_test_solution_pdf(
    questions: list[QuestionItem], lang: str, meta: dict, out_path: Path
) -> Path:
    part_files: list[Path] = []
    for idx in range(0, len(questions), CHUNK_SIZE_QUESTIONS):
        chunk = questions[idx : idx + CHUNK_SIZE_QUESTIONS]
        p_chunk = TMP_DIR / f"{out_path.stem}_{lang}_chunk_{idx}.pdf"
        html_str = _render_solution_chunk_html(
            questions=chunk,
            lang=lang,
            meta=meta,
            include_header_key=(idx == 0),
            all_questions=questions,
        )
        HTML(string=html_str).write_pdf(str(p_chunk))
        part_files.append(p_chunk)

    sol_label = "Hindi Solution" if lang == "hi" else "English Solution"
    sol_bookmarks = [
        ("Answer Key" if lang != "hi" else "उत्तर कुंजी (Answer Key)", 0),
        ("Detailed Explanations" if lang != "hi" else "विस्तृत व्याख्या", 0),
    ]
    sol_meta = {
        "/Title": f"{meta.get('series_title', 'ECA Test Series')} - {meta.get('code', 'ECA')} {sol_label}",
        "/Author": "Eternal Civil Academy",
        "/Subject": str(meta.get("subject", "General Studies")),
        "/Creator": "Eternal Civil Academy PDF Studio",
    }
    _merge_pdfs(
        part_files,
        out_path,
        stamp_numbers=True,
        start_num=1,
        bookmarks=sol_bookmarks,
        pdf_meta=sol_meta,
    )
    for pf in part_files:
        pf.unlink(missing_ok=True)
    return out_path


# ==============================================================================
# 3. NOTES PDF (Book Style: No Cover, Branding + Note + Exact Index + Chapters)
# ==============================================================================
def _render_notes_front_matter_html(
    subject_title: str,
    note_text: str,
    index_entries: list[tuple[int, str, int]],
    lang: str,
) -> str:
    uris = _get_asset_uris()
    logo_uri = uris["logo"]
    logo_img = (
        f'<img src="{logo_uri}" style="height:16mm; width:auto; border:0.6pt solid #111;" />'
        if logo_uri
        else ""
    )
    tg_short = TELEGRAM_URL.replace("https://", "").replace("http://", "")

    is_hi = lang == "hi"
    pub_note_heading = "प्रकाशकीय एवं अध्ययन नोट" if is_hi else "Editorial & Study Note"
    index_heading = "विषय-सूची (INDEX)" if is_hi else "TABLE OF CONTENTS (INDEX)"
    col_sr = "क्र." if is_hi else "Sr."
    col_ch = "अध्याय / विषय" if is_hi else "Chapter / Topic"
    col_pg = "पृष्ठ सं." if is_hi else "Page No."

    idx_rows = []
    for sr, ch_title, pg_no in index_entries:
        idx_rows.append(
            f"""
            <tr>
                <td style="width:10%; text-align:center;">{sr}</td>
                <td style="width:76%;">{html.escape(ch_title)}</td>
                <td style="width:14%; text-align:center; font-weight:700;">{pg_no}</td>
            </tr>
            """
        )

    return f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="utf-8" />
<style>
{_common_page_css()}
.brand-card {{
    border: 1pt solid #111111;
    padding: 5mm;
    text-align: center;
    margin-bottom: 5mm;
}}
.book-subject {{
    font-size: 16pt;
    font-weight: 700;
    margin: 3mm 0 1.5mm 0;
}}
.contact-strip {{
    font-size: 8.8pt;
    line-height: 1.5;
    border-top: 0.6pt solid #555555;
    padding-top: 2.5mm;
    margin-top: 2.5mm;
}}
.note-box {{
    border: 0.8pt solid #222222;
    padding: 4mm 5mm;
    font-size: 11pt;
    line-height: 1.54;
    text-align: justify;
}}
.note-title {{
    font-size: 12pt;
    font-weight: 700;
    margin-bottom: 2mm;
    border-bottom: 0.7pt solid #222222;
    padding-bottom: 1mm;
}}
.index-page {{
    page-break-before: always;
}}
.index-title {{
    font-size: 14pt;
    font-weight: 700;
    text-align: center;
    border-bottom: 1.2pt solid #111111;
    padding-bottom: 2mm;
    margin-bottom: 4mm;
}}
table.index-table {{
    width: 100%;
    border-collapse: collapse;
    font-size: 11pt;
}}
table.index-table th {{
    background: #111111;
    color: #ffffff;
    padding: 2mm 2.5mm;
    text-align: left;
    border: 0.6pt solid #111111;
}}
table.index-table td {{
    padding: 2mm 2.5mm;
    border: 0.6pt solid #555555;
    line-height: 1.4;
}}
</style>
</head>
<body>
{_running_chrome_html(subject_title)}
<div class="brand-card">
    <div>{logo_img}</div>
    <div class="book-subject">{html.escape(subject_title)}</div>
    <div style="font-size:9.5pt; font-weight:700;">{html.escape(ACADEMY_NAME)}</div>
    <div class="contact-strip">
        <div><b>Mobile:</b> {html.escape(MOBILE_NUMBERS)} &nbsp;|&nbsp; <b>WhatsApp:</b> {html.escape(WHATSAPP_NUMBER)}</div>
        <div><b>Website:</b> {html.escape(WEBSITE_URL)} &nbsp;|&nbsp; <b>Telegram:</b> {html.escape(tg_short)}</div>
    </div>
</div>

{(f'<div class="note-box"><div class="note-title">{pub_note_heading}</div><div>{_fmt_multiline(note_text)}</div></div>') if note_text.strip() else ""}

<div class="index-page">
    <div class="index-title">{index_heading}</div>
    <table class="index-table">
        <thead>
            <tr>
                <th style="text-align:center;">{col_sr}</th>
                <th>{col_ch}</th>
                <th style="text-align:center;">{col_pg}</th>
            </tr>
        </thead>
        <tbody>
            {"".join(idx_rows)}
        </tbody>
    </table>
</div>
</body>
</html>"""


def _render_chapter_html(chapter: NotesChapter, subject_title: str, lang: str) -> str:
    notes_fs = 13.0 if lang == "hi" else 12.0
    blocks_html = [f'<h1 class="chap-title">{html.escape(chapter.title)}</h1>']
    for blk in chapter.blocks:
        btype = blk["type"]
        if btype == "h2":
            blocks_html.append(f'<h2 class="sec-h2">{html.escape(blk["text"])}</h2>')
        elif btype == "h3":
            blocks_html.append(f'<h3 class="sec-h3">{html.escape(blk["text"])}</h3>')
        elif btype == "p":
            blocks_html.append(f'<p class="book-p">{html.escape(blk["text"])}</p>')
        elif btype == "ul":
            lis = "".join(f"<li>{html.escape(it)}</li>" for it in blk["items"])
            blocks_html.append(f'<ul class="book-list">{lis}</ul>')
        elif btype == "ol":
            lis = "".join(f"<li>{html.escape(it)}</li>" for it in blk["items"])
            blocks_html.append(f'<ol class="book-list">{lis}</ol>')
        elif btype == "table":
            rows = blk["rows"]
            if not rows:
                continue
            ths = "".join(f"<th>{html.escape(c)}</th>" for c in rows[0])
            trs = []
            for r in rows[1:]:
                tds = "".join(f"<td>{html.escape(c)}</td>" for c in r)
                trs.append(f"<tr>{tds}</tr>")
            blocks_html.append(
                f'<table class="book-table"><thead><tr>{ths}</tr></thead><tbody>{"".join(trs)}</tbody></table>'
            )

    return f"""<!DOCTYPE html>
<html lang="{lang}">
<head>
<meta charset="utf-8" />
<style>
{_common_page_css()}
.chap-title {{
    font-size: 14.5pt;
    font-weight: 700;
    text-align: center;
    border-top: 1.2pt solid #111111;
    border-bottom: 1.2pt solid #111111;
    padding: 2mm 3mm;
    margin: 0 0 3.5mm 0;
    break-after: avoid;
}}
.sec-h2 {{
    font-size: 13pt;
    font-weight: 700;
    border-bottom: 0.7pt solid #444444;
    padding-bottom: 0.8mm;
    margin: 3mm 0 1.6mm 0;
    break-after: avoid;
}}
.sec-h3 {{
    font-size: 12.2pt;
    font-weight: 700;
    margin: 2.2mm 0 1mm 0;
    break-after: avoid;
}}
.book-p {{
    font-size: {notes_fs}pt;
    line-height: 1.48;
    text-align: left;
    margin: 0 0 2mm 0;
    break-inside: auto;
    orphans: 1;
    widows: 1;
}}
.book-list {{
    font-size: {notes_fs}pt;
    line-height: 1.46;
    margin: 0 0 2mm 0;
    padding-left: 5.5mm;
    break-inside: auto;
}}
.book-list li {{
    margin-bottom: 0.8mm;
    break-inside: auto;
}}
table.book-table {{
    width: 100%;
    border-collapse: collapse;
    margin: 2mm 0 3mm 0;
    font-size: 10.5pt;
    break-inside: auto;
}}
table.book-table th {{
    background: #eeeeee;
    font-weight: 700;
    border: 0.6pt solid #333333;
    padding: 1.4mm 1.8mm;
    text-align: left;
}}
table.book-table td {{
    border: 0.6pt solid #555555;
    padding: 1.3mm 1.8mm;
    vertical-align: top;
}}
table.book-table tr {{
    break-inside: avoid;
}}
</style>
</head>
<body>
{_running_chrome_html(subject_title)}
{"".join(blocks_html)}
</body>
</html>"""


def build_notes_pdf(
    chapters: list[NotesChapter],
    subject_title: str,
    note_text: str,
    lang: str,
    out_path: Path,
) -> Path:
    dummy_index = [(i + 1, ch.title, 0) for i, ch in enumerate(chapters)]
    p_front_dummy = TMP_DIR / f"{out_path.stem}_front_dummy.pdf"
    HTML(
        string=_render_notes_front_matter_html(
            subject_title, note_text, dummy_index, lang
        )
    ).write_pdf(str(p_front_dummy))
    front_pages = len(PdfReader(str(p_front_dummy)).pages)
    p_front_dummy.unlink(missing_ok=True)

    current_page = front_pages + 1
    index_entries: list[tuple[int, str, int]] = []
    chapter_pdfs: list[Path] = []

    for idx, ch in enumerate(chapters, start=1):
        index_entries.append((idx, ch.title, current_page))
        p_ch = TMP_DIR / f"{out_path.stem}_ch_{idx}.pdf"
        HTML(string=_render_chapter_html(ch, subject_title, lang)).write_pdf(str(p_ch))
        chapter_pdfs.append(p_ch)
        current_page += len(PdfReader(str(p_ch)).pages)

    p_front_final = TMP_DIR / f"{out_path.stem}_front_final.pdf"
    HTML(
        string=_render_notes_front_matter_html(
            subject_title, note_text, index_entries, lang
        )
    ).write_pdf(str(p_front_final))

    all_parts = [p_front_final] + chapter_pdfs
    _merge_pdfs(all_parts, out_path, stamp_numbers=True, start_num=1)
    for pf in all_parts:
        pf.unlink(missing_ok=True)
    return out_path
