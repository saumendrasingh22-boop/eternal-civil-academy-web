"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileSearch,
  Loader2,
  Play,
  Square,
  X,
  XCircle,
} from "lucide-react";
import {
  isScheduleSoon,
  isTestTimeReached,
  type ScheduledSeriesTest,
  type TestSeriesProgram,
} from "@/lib/testSeriesProgramsTypes";

type AuditSource = "LIVE_CBT" | "PDF_QEN" | "PDF_SHI" | "PDF_SEN" | "CROSS_CHECK";
type AuditSeverity = "error" | "warn";

interface AuditIssue {
  source: AuditSource;
  severity: AuditSeverity;
  code: string;
  message: string;
  page?: number;
  variant?: "qEn" | "sHi" | "sEn";
}

interface PdfVariantAuditSummary {
  variant: "qEn" | "sHi" | "sEn";
  label: string;
  status: "ok" | "warn" | "error" | "missing";
  sizeKb: number;
  pageCount: number;
  detectedQuestions: number;
  blankPages: number[];
  overlapPages: number[];
  answerKeyMap: Record<number, string>;
}

interface TestAuditResult {
  testId: string;
  testNumber: number;
  title: string;
  isLive: boolean;
  scheduleNote: string;
  cbtQuestionCount: number;
  cbtStatus: "ok" | "warn" | "error" | "missing";
  pdfs: Record<"qEn" | "sHi" | "sEn", PdfVariantAuditSummary>;
  issues: AuditIssue[];
}

interface AdminPdfAuditModalProps {
  program: TestSeriesProgram;
  tests: ScheduledSeriesTest[];
  getAdminToken: () => Promise<string>;
  onClose: () => void;
}

const PDFJS_CDN_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs";
const PDFJS_WORKER_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs";

let cachedPdfJsPromise: Promise<any> | null = null;

function loadPdfJsFromCdn(): Promise<any> {
  if (!cachedPdfJsPromise) {
    cachedPdfJsPromise = (async () => {
      const dynamicImport = new Function("u", "return import(u)");
      const mod = await dynamicImport(PDFJS_CDN_URL);
      if (mod?.GlobalWorkerOptions) {
        mod.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
      }
      return mod;
    })();
  }
  return cachedPdfJsPromise;
}

function toAsciiDigits(str: string): string {
  const map: Record<string, string> = {
    "०": "0",
    "१": "1",
    "२": "2",
    "३": "3",
    "४": "4",
    "५": "5",
    "६": "6",
    "७": "7",
    "८": "8",
    "९": "9",
  };
  return String(str || "").replace(/[०-९]/g, (d) => map[d] || d);
}

function extractSignificantNumbers(text: string): string[] {
  const clean = toAsciiDigits(text);
  const matches = clean.match(/\b(?:1[0-9]{3}|20[0-9]{2}|[1-9][0-9]{2})\b/g) || [];
  return Array.from(new Set(matches));
}

function hasGarbageChars(text: string): boolean {
  return /[\uFFFD\u25A1]|(?:\bundefined\b|\bNaN\b|<br\s*\/?>|&nbsp;|&amp;)/i.test(text || "");
}

function isMatchListPrompt(text: string): boolean {
  return /(match\s+list|list[\s-]*i\b|list[\s-]*1\b|सुमेलित\s+कीजिए|सूची[\s-]*i|सूची[\s-]*1|सूची[\s-]*प्रथम)/i.test(
    toAsciiDigits(text)
  );
}

function hasBothListsInText(text: string): boolean {
  const norm = toAsciiDigits(text);
  const hasL1 = /(list[\s-]*i\b|list[\s-]*1\b|सूची[\s-]*i|सूची[\s-]*1|सूची[\s-]*प्रथम)/i.test(norm);
  const hasL2 = /(list[\s-]*ii\b|list[\s-]*2\b|सूची[\s-]*ii|सूची[\s-]*2|सूची[\s-]*द्वितीय)/i.test(norm);
  return hasL1 && hasL2;
}

function extractAnswerKeysFromSolutionPdf(fullText: string): Record<number, string> {
  const map: Record<number, string> = {};
  const norm = toAsciiDigits(fullText);

  // Pattern 1: Q.12 ... Ans: (b) / Answer: B / उत्तर: (b) / सही उत्तर: (b)
  const blockRegex =
    /(?:^|\n|\s)(?:Q\.?\s*|प्र\.?\s*|प्रश्न\s*)?(\d{1,3})\s*[\.\):]\s*([\s\S]{0,600}?)(?=(?:\n\s*(?:Q\.?\s*|प्र\.?\s*|प्रश्न\s*)?\d{1,3}\s*[\.\):])|$)/gi;
  let m: RegExpExecArray | null;
  while ((m = blockRegex.exec(norm)) !== null) {
    const qNo = Number(m[1]);
    if (qNo < 1 || qNo > 200) continue;
    const body = m[2] || "";
    const ansM = body.match(
      /(?:Correct\s*Answer|Answer|Ans\.?|सही\s*उत्तर|उत्तर)\s*[:\-–]?\s*\(?\s*([A-Ea-e])\s*\)?/i
    );
    if (ansM && ansM[1]) {
      map[qNo] = ansM[1].toUpperCase();
    }
  }

  // Pattern 2: Compact Answer Key Grid e.g. "1. (a)" or "1 - B" at end of Solution PDF
  const gridRegex = /(?:^|\s)(\d{1,3})\s*[\.\-\):]\s*\(?\s*([A-E])\s*\)?(?=\s|$)/g;
  while ((m = gridRegex.exec(norm)) !== null) {
    const qNo = Number(m[1]);
    if (qNo >= 1 && qNo <= 200 && !map[qNo]) {
      map[qNo] = m[2].toUpperCase();
    }
  }

  return map;
}

function sourceBadgeStyle(source: AuditSource): { label: string; cls: string } {
  switch (source) {
    case "LIVE_CBT":
      return { label: "LIVE QUIZ", cls: "bg-indigo-100 text-indigo-800 border-indigo-200" };
    case "PDF_QEN":
      return { label: "Q. PAPER PDF", cls: "bg-sky-100 text-sky-900 border-sky-200" };
    case "PDF_SHI":
      return { label: "व्याख्या PDF (HI)", cls: "bg-amber-100 text-amber-900 border-amber-200" };
    case "PDF_SEN":
      return { label: "SOLUTIONS PDF (EN)", cls: "bg-emerald-100 text-emerald-900 border-emerald-200" };
    case "CROSS_CHECK":
      return { label: "EN↔HI / CBT MISMATCH", cls: "bg-rose-100 text-rose-900 border-rose-200" };
  }
}

export default function AdminPdfAuditModal({
  program,
  tests,
  getAdminToken,
  onClose,
}: AdminPdfAuditModalProps) {
  const [running, setRunning] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>("");
  const [progressPct, setProgressPct] = useState<number>(0);
  const [results, setResults] = useState<TestAuditResult[]>([]);
  const [onlyIssues, setOnlyIssues] = useState<boolean>(false);
  const [previewState, setPreviewState] = useState<{
    testId: string;
    testTitle: string;
    variant: "qEn" | "sHi" | "sEn";
    page: number;
    loading: boolean;
    error: string;
  } | null>(null);

  const cancelRef = useRef<boolean>(false);
  const pdfBufferCacheRef = useRef<Record<string, Uint8Array>>({});
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const isBpsc = /bpsc/i.test(`${program.examTag || ""} ${program.titleEn || ""}`);

  const auditSinglePdfVariant = async (
    pdfjs: any,
    token: string,
    test: ScheduledSeriesTest,
    variant: "qEn" | "sHi" | "sEn",
    label: string,
    expectedQs: number,
    issues: AuditIssue[]
  ): Promise<PdfVariantAuditSummary> => {
    const sourceKey: AuditSource =
      variant === "qEn" ? "PDF_QEN" : variant === "sHi" ? "PDF_SHI" : "PDF_SEN";

    const hasFlag =
      variant === "qEn"
        ? Boolean(test.hasQuestionPdfEn || test.questionPdfEnUrl)
        : variant === "sHi"
        ? Boolean(test.hasSolutionPdfHi || test.solutionPdfHiUrl)
        : Boolean(test.hasSolutionPdfEn || test.solutionPdfEnUrl);

    if (!hasFlag) {
      issues.push({
        source: sourceKey,
        severity: "error",
        code: "PDF_MISSING",
        message: `${label} अपलोड नहीं है (Missing).`,
        variant,
      });
      return {
        variant,
        label,
        status: "missing",
        sizeKb: 0,
        pageCount: 0,
        detectedQuestions: 0,
        blankPages: [],
        overlapPages: [],
        answerKeyMap: {},
      };
    }

    const proxyUrl = `/api/admin/pdf-audit-proxy?programId=${encodeURIComponent(
      program.id
    )}&testId=${encodeURIComponent(test.id)}&variant=${variant}`;

    let bytes: Uint8Array;
    try {
      const resp = await fetch(proxyUrl, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: "no-store",
      });
      if (!resp.ok) {
        const errJson = await resp.json().catch(() => ({}));
        issues.push({
          source: sourceKey,
          severity: "error",
          code: "PDF_FETCH_FAIL",
          message: `${label} लोड नहीं हो सकी (HTTP ${resp.status}: ${errJson?.error || "Fetch failed"}).`,
          variant,
        });
        return {
          variant,
          label,
          status: "error",
          sizeKb: 0,
          pageCount: 0,
          detectedQuestions: 0,
          blankPages: [],
          overlapPages: [],
          answerKeyMap: {},
        };
      }
      const buf = await resp.arrayBuffer();
      bytes = new Uint8Array(buf);
    } catch (e: any) {
      issues.push({
        source: sourceKey,
        severity: "error",
        code: "PDF_NET_ERR",
        message: `${label} डाउनलोड एरर: ${e?.message || "Network error"}`,
        variant,
      });
      return {
        variant,
        label,
        status: "error",
        sizeKb: 0,
        pageCount: 0,
        detectedQuestions: 0,
        blankPages: [],
        overlapPages: [],
        answerKeyMap: {},
      };
    }

    const sizeKb = Math.round(bytes.byteLength / 1024);
    const headerStr = String.fromCharCode(...Array.from(bytes.slice(0, 5)));
    if (headerStr !== "%PDF-") {
      issues.push({
        source: sourceKey,
        severity: "error",
        code: "PDF_CORRUPT",
        message: `${label} करप्ट फ़ाइल है (%PDF- हेडर नहीं मिला, ${sizeKb} KB).`,
        variant,
      });
      return {
        variant,
        label,
        status: "error",
        sizeKb,
        pageCount: 0,
        detectedQuestions: 0,
        blankPages: [],
        overlapPages: [],
        answerKeyMap: {},
      };
    }

    // Cache a copy for 1-click visual page preview
    pdfBufferCacheRef.current[`${test.id}:${variant}`] = bytes.slice();

    let pdfDoc: any;
    try {
      const loadingTask = pdfjs.getDocument({ data: bytes });
      pdfDoc = await loadingTask.promise;
    } catch (e: any) {
      issues.push({
        source: sourceKey,
        severity: "error",
        code: "PDF_PARSE_FAIL",
        message: `${label} PDF.js से नहीं खुल सकी: ${e?.message || "Corrupt PDF"}`,
        variant,
      });
      return {
        variant,
        label,
        status: "error",
        sizeKb,
        pageCount: 0,
        detectedQuestions: 0,
        blankPages: [],
        overlapPages: [],
        answerKeyMap: {},
      };
    }

    const pageCount = Number(pdfDoc.numPages || 0);
    const blankPages: number[] = [];
    const overlapPages: number[] = [];
    const garbagePages: number[] = [];
    const allPageTexts: string[] = [];

    for (let p = 1; p <= pageCount; p++) {
      if (cancelRef.current) break;
      const page = await pdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const rawItems: any[] = Array.isArray(tc?.items) ? tc.items : [];

      interface TextBox {
        str: string;
        x1: number;
        y1: number;
        x2: number;
        y2: number;
      }

      const boxes: TextBox[] = [];
      let bodyTextChars = 0;
      const pageLines: string[] = [];

      for (const it of rawItems) {
        const str = String(it?.str || "").trim();
        if (!str) continue;
        pageLines.push(str);
        const tr = it.transform || [1, 0, 0, 1, 0, 0];
        const x = Number(tr[4] || 0);
        const y = Number(tr[5] || 0);
        const h = Math.max(6, Math.abs(Number(tr[3] || it.height || 10)));
        const w = Math.max(2, Number(it.width || str.length * h * 0.45));

        // Ignore very top header & very bottom footer margins when counting body chars
        const inHeaderFooter = y > viewport.height - 48 || y < 44;
        if (!inHeaderFooter) {
          bodyTextChars += str.replace(/\s+/g, "").length;
          if (str.length >= 2 && w >= 6) {
            boxes.push({ str, x1: x, y1: y, x2: x + w, y2: y + h });
          }
        }
      }

      const pageJoined = pageLines.join(" ");
      allPageTexts.push(pageJoined);

      // 1. Blank / Near-Blank Page Check (skip page 1 cover & final page if cover/end note)
      if (p > 1 && p < pageCount && bodyTextChars < 35) {
        blankPages.push(p);
        issues.push({
          source: sourceKey,
          severity: "error",
          code: "BLANK_PAGE",
          message: `${label} — पेज ${p} खाली या लगभग खाली है (सिर्फ़ ${bodyTextChars} अक्षर)।`,
          page: p,
          variant,
        });
      }

      // 2. Garbage / Broken Font Check
      if (hasGarbageChars(pageJoined)) {
        garbagePages.push(p);
      }

      // 3. Geometric Text Overlap / Collision Check (real x,y,w,h bounding boxes)
      let pageOverlapDetail = "";
      for (let i = 0; i < boxes.length && !pageOverlapDetail; i++) {
        const a = boxes[i];
        const aW = a.x2 - a.x1;
        const aH = a.y2 - a.y1;
        for (let j = i + 1; j < boxes.length; j++) {
          const b = boxes[j];
          // Quick Y reject
          if (b.y1 >= a.y2 || a.y1 >= b.y2) continue;
          if (b.x1 >= a.x2 || a.x1 >= b.x2) continue;
          // Ignore faux-bold duplicate glyphs of identical text rendered at tiny offset (< 2px)
          if (a.str === b.str && Math.abs(a.x1 - b.x1) < 2.2 && Math.abs(a.y1 - b.y1) < 2.2) {
            continue;
          }
          const interW = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
          const interH = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
          const minW = Math.min(aW, b.x2 - b.x1);
          const minH = Math.min(aH, b.y2 - b.y1);
          if (minW > 8 && minH > 5 && interW / minW > 0.45 && interH / minH > 0.52) {
            pageOverlapDetail = `"${a.str.slice(0, 22)}" ⚔ "${b.str.slice(0, 22)}"`;
            break;
          }
        }
      }

      if (pageOverlapDetail) {
        overlapPages.push(p);
        issues.push({
          source: sourceKey,
          severity: "error",
          code: "TEXT_OVERLAP",
          message: `${label} — पेज ${p} पर टेक्स्ट एक-दूसरे के ऊपर चढ़ा है (${pageOverlapDetail})।`,
          page: p,
          variant,
        });
      }
    }

    if (garbagePages.length > 0) {
      issues.push({
        source: sourceKey,
        severity: "warn",
        code: "GARBAGE_CHARS",
        message: `${label} — पेज ${garbagePages.slice(0, 6).join(", ")} पर टूटे/अजीब कैरेक्टर (□ / HTML टैग) मिले।`,
        page: garbagePages[0],
        variant,
      });
    }

    const fullText = toAsciiDigits(allPageTexts.join("\n"));

    // 4. Question Number Sequence Check (1..expectedQs)
    const foundQNums = new Set<number>();
    const qRegex = /(?:^|\s)(?:Q\.?\s*|प्र\.?\s*|प्रश्न\s*)?(\d{1,3})\s*[\.\)]\s+/g;
    let qm: RegExpExecArray | null;
    while ((qm = qRegex.exec(fullText)) !== null) {
      const n = Number(qm[1]);
      if (n >= 1 && n <= Math.max(expectedQs, 150)) {
        foundQNums.add(n);
      }
    }

    if (expectedQs > 0) {
      const missingNums: number[] = [];
      for (let i = 1; i <= expectedQs; i++) {
        if (!foundQNums.has(i)) missingNums.push(i);
      }
      if (missingNums.length > 0 && missingNums.length <= 25) {
        issues.push({
          source: sourceKey,
          severity: missingNums.length >= 3 ? "error" : "warn",
          code: "MISSING_Q_NUM",
          message: `${label} — ${missingNums.length} प्रश्न नंबर नहीं मिले: Q.${missingNums.slice(0, 12).join(", Q.")}${missingNums.length > 12 ? "..." : ""}`,
          variant,
        });
      } else if (missingNums.length > 25) {
        issues.push({
          source: sourceKey,
          severity: "error",
          code: "LOW_Q_COUNT",
          message: `${label} — अपेक्षित ${expectedQs} में से सिर्फ़ ${foundQNums.size} प्रश्न नंबर मिले (संभावित बड़ा ब्रेक)।`,
          variant,
        });
      }
    }

    // 5. Match-List Integrity Inside PDF (Codes present without List-I / List-II)
    let brokenMatchPages: number[] = [];
    for (let idx = 0; idx < allPageTexts.length; idx++) {
      const pTxt = toAsciiDigits(allPageTexts[idx]);
      if (/(?:कूट\s*[:\-]|codes?\s*[:\-])/i.test(pTxt) && isMatchListPrompt(pTxt)) {
        if (!hasBothListsInText(pTxt)) {
          // Check adjacent page too in case question split across page boundary
          const combined = toAsciiDigits(
            `${idx > 0 ? allPageTexts[idx - 1] : ""} ${pTxt} ${idx + 1 < allPageTexts.length ? allPageTexts[idx + 1] : ""}`
          );
          if (!hasBothListsInText(combined)) {
            brokenMatchPages.push(idx + 1);
          }
        }
      }
    }
    if (brokenMatchPages.length > 0) {
      issues.push({
        source: sourceKey,
        severity: "error",
        code: "MATCH_LIST_BROKEN_PDF",
        message: `${label} — पेज ${brokenMatchPages.slice(0, 6).join(", ")} पर सुमेलित/Match-List प्रश्न में सूची-I या सूची-II गायब है (सिर्फ़ कूट दिखा)।`,
        page: brokenMatchPages[0],
        variant,
      });
    }

    // 6. Answer Key extraction for Solution PDFs (for 3-way cross-check)
    const answerKeyMap =
      variant === "sHi" || variant === "sEn" ? extractAnswerKeysFromSolutionPdf(fullText) : {};

    try {
      await pdfDoc.destroy();
    } catch {}

    const variantErrors = issues.filter((i) => i.source === sourceKey && i.severity === "error").length;
    const variantWarns = issues.filter((i) => i.source === sourceKey && i.severity === "warn").length;

    return {
      variant,
      label,
      status: variantErrors > 0 ? "error" : variantWarns > 0 ? "warn" : "ok",
      sizeKb,
      pageCount,
      detectedQuestions: foundQNums.size,
      blankPages,
      overlapPages,
      answerKeyMap,
    };
  };

  const runAudit = async () => {
    if (running) return;
    cancelRef.current = false;
    setRunning(true);
    setResults([]);
    setProgressPct(0);
    setProgressText("PDF.js ऑडिट इंजन लोड हो रहा है...");

    let pdfjs: any;
    try {
      pdfjs = await loadPdfJsFromCdn();
    } catch (e: any) {
      setProgressText(`PDF इंजन लोड नहीं हो सका: ${e?.message || "Network error"}`);
      setRunning(false);
      return;
    }

    const token = await getAdminToken();
    const sortedTests = tests.slice().sort((a, b) => a.testNumber - b.testNumber);
    const total = sortedTests.length;

    for (let idx = 0; idx < total; idx++) {
      if (cancelRef.current) break;
      const t = sortedTests[idx];
      const testTitle = t.titleHi || t.titleEn || `Test ${t.testNumber}`;
      setProgressText(`Test ${t.testNumber}/${total} जाँच रहा है: ${testTitle.slice(0, 42)}...`);
      setProgressPct(Math.round((idx / Math.max(1, total)) * 100));

      const issues: AuditIssue[] = [];
      const isSoon = isScheduleSoon(t.scheduledAtIso);
      const isLive = isTestTimeReached(t);
      const scheduleNote = isLive
        ? "LIVE"
        : isSoon
        ? "LOCKED (SOON)"
        : `SCHEDULED (${(t.scheduledAtIso || "").slice(0, 16)})`;

      if (!isLive) {
        issues.push({
          source: "LIVE_CBT",
          severity: "warn",
          code: "NOT_LIVE",
          message: `टेस्ट अभी LIVE नहीं है (${scheduleNote}) — स्टूडेंट अटेम्प्ट नहीं कर सकते।`,
        });
      }

      // ================= PART A: REAL LIVE CBT QUIZ JSON AUDIT =================
      let cbtQuestions: any[] = [];
      let cbtStatus: "ok" | "warn" | "error" | "missing" = "missing";
      const slug = (t.linkedSmartQuizSlug || "").trim();

      if (!slug) {
        issues.push({
          source: "LIVE_CBT",
          severity: "error",
          code: "CBT_NO_SLUG",
          message: "Live CBT क्विज़ लिंक नहीं है (No Smart Quiz slug)।",
        });
      } else {
        try {
          const qr = await fetch(`/api/smart-quizzes?slug=${encodeURIComponent(slug)}`, {
            cache: "no-store",
          });
          if (!qr.ok) {
            issues.push({
              source: "LIVE_CBT",
              severity: "error",
              code: "CBT_HTTP_ERR",
              message: `Live CBT क्विज़ लोड एरर (HTTP ${qr.status})।`,
            });
            cbtStatus = "error";
          } else {
            const qd = await qr.json();
            cbtQuestions = Array.isArray(qd?.questions)
              ? qd.questions
              : Array.isArray(qd?.quiz?.questions)
              ? qd.quiz.questions
              : [];

            if (cbtQuestions.length === 0) {
              issues.push({
                source: "LIVE_CBT",
                severity: "error",
                code: "CBT_EMPTY",
                message: "Live CBT क्विज़ में 0 प्रश्न हैं।",
              });
              cbtStatus = "error";
            } else {
              const missingEnQs: number[] = [];
              const missingHiQs: number[] = [];
              const badOptQs: number[] = [];
              const badAnsQs: number[] = [];
              const missingExpQs: number[] = [];
              const brokenMatchCbt: number[] = [];
              const numMismatchQs: string[] = [];
              const garbageCbtQs: number[] = [];

              cbtQuestions.forEach((q, qIdx) => {
                const qNo = qIdx + 1;
                const qEn = String(q?.questionEn || "").trim();
                const qHi = String(q?.questionHi || "").trim();
                const optsEn = q?.optionsEn || {};
                const optsHi = q?.optionsHi || {};
                const corr = String(q?.correctOption || "").trim().toUpperCase();
                const expEn = String(q?.explanationEn || "").trim();
                const expHi = String(q?.explanationHi || "").trim();

                if (qEn.length < 8) missingEnQs.push(qNo);
                if (qHi.length < 8) missingHiQs.push(qNo);

                const reqKeys = isBpsc ? ["A", "B", "C", "D"] : ["A", "B", "C", "D"];
                const hasAllEn = reqKeys.every((k) => String(optsEn[k] || "").trim().length > 0);
                const hasAllHi = reqKeys.every((k) => String(optsHi[k] || "").trim().length > 0);
                if (!hasAllEn || !hasAllHi) badOptQs.push(qNo);

                if (!["A", "B", "C", "D", "E"].includes(corr)) badAnsQs.push(qNo);
                if (expEn.length < 15 && expHi.length < 15) missingExpQs.push(qNo);

                // Match-List integrity in Live CBT
                if (isMatchListPrompt(qEn) && !hasBothListsInText(qEn)) brokenMatchCbt.push(qNo);
                else if (isMatchListPrompt(qHi) && !hasBothListsInText(qHi)) brokenMatchCbt.push(qNo);

                // EN vs HI significant number/year mismatch in Live CBT
                if (qEn.length > 10 && qHi.length > 10) {
                  const enNums = extractSignificantNumbers(qEn);
                  const hiNums = extractSignificantNumbers(qHi);
                  if (enNums.length > 0 && hiNums.length > 0) {
                    const missingInHi = enNums.filter((n) => !hiNums.includes(n));
                    const missingInEn = hiNums.filter((n) => !enNums.includes(n));
                    if (missingInHi.length > 0 && missingInEn.length > 0) {
                      numMismatchQs.push(`Q.${qNo} (EN:${missingInHi[0]} ≠ HI:${missingInEn[0]})`);
                    }
                  }
                }

                if (hasGarbageChars(`${qEn} ${qHi} ${expEn} ${expHi}`)) {
                  garbageCbtQs.push(qNo);
                }
              });

              if (missingEnQs.length > 0) {
                issues.push({
                  source: "LIVE_CBT",
                  severity: "error",
                  code: "CBT_MISSING_EN",
                  message: `Live CBT में ${missingEnQs.length} प्रश्नों का English टेक्स्ट गायब है: Q.${missingEnQs.slice(0, 10).join(", Q.")}`,
                });
              }
              if (missingHiQs.length > 0) {
                issues.push({
                  source: "LIVE_CBT",
                  severity: "error",
                  code: "CBT_MISSING_HI",
                  message: `Live CBT में ${missingHiQs.length} प्रश्नों का Hindi टेक्स्ट गायब है: Q.${missingHiQs.slice(0, 10).join(", Q.")}`,
                });
              }
              if (badOptQs.length > 0) {
                issues.push({
                  source: "LIVE_CBT",
                  severity: "error",
                  code: "CBT_MISSING_OPT",
                  message: `Live CBT में ${badOptQs.length} प्रश्नों में विकल्प (A–D) अधूरे हैं: Q.${badOptQs.slice(0, 10).join(", Q.")}`,
                });
              }
              if (badAnsQs.length > 0) {
                issues.push({
                  source: "LIVE_CBT",
                  severity: "error",
                  code: "CBT_BAD_ANS",
                  message: `Live CBT में ${badAnsQs.length} प्रश्नों की Answer Key गायब/अमान्य है: Q.${badAnsQs.slice(0, 10).join(", Q.")}`,
                });
              }
              if (brokenMatchCbt.length > 0) {
                issues.push({
                  source: "LIVE_CBT",
                  severity: "error",
                  code: "CBT_BROKEN_MATCH",
                  message: `Live CBT में सुमेलित/Match-List प्रश्न की सूची अधूरी है: Q.${brokenMatchCbt.slice(0, 10).join(", Q.")}`,
                });
              }
              if (numMismatchQs.length > 0) {
                issues.push({
                  source: "CROSS_CHECK",
                  severity: "warn",
                  code: "EN_HI_NUM_MISMATCH",
                  message: `English↔Hindi वर्ष/संख्या अंतर संभावित: ${numMismatchQs.slice(0, 6).join(", ")}`,
                });
              }
              if (missingExpQs.length > 0) {
                issues.push({
                  source: "LIVE_CBT",
                  severity: "warn",
                  code: "CBT_SHORT_EXP",
                  message: `Live CBT में ${missingExpQs.length} प्रश्नों की व्याख्या गायब/बहुत छोटी है: Q.${missingExpQs.slice(0, 10).join(", Q.")}`,
                });
              }
              if (garbageCbtQs.length > 0) {
                issues.push({
                  source: "LIVE_CBT",
                  severity: "warn",
                  code: "CBT_GARBAGE",
                  message: `Live CBT में टूटे कैरेक्टर/HTML टैग मिले: Q.${garbageCbtQs.slice(0, 8).join(", Q.")}`,
                });
              }

              const cbtErrs = issues.filter((i) => i.source === "LIVE_CBT" && i.severity === "error").length;
              const cbtWarns = issues.filter((i) => i.source === "LIVE_CBT" && i.severity === "warn").length;
              cbtStatus = cbtErrs > 0 ? "error" : cbtWarns > 0 ? "warn" : "ok";
            }
          }
        } catch (e: any) {
          issues.push({
            source: "LIVE_CBT",
            severity: "error",
            code: "CBT_FETCH_ERR",
            message: `Live CBT क्विज़ नेटवर्क एरर: ${e?.message || "Failed"}`,
          });
          cbtStatus = "error";
        }
      }

      // ================= PART B: REAL 3-PDF CONTENT & GEOMETRY AUDIT =================
      const expectedQs = cbtQuestions.length || Number(t.totalQuestions || 0);
      const qEnSum = await auditSinglePdfVariant(pdfjs, token, t, "qEn", "Question Paper PDF", expectedQs, issues);
      const sHiSum = await auditSinglePdfVariant(pdfjs, token, t, "sHi", "व्याख्या PDF (HI)", expectedQs, issues);
      const sEnSum = await auditSinglePdfVariant(pdfjs, token, t, "sEn", "Solutions PDF (EN)", expectedQs, issues);

      // ================= PART C: 3-WAY ANSWER KEY CROSS-CHECK (CBT vs HI PDF vs EN PDF) =================
      if (cbtQuestions.length > 0) {
        const hiMismatches: string[] = [];
        const enMismatches: string[] = [];
        const hiEnMismatches: string[] = [];

        for (let qIdx = 0; qIdx < cbtQuestions.length; qIdx++) {
          const qNo = qIdx + 1;
          const cbtAns = String(cbtQuestions[qIdx]?.correctOption || "").trim().toUpperCase();
          const hiAns = sHiSum.answerKeyMap[qNo];
          const enAns = sEnSum.answerKeyMap[qNo];

          if (cbtAns && hiAns && cbtAns !== hiAns) {
            hiMismatches.push(`Q.${qNo} (CBT:${cbtAns} ≠ HI:${hiAns})`);
          }
          if (cbtAns && enAns && cbtAns !== enAns) {
            enMismatches.push(`Q.${qNo} (CBT:${cbtAns} ≠ EN:${enAns})`);
          }
          if (hiAns && enAns && hiAns !== enAns) {
            hiEnMismatches.push(`Q.${qNo} (HI:${hiAns} ≠ EN:${enAns})`);
          }
        }

        if (hiEnMismatches.length > 0) {
          issues.push({
            source: "CROSS_CHECK",
            severity: "error",
            code: "PDF_HI_EN_ANS_MISMATCH",
            message: `व्याख्या PDF (HI) और Solutions PDF (EN) की Answer Key अलग है: ${hiEnMismatches.slice(0, 8).join(", ")}`,
          });
        }
        if (hiMismatches.length > 0) {
          issues.push({
            source: "CROSS_CHECK",
            severity: "error",
            code: "CBT_HI_ANS_MISMATCH",
            message: `Live CBT और व्याख्या PDF (HI) की Answer Key अलग है: ${hiMismatches.slice(0, 8).join(", ")}`,
          });
        }
        if (enMismatches.length > 0) {
          issues.push({
            source: "CROSS_CHECK",
            severity: "error",
            code: "CBT_EN_ANS_MISMATCH",
            message: `Live CBT और Solutions PDF (EN) की Answer Key अलग है: ${enMismatches.slice(0, 8).join(", ")}`,
          });
        }
      }

      const rowResult: TestAuditResult = {
        testId: t.id,
        testNumber: t.testNumber,
        title: testTitle,
        isLive,
        scheduleNote,
        cbtQuestionCount: cbtQuestions.length,
        cbtStatus,
        pdfs: { qEn: qEnSum, sHi: sHiSum, sEn: sEnSum },
        issues,
      };

      setResults((prev) => [...prev, rowResult]);
    }

    setProgressPct(100);
    setProgressText(cancelRef.current ? "ऑडिट रोका गया।" : `ऑडिट पूरा हुआ (${total} टेस्ट जाँचे गए)।`);
    setRunning(false);
  };

  useEffect(() => {
    void runAudit();
    return () => {
      cancelRef.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openPagePreview = async (
    testId: string,
    testTitle: string,
    variant: "qEn" | "sHi" | "sEn",
    pageNum: number
  ) => {
    setPreviewState({ testId, testTitle, variant, page: pageNum, loading: true, error: "" });
    try {
      const pdfjs = await loadPdfJsFromCdn();
      const cached = pdfBufferCacheRef.current[`${testId}:${variant}`];
      if (!cached) {
        setPreviewState((s) => (s ? { ...s, loading: false, error: "PDF cache उपलब्ध नहीं है।" } : null));
        return;
      }
      const doc = await pdfjs.getDocument({ data: cached.slice() }).promise;
      const page = await doc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = previewCanvasRef.current;
      if (canvas) {
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          await page.render({ canvasContext: ctx, viewport }).promise;
        }
      }
      await doc.destroy();
      setPreviewState((s) => (s ? { ...s, loading: false } : null));
    } catch (e: any) {
      setPreviewState((s) =>
        s ? { ...s, loading: false, error: e?.message || "Page preview render failed" } : null
      );
    }
  };

  const totalErrors = results.reduce(
    (acc, r) => acc + r.issues.filter((i) => i.severity === "error").length,
    0
  );
  const totalWarns = results.reduce(
    (acc, r) => acc + r.issues.filter((i) => i.severity === "warn").length,
    0
  );
  const cleanTests = results.filter((r) => r.issues.length === 0).length;
  const visibleResults = onlyIssues ? results.filter((r) => r.issues.length > 0) : results;

  return (
    <div className="fixed inset-0 z-[10050] bg-black/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#0B1B3D] text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#FF9933]">
              <FileSearch className="w-3.5 h-3.5" />
              <span>DEEP PDF + LIVE CBT AUDIT (ZERO GUESSWORK)</span>
            </div>
            <h3 className="text-sm sm:text-base font-extrabold truncate mt-0.5">
              {program.titleEn || program.titleHi} ({tests.length} Test{tests.length === 1 ? "" : "s"})
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {running ? (
              <button
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="inline-flex items-center gap-1 bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold px-3 py-1.5 rounded-lg"
              >
                <Square className="w-3 h-3" /> Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={runAudit}
                className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold px-3 py-1.5 rounded-lg"
              >
                <Play className="w-3 h-3" /> Re-Run Audit
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                cancelRef.current = true;
                onClose();
              }}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Progress + Summary Strip */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-[#0B1B3D]">
              {running && <Loader2 className="w-4 h-4 animate-spin text-[#E60000]" />}
              <span>{progressText || "Ready"}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold">
                ✓ Clean: {cleanTests}/{results.length}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 font-extrabold">
                ✕ Errors: {totalErrors}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-extrabold">
                ⚠ Warnings: {totalWarns}
              </span>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer ml-1">
                <input
                  type="checkbox"
                  checked={onlyIssues}
                  onChange={(e) => setOnlyIssues(e.target.checked)}
                  className="rounded border-slate-300"
                />
                सिर्फ़ गड़बड़ी वाले दिखाएँ
              </label>
            </div>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#0B1B3D] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Results Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {visibleResults.length === 0 && !running && (
            <div className="py-10 text-center text-sm font-bold text-emerald-700">
              {results.length > 0
                ? "✓ सभी जाँचे गए टेस्ट 100% क्लीन हैं — कोई गड़बड़ी नहीं मिली!"
                : "ऑडिट शुरू करने के लिए Re-Run Audit दबाएँ।"}
            </div>
          )}

          {visibleResults.map((r) => {
            const errCount = r.issues.filter((i) => i.severity === "error").length;
            const warnCount = r.issues.filter((i) => i.severity === "warn").length;
            return (
              <div
                key={r.testId}
                className={`rounded-xl border p-3.5 space-y-2.5 ${
                  errCount > 0
                    ? "border-red-200 bg-red-50/35"
                    : warnCount > 0
                    ? "border-amber-200 bg-amber-50/35"
                    : "border-emerald-200 bg-emerald-50/25"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {errCount > 0 ? (
                      <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                    ) : warnCount > 0 ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    <span className="text-xs font-black bg-[#0B1B3D] text-white px-2 py-0.5 rounded">
                      T{r.testNumber}
                    </span>
                    <span className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate">
                      {r.title}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-extrabold">
                    <span
                      className={`px-2 py-0.5 rounded-full ${
                        r.isLive ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {r.scheduleNote}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                      CBT: {r.cbtQuestionCount} Qs
                    </span>
                    {(["qEn", "sHi", "sEn"] as const).map((v) => {
                      const pf = r.pdfs[v];
                      const cls =
                        pf.status === "ok"
                          ? "bg-emerald-100 text-emerald-800"
                          : pf.status === "warn"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-red-100 text-red-800";
                      return (
                        <span key={v} className={`px-2 py-0.5 rounded-full ${cls}`}>
                          {v === "qEn" ? "Q-PDF" : v === "sHi" ? "HI-Sol" : "EN-Sol"}:{" "}
                          {pf.status === "missing"
                            ? "Missing"
                            : `${pf.pageCount}p • ${pf.sizeKb}KB`}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {r.issues.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                    {r.issues.map((iss, iIdx) => {
                      const badge = sourceBadgeStyle(iss.source);
                      return (
                        <div
                          key={iIdx}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white rounded-lg border border-slate-200 px-2.5 py-1.5"
                        >
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <span
                              className={`text-[9.5px] font-black px-1.5 py-0.5 rounded border shrink-0 ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <span
                              className={`font-semibold ${
                                iss.severity === "error" ? "text-red-800" : "text-amber-900"
                              }`}
                            >
                              {iss.message}
                            </span>
                          </div>
                          {iss.page && iss.variant && (
                            <button
                              type="button"
                              onClick={() => openPagePreview(r.testId, r.title, iss.variant!, iss.page!)}
                              className="inline-flex items-center gap-1 bg-[#0B1B3D] hover:bg-slate-800 text-white text-[10px] font-extrabold px-2 py-1 rounded-md shrink-0"
                            >
                              <Eye className="w-3 h-3" /> पेज {iss.page} देखें
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 1-Click Visual Page Preview Overlay */}
      {previewState && (
        <div className="fixed inset-0 z-[10060] bg-black/80 flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-[#0B1B3D] text-white flex items-center justify-between gap-2">
              <div className="text-xs sm:text-sm font-extrabold truncate">
                {previewState.testTitle} • {previewState.variant.toUpperCase()} • Page {previewState.page}
              </div>
              <button
                type="button"
                onClick={() => setPreviewState(null)}
                className="p-1 rounded-lg bg-white/15 hover:bg-white/25"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-3 bg-slate-100 flex items-center justify-center">
              {previewState.loading && (
                <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
                  <Loader2 className="w-4 h-4 animate-spin" /> पेज रेंडर हो रहा है...
                </div>
              )}
              {previewState.error && (
                <div className="text-xs font-bold text-red-700">{previewState.error}</div>
              )}
              <canvas
                ref={previewCanvasRef}
                className={`max-w-full h-auto shadow-lg bg-white ${previewState.loading ? "hidden" : "block"}`}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
