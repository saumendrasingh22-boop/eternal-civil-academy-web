"use client";

import React, { useState, useEffect } from "react";
import { CBT_QUESTIONS, BilingualCbtQuestion } from "@/lib/siteData";
import { loadLiveTests, DEFAULT_LIVE_TESTS } from "@/lib/liveTestsStore";
import { getItemUnlockState } from "@/lib/paymentOrdersStore";
import CbtLeaderboardCard from "@/components/CbtLeaderboardCard";
import {
  exportMistakesPdfReport,
  exportTestPaperPdf,
  MistakeExportItem,
} from "@/lib/mistakesPdfExport";
import {
  Clock,
  Flag,
  CheckCircle,
  RotateCcw,
  Award,
  Download,
  TrendingUp,
  AlertTriangle,
  Languages,
  FileText,
} from "lucide-react";


import { renderExamStem, renderExamExplanation, renderInlineBold } from "@/lib/examTextFormat";

export default function LiveCbtSimulatorPage() {
  const [testTitle, setTestTitle] = useState("Loading Test...");
  const [questions, setQuestions] = useState<BilingualCbtQuestion[]>([]);
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, "A" | "B" | "C" | "D" | "E">>({});
  const [markedReview, setMarkedReview] = useState<Record<number, boolean>>({});
  const [timeLeft, setTimeLeft] = useState(600);
  const [submitted, setSubmitted] = useState(false);
  const [dittoPdfLinks, setDittoPdfLinks] = useState<{ question?: string; solEn?: string; solHi?: string }>({});
  const [attemptInfo, setAttemptInfo] = useState<{ attempts: number; firstScore: number; firstMax: number } | null>(null);
  const [quizDurationSec, setQuizDurationSec] = useState<number>(600);
  const [markingScheme, setMarkingScheme] = useState<{ maxMarks?: number; negativeFraction?: string; positiveMarks?: number; negativeMarks?: number }>({});
  const recordedSubmitRef = React.useRef<boolean>(false);
  const resumedOnceRef = React.useRef<boolean>(false);
  const allowLeaveRef = React.useRef<boolean>(false);
  const [confirmModal, setConfirmModal] = useState<null | "submit" | "pause">(null);
  const [showPaletteDrawer, setShowPaletteDrawer] = useState<boolean>(false);
  const [resumedBanner, setResumedBanner] = useState<string>("");
  const [languageMode, setLanguageMode] = useState<"bilingual" | "hi_only" | "en_only">("bilingual");
  const [loadError, setLoadError] = useState<string>("");

  // ECA_DITTO_PDF_LOADER: Load Paid Test Series metadata + ALWAYS load real Smart Quiz questions!
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const slug = (sp.get("smartQuiz") || sp.get("slug") || "").trim();
    if (!slug) return;
    (async () => {
      let question = "";
      let solEn = "";
      let solHi = "";
      let foundProgMatch = false;
      let resolvedTitle = "";
      let resolvedLangMode: "bilingual" | "hi_only" | "en_only" = "bilingual";
      let resolvedDurSec = 0;

      // 1. Priority: Paid Test Series Programs (Ditto PDFs, Marks, Timer, Language Mode)
      try {
        const pr = await fetch("/api/test-series-programs?_t=" + Date.now(), { cache: "no-store" });
        const pd = await pr.json();
        const progs = Array.isArray(pd?.programs) ? pd.programs : [];
        for (const prog of progs) {
          const match = (prog?.tests || []).find((t: any) => t?.linkedSmartQuizSlug === slug);
          if (match) {
            const unlockSt = getItemUnlockState(prog.id);
            const makeSafeDl = (variant: "qEn" | "sEn" | "sHi") => {
              const qp = new URLSearchParams({ programId: prog.id, testId: match.id, variant });
              if (unlockSt.utr) qp.set("utr", unlockSt.utr);
              return `/api/test-series-download?${qp.toString()}`;
            };
            const hasQ = Boolean(match.hasQuestionPdfEn || match.hasQuestionPdfHi || match.questionPdfEnUrl || match.questionPdfHiUrl);
            const hasSEn = Boolean(match.hasSolutionPdfEn || match.solutionPdfEnUrl);
            const hasSHi = Boolean(match.hasSolutionPdfHi || match.solutionPdfHiUrl);
            question = hasQ ? makeSafeDl("qEn") : "";
            solEn = hasSEn ? makeSafeDl("sEn") : "";
            solHi = hasSHi ? makeSafeDl("sHi") : "";
            resolvedTitle = match.titleEn || match.titleHi || prog.titleEn || "";
            if (match.durationMinutes) {
              resolvedDurSec = Number(match.durationMinutes) * 60;
              setQuizDurationSec(resolvedDurSec);
              try {
                const rawP = window.localStorage.getItem("eca_cbt_paused_v1");
                const pMap = rawP ? JSON.parse(rawP) : {};
                if (!pMap?.[slug]?.timeLeft) setTimeLeft(resolvedDurSec);
              } catch {
                setTimeLeft(resolvedDurSec);
              }
            }
            foundProgMatch = true;
            if (match.languageMode === "hi_only" || match.languageMode === "en_only") {
              resolvedLangMode = match.languageMode;
              setLanguageMode(match.languageMode);
              setLang(match.languageMode === "hi_only" ? "hi" : "en");
            }
            setMarkingScheme({
              maxMarks: match.maxMarks ? Number(match.maxMarks) : undefined,
              negativeFraction: match.negativeFraction || (match.negativeMarks === 0 ? "none" : undefined),
              negativeMarks: match.negativeMarks !== undefined ? Number(match.negativeMarks) : undefined,
            });
            break;
          }
        }
      } catch {}

      // 2. ALWAYS fetch Smart Quiz questions from /api/smart-quizzes?slug=...
      try {
        const r = await fetch("/api/smart-quizzes?slug=" + encodeURIComponent(slug) + "&_t=" + Date.now(), { cache: "no-store" });
        const d = await r.json();
        const q = d?.quiz || (Array.isArray(d?.quizzes) ? d.quizzes.find((x: any) => x?.slug === slug) : null);
        if (q) {
          question = question || q.questionPdfEnUrl || q.questionPdfHiUrl || q.pdfUrls?.questionEn || "";
          solEn = solEn || q.solutionPdfEnUrl || q.pdfUrls?.solutionEn || "";
          solHi = solHi || q.solutionPdfHiUrl || q.pdfUrls?.solutionHi || "";

          if (!resolvedTitle) {
            resolvedTitle = q.titleEn || q.titleHi || "Mock Test";
          }
          if (resolvedLangMode === "bilingual" && (q.languageMode === "hi_only" || q.languageMode === "en_only")) {
            resolvedLangMode = q.languageMode;
            setLanguageMode(q.languageMode);
            setLang(q.languageMode === "hi_only" ? "hi" : "en");
          }
          if (!resolvedDurSec && q.durationMinutes) {
            const durSec = Number(q.durationMinutes) * 60;
            setQuizDurationSec(durSec);
            try {
              const rawP = window.localStorage.getItem("eca_cbt_paused_v1");
              const pMap = rawP ? JSON.parse(rawP) : {};
              if (!pMap?.[slug]?.timeLeft) setTimeLeft(durSec);
            } catch {
              setTimeLeft(durSec);
            }
          }
          if (!foundProgMatch) {
            setMarkingScheme({
              maxMarks: q.maxMarks
                ? Number(q.maxMarks)
                : q.positiveMarks && q.questions?.length
                ? Number(q.positiveMarks) * q.questions.length
                : undefined,
              negativeFraction: q.negativeFraction,
              positiveMarks: q.positiveMarks ? Number(q.positiveMarks) : undefined,
              negativeMarks: q.negativeMarks !== undefined ? Number(q.negativeMarks) : undefined,
            });
          }

          if (Array.isArray(q.questions) && q.questions.length > 0) {
            setTestTitle(resolvedTitle || "Mock Test");
            setQuestions(q.questions);
            setLoadError("");
          } else {
            setLoadError("इस टेस्ट के प्रश्न अभी अपलोड नहीं हुए हैं। कृपया थोड़ी देर बाद पुनः प्रयास करें।");
          }
        } else {
          setLoadError("यह टेस्ट अभी उपलब्ध नहीं है। कृपया टेस्ट सीरीज़ पेज पर वापस जाएं।");
        }
      } catch {
        setLoadError("टेस्ट लोड करने में नेटवर्क समस्या आई। कृपया पेज रिफ्रेश करें।");
      }

      if (question || solEn || solHi) {
        setDittoPdfLinks({ question, solEn, solHi });
      }
    })();
  }, []);

  // Result Review Filter: all | mistakes | skipped | correct
  const [reviewFilter, setReviewFilter] = useState<"all" | "mistakes" | "skipped" | "correct">("all");
  const [pdfPickerType, setPdfPickerType] = useState<"mistakes" | "solution" | "question" | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const quizId = params.get("quiz");
    // ECA_NO_DUMMY_FLASH_GUARD: Skip local default dummy test when loading a remote/paid quiz
    if (params.get("smartQuiz") || params.get("dailyTest") || params.get("dailyCa") || params.get("slug")) {
      const initLangOnly = params.get("lang");
      if (initLangOnly === "hi" || initLangOnly === "en") setLang(initLangOnly);
      return;
    }
    const initLang = params.get("lang");
    if (initLang === "hi" || initLang === "en") setLang(initLang);

    const allTests = loadLiveTests();
    const matched = quizId
      ? allTests.find((t) => t.id === quizId || t.slug === quizId)
      : allTests[0] || DEFAULT_LIVE_TESTS[0];

    if (matched && matched.questions.length > 0) {
      setTestTitle(matched.title);
      setQuestions(matched.questions);
      setTimeLeft(Math.max(120, matched.durationMinutes * 60));
    }
  }, []);

  // ECA_RELIABLE_TIMER_AND_AUTOSAVE: Always ticks once questions load; pauses only on submit or exit modal
  useEffect(() => {
    if (submitted || questions.length === 0 || confirmModal !== null) return;
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setSubmitted(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [submitted, questions.length, confirmModal]);

  // Auto-save test progress continuously + on tab close/navigation so no attempt is ever lost
  useEffect(() => {
    if (submitted || questions.length === 0 || typeof window === "undefined") return;
    const saveNow = () => {
      try {
        const slugKey = getCbtSlugKey();
        const raw = window.localStorage.getItem("eca_cbt_paused_v1");
        const all = raw ? JSON.parse(raw) : {};
        all[slugKey] = {
          currentIdx,
          answers,
          markedReview,
          timeLeft,
          totalQuestions: questions.length,
          pausedAt: new Date().toISOString(),
        };
        window.localStorage.setItem("eca_cbt_paused_v1", JSON.stringify(all));
      } catch {}
    };
    saveNow();
    window.addEventListener("beforeunload", saveNow);
    window.addEventListener("pagehide", saveNow);
    return () => {
      window.removeEventListener("beforeunload", saveNow);
      window.removeEventListener("pagehide", saveNow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted, questions.length, currentIdx, answers, markedReview, Math.floor(timeLeft / 5)]);

  // Lock background page scroll during full-screen distraction-free CBT exam mode
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!submitted) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [submitted]);

  // Intercept browser Back button, phone Back gesture, and keyboard Backspace -> open simple Pause Yes/No modal
  useEffect(() => {
    if (submitted || questions.length === 0 || typeof window === "undefined") return;

    (window as any).__ecaTestActive = true;
    if (!window.history.state?.ecaCbtGuard) {
      window.history.pushState({ ecaCbtGuard: true }, "", window.location.href);
    }

    const onPopState = () => {
      if (allowLeaveRef.current) return;
      window.history.pushState({ ecaCbtGuard: true }, "", window.location.href);
      setConfirmModal("pause");
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Backspace") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      setConfirmModal("pause");
    };

    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      (window as any).__ecaTestActive = false;
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [submitted, questions.length]);

  
  // ECA_PAUSE_RESUME_ENGINE: Auto-restore paused test progress & clear on submit
  const getCbtSlugKey = () => {
    if (typeof window === "undefined") return "default";
    const sp = new URLSearchParams(window.location.search);
    return (sp.get("smartQuiz") || sp.get("dailyTest") || sp.get("dailyCa") || sp.get("testId") || sp.get("slug") || sp.get("quiz") || "default").trim();
  };

  useEffect(() => {
    if (questions.length === 0 || resumedOnceRef.current || typeof window === "undefined") return;
    resumedOnceRef.current = true;
    try {
      const slugKey = getCbtSlugKey();
      const raw = window.localStorage.getItem("eca_cbt_paused_v1");
      if (!raw) return;
      const all = JSON.parse(raw);
      const saved = all?.[slugKey];
      if (saved && typeof saved === "object") {
        if (saved.answers && typeof saved.answers === "object") setAnswers(saved.answers);
        if (saved.markedReview && typeof saved.markedReview === "object") setMarkedReview(saved.markedReview);
        if (typeof saved.currentIdx === "number" && saved.currentIdx >= 0) {
          setCurrentIdx(Math.min(questions.length - 1, saved.currentIdx));
        }
        if (typeof saved.timeLeft === "number" && saved.timeLeft > 0) {
          setTimeLeft(saved.timeLeft);
        }
        
        
      }
    } catch {}
  }, [questions.length]);

  const clearPausedState = () => {
    try {
      if (typeof window === "undefined") return;
      const slugKey = getCbtSlugKey();
      const raw = window.localStorage.getItem("eca_cbt_paused_v1");
      if (!raw) return;
      const all = JSON.parse(raw);
      if (all && all[slugKey]) {
        delete all[slugKey];
        window.localStorage.setItem("eca_cbt_paused_v1", JSON.stringify(all));
      }
    } catch {}
  };

  const handlePauseAndExit = () => {
    try {
      if (typeof window !== "undefined") {
        const slugKey = getCbtSlugKey();
        const raw = window.localStorage.getItem("eca_cbt_paused_v1");
        const all = raw ? JSON.parse(raw) : {};
        all[slugKey] = {
          currentIdx,
          answers,
          markedReview,
          timeLeft,
          totalQuestions: questions.length,
          pausedAt: new Date().toISOString(),
        };
        window.localStorage.setItem("eca_cbt_paused_v1", JSON.stringify(all));
      }
    } catch {}
    allowLeaveRef.current = true;
    (window as any).__ecaTestActive = false;
    setConfirmModal(null);
    const hasGuard = Boolean(window.history.state?.ecaCbtGuard);
    const stepsBack = hasGuard ? -2 : -1;
    const spSeries = (new URLSearchParams(window.location.search).get("series") || "").trim();
    const fallbackSeriesUrl = spSeries ? `/test-series?series=${encodeURIComponent(spSeries)}` : "/test-series";
    if (window.history.length > (hasGuard ? 2 : 1)) {
      window.history.go(stepsBack);
    } else {
      window.location.replace(fallbackSeriesUrl);
    }
  };

  const handleSubmitFinal = () => {
    clearPausedState();
    setConfirmModal(null);
    setSubmitted(true);
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const currentQ = questions[currentIdx] || questions[0];

  const getAnalytics = () => {
    let correct = 0;
    let wrong = 0;
    const subjectStats: Record<string, { total: number; correct: number; wrong: number; skipped: number }> = {};

    questions.forEach((q) => {
      if (!subjectStats[q.subject]) {
        subjectStats[q.subject] = { total: 0, correct: 0, wrong: 0, skipped: 0 };
      }
      subjectStats[q.subject].total++;
      if (answers[q.id]) {
        if (answers[q.id] === q.correct) {
          correct++;
          subjectStats[q.subject].correct++;
        } else {
          wrong++;
          subjectStats[q.subject].wrong++;
        }
      } else {
        subjectStats[q.subject].skipped++;
      }
    });

    const skipped = questions.length - (correct + wrong);
    const qTotal = Math.max(1, questions.length);
    const effectiveMax =
      markingScheme.maxMarks && markingScheme.maxMarks > 0
        ? markingScheme.maxMarks
        : markingScheme.positiveMarks && markingScheme.positiveMarks > 0
        ? markingScheme.positiveMarks * qTotal
        : qTotal * 2;
    const posPerQ = effectiveMax / qTotal;
    const frac = markingScheme.negativeFraction;
    const negPerQ =
      frac === "none"
        ? 0
        : frac === "1/4"
        ? posPerQ / 4
        : frac === "1/3"
        ? posPerQ / 3
        : markingScheme.negativeMarks !== undefined
        ? markingScheme.negativeMarks
        : posPerQ / 3;
    const score = Math.max(0, correct * posPerQ - wrong * negPerQ).toFixed(2);
    const max = effectiveMax.toFixed(2);
    const attempted = correct + wrong;
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;

    const strongSubjects = Object.entries(subjectStats)
      .filter(([, s]) => s.correct > 0 && s.wrong === 0)
      .map(([subj]) => subj);

    const weakSubjects = Object.entries(subjectStats)
      .filter(([, s]) => s.wrong > 0 || s.skipped === s.total)
      .map(([subj]) => subj);

    return {
      correct,
      wrong,
      skipped,
      score,
      max,
      posPerQ,
      negPerQ,
      accuracy,
      subjectStats,
      strongSubjects,
      weakSubjects,
    };
  };

  
  useEffect(() => {
    if (!submitted) {
      recordedSubmitRef.current = false;
      return;
    }
    if (recordedSubmitRef.current || typeof window === "undefined") return;
    recordedSubmitRef.current = true;
    clearPausedState();
    try {
      const sp = new URLSearchParams(window.location.search);
      const slugKey = (sp.get("smartQuiz") || sp.get("dailyTest") || sp.get("dailyCa") || sp.get("testId") || sp.get("slug") || "default").trim();
      const analytics = getAnalytics();
      const raw = window.localStorage.getItem("eca_cbt_attempts_v1");
      const all: Record<string, any> = raw ? JSON.parse(raw) : {};
      const prev = all[slugKey];
      const nextRec = prev && prev.attempts > 0
        ? {
            ...prev,
            attempts: Number(prev.attempts) + 1,
            lastScore: analytics.score,
            lastSubmittedAt: new Date().toISOString(),
          }
        : {
            attempts: 1,
            firstScore: analytics.score,
            firstMax: analytics.max,
            lastScore: analytics.score,
            firstSubmittedAt: new Date().toISOString(),
            lastSubmittedAt: new Date().toISOString(),
          };
      all[slugKey] = nextRec;
      window.localStorage.setItem("eca_cbt_attempts_v1", JSON.stringify(all));
      setAttemptInfo({
        attempts: nextRec.attempts,
        firstScore: nextRec.firstScore,
        firstMax: nextRec.firstMax,
      });
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted]);

  if (submitted) {
    const res = getAnalytics();

    const filteredQuestions = questions.filter((q) => {
      const userAns = answers[q.id];
      if (reviewFilter === "mistakes") return !!userAns && userAns !== q.correct;
      if (reviewFilter === "skipped") return !userAns;
      if (reviewFilter === "correct") return userAns === q.correct;
      return true;
    });

    const mistakesPayload: MistakeExportItem[] = questions
      .filter((q) => !!answers[q.id] && answers[q.id] !== q.correct)
      .map((q, idx) => {
        const picked = answers[q.id]!;
        return {
          questionNo: idx + 1,
          subject: q.subject,
          questionEn: q.questionEn,
          questionHi: q.questionHi,
          yourChoice: `${picked} (${lang === "hi" ? q.optionsHi[picked] : q.optionsEn[picked]})`,
          correctChoice: `${q.correct} (${lang === "hi" ? q.optionsHi[q.correct] : q.optionsEn[q.correct]})`,
          explanationEn: q.explanationEn,
          explanationHi: q.explanationHi,
        };
      });

    return (
      <div className="max-w-5xl mx-auto px-4 py-8">
        <div className="bg-white rounded-2xl border-2 border-[#0B1B3D] p-6 sm:p-8 shadow-lg">
          {/* Top Header & Language Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-5">
            <div>
              <span className="inline-flex items-center gap-1.5 bg-yellow-100 text-yellow-900 text-xs font-extrabold px-3 py-1 rounded-full">
                <Award className="w-4 h-4" /> Performance Analysis • {testTitle}
              </span>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1B3D] mt-2">
                {attemptInfo && attemptInfo.attempts > 1 ? (
                  <>
                    Official Score (Attempt #1): <span className="text-emerald-700">{attemptInfo.firstScore}</span> / {attemptInfo.firstMax}
                  </>
                ) : (
                  <>
                    Official Score: <span className="text-[#E60000]">{res.score}</span> / {res.max}
                  </>
                )}
              </h1>
              {attemptInfo && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-extrabold">
                  <span className="bg-emerald-100 text-emerald-900 px-2.5 py-0.5 rounded-full">
                    ✓ Attempted ({attemptInfo.attempts}x)
                  </span>
                  {attemptInfo.attempts > 1 && (
                    <span className="bg-indigo-100 text-indigo-900 px-2.5 py-0.5 rounded-full">
                      This Re-Attempt Score: {res.score} / {res.max} (Only 1st attempt counts)
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {languageMode === "bilingual" && (
                <button
                  onClick={() => setLang(lang === "en" ? "hi" : "en")}
                  className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-extrabold px-3.5 py-2 rounded-xl"
                >
                  <Languages className="w-4 h-4" />
                  <span>{lang === "en" ? "Switch to Hindi" : "Switch to English"}</span>
                </button>
              )}
              <button
                onClick={() => {
                  clearPausedState();
                  setAnswers({});
                  setMarkedReview({});
                  setCurrentIdx(0);
                  setTimeLeft(quizDurationSec || 600);
                  setSubmitted(false);
                  setReviewFilter("all");
                }}
                className="inline-flex items-center gap-1.5 bg-[#0B1B3D] text-white text-xs font-bold px-4 py-2 rounded-xl"
              >
                <RotateCcw className="w-4 h-4" /> Re-Attempt
              </button>
            </div>
          </div>
          <CbtLeaderboardCard
            slug={getCbtSlugKey()}
            score={Number(res.score)}
            maxMarks={Number(res.max)}
            correct={res.correct}
            wrong={res.wrong}
            skipped={res.skipped}
            accuracy={res.accuracy}
            timeTakenSec={Math.max(1, (quizDurationSec || 7200) - timeLeft)}
            lang={lang}
          />

          {/* 4 Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5">
            <div className="bg-emerald-50 border border-emerald-200 p-3.5 rounded-xl text-center">
              <div className="text-xl font-extrabold text-emerald-700">{res.correct}</div>
              <div className="text-xs font-bold text-emerald-800">Correct</div>
            </div>
            <div className="bg-red-50 border border-red-200 p-3.5 rounded-xl text-center">
              <div className="text-xl font-extrabold text-[#E60000]">{res.wrong}</div>
              <div className="text-xs font-bold text-red-800">Mistakes</div>
            </div>
            <div className="bg-slate-100 border border-slate-200 p-3.5 rounded-xl text-center">
              <div className="text-xl font-extrabold text-slate-700">{res.skipped}</div>
              <div className="text-xs font-bold text-slate-600">Skipped</div>
            </div>
            <div className="bg-blue-50 border border-blue-200 p-3.5 rounded-xl text-center">
              <div className="text-xl font-extrabold text-[#0B1B3D]">{res.accuracy}%</div>
              <div className="text-xs font-bold text-blue-900">Accuracy</div>
            </div>
          </div>

          {/* Deep Performance Diagnosis: Strong Points vs Weak Points */}
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4">
              <h2 className="text-xs font-extrabold uppercase text-emerald-800 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4" /> Strong Areas
              </h2>
              <p className="text-sm font-bold text-slate-900 mt-1.5">
                {res.strongSubjects.length > 0
                  ? res.strongSubjects.join(", ")
                  : "Attempt more questions accurately to build strong areas"}
              </p>
              <p className="text-xs text-emerald-800 mt-1">
                High conceptual clarity and zero negative marking in these subjects.
              </p>
            </div>

            <div className="bg-red-50/70 border border-red-200 rounded-2xl p-4">
              <h2 className="text-xs font-extrabold uppercase text-[#E60000] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> Weak Points
              </h2>
              <p className="text-sm font-bold text-slate-900 mt-1.5">
                {res.weakSubjects.length > 0
                  ? res.weakSubjects.join(", ")
                  : "No weak areas detected in this mock test"}
              </p>
              <p className="text-xs text-red-800 mt-1">
                Revise NCERT Crux and review your filtered mistakes below to eliminate negative marks.
              </p>
            </div>
          </div>

          {/* Subject-wise Accuracy Breakdown */}
          <div className="mt-5 bg-slate-50 border border-slate-200 rounded-2xl p-4">
            <h3 className="text-xs font-extrabold uppercase text-[#0B1B3D] mb-3">
              Subject-Wise Performance
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {Object.entries(res.subjectStats).map(([subj, st]) => {
                const pct = Math.round((st.correct / st.total) * 100);
                return (
                  <div key={subj} className="bg-white p-3 rounded-xl border border-slate-200">
                    <div className="flex justify-between text-xs font-bold mb-1">
                      <span className="text-[#0B1B3D]">{subj}</span>
                      <span className={pct >= 70 ? "text-emerald-700" : "text-[#E60000]"}>
                        {st.correct}/{st.total} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${pct >= 70 ? "bg-emerald-600" : "bg-[#E60000]"}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 100% Free Zero-Bandwidth Client-Side PDF Download Hub (Each offers English & Hindi choice) */}
          <div className="mt-6 bg-slate-50 border border-slate-200 rounded-2xl p-4">
            <div className="text-xs font-extrabold text-[#0B1B3D] uppercase mb-3 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-[#E60000]" /> Download Test PDFs (English / Hindi • Instant Unlimited)
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                onClick={() => setPdfPickerType(pdfPickerType === "mistakes" ? null : "mistakes")}
                disabled={mistakesPayload.length === 0}
                className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 disabled:opacity-40 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl shadow transition"
              >
                <Download className="w-4 h-4" />
                <span>My Mistakes PDF ({mistakesPayload.length})</span>
              </button>

{/* ECA_DITTO_RESULT_BUTTONS */}
              {dittoPdfLinks.question || dittoPdfLinks.solHi || dittoPdfLinks.solEn ? (
                <>
                  {dittoPdfLinks.question && (
                    <a
                      href={dittoPdfLinks.question}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-100 border-2 border-[#0B1B3D] text-[#0B1B3D] text-xs font-extrabold px-4 py-2.5 rounded-xl shadow-xs transition"
                    >
                      <Download className="w-4 h-4" />
                      <span>{languageMode === "hi_only" ? "Question Paper PDF (हिन्दी)" : languageMode === "en_only" ? "Question Paper PDF (English)" : "Question Paper PDF (Bilingual)"}</span>
                    </a>
                  )}
                  {dittoPdfLinks.solHi && (
                    <a
                      href={dittoPdfLinks.solHi}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl shadow transition"
                    >
                      <Download className="w-4 h-4" />
                      <span>व्याख्या PDF (Hindi Solution)</span>
                    </a>
                  )}
                  {dittoPdfLinks.solEn && (
                    <a
                      href={dittoPdfLinks.solEn}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl shadow transition"
                    >
                      <Download className="w-4 h-4" />
                      <span>English Solution PDF</span>
                    </a>
                  )}
                </>
              ) : (
                <>
                  <button
                    onClick={() => setPdfPickerType(pdfPickerType === "solution" ? null : "solution")}
                    className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl shadow transition"
                  >
                    <Download className="w-4 h-4" />
                    <span>Complete Solution PDF</span>
                  </button>

                  <button
                    onClick={() => setPdfPickerType(pdfPickerType === "question" ? null : "question")}
                    className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-[#0B1B3D] text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
                  >
                    <Download className="w-4 h-4" />
                    <span>Question Paper PDF</span>
                  </button>
                </>
              )}
            </div>

            {pdfPickerType && (
              <div className="mt-3 p-3 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold text-[#0B1B3D] mr-2">
                  Choose Language for{" "}
                  {pdfPickerType === "mistakes"
                    ? "Mistakes PDF"
                    : pdfPickerType === "solution"
                    ? "Complete Solution PDF"
                    : "Question Paper PDF"}
                  :
                </span>
                <button
                  onClick={() => {
                    if (pdfPickerType === "mistakes") {
                      exportMistakesPdfReport(testTitle, mistakesPayload, "en");
                    } else if (pdfPickerType === "solution" && dittoPdfLinks.solEn) {
                      window.open(dittoPdfLinks.solEn, "_blank", "noopener,noreferrer");
                    } else if (pdfPickerType === "question" && dittoPdfLinks.question) {
                      window.open(dittoPdfLinks.question, "_blank", "noopener,noreferrer");
                    } else {
                      exportTestPaperPdf(testTitle, questions, "en", pdfPickerType === "solution");
                    }
                    setPdfPickerType(null);
                  }}
                  className="bg-[#0B1B3D] text-white text-xs font-bold px-3.5 py-1.5 rounded-lg"
                >
                  Download English PDF
                </button>
                <button
                  onClick={() => {
                    if (pdfPickerType === "mistakes") {
                      exportMistakesPdfReport(testTitle, mistakesPayload, "hi");
                    } else if (pdfPickerType === "solution" && dittoPdfLinks.solHi) {
                      window.open(dittoPdfLinks.solHi, "_blank", "noopener,noreferrer");
                    } else if (pdfPickerType === "question" && dittoPdfLinks.question) {
                      window.open(dittoPdfLinks.question, "_blank", "noopener,noreferrer");
                    } else {
                      exportTestPaperPdf(testTitle, questions, "hi", pdfPickerType === "solution");
                    }
                    setPdfPickerType(null);
                  }}
                  className="bg-[#E60000] text-white text-xs font-bold px-3.5 py-1.5 rounded-lg"
                >
                  Download Hindi PDF
                </button>
              </div>
            )}
          </div>

          {/* 4-Way Filter Tabs */}
          <div className="mt-6 pt-5 border-t border-slate-200 flex flex-wrap gap-2">
            {[
              { id: "all", label: `All (${questions.length})` },
              { id: "mistakes", label: `Mistakes (${res.wrong})` },
              { id: "skipped", label: `Skipped (${res.skipped})` },
              { id: "correct", label: `Correct (${res.correct})` },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setReviewFilter(tab.id as any)}
                className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition ${
                  reviewFilter === tab.id
                    ? tab.id === "mistakes"
                      ? "bg-[#E60000] text-white"
                      : "bg-[#0B1B3D] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Filtered Questions List */}
          <div className="mt-5 space-y-4">
            {filteredQuestions.length === 0 ? (
              <div className="text-center py-8 text-xs font-bold text-slate-500 bg-slate-50 rounded-xl">
                No questions in this filter category.
              </div>
            ) : (
              filteredQuestions.map((q) => {
                const userAns = answers[q.id];
                const isRight = userAns === q.correct;
                const qText = lang === "hi" ? q.questionHi : q.questionEn;
                const opts = lang === "hi" ? q.optionsHi : q.optionsEn;
                const exp = lang === "hi" ? q.explanationHi : q.explanationEn;

                return (
                  <div key={q.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-extrabold text-[#0B1B3D]">
                        Q{q.id} • {q.subject}
                      </span>
                      <span
                        className={`font-bold px-2.5 py-0.5 rounded ${
                          !userAns
                            ? "bg-slate-200 text-slate-700"
                            : isRight
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-red-100 text-[#E60000]"
                        }`}
                      >
                        {!userAns ? "Skipped" : isRight ? `Correct (+${res.posPerQ.toFixed(2)})` : res.negPerQ > 0 ? `Mistake (-${res.negPerQ.toFixed(2)})` : "Wrong (0)"}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-slate-900">{renderExamStem(qText)}</div>
                    {userAns && !isRight && (
                      <p className="text-xs text-[#E60000] font-bold mt-1.5">
                        Your Answer: {userAns}. {opts[userAns]}
                      </p>
                    )}
                    <p className="text-xs text-emerald-700 font-bold mt-1">
                      Correct Answer: {q.correct}. {opts[q.correct]}
                    </p>
                    {exp && (
                      <div className="mt-2 p-3 rounded-lg bg-white border border-slate-200 text-xs text-slate-700">
                        <div className="font-extrabold text-[#0B1B3D] mb-1">
                          {lang === "hi" ? "व्याख्या:" : "Explanation:"}
                        </div>
                        {renderExamExplanation(exp)}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  }

  
  // ECA_LOADING_SPINNER: Full-screen distraction-free loading screen while real test loads
  if (!submitted && questions.length === 0) {
    return (
      <div className="fixed inset-0 z-[9999] bg-slate-50 flex items-center justify-center px-4">
        <div className="max-w-md w-full text-center">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-10 space-y-4">
          {loadError ? (
            <>
              <AlertTriangle className="w-10 h-10 mx-auto text-[#E60000]" />
              <div className="text-base font-extrabold text-[#0B1B3D]">{loadError}</div>
              <a
                href="/test-series"
                className="inline-flex items-center gap-1.5 bg-[#0B1B3D] text-white text-xs font-extrabold px-5 py-2.5 rounded-xl"
              >
                ← Back to Test Series
              </a>
            </>
          ) : (
            <>
              <div className="w-10 h-10 mx-auto rounded-full border-4 border-[#0B1B3D]/20 border-t-[#E60000] animate-spin" />
              <div className="text-base font-extrabold text-[#0B1B3D]">
                {lang === "hi" ? "टेस्ट लोड हो रहा है..." : "Loading Your Test..."}
              </div>
              <p className="text-xs text-slate-500">
                {lang === "hi"
                  ? "कृपया कुछ सेकंड प्रतीक्षा करें, आपके प्रश्न तैयार हो रहे हैं।"
                  : "Please wait a moment while your questions and timer load."}
              </p>
            </>
          )}
        </div>
        </div>
      </div>
    );
  }

  const questionText = lang === "hi" ? currentQ.questionHi : currentQ.questionEn;
  const optionsMap = lang === "hi" ? currentQ.optionsHi : currentQ.optionsEn;
  const answeredCount = Object.keys(answers).length;
  const markedCount = Object.values(markedReview).filter(Boolean).length;
  const leftCount = questions.length - answeredCount;
  const optionKeys = (optionsMap.E ? ["A", "B", "C", "D", "E"] : ["A", "B", "C", "D"]) as Array<"A" | "B" | "C" | "D" | "E">;

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-50 flex flex-col h-[100dvh] w-full overflow-hidden">
      {/* 1. Compact App Top Bar: Title + Timer on Left | Pause, Submit, Palette (Far-Right Corner) */}
      <header className="bg-[#0B1B3D] text-white border-b-2 border-[#E60000] px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 shrink-0 shadow-sm">
        <div className="min-w-0 flex items-center gap-2.5">
          <div className="min-w-0">
            <h1 className="text-xs sm:text-sm font-extrabold truncate leading-tight max-w-[160px] sm:max-w-[320px] md:max-w-[440px]">
              {testTitle}
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold text-yellow-300 mt-0.5">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>{formatTime(timeLeft)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setConfirmModal("pause")}
            className="bg-amber-500 hover:bg-amber-600 text-white text-[11px] sm:text-xs font-extrabold px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg transition"
          >
            {lang === "hi" ? "पॉज़ / एग्जिट" : "Pause / Exit"}
          </button>
          <button
            type="button"
            onClick={() => setConfirmModal("submit")}
            className="bg-[#E60000] hover:bg-red-700 text-white text-[11px] sm:text-xs font-extrabold px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg transition"
          >
            {lang === "hi" ? "सबमिट" : "Submit"}
          </button>
          {/* Question Palette Button strictly at Far-Right Corner */}
          <button
            type="button"
            onClick={() => setShowPaletteDrawer(true)}
            aria-label="Open Question Palette"
            className="bg-white/15 hover:bg-white/25 border border-white/30 text-white text-[11px] sm:text-xs font-extrabold px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg transition inline-flex items-center gap-1.5"
          >
            <span>☰</span>
            <span className="hidden sm:inline">{lang === "hi" ? "पैलेट" : "Palette"}</span>
            <span className="bg-white/20 px-1.5 py-0.5 rounded text-[10px] font-black">
              {answeredCount}/{questions.length}
            </span>
          </button>
        </div>
      </header>

      {/* 2. Subject & Language Strip right below Top Bar */}
      <div className="bg-white border-b border-slate-200 px-3 sm:px-6 py-2 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] shrink-0">
            Q.{currentIdx + 1} / {questions.length}
          </span>
          <span className="bg-blue-50 border border-blue-200 text-[#0B1B3D] text-[11px] sm:text-xs font-extrabold px-2.5 py-0.5 rounded-md truncate">
            {currentQ.subject}
          </span>
        </div>

        {languageMode === "bilingual" && (
          <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-300 text-[11px] sm:text-xs font-extrabold shrink-0">
            <button
              type="button"
              onClick={() => setLang("en")}
              className={`px-2.5 py-1 rounded-md transition ${
                lang === "en" ? "bg-[#0B1B3D] text-white shadow-xs" : "text-slate-700 hover:text-[#0B1B3D]"
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang("hi")}
              className={`px-2.5 py-1 rounded-md transition ${
                lang === "hi" ? "bg-[#E60000] text-white shadow-xs" : "text-slate-700 hover:text-[#0B1B3D]"
              }`}
            >
              हिन्दी
            </button>
          </div>
        )}
      </div>

      {/* 3. Main Scrollable Exam Question & Options Area */}
      <main className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 sm:py-6">
        <div className="max-w-4xl mx-auto bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs">
          <div className="text-base sm:text-lg font-bold text-slate-900 leading-relaxed">
            {renderExamStem(questionText)}
          </div>

          <div className="mt-5 space-y-2.5 sm:space-y-3">
            {optionKeys.map((opt) => {
              const selected = answers[currentQ.id] === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setAnswers((prev) => ({ ...prev, [currentQ.id]: opt }))}
                  className={`w-full text-left p-3.5 rounded-xl border-2 flex items-start gap-3 transition ${
                    selected
                      ? "border-[#0B1B3D] bg-blue-50/75 font-bold"
                      : "border-slate-200 hover:border-slate-300 bg-white"
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5 ${
                      selected ? "bg-[#0B1B3D] text-white" : "bg-slate-100 text-slate-700"
                    }`}
                  >
                    {opt}
                  </span>
                  <span className="text-sm sm:text-base text-slate-900 leading-snug">
                    {renderInlineBold(optionsMap[opt] || "")}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </main>

      {/* 4. Sticky App-Style Bottom Navigation Bar */}
      <footer className="bg-white border-t border-slate-200 px-3 sm:px-6 py-2.5 sm:py-3 shrink-0 shadow-[0_-2px_8px_rgba(0,0,0,0.04)]">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setMarkedReview((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))
              }
              className={`px-3 py-2 rounded-xl text-xs font-extrabold border flex items-center gap-1 transition ${
                markedReview[currentQ.id]
                  ? "bg-purple-600 text-white border-purple-600"
                  : "bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100"
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>{lang === "hi" ? "रिव्यू" : "Mark Review"}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setAnswers((prev) => {
                  const copy = { ...prev };
                  delete copy[currentQ.id];
                  return copy;
                })
              }
              className="px-3 py-2 rounded-xl text-xs font-extrabold bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
            >
              {lang === "hi" ? "क्लियर" : "Clear"}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
              className="px-3.5 sm:px-4 py-2 rounded-xl text-xs font-extrabold border border-slate-300 text-[#0B1B3D] hover:bg-slate-50 disabled:opacity-40 transition"
            >
              {lang === "hi" ? "पिछला" : "Previous"}
            </button>
            {currentIdx < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => i + 1)}
                className="bg-[#0B1B3D] hover:bg-slate-800 text-white px-4 sm:px-5 py-2 rounded-xl text-xs font-extrabold transition"
              >
                {lang === "hi" ? "सेव व अगला →" : "Save & Next →"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmModal("submit")}
                className="bg-[#E60000] hover:bg-red-700 text-white px-4 sm:px-5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1 transition"
              >
                <CheckCircle className="w-4 h-4" />
                <span>{lang === "hi" ? "सबमिट करें" : "Finish & Submit"}</span>
              </button>
            )}
          </div>
        </div>
      </footer>

      {/* Far-Right Slide-Over Question Palette Drawer */}
      {showPaletteDrawer && (
        <div
          className="fixed inset-0 z-[10000] bg-black/45 backdrop-blur-[1px] flex justify-end"
          onClick={() => setShowPaletteDrawer(false)}
        >
          <div
            className="w-full max-w-sm bg-white h-full shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-[#0B1B3D] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="font-extrabold text-sm">
                  {lang === "hi" ? "प्रश्न पैलेट (Question Palette)" : "Question Palette"}
                </h2>
                <div className="text-[11px] text-slate-300 font-semibold mt-0.5">
                  Answered: {answeredCount} • Marked: {markedCount} • Left: {leftCount}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPaletteDrawer(false)}
                className="bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold px-3 py-1.5 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-700">
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-emerald-600 inline-block" /> Answered</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-purple-600 inline-block" /> Review</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-slate-200 inline-block" /> Unvisited</span>
            </div>

            <div className="p-4 overflow-y-auto flex-1">
              <div className="grid grid-cols-5 gap-2">
                {questions.map((q, idx) => {
                  const isAns = !!answers[q.id];
                  const isRev = !!markedReview[q.id];
                  let bg = "bg-slate-100 text-slate-700 hover:bg-slate-200";
                  if (isRev) bg = "bg-purple-600 text-white";
                  else if (isAns) bg = "bg-emerald-600 text-white";
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        setCurrentIdx(idx);
                        setShowPaletteDrawer(false);
                      }}
                      className={`h-10 rounded-xl text-xs font-extrabold transition ${bg} ${
                        idx === currentIdx ? "ring-2 ring-offset-2 ring-[#E60000]" : ""
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowPaletteDrawer(false);
                  setConfirmModal("pause");
                }}
                className="flex-1 bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold py-2.5 rounded-xl"
              >
                {lang === "hi" ? "पॉज़ / एग्जिट" : "Pause / Exit"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPaletteDrawer(false);
                  setConfirmModal("submit");
                }}
                className="flex-1 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold py-2.5 rounded-xl"
              >
                {lang === "hi" ? "सबमिट करें" : "Submit Test"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Simple 2-Button Yes/No Confirmation Modal (Separate for Submit vs Pause) */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-[10001] bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setConfirmModal(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-6 space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            {confirmModal === "submit" ? (
              <>
                <h3 className="text-lg font-extrabold text-[#0B1B3D]">
                  {lang === "hi" ? "क्या आप टेस्ट सबमिट करना चाहते हैं?" : "Do you want to submit the test?"}
                </h3>
                <p className="text-xs font-semibold text-slate-600">
                  {lang === "hi"
                    ? `उत्तर दिए: ${answeredCount} / ${questions.length} • शेष: ${leftCount}`
                    : `Answered: ${answeredCount} / ${questions.length} • Left: ${leftCount}`}
                </p>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setConfirmModal(null)}
                    className="w-full bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-sm font-extrabold py-2.5 rounded-xl transition"
                  >
                    {lang === "hi" ? "नहीं (No)" : "No"}
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmitFinal}
                    className="w-full bg-[#E60000] hover:bg-red-700 text-white text-sm font-extrabold py-2.5 rounded-xl shadow-xs transition"
                  >
                    {lang === "hi" ? "हाँ, सबमिट करें" : "Yes, Submit"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-lg font-extrabold text-[#0B1B3D]">
                  {lang === "hi" ? "क्या आप टेस्ट पॉज़ करना चाहते हैं?" : "Do you want to pause the test?"}
                </h3>
                <p className="text-xs font-semibold text-slate-600">
                  {lang === "hi"
                    ? "आपका बचा समय और उत्तर सुरक्षित रहेंगे — आप बाद में यहीं से जारी रख सकते हैं।"
                    : "Your remaining time and answers will be saved so you can resume later."}
                </p>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setConfirmModal(null)}
                    className="w-full bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-sm font-extrabold py-2.5 rounded-xl transition"
                  >
                    {lang === "hi" ? "नहीं (No)" : "No"}
                  </button>
                  <button
                    type="button"
                    onClick={handlePauseAndExit}
                    className="w-full bg-amber-500 hover:bg-amber-600 text-white text-sm font-extrabold py-2.5 rounded-xl shadow-xs transition"
                  >
                    {lang === "hi" ? "हाँ, पॉज़ करें" : "Yes, Pause"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
