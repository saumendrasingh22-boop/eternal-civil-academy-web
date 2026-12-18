import re
from dataclasses import dataclass, field


# Remove Unicode emojis & pictographs while preserving Devanagari, Latin, math, and bullets
_EMOJI_RE = re.compile(
    "["
    "\U0001F300-\U0001F9FF"
    "\U0001FA00-\U0001FAFF"
    "\U00002700-\U000027BF"
    "\U00002600-\U000026FF"
    "\U0000FE00-\U0000FE0F"
    "\U0001F1E6-\U0001F1FF"
    "]+",
    flags=re.UNICODE,
)


def strip_emojis(text: str) -> str:
    if not text:
        return ""
    cleaned = _EMOJI_RE.sub("", text)
    cleaned = (
        cleaned.replace("✅", "")
        .replace("❌", "")
        .replace("📌", "")
        .replace("🔹", "")
        .replace("☑️", "")
        .replace("✔️", "")
    )
    return cleaned


def detect_language(text: str) -> str:
    devanagari_count = len(re.findall(r"[\u0900-\u097F]", text))
    latin_count = len(re.findall(r"[A-Za-z]", text))
    return "hi" if devanagari_count >= max(10, latin_count * 0.25) else "en"


@dataclass
class NotesChapter:
    title: str
    blocks: list[dict] = field(default_factory=list)


def parse_notes_txt(raw_text: str, default_title: str = "अध्याय 1") -> list[NotesChapter]:
    text = strip_emojis(raw_text).replace("\r\n", "\n").replace("\r", "\n")
    lines = text.split("\n")

    chapters: list[NotesChapter] = []
    current_chapter: NotesChapter | None = None

    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        chap_match = re.match(r"^#\s+(.+)$", stripped)
        if not chap_match:
            chap_match = re.match(
                r"^(?:CHAPTER|Chapter|अध्याय)\s*\d*\s*[:\-–—.]\s*(.+)$", stripped
            )
            full_title = stripped if chap_match else ""
        else:
            full_title = chap_match.group(1).strip()

        if chap_match and full_title:
            current_chapter = NotesChapter(title=full_title)
            chapters.append(current_chapter)
            i += 1
            continue

        if current_chapter is None:
            current_chapter = NotesChapter(title=default_title)
            chapters.append(current_chapter)

        if not stripped:
            i += 1
            continue

        h2_match = re.match(r"^##\s+(.+)$", stripped)
        if h2_match:
            current_chapter.blocks.append({"type": "h2", "text": h2_match.group(1).strip()})
            i += 1
            continue

        h3_match = re.match(r"^###\s+(.+)$", stripped)
        if h3_match:
            current_chapter.blocks.append({"type": "h3", "text": h3_match.group(1).strip()})
            i += 1
            continue

        if stripped.startswith("|") and "|" in stripped[1:]:
            table_lines = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                table_lines.append(lines[i].strip())
                i += 1
            rows = []
            for tl in table_lines:
                if re.match(r"^\|[\s:\-\|]+\|$", tl):
                    continue
                cells = [c.strip() for c in tl.strip("|").split("|")]
                rows.append(cells)
            if rows:
                current_chapter.blocks.append({"type": "table", "rows": rows})
            continue

        if re.match(r"^[-*•]\s+", stripped):
            items = []
            while i < len(lines) and re.match(r"^[-*•]\s+", lines[i].strip()):
                items.append(re.sub(r"^[-*•]\s+", "", lines[i].strip()))
                i += 1
            current_chapter.blocks.append({"type": "ul", "items": items})
            continue

        if re.match(r"^\d+[.)]\s+", stripped):
            items = []
            while i < len(lines) and re.match(r"^\d+[.)]\s+", lines[i].strip()):
                items.append(re.sub(r"^\d+[.)]\s+", "", lines[i].strip()))
                i += 1
            current_chapter.blocks.append({"type": "ol", "items": items})
            continue

        para_lines = [stripped]
        i += 1
        while i < len(lines):
            nxt = lines[i].strip()
            if (
                not nxt
                or nxt.startswith("#")
                or nxt.startswith("|")
                or re.match(r"^[-*•]\s+", nxt)
                or re.match(r"^\d+[.)]\s+", nxt)
                or re.match(r"^(?:CHAPTER|Chapter|अध्याय)\s*\d*\s*[:\-–—.]", nxt)
            ):
                break
            para_lines.append(nxt)
            i += 1
        current_chapter.blocks.append({"type": "p", "text": " ".join(para_lines)})

    return [c for c in chapters if c.blocks or c.title]


@dataclass
class QuestionItem:
    q_no: int
    hi_body: str = ""
    hi_options: dict[str, str] = field(default_factory=dict)
    en_body: str = ""
    en_options: dict[str, str] = field(default_factory=dict)
    answer: str = ""
    exp_hi: str = ""
    exp_en: str = ""


# Trailing consolidated answer key / audit summary truncation regex
_TRAILING_SECTION_RE = re.compile(
    r"(?im)^\s*[-=_]{5,}\s*\n+\s*(?:"
    r"CONSOLIDATED\s+ANSWER\s+KEY|"
    r"ANSWER\s+KEY\b|"
    r"FINAL\s+QUALITY|"
    r"AUDIT\s+SUMMARY|"
    r"समेकित\s+उत्तर\s+कुंजी|"
    r"अंतिम\s+गुणवत्ता"
    r").*$",
    flags=re.DOTALL,
)

# Standalone horizontal rule / dash lines & AI verification noise
_RULE_LINE_RE = re.compile(r"(?m)^\s*[-=_]{5,}\s*$")
_VERIFICATION_LINE_RE = re.compile(
    r"(?im)^\s*(?:Verification\s+Status|सत्यापन\s+स्थिति(?:\s*\([^)]*\))?)\s*[:\-–—].*$"
)
_SUBJECT_TAG_RE = re.compile(
    r"^\s*\[(?:Subject|विषय|Topic|अध्याय)\s*[:\-–—][^\]]+\]\s*",
    flags=re.IGNORECASE,
)

# Explanation & Answer markers
_EXP_HEADER_RE = re.compile(
    r"(?im)^(?:Detailed\s+Explanation|विस्तृत\s+व्याख्या|Ex|Exp|Explanation|Solution|व्याख्या|हल)\s*[:\-–—]\s*(.*)$",
    flags=re.DOTALL,
)
_ANS_LINE_RE = re.compile(
    r"(?im)^(?:Ans|Answer|उत्तर)\s*[:\-–—]\s*\(?([a-eA-E])\)?.*$"
)

# Option line matchers (supports 4-option a-d and 5-option a-e BPSC pattern)
_PAREN_OPT_RE = re.compile(r"^(?:\(([a-eA-E])\)|([a-eA-E])\))\s+(.+)$")
_DOT_OPT_RE = re.compile(r"^([a-e])\.\s+(.+)$")

# Match List-I / List-II detection (supports List-I/II, List-1/2, सूची-I/II, सूची-1/2)
_LIST_HEADER_RE = re.compile(
    r"^(List\s*[-–—:\s]?\s*(?:I|1)\b.*?)\s+(List\s*[-–—:\s]?\s*(?:II|2)\b.*)$",
    flags=re.IGNORECASE,
)
_LIST_HEADER_HI_RE = re.compile(
    r"^(सूची\s*[-–—:\s]?\s*(?:I|1|१)\b.*?)\s+(सूची\s*[-–—:\s]?\s*(?:II|2|२)\b.*)$"
)
# Stacked single-list header (e.g. "List-I", "List-I (Committee)", "सूची-I : विषय", "सूची-II (नदी):")
_STACKED_LIST1_HDR_RE = re.compile(
    r"^(?:सूची|List)\s*[-–—:\s]?\s*(?:I|1|१)(?:\s*\([^)]{1,60}\)|\s*[:\-–—]\s*[^:\n]{1,55})?\s*[:\-–—]?\s*$",
    flags=re.IGNORECASE,
)
_STACKED_LIST2_HDR_RE = re.compile(
    r"^(?:सूची|List)\s*[-–—:\s]?\s*(?:II|2|२)(?:\s*\([^)]{1,60}\)|\s*[:\-–—]\s*[^:\n]{1,55})?\s*[:\-–—]?\s*$",
    flags=re.IGNORECASE,
)
# Supports BOTH directions:
# 1) (a)-(e)/(A)-(E)/(क)-(ङ) on left paired with 1.-5./(1)-(5)/i.-v./I.-V. on right
# 2) 1.-5./(1)-(5)/i.-v. on left paired with (a)-(e)/(A)-(E)/A.-E./(क)-(ङ) on right
_LIST_ROW_RE = re.compile(
    r"^(?:\(([a-eA-E]|[क-ङ])\)|([a-eA-E]|[क-ङ])[.)])\s+(.+?)\s+((?:\([1-5]\)|[1-5][.)]|\((?:i{1,3}|iv|v|I{1,3}|IV|V)\)|(?:i{1,3}|iv|I{1,3}|IV|V)[.)])\s+.+)$"
)
_LIST_ROW_REV_RE = re.compile(
    r"^(?:\(([1-5]|i{1,3}|iv|v|I{1,3}|IV|V)\)|([1-5]|i{1,3}|iv|v|I{1,3}|IV|V)[.)])\s+(.+?)\s+((?:\([a-eA-Eक-ङ]\)|[a-eA-Eक-ङ][.)])\s+.+)$"
)
# Extra right-only row when List-II has 5 items and List-I has 4 items (split by numeric vs alpha family!)
_LIST_RIGHT_NUM_RE = re.compile(
    r"^((?:\([1-5]\)|[1-5][.)]|\((?:i{1,3}|iv|v|I{1,3}|IV|V)\)|(?:i{1,3}|iv|I{1,3}|IV|V)[.)])\s+.+)$"
)
_LIST_RIGHT_ALPHA_RE = re.compile(
    r"^((?:\([a-eA-Eक-ङ]\)|[a-eA-Eक-ङ][.)])\s+.+)$"
)
# Stacked match-list item (1-5, i-v, a-e, A-E, क-ङ)
_STACKED_ITEM_RE = re.compile(
    r"^(?:\([1-5]\)|[1-5][.)]|\((?:i{1,3}|iv|v|I{1,3}|IV|V)\)|(?:i{1,3}|iv|v|I{1,3}|IV|V)[.)]|\([a-eA-Eक-ङ]\)|[a-eA-Eक-ङ][.)])\s+.+$"
)
# Detects MCQ option lines like "(A) A-2, B-1, C-3, D-4" or "(E) Not Attempted" so they are NEVER swallowed into a match table!
_MCQ_CODE_OPT_RE = re.compile(
    r"^(?:\([a-eA-E]\)|[a-eA-E]\))\s+(?:[a-dA-D1-4]\s*[-–—]\s*[1-4a-dA-DiIvV]|Not\s+Attempted|प्रयास\s+नहीं\s+किया|None\s+of\s+the\s+above|उपर्युक्त\s+में\s+से)",
    flags=re.IGNORECASE,
)
_CLOSING_INSTRUCTION_RE = re.compile(
    r"^(?:Select\s+the|Choose\s+the|Which\s+of\s+the|Code\s*:|Codes\s*:|नीचे\s+दिए|सही\s+उत्तर|सही\s+कूट|कूट\s*:|उपर्युक्त)",
    flags=re.IGNORECASE,
)


def _clean_trailing_and_noise(text: str) -> str:
    """Removes trailing consolidated answer keys, audit summaries, verification lines, and dash rules."""
    if not text:
        return ""
    text = _TRAILING_SECTION_RE.sub("", text)
    text = _VERIFICATION_LINE_RE.sub("", text)
    text = _RULE_LINE_RE.sub("", text)
    return text.strip()


def _is_valid_right_only_row(rs: str, right_is_alpha: bool, data_row_count: int) -> bool:
    """Only allow a 5th right-only continuation row when it matches the right column's label family and is NOT an MCQ option."""
    if _MCQ_CODE_OPT_RE.match(rs):
        return False
    if right_is_alpha:
        # Must be E./(E)/e./(e)/ङ. when 4 rows exist; NEVER swallow (A)-(D) MCQ options!
        if data_row_count >= 4 and re.match(r"^(?:\([a-dA-D]\)|[a-dA-D]\))\s+", rs):
            return False
        return bool(_LIST_RIGHT_ALPHA_RE.match(rs))
    else:
        return bool(_LIST_RIGHT_NUM_RE.match(rs))


def _convert_match_lists_to_pipe_table(body_text: str) -> str:
    """
    Detects BOTH:
      1) Side-by-side List-I / List-II rows (alpha-left/num-right OR num-left/alpha-right)
      2) Stacked List-I + items followed by List-II + items
    and converts them to pipe-delimited markdown table lines so CBT & pdf_engine
    always render crisp aligned 2-column match tables without mixing List-I & List-II.
    """
    lines = body_text.split("\n")
    out: list[str] = []
    i = 0
    while i < len(lines):
        s = lines[i].strip()
        # Case 1: Side-by-side header ("List-I ... List-II ...")
        hm = _LIST_HEADER_RE.match(s) or _LIST_HEADER_HI_RE.match(s)
        if hm:
            table_rows = [(hm.group(1).strip(), hm.group(2).strip())]
            right_is_alpha = False
            j = i + 1
            while j < len(lines):
                rs = lines[j].strip()
                if not rs:
                    j += 1
                    continue
                rm_fwd = _LIST_ROW_RE.match(rs)
                rm_rev = None if rm_fwd else _LIST_ROW_REV_RE.match(rs)
                rm = rm_fwd or rm_rev
                if rm:
                    if rm_rev:
                        right_is_alpha = True
                    lbl = rm.group(1) or rm.group(2)
                    left_text = rm.group(3).strip()
                    right_cell = rm.group(4).strip()
                    left_cell = f"({lbl}) {left_text}" if rs.startswith("(") else f"{lbl}. {left_text}"
                    table_rows.append((left_cell, right_cell))
                    j += 1
                elif len(table_rows) >= 2 and _is_valid_right_only_row(rs, right_is_alpha, len(table_rows) - 1):
                    table_rows.append(("", rs))
                    j += 1
                else:
                    break
            if len(table_rows) >= 2:
                for left_c, right_c in table_rows:
                    out.append(f"| {left_c} | {right_c} |")
                i = j
                continue

        # Case 2: Stacked List-I + items followed by List-II + items
        if _STACKED_LIST1_HDR_RE.match(s):
            hdr1 = s.rstrip(":-–— ").strip()
            j = i + 1
            items1: list[str] = []
            while j < len(lines):
                rs = lines[j].strip()
                if not rs:
                    j += 1
                    continue
                if _STACKED_LIST2_HDR_RE.match(rs):
                    break
                if _STACKED_ITEM_RE.match(rs) and not _MCQ_CODE_OPT_RE.match(rs):
                    items1.append(rs)
                    j += 1
                else:
                    break
            if len(items1) >= 2 and j < len(lines) and _STACKED_LIST2_HDR_RE.match(lines[j].strip()):
                hdr2 = lines[j].strip().rstrip(":-–— ").strip()
                j += 1
                items2: list[str] = []
                while j < len(lines):
                    rs = lines[j].strip()
                    if not rs:
                        j += 1
                        continue
                    if _CLOSING_INSTRUCTION_RE.match(rs) or _MCQ_CODE_OPT_RE.match(rs):
                        break
                    if _STACKED_ITEM_RE.match(rs):
                        items2.append(rs)
                        j += 1
                    else:
                        break
                if len(items2) >= 2:
                    n_rows = max(len(items1), len(items2))
                    out.append(f"| {hdr1} | {hdr2} |")
                    for k in range(n_rows):
                        l_c = items1[k] if k < len(items1) else ""
                        r_c = items2[k] if k < len(items2) else ""
                        out.append(f"| {l_c} | {r_c} |")
                    i = j
                    continue

        out.append(lines[i])
        i += 1
    return "\n".join(out)


def _match_option_line(
    ln: str, allow_dot_opts: bool = True, in_match_list: bool = False
) -> tuple[str, str] | None:
    """
    Matches option lines (A)-(E), (a)-(e), A)-E), a)-e), and optionally a.-e.
    NEVER false-matches Match List rows like '(a) पुर्तगाली   1. सूरत' or 'a. First Council   1. Mahakassapa'
    or Assertion/Reason labels like 'Assertion (A): ...'.
    """
    s = ln.strip()
    # Inside a Match-List block, NEVER hijack '(a) ... 1. ...' rows as options!
    if in_match_list and (_LIST_ROW_RE.match(s) or _LIST_ROW_REV_RE.match(s)):
        return None
    m = _PAREN_OPT_RE.match(s)
    if m:
        key = (m.group(1) or m.group(2)).lower()
        rest = m.group(3).strip()
        if not rest.startswith(":"):
            return key, rest
    if allow_dot_opts:
        if _LIST_ROW_RE.match(s) or _LIST_ROW_REV_RE.match(s):
            return None
        m2 = _DOT_OPT_RE.match(s)
        if m2:
            return m2.group(1).lower(), m2.group(2).strip()
    return None


def _split_body_and_options(block_text: str) -> tuple[str, dict[str, str], str]:
    """
    Splits a question block into (clean_body_text, options_dict, detected_tick_answer).
    Strips [Subject: ...] / [विषय: ...], preserves Match List-I / List-II tables intact,
    and detects ✅ / ✔️ ticks before stripping emojis.
    """
    cleaned_block = _RULE_LINE_RE.sub("", block_text).strip()
    cleaned_block = _SUBJECT_TAG_RE.sub("", cleaned_block, count=1).strip()

    lines = [ln.rstrip() for ln in cleaned_block.split("\n")]

    # If the block contains standard parenthesized options like (A)/(a)/A)/a),
    # disable dot-style (a., b., c., d.) option matching so Match List rows are NEVER hijacked!
    has_paren_opts = any(
        _PAREN_OPT_RE.match(ln.strip()) and not _LIST_ROW_RE.match(ln.strip())
        for ln in lines
    )
    allow_dot_opts = not has_paren_opts

    body_lines: list[str] = []
    options: dict[str, str] = {}
    current_opt: str | None = None
    tick_ans = ""

    # Expand inline side-by-side options (e.g., "(a) Only 1   (b) Only 2")
    expanded_lines: list[str] = []
    for ln in lines:
        s = ln.strip()
        # Do NOT split Match List header/rows on spaces
        if _LIST_HEADER_RE.match(s) or _LIST_HEADER_HI_RE.match(s) or _LIST_ROW_RE.match(s) or _LIST_ROW_REV_RE.match(s):
            expanded_lines.append(s)
            continue
        parts = re.split(r"(?=\s{2,}(?:\([a-eA-E]\)|[a-eA-E]\))\s)", ln)
        for pt in parts:
            if pt.strip():
                expanded_lines.append(pt.strip())

    in_match_list = False
    match_row_count = 0
    match_right_is_alpha = False
    stacked_stage = 0  # 0 = none, 1 = inside List-I items, 2 = inside List-II items
    for idx_ln, ln in enumerate(expanded_lines):
        s_ln = ln.strip()
        if not current_opt:
            # Side-by-side header
            if _LIST_HEADER_RE.match(s_ln) or _LIST_HEADER_HI_RE.match(s_ln):
                in_match_list = True
                match_row_count = 0
                match_right_is_alpha = False
                stacked_stage = 0
                body_lines.append(strip_emojis(ln))
                continue
            if in_match_list:
                rm_fwd = _LIST_ROW_RE.match(s_ln)
                rm_rev = None if rm_fwd else _LIST_ROW_REV_RE.match(s_ln)
                if rm_fwd or rm_rev:
                    if rm_rev:
                        match_right_is_alpha = True
                    match_row_count += 1
                    body_lines.append(strip_emojis(ln))
                    continue
                if match_row_count >= 1 and _is_valid_right_only_row(s_ln, match_right_is_alpha, match_row_count):
                    body_lines.append(strip_emojis(ln))
                    continue
                # Any other line (e.g. 'कूट:', 'Code:', or '(A) A-2, B-1, ...') exits the match-list block
                in_match_list = False

            # Stacked List-I / List-II protection (prevents List-II (A)-(D) items from being hijacked as MCQ options!)
            if _STACKED_LIST1_HDR_RE.match(s_ln):
                stacked_stage = 1
                body_lines.append(strip_emojis(ln))
                continue
            if stacked_stage == 1:
                if _STACKED_LIST2_HDR_RE.match(s_ln):
                    stacked_stage = 2
                    body_lines.append(strip_emojis(ln))
                    continue
                if _STACKED_ITEM_RE.match(s_ln) and not _MCQ_CODE_OPT_RE.match(s_ln):
                    body_lines.append(strip_emojis(ln))
                    continue
                stacked_stage = 0
            elif stacked_stage == 2:
                if _CLOSING_INSTRUCTION_RE.match(s_ln) or _MCQ_CODE_OPT_RE.match(s_ln):
                    stacked_stage = 0
                elif _STACKED_ITEM_RE.match(s_ln):
                    # Also ensure we don't accidentally swallow real MCQ options if there is no closing instruction:
                    # Check if remaining lines still contain another (A)...(D) option block later!
                    has_later_opts = any(
                        _PAREN_OPT_RE.match(expanded_lines[k].strip())
                        for k in range(idx_ln + 1, len(expanded_lines))
                        if _MCQ_CODE_OPT_RE.match(expanded_lines[k].strip()) or _CLOSING_INSTRUCTION_RE.match(expanded_lines[k].strip())
                    )
                    # If this line is NOT parenthesized (e.g. "A. ...", "a. ...", "1. ...") OR there are later MCQ options, it's a List-II item!
                    if (not _PAREN_OPT_RE.match(s_ln)) or has_later_opts:
                        body_lines.append(strip_emojis(ln))
                        continue
                    stacked_stage = 0
                else:
                    stacked_stage = 0

        opt_parsed = _match_option_line(
            ln, allow_dot_opts=allow_dot_opts, in_match_list=in_match_list
        )
        if opt_parsed:
            key, val = opt_parsed
            if "✅" in val or "✔️" in val or "☑️" in val:
                tick_ans = key
            options[key] = strip_emojis(val).strip()
            current_opt = key
        elif current_opt:
            if "✅" in ln or "✔️" in ln:
                tick_ans = current_opt
            options[current_opt] = (
                options[current_opt] + " " + strip_emojis(ln).strip()
            ).strip()
        else:
            body_lines.append(strip_emojis(ln))

    body_str = "\n".join(body_lines).strip()
    body_str = _convert_match_lists_to_pipe_table(body_str)
    return body_str, options, tick_ans


def parse_bilingual_test_txt(raw_text: str) -> list[QuestionItem]:
    """Parses bilingual .txt with [HI]/[EN]/[ANS]/[EXP_HI]/[EXP_EN] or falls back to single-lang."""
    text = raw_text.replace("\r\n", "\n").replace("\r", "\n")

    if "[HI]" in text or "[EN]" in text:
        chunks = re.split(r"(?m)^(?:Q\.?\s*(\d+)\s*[.:\-)]?)\s*$", text)
        questions: list[QuestionItem] = []
        if len(chunks) >= 3:
            idx = 1
            while idx < len(chunks) - 1:
                q_num = int(chunks[idx])
                body = chunks[idx + 1]
                questions.append(_parse_tagged_block(q_num, body))
                idx += 2
            return questions

        raw_blocks = [b.strip() for b in re.split(r"(?m)^-{3,}$", text) if b.strip()]
        for n, blk in enumerate(raw_blocks, start=1):
            qm = re.match(r"^Q\.?\s*(\d+)\s*[.:\-)]?\s*\n?", blk)
            q_num = int(qm.group(1)) if qm else n
            if qm:
                blk = blk[qm.end() :]
            questions.append(_parse_tagged_block(q_num, blk))
        return questions

    single = parse_single_lang_test_txt(text)
    lang = detect_language(text)
    for q in single:
        if lang == "en":
            q.en_body, q.en_options, q.exp_en = q.hi_body, q.hi_options, q.exp_hi
            q.hi_body, q.hi_options, q.exp_hi = "", {}, ""
    return single


def _parse_tagged_block(q_num: int, block: str) -> QuestionItem:
    item = QuestionItem(q_no=q_num)

    def _extract_tag(tag: str, nxt_tags: list[str]) -> str:
        pat = rf"\[{tag}\](.*?)(?=" + "|".join(rf"\[{t}\]" for t in nxt_tags) + r"|^-{3,}|\Z)"
        m = re.search(pat, block, flags=re.DOTALL | re.MULTILINE)
        return m.group(1).strip() if m else ""

    all_tags = ["HI", "EN", "ANS", "EXP_HI", "EXP_EN"]
    hi_raw = _extract_tag("HI", [t for t in all_tags if t != "HI"])
    en_raw = _extract_tag("EN", ["ANS", "EXP_HI", "EXP_EN"])
    ans_raw = _extract_tag("ANS", ["EXP_HI", "EXP_EN"])
    exp_hi = _extract_tag("EXP_HI", ["EXP_EN"])
    exp_en = _extract_tag("EXP_EN", [])

    tick_hi = ""
    tick_en = ""
    if hi_raw:
        item.hi_body, item.hi_options, tick_hi = _split_body_and_options(hi_raw)
    if en_raw:
        item.en_body, item.en_options, tick_en = _split_body_and_options(en_raw)
    if ans_raw:
        am = re.search(r"([a-eA-E])", ans_raw)
        item.answer = am.group(1).lower() if am else ans_raw.strip().lower()
    elif tick_hi or tick_en:
        item.answer = tick_hi or tick_en

    item.exp_hi = _clean_trailing_and_noise(strip_emojis(exp_hi))
    item.exp_en = _clean_trailing_and_noise(strip_emojis(exp_en))
    return item


def _extract_single_question_from_block(q_num: int, blk: str) -> QuestionItem:
    """
    Cleanly splits a single question block into:
      - Question Body + Match List Table + Real Options (BEFORE Answer / Explanation)
      - Answer key (a-e)
      - Full Explanation (Detailed Explanation + Option-by-Option Analysis + Value-Add + References)
    NEVER allows Option-by-Option Analysis or trailing Audit Summary to leak into Question options!
    """
    blk = _clean_trailing_and_noise(blk)
    ans = ""
    exp = ""

    # 1. Split off Explanation block first (Detailed Explanation / विस्तृत व्याख्या / Explanation / व्याख्या)
    exp_m = _EXP_HEADER_RE.search(blk)
    if exp_m:
        exp = _clean_trailing_and_noise(strip_emojis(exp_m.group(1)))
        blk = blk[: exp_m.start()].strip()

    # 2. Split off Answer line (Answer: (A) / उत्तर: (A))
    # Anything appearing AFTER Answer: (if no explicit Explanation header matched) belongs to exp, NOT options!
    ans_m = _ANS_LINE_RE.search(blk)
    if ans_m:
        ans = ans_m.group(1).lower()
        after_ans = _clean_trailing_and_noise(strip_emojis(blk[ans_m.end() :]))
        if after_ans:
            exp = (after_ans + "\n\n" + exp).strip() if exp else after_ans
        blk = blk[: ans_m.start()].strip()

    body, opts, tick_ans = _split_body_and_options(blk)
    if not ans and tick_ans:
        ans = tick_ans

    return QuestionItem(
        q_no=q_num,
        hi_body=body,
        hi_options=opts,
        answer=ans,
        exp_hi=exp,
    )


def parse_single_lang_test_txt(raw_text: str) -> list[QuestionItem]:
    """
    Smart state-machine parser for single-language .txt files.
    - Truncates trailing Consolidated Answer Key & Audit Summary cleanly.
    - NEVER mistakes numbered statements ("1. ...", "2. ...") inside a UPSC/BPSC
      question for new questions.
    """
    text = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    text = _TRAILING_SECTION_RE.sub("", text).strip()

    # Mode A: Explicit Question 1. / Q1. / Q.1 / Ques 1 / प्रश्न 1 headers exist -> split ONLY on them
    explicit_re = re.compile(
        r"(?m)^(?:Q\.?|Ques\.?|Question|प्रश्न)\s*(\d+)\s*[.):\-]?\s*"
    )
    exp_matches = list(explicit_re.finditer(text))
    if len(exp_matches) >= 2:
        questions: list[QuestionItem] = []
        for idx, m in enumerate(exp_matches):
            q_num = int(m.group(1))
            start = m.end()
            end = exp_matches[idx + 1].start() if idx + 1 < len(exp_matches) else len(text)
            blk = text[start:end].strip()
            questions.append(_extract_single_question_from_block(q_num, blk))
        return questions

    # Mode B: Bare numbered questions (1., 2., 3. ...) -> State machine prevents splitting statements!
    lines = text.split("\n")
    bare_q_re = re.compile(r"^(\d{1,4})\s*[.)]\s+(.+)$")

    blocks: list[tuple[int, list[str]]] = []
    cur_q_no: int | None = None
    cur_lines: list[str] = []
    seen_options_count = 0
    seen_ans_or_exp = False

    for ln in lines:
        stripped = ln.strip()
        bm = bare_q_re.match(stripped)

        if bm:
            num = int(bm.group(1))
            if cur_q_no is None:
                cur_q_no = num
                cur_lines = [bm.group(2)]
                seen_options_count = 0
                seen_ans_or_exp = False
                continue

            is_next_q_num = (num == cur_q_no + 1) or (
                cur_q_no < num <= cur_q_no + 5 and seen_options_count >= 2
            )
            if (seen_options_count >= 2 or seen_ans_or_exp) and is_next_q_num:
                blocks.append((cur_q_no, cur_lines))
                cur_q_no = num
                cur_lines = [bm.group(2)]
                seen_options_count = 0
                seen_ans_or_exp = False
                continue

        if cur_q_no is not None:
            cur_lines.append(ln)
            if _match_option_line(stripped):
                seen_options_count += 1
            elif re.match(
                r"^(?:Ans|Answer|उत्तर|Detailed\s+Explanation|विस्तृत\s+व्याख्या|Ex|Exp|Explanation|Solution|व्याख्या|हल)\s*[:\-–—]",
                stripped,
                re.IGNORECASE,
            ):
                seen_ans_or_exp = True

    if cur_q_no is not None and cur_lines:
        blocks.append((cur_q_no, cur_lines))

    return [
        _extract_single_question_from_block(q_no, "\n".join(q_lns).strip())
        for q_no, q_lns in blocks
    ]


def merge_hindi_english_tests(
    hi_list: list[QuestionItem], en_list: list[QuestionItem]
) -> tuple[list[QuestionItem], dict]:
    """Aligns separate Hindi and English question lists 1-to-1 by q_no."""
    hi_map = {q.q_no: q for q in hi_list}
    en_map = {q.q_no: q for q in en_list}
    all_nums = sorted(set(hi_map.keys()) | set(en_map.keys()))

    merged: list[QuestionItem] = []
    missing_hi: list[int] = []
    missing_en: list[int] = []

    for num in all_nums:
        hq = hi_map.get(num)
        eq = en_map.get(num)
        if not hq:
            missing_hi.append(num)
        if not eq:
            missing_en.append(num)

        merged.append(
            QuestionItem(
                q_no=num,
                hi_body=hq.hi_body if hq else "",
                hi_options=hq.hi_options if hq else {},
                en_body=eq.hi_body if eq else "",
                en_options=eq.hi_options if eq else {},
                answer=(hq.answer if hq and hq.answer else (eq.answer if eq else "")),
                exp_hi=hq.exp_hi if hq else "",
                exp_en=eq.exp_hi if eq else "",
            )
        )

    stats = {
        "total": len(merged),
        "hi_count": len(hi_list),
        "en_count": len(en_list),
        "missing_hi": missing_hi,
        "missing_en": missing_en,
    }
    return merged, stats
