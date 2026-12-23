"use client";

import React from "react";

const LIST_HDR_RE =
  /^(?:सूची|List)\s*[-–—:]?\s*(?:I{1,2}|1|2)(?:\s*\([^)]*\))?\s*[:\-–—]?\s*$/i;
const LIST_HDR_PREFIX_RE =
  /^((?:सूची|List)\s*[-–—:]?\s*(?:I{1,2}|1|2)(?:\s*\([^)]*\))?\s*[:\-–—]?)\s+(?=\(?[ivxIVX]{1,4}[.)]|\(?\d{1,2}[.)]|\(?[A-Dक-ङ][.)])/i;
const INLINE_LIST2_SPLIT_RE =
  /\s+(?=(?:सूची|List)\s*[-–—:]?\s*(?:II|2)(?:\s*\([^)]*\))?(?:\s*[:\-–—]?\s*$|\s+(?:\(?[ivxIVX]{1,4}[.)]|\(?\d{1,2}[.)]|\(?[A-Dक-ङ][.)])))/i;
const MATCH_ITEM_RE =
  /^(?:\d{1,2}[.)]|\(\d{1,2}\)|\([ivxIVX]{1,4}\)|[ivxIVX]{1,4}[.)]|\([A-Dक-ङ]\)|[A-Dक-ङ][.)])\s+.+$/;
const INLINE_ROMAN_SPLIT_RE = /\s+(?=\((?:ii|iii|iv|v|vi|II|III|IV|V|VI)\)\s+)/;

function expandInlineMatchLists(rawLines: string[]): string[] {
  const out: string[] = [];
  let inListSection = false;
  for (const raw of rawLines) {
    const ln = raw.trim();
    if (!ln) continue;
    const parts = out.length > 0 && INLINE_LIST2_SPLIT_RE.test(ln) ? ln.split(INLINE_LIST2_SPLIT_RE) : [ln];
    for (let part of parts) {
      part = part.trim();
      if (!part) continue;
      const mPref = part.match(LIST_HDR_PREFIX_RE);
      if (mPref) {
        out.push(mPref[1].trim());
        inListSection = true;
        part = part.slice(mPref[0].length).trim();
      } else if (LIST_HDR_RE.test(part)) {
        out.push(part);
        inListSection = true;
        continue;
      }
      if (inListSection && MATCH_ITEM_RE.test(part) && INLINE_ROMAN_SPLIT_RE.test(part)) {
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

export function formatExamLineText(text: string): string {
  let s = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (/={5,}|-{5,}/.test(s)) {
    const m = s.match(/(?:^|\s)Q\s*\.?\s*1\s*[\.\):\-]\s*([\s\S]+)$/);
    if (m && m[1].trim().length > 15) s = m[1].trim();
    else s = s.replace(/^[=\-_]{4,}[\s\S]*?[=\-_]{4,}\s*/, "").replace(/^Q\s*\.?\s*\d+\s*[\.\):\-]\s*/, "").trim();
  }
  s = s.replace(/([:।\.?!])\s+(?=(?:[1-6]\.|[1-6]\)|\([ivxIVX]+\))\s+)/g, "$1\n");
  s = s.replace(/([:।\.?!\w\u0900-\u097F])\s+(?=\([a-d]\)\s+)/g, "$1\n");
  s = s.replace(/([:।\.?!])\s+(?=(?:(?:Assertion\s*\(A\)|Reason\s*\(R\)|कथन\s*\(A\)|कारण\s*\(R\))\s*[:\-–—]|Codes\s*:|कूट\s*:))/g, "$1\n");
  s = s.replace(
    /([।\.?!])\s+(?=(?:उपर्युक्त|उपरोक्त|ऊपर दिए गए|नीचे दिए गए|सही उत्तर|सही कूट|Which of the|Select the correct|How many of the|Choose the correct))/g,
    "$1\n"
  );
  return s.replace(/\n{3,}/g, "\n\n").trim();
}

// Selective UPSC/PCS Question-Stem Highlights:
// ONLY structural labels (कथन (A):, कारण (R):, Statement 1, सूची-I, कूट:) and exam-critical negative/trap keywords
// (सही नहीं है, असत्य है, गलत है, NOT correct, INCORRECT). Never bolds ordinary words.
const STEM_SELECTIVE_RE =
  /((?:Assertion\s*\(A\)|Reason\s*\(R\)|कथन\s*\(A\)|कारण\s*\(R\))\s*[:\-–—]|\b(?:NOT\s+correctly\s+matched|not\s+correctly\s+matched|NOT\s+correct|not\s+correct|NOT\s+true|not\s+true|INCORRECT|incorrect|NOT\s+matched|NOT|EXCEPT|FALSE|Statement\s*(?:I{1,3}|[1-4])\s*[:\-–—]?|List\s*[-–]?\s*(?:I{1,2}|[12])\s*[:\-–—]?|Codes?\s*:)\b|(?:सही\s+सुमेलित\s+नहीं\s+हैं?|सुमेलित\s+नहीं\s+हैं?|सही\s+नहीं\s+हैं?|सत्य\s+नहीं\s+हैं?|असत्य\s+हैं?|गलत\s+हैं?|असंगत\s+हैं?|मेल\s+नहीं\s+खात[ाेी]|कथन\s*[1-4]\s*[:\-–—]?|सूची\s*[-–]?\s*(?:I{1,2}|[12])\s*[:\-–—]?|कूट\s*:))/g;

// Subtle, high-value anchors inside plain-text explanations (when **...** is not used):
// Statement/Option verdicts + Constitutional Articles/Amendments/Schedules.
const EXP_ANCHOR_RE =
  /((?:कथन\s*(?:\(A\)|[1-5])(?:\s*(?:और|तथा|एवं)\s*[1-5])?\s*(?:सही|गलत|सत्य|असत्य)\s*हैं?|कारण\s*\(R\)\s*(?:सही|गलत|सत्य|असत्य)\s*है|विकल्प\s*\(?[A-D]\)?\s*(?:सही|गलत)\s*है|अनुच्छेद\s+\d+[क-हA-Za-z]?|\d+(?:वाँ|वां|वें)\s+(?:संविधान\s+)?संशोधन|(?:\d+(?:वीं|वी)|पहली|दूसरी|तीसरी|चौथी|पाँचवीं|छठी|सातवीं|आठवीं|नौवीं|दसवीं|ग्यारहवीं|बारहवीं)\s+अनुसूची)|\b(?:Statement\s*(?:I{1,3}|[1-5])\s+is\s+(?:correct|incorrect|true|false)|Assertion\s*\(A\)\s+is\s+(?:true|false|correct|incorrect)|Reason\s*\(R\)\s+is\s+(?:true|false|correct|incorrect)|Option\s*\(?[A-D]\)?\s+is\s+(?:correct|incorrect)|Article\s+\d+[A-Za-z]?|\d+(?:st|nd|rd|th)\s+(?:Constitutional\s+)?Amendment(?:\s+Act)?|\d+(?:st|nd|rd|th)\s+Schedule)\b)/g;

// Line-start structural heading / label in explanations (e.g. "मुख्य तथ्य:", "• अनुच्छेद 76:", "Note:", "[Key Fact]")
const EXP_LINE_LEAD_RE =
  /^([•▪\-]\s+)?(\[[^\]\n]{2,48}\]|[^\n:।\.?!]{2,48}:)(?=\s|$)/;

function applyRegexBold(text: string, regex: RegExp, keyPrefix: string): React.ReactNode {
  if (!text) return null;
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) => {
    if (idx % 2 === 1 && part) {
      return (
        <strong key={`${keyPrefix}-${idx}`} className="font-bold">
          {part}
        </strong>
      );
    }
    return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
  });
}

export function renderInlineBold(text: string, autoKeywords = false): React.ReactNode {
  const s = String(text || "");
  if (s.includes("**")) {
    const parts = s.split(/(\*\*[^*\n]+?\*\*)/g);
    return parts.map((part, idx) => {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return (
          <strong key={idx} className="font-bold">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return autoKeywords ? (
        <React.Fragment key={idx}>{applyRegexBold(part, STEM_SELECTIVE_RE, `kw-${idx}`)}</React.Fragment>
      ) : (
        <React.Fragment key={idx}>{part}</React.Fragment>
      );
    });
  }
  if (!autoKeywords) return s;
  return applyRegexBold(s, STEM_SELECTIVE_RE, "kw");
}

function renderExplanationLine(line: string, lineIdx: number): React.ReactNode {
  // Normalize leading markdown bullet "* " -> "• "
  const cleanLine = line.replace(/^\*\s+/, "• ");

  // 1. If line already has explicit **...** markdown bolding, respect it cleanly (no over-bolding)
  if (cleanLine.includes("**")) {
    const mLead = cleanLine.match(EXP_LINE_LEAD_RE);
    if (mLead && !mLead[0].includes("**")) {
      const bullet = mLead[1] || "";
      const label = mLead[2];
      const rest = cleanLine.slice(mLead[0].length);
      return (
        <>
          {bullet}
          <strong className="font-bold">{label}</strong>
          {renderInlineBold(rest, false)}
        </>
      );
    }
    return renderInlineBold(cleanLine, false);
  }

  // 2. Plain-text explanation (e.g., Paid Test Series): bold ONLY line-start label + high-value anchors
  const mLead = cleanLine.match(EXP_LINE_LEAD_RE);
  if (mLead) {
    const bullet = mLead[1] || "";
    const label = mLead[2];
    const rest = cleanLine.slice(mLead[0].length);
    return (
      <>
        {bullet}
        <strong className="font-bold">{label}</strong>
        {applyRegexBold(rest, EXP_ANCHOR_RE, `exp-${lineIdx}`)}
      </>
    );
  }

  return applyRegexBold(cleanLine, EXP_ANCHOR_RE, `exp-${lineIdx}`);
}

export function renderExamStem(text: string): React.ReactNode {
  const raw = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!raw) return null;

  const lines = expandInlineMatchLists(raw.split("\n"));
  const blocks: Array<{ type: "text"; lines: string[] } | { type: "table"; rows: string[][] }> = [];
  let textBuf: string[] = [];
  let tableBuf: string[][] = [];

  const flushText = () => {
    const joined = textBuf.join("\n").trim();
    if (joined) blocks.push({ type: "text", lines: [formatExamLineText(joined)] });
    textBuf = [];
  };

  const flushTable = () => {
    if (tableBuf.length > 0) {
      blocks.push({ type: "table", rows: tableBuf });
      tableBuf = [];
    }
  };

  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();

    // 1. Pipe-delimited Match Table: | List-I | List-II |
    if (trimmed.startsWith("|") && trimmed.endsWith("|") && trimmed.length >= 3) {
      if (/^\|[\s:\-|]+\|$/.test(trimmed)) {
        i++;
        continue;
      }
      flushText();
      const cells = trimmed
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      if (cells.length >= 2) {
        tableBuf.push(cells);
      }
      i++;
      continue;
    }

    // 2. Stacked सूची-I / सूची-II or List-I / List-II -> crisp 2-column HTML table
    if (LIST_HDR_RE.test(trimmed)) {
      const hdr1 = trimmed.replace(/[:\-–—\s]+$/, "").trim();
      let j = i + 1;
      const items1: string[] = [];
      while (j < lines.length && MATCH_ITEM_RE.test(lines[j].trim())) {
        items1.push(lines[j].trim());
        j++;
      }
      if (items1.length >= 2 && j < lines.length && LIST_HDR_RE.test(lines[j].trim())) {
        const hdr2 = lines[j].trim().replace(/[:\-–—\s]+$/, "").trim();
        j++;
        const items2: string[] = [];
        while (j < lines.length && MATCH_ITEM_RE.test(lines[j].trim())) {
          items2.push(lines[j].trim());
          j++;
        }
        if (items2.length >= 2) {
          flushTable();
          flushText();
          const rows: string[][] = [[hdr1, hdr2]];
          const nRows = Math.max(items1.length, items2.length);
          for (let k = 0; k < nRows; k++) {
            rows.push([items1[k] || "", items2[k] || ""]);
          }
          blocks.push({ type: "table", rows });
          i = j;
          continue;
        }
      }
    }

    flushTable();
    textBuf.push(trimmed);
    i++;
  }
  flushTable();
  flushText();

  if (!blocks.some((b) => b.type === "table")) {
    const cleanText = blocks.map((b) => (b.type === "text" ? b.lines.join("\n") : "")).join("\n").trim();
    return <span className="block whitespace-pre-line">{renderInlineBold(cleanText || formatExamLineText(raw), true)}</span>;
  }

  return (
    <span className="block space-y-2.5">
      {blocks.map((blk, bIdx) => {
        if (blk.type === "text") {
          return (
            <span key={bIdx} className="block whitespace-pre-line">
              {renderInlineBold(blk.lines.join("\n"), true)}
            </span>
          );
        }
        const [headerRow, ...bodyRows] = blk.rows;
        const looksLikeHeader =
          bodyRows.length > 0 &&
          headerRow.some((cell) => /list|सूची|column|स्तंभ|match|मिलान|feature|विशेषता|state|राज्य/i.test(cell));
        const rowsToRender = looksLikeHeader ? bodyRows : blk.rows;
        return (
          <span key={bIdx} className="block overflow-x-auto my-2">
            <table className="w-full border-collapse rounded-lg overflow-hidden border border-slate-300 text-[13px] sm:text-sm font-medium text-left">
              {looksLikeHeader && (
                <thead>
                  <tr className="bg-slate-100 text-[#0B1B3D]">
                    {headerRow.map((hCell, cIdx) => (
                      <th key={cIdx} className="border border-slate-300 px-3 py-2 font-extrabold">
                        {renderInlineBold(hCell)}
                      </th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {rowsToRender.map((row, rIdx) => (
                  <tr key={rIdx} className={rIdx % 2 === 0 ? "bg-white" : "bg-slate-50/70"}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="border border-slate-300 px-3 py-2 align-top text-slate-800">
                        {renderInlineBold(cell, true)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </span>
        );
      })}
    </span>
  );
}

export function formatExamExplanation(text: string): string {
  let s = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!s) return "";
  s = s.replace(/^\s*[-=_]{5,}\s*$/gm, "");
  s = s.replace(/\s*[•▪]\s*/g, "\n• ").trim();
  s = s.replace(
    /([।\.?!\]])\s+(?=(?:\[मुख्य तथ्य|\[Key Fact|Statement\s+[1-5]|कथन\s+[1-5]|Option\s+[A-D]|विकल्प\s+[A-D]|Key Additional Facts|महत्वपूर्ण अतिरिक्त तथ्य|Authentic Sources|प्रामाणिक स्रोत|निष्कर्ष:|Note:|नोट:))/gi,
    "$1\n"
  );
  return s.replace(/\n{3,}/g, "\n\n").trim();
}

export function renderExamExplanation(text: string): React.ReactNode {
  const formatted = formatExamExplanation(text);
  if (!formatted) return null;
  const lines = formatted.split("\n").map((ln) => ln.trim()).filter(Boolean);
  return (
    <span className="block space-y-2 text-[15px] sm:text-base leading-[1.75]">
      {lines.map((ln, idx) => (
        <span key={idx} className="block">
          {renderExplanationLine(ln, idx)}
        </span>
      ))}
    </span>
  );
}
