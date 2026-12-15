import { BilingualCbtQuestion } from "@/lib/siteData";

export interface MistakeExportItem {
  questionNo: number;
  subject: string;
  questionEn: string;
  questionHi: string;
  yourChoice: string;
  correctChoice: string;
  explanationEn: string;
  explanationHi: string;
}

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatBoldHtml(raw: string): string {
  return escapeHtml(raw).replace(/\*\*([^*\n]+?)\*\*/g, "<strong>$1</strong>");
}

const LIST_HDR_RE =
  /^(?:सूची|List)\s*[-–—:]?\s*(?:I{1,2}|1|2)(?:\s*\([^)]*\))?\s*[:\-–—]?\s*$/i;
const LIST_HDR_PREFIX_RE =
  /^((?:सूची|List)\s*[-–—:]?\s*(?:I{1,2}|1|2)(?:\s*\([^)]*\))?\s*[:\-–—]?)\s+(?=\(?[ivxIVX]{1,4}[.)]|\(?\d{1,2}[.)]|\(?[A-Dक-ङ][.)])/i;
const INLINE_LIST2_SPLIT_RE =
  /\s+(?=(?:सूची|List)\s*[-–—:]?\s*(?:II|2)(?:\s*\([^)]*\))?(?:\s*[:\-–—]?\s*$|\s+(?:\(?[ivxIVX]{1,4}[.)]|\(?\d{1,2}[.)]|\(?[A-Dक-ङ][.)])))/i;
const MATCH_ITEM_RE =
  /^(?:\d{1,2}[.)]|\(\d{1,2}\)|\([ivxIVX]{1,4}\)|[ivxIVX]{1,4}[.)]|\([A-Dक-ङ]\)|[A-Dक-ङ][.)])\s+.+$/;
const INLINE_ROMAN_SPLIT_RE = /\s+(?=\((?:ii|iii|iv|v|vi|II|III|IV|V|VI)\)\s+)/;

function expandLines(rawText: string): string[] {
  const rawLines = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const out: string[] = [];
  let inList = false;
  for (const raw of rawLines) {
    const ln = raw.trim();
    if (!ln || /^[-=_]{5,}$/.test(ln)) continue;
    const parts = out.length > 0 && INLINE_LIST2_SPLIT_RE.test(ln) ? ln.split(INLINE_LIST2_SPLIT_RE) : [ln];
    for (let part of parts) {
      part = part.trim();
      if (!part) continue;
      const mPref = part.match(LIST_HDR_PREFIX_RE);
      if (mPref) {
        out.push(mPref[1].trim());
        inList = true;
        part = part.slice(mPref[0].length).trim();
      } else if (LIST_HDR_RE.test(part)) {
        out.push(part);
        inList = true;
        continue;
      }
      if (inList && MATCH_ITEM_RE.test(part) && INLINE_ROMAN_SPLIT_RE.test(part)) {
        for (const sub of part.split(INLINE_ROMAN_SPLIT_RE)) {
          if (sub.trim()) out.push(sub.trim());
        }
      } else {
        out.push(part);
      }
    }
  }
  return out;
}

function renderHtmlTable(rows: string[][]): string {
  if (rows.length === 0) return "";
  const [first, ...rest] = rows;
  const hasHdr =
    rest.length > 0 &&
    first.some((c) => /list|सूची|column|स्तंभ|match|मिलान|feature|विशेषता|state|राज्य/i.test(c));
  const thead = hasHdr
    ? `<thead><tr>${first.map((c) => `<th>${formatBoldHtml(c)}</th>`).join("")}</tr></thead>`
    : "";
  const bodyRows = hasHdr ? rest : rows;
  const tbody = `<tbody>${bodyRows
    .map((r) => `<tr>${r.map((c) => `<td>${formatBoldHtml(c)}</td>`).join("")}</tr>`)
    .join("")}</tbody>`;
  return `<table class="match-tbl">${thead}${tbody}</table>`;
}

function splitLinesHtml(text: string): string {
  const lines = expandLines(text);
  const out: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const ln = lines[i];

    // 1. Pipe-delimited table
    if (ln.startsWith("|") && ln.endsWith("|") && ln.length >= 3) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].startsWith("|") && lines[i].endsWith("|")) {
        const cur = lines[i];
        if (!/^\|[\s:\-|]+\|$/.test(cur)) {
          const cells = cur
            .slice(1, -1)
            .split("|")
            .map((c) => c.trim());
          if (cells.length >= 2) rows.push(cells);
        }
        i++;
      }
      if (rows.length > 0) out.push(renderHtmlTable(rows));
      continue;
    }

    // 2. Stacked सूची-I / सूची-II or List-I / List-II
    if (LIST_HDR_RE.test(ln)) {
      const hdr1 = ln.replace(/[:\-–—\s]+$/, "").trim();
      let j = i + 1;
      const items1: string[] = [];
      while (j < lines.length && MATCH_ITEM_RE.test(lines[j])) {
        items1.push(lines[j]);
        j++;
      }
      if (items1.length >= 2 && j < lines.length && LIST_HDR_RE.test(lines[j])) {
        const hdr2 = lines[j].replace(/[:\-–—\s]+$/, "").trim();
        j++;
        const items2: string[] = [];
        while (j < lines.length && MATCH_ITEM_RE.test(lines[j])) {
          items2.push(lines[j]);
          j++;
        }
        if (items2.length >= 2) {
          const rows: string[][] = [[hdr1, hdr2]];
          const nRows = Math.max(items1.length, items2.length);
          for (let k = 0; k < nRows; k++) {
            rows.push([items1[k] || "", items2[k] || ""]);
          }
          out.push(renderHtmlTable(rows));
          i = j;
          continue;
        }
      }
    }

    out.push(`<div class="q-line">${formatBoldHtml(ln)}</div>`);
    i++;
  }

  return out.join("");
}

function openPrintableHtml(title: string, bodyHtml: string) {
  if (typeof window === "undefined") return;
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>ETERNAL CIVIL ACADEMY - ${escapeHtml(title)}</title>
  <style>
    body { font-family: Arial, "Noto Sans Devanagari", sans-serif; padding: 24px; color: #0f172a; }
    .header { background: #0B1B3D; color: #ffffff; padding: 16px 20px; border-radius: 12px; border-bottom: 4px solid #E60000; margin-bottom: 20px; }
    .brand { font-size: 20px; font-weight: 800; letter-spacing: 0.5px; }
    .tagline { font-size: 12px; font-style: italic; color: #facc15; margin-top: 2px; }
    .sub { font-size: 13px; margin-top: 8px; font-weight: 700; }
    body, div, p { orphans: 1; widows: 1; }
    .q-card { border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px; margin-bottom: 14px; break-inside: auto; page-break-inside: auto; box-decoration-break: clone; -webkit-box-decoration-break: clone; orphans: 1; widows: 1; }
    .q-line { break-inside: auto; page-break-inside: auto; orphans: 1; widows: 1; margin: 0 0 3px 0; line-height: 1.45; }
    .opt { font-size: 13px; margin: 4px 0 4px 12px; color: #1e293b; break-inside: auto; page-break-inside: auto; orphans: 1; widows: 1; }
    .exp-box { font-size: 12px; color: #334155; background: #f8fafc; padding: 8px; border-radius: 6px; break-inside: auto; page-break-inside: auto; box-decoration-break: clone; -webkit-box-decoration-break: clone; orphans: 1; widows: 1; }
    .match-tbl { width: 100%; border-collapse: collapse; margin: 6px 0 8px 0; font-size: 12.5px; font-weight: 500; }
    .match-tbl th, .match-tbl td { border: 1px solid #cbd5e1; padding: 5px 8px; text-align: left; vertical-align: top; }
    .match-tbl th { background: #f1f5f9; color: #0B1B3D; font-weight: 800; }
  </style>
</head>
<body>
  ${bodyHtml}
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

  const printWin = window.open("", "_blank", "width=850,height=900");
  if (printWin) {
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  }
}

// 1. 100% Client-Side Zero-Bandwidth Personalized Mistakes PDF (Unlimited & Free Forever)
export function exportMistakesPdfReport(
  testTitle: string,
  mistakes: MistakeExportItem[],
  lang: "en" | "hi"
) {
  const isHi = lang === "hi";
  const rowsHtml = mistakes
    .map(
      (m, i) => `
      <div class="q-card">
        <div style="font-size:11px; font-weight:700; color:#E60000; margin-bottom:4px;">
          #${i + 1} (Q.${m.questionNo}) • ${escapeHtml(m.subject)}
        </div>
        <div style="font-size:14px; font-weight:700; color:#0B1B3D; margin-bottom:8px;">
          ${splitLinesHtml(isHi ? m.questionHi : m.questionEn)}
        </div>
        <div style="font-size:12px; color:#b91c1c; margin-bottom:4px;">
          <strong>${isHi ? "आपका उत्तर (गलत):" : "Your Answer (Wrong):"}</strong> ${formatBoldHtml(m.yourChoice)}
        </div>
        <div style="font-size:12px; color:#15803d; margin-bottom:6px;">
          <strong>${isHi ? "सही उत्तर:" : "Correct Answer:"}</strong> ${formatBoldHtml(m.correctChoice)}
        </div>
        <div class="exp-box">
          <strong>${isHi ? "व्याख्या:" : "Explanation:"}</strong> ${splitLinesHtml(isHi ? m.explanationHi : m.explanationEn)}
        </div>
      </div>`
    )
    .join("");

  const body = `
    <div class="header">
      <div class="brand">ETERNAL CIVIL ACADEMY</div>
      <div class="tagline">Your Success, Our Commitment</div>
      <div class="sub">${escapeHtml(testTitle)} — ${isHi ? "गलत प्रश्नों का विशेष विश्लेषण (Mistakes PDF)" : "Special Mistakes Analysis PDF"}</div>
    </div>
    ${rowsHtml || `<p>${isHi ? "कोई गलत प्रश्न नहीं है।" : "No wrong questions recorded."}</p>`}`;

  openPrintableHtml("Mistakes Report", body);
}

// 2. 100% Client-Side Zero-Bandwidth Question Paper PDF OR Complete Solution PDF
export function exportTestPaperPdf(
  testTitle: string,
  questions: BilingualCbtQuestion[],
  lang: "en" | "hi",
  includeSolutions: boolean
) {
  const isHi = lang === "hi";
  const subtitle = includeSolutions
    ? isHi
      ? "संपूर्ण उत्तर एवं व्याख्या (Complete Solution PDF)"
      : "Complete Solution & Explanation PDF"
    : isHi
    ? "प्रश्न पत्र (Question Paper PDF)"
    : "Question Paper PDF";

  const rowsHtml = questions
    .map((q, idx) => {
      const qText = isHi ? q.questionHi : q.questionEn;
      const opts = isHi ? q.optionsHi : q.optionsEn;
      const exp = isHi ? q.explanationHi : q.explanationEn;
      return `
      <div class="q-card">
        <div style="font-size:11px; font-weight:700; color:#E60000; margin-bottom:4px;">
          Q.${idx + 1} • ${escapeHtml(q.subject)}
        </div>
        <div style="font-size:14px; font-weight:700; color:#0B1B3D; margin-bottom:8px;">
          ${splitLinesHtml(qText)}
        </div>
        <div class="opt"><strong>(A)</strong> ${formatBoldHtml(opts.A)}</div>
        <div class="opt"><strong>(B)</strong> ${formatBoldHtml(opts.B)}</div>
        <div class="opt"><strong>(C)</strong> ${formatBoldHtml(opts.C)}</div>
        <div class="opt"><strong>(D)</strong> ${formatBoldHtml(opts.D)}</div>
        ${opts.E ? `<div class="opt"><strong>(E)</strong> ${formatBoldHtml(opts.E)}</div>` : ""}
        ${
          includeSolutions
            ? `<div style="margin-top:8px; font-size:12px; color:#15803d; font-weight:700;">
                 ${isHi ? "सही उत्तर:" : "Correct Answer:"} (${escapeHtml(q.correct)}) ${formatBoldHtml(opts[q.correct] || "")}
               </div>
               <div class="exp-box" style="margin-top:6px;">
                 <strong>${isHi ? "व्याख्या:" : "Explanation:"}</strong> ${splitLinesHtml(exp)}
               </div>`
            : ""
        }
      </div>`;
    })
    .join("");

  const body = `
    <div class="header">
      <div class="brand">ETERNAL CIVIL ACADEMY</div>
      <div class="tagline">Your Success, Our Commitment</div>
      <div class="sub">${escapeHtml(testTitle)} — ${subtitle}</div>
    </div>
    ${rowsHtml}`;

  openPrintableHtml(includeSolutions ? "Complete Solution" : "Question Paper", body);
}
