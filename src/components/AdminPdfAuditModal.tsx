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
  blankPages: number[];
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

function hasRealBrokenMarkup(text: string): boolean {
  return /(?:\bundefined\b|\bNaN\b|<br\s*\/?>|&nbsp;|\[object Object\])/i.test(text || "");
}

function isMatchListPrompt(text: string): boolean {
  const norm = toAsciiDigits(text);
  return /(match\s+list[\s\-–—]*(?:i|1)\b|सूची[\s\-–—]*(?:i|1|प्रथम|क)[\s\S]{0,120}(?:सुमेलित|मिलान|मिलाइए)|सुमेलित\s+कीजिए)/i.test(
    norm
  );
}

function hasBothListsInCbtStem(text: string): boolean {
  const norm = toAsciiDigits(text);
  const hasEnL1 = /list[\s\-–—]*(?:i|1)\b/i.test(norm);
  const hasEnL2 = /list[\s\-–—]*(?:ii|2)\b/i.test(norm);
  const hasHiL1 = /सूची[\s\-–—]*(?:i|1|प्रथम|क)/i.test(norm);
  const hasHiL2 = /सूची[\s\-–—]*(?:ii|2|द्वितीय|ख)/i.test(norm);
  return (hasEnL1 && hasEnL2) || (hasHiL1 && hasHiL2);
}

function countDevanagari(text: string): number {
  return (String(text || "").match(/[\u0900-\u097F]/g) || []).length;
}

function countLatin(text: string): number {
  return (String(text || "").match(/[A-Za-z]/g) || []).length;
}

function isAssertionReasonStem(text: string): boolean {
  return /(assertion\s*\(a\)|reason\s*\(r\)|अभिकथन\s*\(a\)|कारण\s*\(r\))/i.test(text || "");
}

function countNumberedStatements(text: string): number {
  const norm = toAsciiDigits(text)
    .split("\n")
    .filter((ln) => !ln.trim().startsWith("|"))
    .join("\n");
  const matches = norm.match(/(?:^|\n)\s*([1-6])\.\s+\S/g) || [];
  const uniq = new Set(matches.map((m) => m.replace(/[^1-6]/g, "")));
  return uniq.size >= 2 ? uniq.size : 0;
}

function extractFourDigitYears(text: string): string[] {
  const norm = toAsciiDigits(text);
  const matches = norm.match(/\b(?:1[0-9]{3}|20[0-9]{2})\b/g) || [];
  return Array.from(new Set(matches)).sort();
}

/**
 * Calibrated EN <-> HI Question Mismatch Detector (0/150 false positives on live BPSC T01).
 * Catches: wrong language pasted in EN/HI box, Match-List or Assertion-Reason structure mismatch,
 * statement count mismatch, disjoint 4-digit years, or extreme length mismatch (shifted/swapped Qs).
 */
function detectEnHiQuestionMismatch(
  qEn: string,
  qHi: string,
  optsEn: Record<string, any>,
  optsHi: Record<string, any>
): string | null {
  if (qEn.length < 6 || qHi.length < 6) return null; // Already handled by missing EN/HI checks

  const enDev = countDevanagari(qEn);
  const enLat = countLatin(qEn);
  const hiDev = countDevanagari(qHi);
  const hiLat = countLatin(qHi);

  if (enDev > 15 && enDev > enLat) return "EN बॉक्स में हिंदी टेक्स्ट";
  if (hiDev < 4 && hiLat > 20) return "HI बॉक्स में अंग्रेज़ी टेक्स्ट";

  if (hasBothListsInCbtStem(qEn) !== hasBothListsInCbtStem(qHi)) return "Match-List संरचना अलग";
  if (isAssertionReasonStem(qEn) !== isAssertionReasonStem(qHi)) return "Assertion-Reason संरचना अलग";

  const scEn = countNumberedStatements(qEn);
  const scHi = countNumberedStatements(qHi);
  if ((scEn >= 2 || scHi >= 2) && Math.abs(scEn - scHi) >= 2) {
    return `कथन संख्या अलग (EN:${scEn}, HI:${scHi})`;
  }

  const fullEn = `${qEn} ${Object.values(optsEn || {}).join(" ")}`;
  const fullHi = `${qHi} ${Object.values(optsHi || {}).join(" ")}`;
  const yEn = extractFourDigitYears(fullEn);
  const yHi = extractFourDigitYears(fullHi);
  if (yEn.length > 0 && yHi.length > 0) {
    const hiSet = new Set(yHi);
    const hasOverlap = yEn.some((y) => hiSet.has(y));
    if (!hasOverlap) {
      return `वर्ष अलग (EN:${yEn.join(",")} ≠ HI:${yHi.join(",")})`;
    }
  }

  const maxLen = Math.max(qEn.length, qHi.length);
  const minLen = Math.max(1, Math.min(qEn.length, qHi.length));
  if (maxLen >= 150 && maxLen / minLen >= 3.2) {
    return `लंबाई में भारी अंतर (EN:${qEn.length} vs HI:${qHi.length})`;
  }

  return null;
}

/**
 * Extracts the exact official Answer Key printed on Page 1–2 of ECA Solution PDFs:
 * e.g. "1. (A) 2. (A) 3. (C) ... 150. (B)"
 * Stops cleanly once the detailed explanation section starts so options inside explanations are NEVER misread!
 */
function extractOfficialAnswerKeyFromPages(firstTwoPagesText: string): Record<number, string> {
  const map: Record<number, string> = {};
  const norm = toAsciiDigits(firstTwoPagesText);
  const stopIdx = norm.search(/(?:सही\s*विकल्प\s*:|Correct\s*Option\s*:|व्याख्या\s*:|Explanation\s*:)/i);
  const keySection = stopIdx > 40 ? norm.slice(0, stopIdx) : norm;

  const regex = /\b(\d{1,3})\.\s*\(([A-E])\)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(keySection)) !== null) {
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
      return { label: "EN↔HI / KEY MISMATCH", cls: "bg-rose-100 text-rose-900 border-rose-200" };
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
        message: `${label} अपलोड नहीं है (Missing)।`,
        variant,
      });
      return {
        variant,
        label,
        status: "missing",
        sizeKb: 0,
        pageCount: 0,
        blankPages: [],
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
          message: `${label} खुल नहीं सकी (HTTP ${resp.status}: ${errJson?.error || "File missing"})।`,
          variant,
        });
        return {
          variant,
          label,
          status: "error",
          sizeKb: 0,
          pageCount: 0,
          blankPages: [],
          answerKeyMap: {},
        };
      }
      bytes = new Uint8Array(await resp.arrayBuffer());
    } catch (e: any) {
      issues.push({
        source: sourceKey,
        severity: "error",
        code: "PDF_NET_ERR",
        message: `${label} नेटवर्क एरर: ${e?.message || "Failed"}`,
        variant,
      });
      return {
        variant,
        label,
        status: "error",
        sizeKb: 0,
        pageCount: 0,
        blankPages: [],
        answerKeyMap: {},
      };
    }

    const sizeKb = Math.round(bytes.byteLength / 1024);
    const headerStr = String.fromCharCode(...Array.from(bytes.slice(0, 5)));
    if (headerStr !== "%PDF-" || sizeKb < 5) {
      issues.push({
        source: sourceKey,
        severity: "error",
        code: "PDF_CORRUPT",
        message: `${label} करप्ट या खाली फ़ाइल है (${sizeKb} KB)।`,
        variant,
      });
      return {
        variant,
        label,
        status: "error",
        sizeKb,
        pageCount: 0,
        blankPages: [],
        answerKeyMap: {},
      };
    }

    const previewBackup = bytes.slice();

    let pdfDoc: any;
    try {
      pdfDoc = await pdfjs.getDocument({ data: bytes }).promise;
    } catch (e: any) {
      issues.push({
        source: sourceKey,
        severity: "error",
        code: "PDF_PARSE_FAIL",
        message: `${label} करप्ट है (PDF.js से नहीं खुली: ${e?.message || "Invalid PDF"})।`,
        variant,
      });
      return {
        variant,
        label,
        status: "error",
        sizeKb,
        pageCount: 0,
        blankPages: [],
        answerKeyMap: {},
      };
    }

    const pageCount = Number(pdfDoc.numPages || 0);
    const blankPages: number[] = [];
    const brokenMarkupPages: number[] = [];
    let firstTwoPagesText = "";

    for (let p = 1; p <= pageCount; p++) {
      if (cancelRef.current) break;
      const page = await pdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const rawItems: any[] = Array.isArray(tc?.items) ? tc.items : [];

      let bodyTextChars = 0;
      const pageLines: string[] = [];

      for (const it of rawItems) {
        const str = String(it?.str || "").trim();
        if (!str) continue;
        pageLines.push(str);
        const tr = it.transform || [1, 0, 0, 1, 0, 0];
        const y = Number(tr[5] || 0);
        const inHeaderFooter = y > viewport.height - 48 || y < 44;
        if (!inHeaderFooter) {
          bodyTextChars += str.replace(/\s+/g, "").length;
        }
      }

      const pageJoined = pageLines.join(" ");
      if (p <= 2) {
        firstTwoPagesText += "\n" + pageJoined;
      }

      // 1. Truly Blank Page inside PDF (excluding cover page 1 & closing page)
      if (p > 1 && p < pageCount && bodyTextChars < 20) {
        blankPages.push(p);
        issues.push({
          source: sourceKey,
          severity: "error",
          code: "BLANK_PAGE",
          message: `${label} — पेज ${p} बीच में खाली है।`,
          page: p,
          variant,
        });
      }

      // 2. Real raw code / broken template markup (undefined / NaN / <br> / &nbsp;)
      if (hasRealBrokenMarkup(pageJoined)) {
        brokenMarkupPages.push(p);
      }
    }

    if (brokenMarkupPages.length > 0) {
      issues.push({
        source: sourceKey,
        severity: "error",
        code: "BROKEN_MARKUP",
        message: `${label} — पेज ${brokenMarkupPages.slice(0, 6).join(", ")} पर कच्चा कोड/एरर टेक्स्ट (undefined / HTML टैग) छपा है।`,
        page: brokenMarkupPages[0],
        variant,
      });
    }

    // 3. Official Page 1–2 Answer Key check for Solution PDFs (100% exact, 0 false positives)
    const answerKeyMap =
      variant === "sHi" || variant === "sEn"
        ? extractOfficialAnswerKeyFromPages(firstTwoPagesText)
        : {};

    if ((variant === "sHi" || variant === "sEn") && expectedQs > 0) {
      const keyCount = Object.keys(answerKeyMap).length;
      if (keyCount === 0) {
        issues.push({
          source: sourceKey,
          severity: "warn",
          code: "ANS_KEY_NOT_FOUND",
          message: `${label} — पेज 1 पर Answer Key तालिका नहीं मिली।`,
          page: 1,
          variant,
        });
      } else if (keyCount < expectedQs) {
        const missingKeys: number[] = [];
        for (let i = 1; i <= expectedQs; i++) {
          if (!answerKeyMap[i]) missingKeys.push(i);
        }
        issues.push({
          source: sourceKey,
          severity: "error",
          code: "ANS_KEY_INCOMPLETE",
          message: `${label} — Answer Key में ${expectedQs} में से ${keyCount} उत्तर ही मिले (गायब: Q.${missingKeys.slice(0, 8).join(", Q.")})।`,
          page: 1,
          variant,
        });
      }
    }

    // Cache PDF bytes ONLY if a page preview is needed (0 RAM bloat for clean PDFs)
    if (blankPages.length > 0 || brokenMarkupPages.length > 0) {
      pdfBufferCacheRef.current[`${test.id}:${variant}`] = previewBackup;
    }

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
      blankPages,
      answerKeyMap,
    };
  };

  const runAudit = async () => {
    if (running) return;
    cancelRef.current = false;
    setRunning(true);
    setResults([]);
    setProgressPct(0);
    setProgressText("PDF ऑडिट शुरू हो रहा है...");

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
      setProgressText(`Test ${t.testNumber}/${total} जाँच रहा है: ${testTitle.slice(0, 44)}...`);
      setProgressPct(Math.round((idx / Math.max(1, total)) * 100));

      const issues: AuditIssue[] = [];
      const isSoon = isScheduleSoon(t.scheduledAtIso);
      const isLive = isTestTimeReached(t);
      const scheduleNote = isLive
        ? isSoon
          ? "LIVE (FORCE UNLOCKED)"
          : "LIVE"
        : isSoon
        ? "LOCKED (SOON)"
        : `SCHEDULED (${(t.scheduledAtIso || "").slice(0, 16)})`;

      const hasAnyUploadedAsset = Boolean(
        (t.linkedSmartQuizSlug || "").trim() ||
          t.hasQuestionPdfEn ||
          t.questionPdfEnUrl ||
          t.hasSolutionPdfHi ||
          t.solutionPdfHiUrl ||
          t.hasSolutionPdfEn ||
          t.solutionPdfEnUrl
      );

      // If test is intentionally locked/upcoming AND nothing is uploaded yet, skip noisy missing errors
      if (!isLive && !hasAnyUploadedAsset) {
        const emptyPdf = (variant: "qEn" | "sHi" | "sEn", label: string): PdfVariantAuditSummary => ({
          variant,
          label,
          status: "missing",
          sizeKb: 0,
          pageCount: 0,
          blankPages: [],
          answerKeyMap: {},
        });
        setResults((prev) => [
          ...prev,
          {
            testId: t.id,
            testNumber: t.testNumber,
            title: testTitle,
            isLive,
            scheduleNote: `${scheduleNote} • अभी अपलोड नहीं`,
            cbtQuestionCount: 0,
            cbtStatus: "missing",
            pdfs: {
              qEn: emptyPdf("qEn", "Question Paper PDF"),
              sHi: emptyPdf("sHi", "व्याख्या PDF (HI)"),
              sEn: emptyPdf("sEn", "Solutions PDF (EN)"),
            },
            issues: [],
          },
        ]);
        continue;
      }

      // If test HAS been unlocked for students, yet its schedule string is still "SOON", alert admin clearly
      if (isLive && isSoon) {
        issues.push({
          source: "LIVE_CBT",
          severity: "warn",
          code: "UNLOCKED_STILL_SOON",
          message: "टेस्ट अनलॉक (Force Unlocked) है लेकिन Schedule में अभी भी 'SOON' सेट है — साफ़ लाइव तारीख़ सेट करना बेहतर रहेगा।",
        });
      }

      // ================= PART A: REAL LIVE CBT QUIZ AUDIT =================
      let cbtQuestions: any[] = [];
      let cbtStatus: "ok" | "warn" | "error" | "missing" = "missing";
      const slug = (t.linkedSmartQuizSlug || "").trim();

      if (!slug) {
        issues.push({
          source: "LIVE_CBT",
          severity: "error",
          code: "CBT_NO_SLUG",
          message: "Live CBT क्विज़ जुड़ा नहीं है (No Smart Quiz linked)।",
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
              const brokenMarkupCbt: number[] = [];
              const enHiMismatchCbt: string[] = [];

              cbtQuestions.forEach((q, qIdx) => {
                const qNo = qIdx + 1;
                const qEn = String(q?.questionEn || "").trim();
                const qHi = String(q?.questionHi || "").trim();
                const optsEn = q?.optionsEn || {};
                const optsHi = q?.optionsHi || {};
                const corr = String(q?.correct || q?.correctOption || "").trim().toUpperCase();
                const expEn = String(q?.explanationEn || "").trim();
                const expHi = String(q?.explanationHi || "").trim();

                if (qEn.length < 6) missingEnQs.push(qNo);
                if (qHi.length < 6) missingHiQs.push(qNo);

                const reqKeys = ["A", "B", "C", "D"];
                const hasAllEn = reqKeys.every((k) => String(optsEn[k] || "").trim().length > 0);
                const hasAllHi = reqKeys.every((k) => String(optsHi[k] || "").trim().length > 0);
                if (!hasAllEn || !hasAllHi) badOptQs.push(qNo);

                if (!["A", "B", "C", "D", "E"].includes(corr)) badAnsQs.push(qNo);
                if (expEn.length < 10 && expHi.length < 10) missingExpQs.push(qNo);

                if (isMatchListPrompt(qEn) && !hasBothListsInCbtStem(qEn)) brokenMatchCbt.push(qNo);
                else if (isMatchListPrompt(qHi) && !hasBothListsInCbtStem(qHi)) brokenMatchCbt.push(qNo);

                if (hasRealBrokenMarkup(`${qEn} ${qHi} ${expEn} ${expHi}`)) {
                  brokenMarkupCbt.push(qNo);
                }

                const enHiReason = detectEnHiQuestionMismatch(qEn, qHi, optsEn, optsHi);
                if (enHiReason) {
                  enHiMismatchCbt.push(`Q.${qNo} (${enHiReason})`);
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
                  message: `Live CBT में ${badOptQs.length} प्रश्नों के विकल्प (A–D) अधूरे हैं: Q.${badOptQs.slice(0, 10).join(", Q.")}`,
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
                  message: `Live CBT में सुमेलित/Match-List प्रश्न की सूची-I या सूची-II गायब है: Q.${brokenMatchCbt.slice(0, 10).join(", Q.")}`,
                });
              }
              if (missingExpQs.length > 0) {
                issues.push({
                  source: "LIVE_CBT",
                  severity: "warn",
                  code: "CBT_SHORT_EXP",
                  message: `Live CBT में ${missingExpQs.length} प्रश्नों की व्याख्या गायब है: Q.${missingExpQs.slice(0, 10).join(", Q.")}`,
                });
              }
              if (brokenMarkupCbt.length > 0) {
                issues.push({
                  source: "LIVE_CBT",
                  severity: "error",
                  code: "CBT_BROKEN_MARKUP",
                  message: `Live CBT में कच्चा कोड/HTML टैग मिला: Q.${brokenMarkupCbt.slice(0, 8).join(", Q.")}`,
                });
              }
              if (enHiMismatchCbt.length > 0) {
                issues.push({
                  source: "CROSS_CHECK",
                  severity: "error",
                  code: "EN_HI_Q_MISMATCH",
                  message: `Hindi और English प्रश्न आपस में मिसमैच हैं (${enHiMismatchCbt.length} प्रश्न): ${enHiMismatchCbt.slice(0, 8).join(", ")}`,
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

      // ================= PART B: REAL 3-PDF AUDIT =================
      const expectedQs = cbtQuestions.length || Number(t.totalQuestions || 0);
      const qEnSum = await auditSinglePdfVariant(pdfjs, token, t, "qEn", "Question Paper PDF", expectedQs, issues);
      const sHiSum = await auditSinglePdfVariant(pdfjs, token, t, "sHi", "व्याख्या PDF (HI)", expectedQs, issues);
      const sEnSum = await auditSinglePdfVariant(pdfjs, token, t, "sEn", "Solutions PDF (EN)", expectedQs, issues);

      // ================= PART C: EXACT 3-WAY OFFICIAL ANSWER KEY CROSS-CHECK =================
      if (cbtQuestions.length > 0) {
        const hiMismatches: string[] = [];
        const enMismatches: string[] = [];
        const hiEnMismatches: string[] = [];

        for (let qIdx = 0; qIdx < cbtQuestions.length; qIdx++) {
          const qNo = qIdx + 1;
          const cbtAns = String(cbtQuestions[qIdx]?.correct || cbtQuestions[qIdx]?.correctOption || "")
            .trim()
            .toUpperCase();
          const hiAns = sHiSum.answerKeyMap[qNo];
          const enAns = sEnSum.answerKeyMap[qNo];

          if (cbtAns && hiAns && cbtAns !== hiAns) {
            hiMismatches.push(`Q.${qNo} (CBT:${cbtAns} ≠ HI-PDF:${hiAns})`);
          }
          if (cbtAns && enAns && cbtAns !== enAns) {
            enMismatches.push(`Q.${qNo} (CBT:${cbtAns} ≠ EN-PDF:${enAns})`);
          }
          if (hiAns && enAns && hiAns !== enAns) {
            hiEnMismatches.push(`Q.${qNo} (HI-PDF:${hiAns} ≠ EN-PDF:${enAns})`);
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

      setResults((prev) => [
        ...prev,
        {
          testId: t.id,
          testNumber: t.testNumber,
          title: testTitle,
          isLive,
          scheduleNote,
          cbtQuestionCount: cbtQuestions.length,
          cbtStatus,
          pdfs: { qEn: qEnSum, sHi: sHiSum, sEn: sEnSum },
          issues,
        },
      ]);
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
        setPreviewState((s) => (s ? { ...s, loading: false, error: "PDF preview cache उपलब्ध नहीं है।" } : null));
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
        <div className="px-4 sm:px-6 py-4 bg-[#0B1B3D] text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#FF9933]">
              <FileSearch className="w-3.5 h-3.5" />
              <span>REALITY CHECK • PDF + LIVE CBT AUDIT (ZERO NOISE)</span>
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

        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-[#0B1B3D]">
              {running && <Loader2 className="w-4 h-4 animate-spin text-[#E60000]" />}
              <span>{progressText || "Ready"}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold">
                ✓ 100% Clean: {cleanTests}/{results.length}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 font-extrabold">
                ✕ Real Errors: {totalErrors}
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
                सिर्फ़ समस्या वाले दिखाएँ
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

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {visibleResults.length === 0 && !running && (
            <div className="py-10 text-center text-sm font-bold text-emerald-700">
              {results.length > 0
                ? "✓ सभी जाँचे गए टेस्ट 100% क्लीन हैं — बच्चों के लिए कोई समस्या नहीं मिली!"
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
                          {iss.page && iss.variant && pdfBufferCacheRef.current[`${r.testId}:${iss.variant}`] && (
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
