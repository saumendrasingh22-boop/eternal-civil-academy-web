"use client";

import React, { useState, useEffect, useLayoutEffect } from "react";
import { useRouter } from "next/navigation";
import { CBT_QUESTIONS, BilingualCbtQuestion } from "@/lib/siteData";
import { loadLiveTests, DEFAULT_LIVE_TESTS } from "@/lib/liveTestsStore";
import { getItemUnlockState } from "@/lib/paymentOrdersStore";
import CbtLeaderboardCard, { type AttemptHistoryItem } from "@/components/CbtLeaderboardCard";
import DarkModeToggle from "@/components/DarkModeToggle";
import EcaCbtBrandLogo from "@/components/EcaCbtBrandLogo";
import CbtSwipeDeck from "@/components/CbtSwipeDeck";
import { pushStudentCloudNow } from "@/lib/studentCloudSync";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";
import { silentDownloadPdf } from "@/lib/silentPdfDownload";
import {
  readCachedSmartQuiz,
  readCachedSmartQuizHead,
  writeCachedSmartQuiz,
  fetchSmartQuizFast,
  fetchSmartQuizHeadFast,
  readInstantCache,
  writeInstantCache,
} from "@/lib/instantCache";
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
  ChevronDown,
  Check,
  Menu,
  Bookmark,
  ArrowLeft,
  X,
  BarChart3,
  Maximize2,
  Minimize2,
  Pause,
  ChevronLeft,
  MinusCircle,
  Star,
  Filter,
  ChevronRight,
} from "lucide-react";


import { renderExamStem, renderExamExplanation, renderInlineBold } from "@/lib/examTextFormat";



function EcaTranslateIcon({ className = "w-[18px] h-[18px]" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <text
        x="1.5"
        y="12.5"
        fill="currentColor"
        fontSize="12.5"
        fontWeight="800"
        fontFamily="Noto Sans Devanagari, system-ui, sans-serif"
      >
        अ
      </text>
      <line x1="12.5" y1="5.5" x2="9.5" y2="19.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.45" />
      <text
        x="13"
        y="21.5"
        fill="currentColor"
        fontSize="11.5"
        fontWeight="900"
        fontFamily="Inter, system-ui, sans-serif"
      >
        A
      </text>
    </svg>
  );
}

function EcaCrispPauseIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      className="w-3 h-3 text-white"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="3.5" y="2.5" width="3" height="11" rx="0.8" />
      <rect x="9.5" y="2.5" width="3" height="11" rx="0.8" />
    </svg>
  );
}

function formatCbtSubjectTitle(rawTitle: string, lang: "en" | "hi"): string {
  const clean = String(rawTitle || "").trim();
  if (!clean) return clean;
  const hasHi = (s: string) => /[\u0900-\u097F]/.test(s);
  const hasEn = (s: string) => /[A-Za-z]/.test(s);

  // Pattern 1: "PartA (PartB)"
  const parenMatch = clean.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  if (parenMatch) {
    const p1 = parenMatch[1].trim();
    const p2 = parenMatch[2].trim();
    if (hasHi(p1) && !hasHi(p2) && hasEn(p2)) {
      return lang === "en" ? p2 : `${p1} (${p2})`;
    }
    if (!hasHi(p1) && hasEn(p1) && hasHi(p2)) {
      return lang === "en" ? p1 : `${p2} (${p1})`;
    }
  }

  // Pattern 2: "PartA / PartB" or "PartA | PartB"
  const sepMatch = clean.match(/^(.+?)\s*[\/|]\s*(.+)$/);
  if (sepMatch) {
    const p1 = sepMatch[1].trim();
    const p2 = sepMatch[2].trim();
    if (hasHi(p1) && !hasHi(p2) && hasEn(p2)) {
      return lang === "en" ? p2 : `${p1} (${p2})`;
    }
    if (!hasHi(p1) && hasEn(p1) && hasHi(p2)) {
      return lang === "en" ? p1 : `${p2} (${p1})`;
    }
  }

  return clean;
}

export default function LiveCbtSimulatorPage() {
  const router = useRouter();
  const pushedHistoryDepthRef = React.useRef<number>(0);
  const scorecardBodyRef = React.useRef<HTMLDivElement | null>(null);
  const scorecardScrollTopRef = React.useRef<number>(0);
  const entryParamsRef = React.useRef<{ series: string; testId: string; slug: string }>({
    series: "",
    testId: "",
    slug: "",
  });
  const [testTitle, setTestTitle] = useState("Loading Test...");
  const [questions, setQuestions] = useState<BilingualCbtQuestion[]>([]);
  const [expectedTotalQuestions, setExpectedTotalQuestions] = useState<number>(0);
  const [isLoadingRemaining, setIsLoadingRemaining] = useState<boolean>(false);
  const [lang, setLang] = useState<"en" | "hi">("en");
  const readSavedTestLang = (slugKey: string): "en" | "hi" | null => {
    try {
      if (typeof window === "undefined") return null;
      const raw = window.localStorage.getItem("eca_cbt_lang_v1");
      if (!raw) return null;
      const map = JSON.parse(raw);
      if (!map || typeof map !== "object") return null;
      const exact = map[slugKey];
      if (exact === "hi" || exact === "en") return exact;
      return null;
    } catch {
      return null;
    }
  };
  const persistTestLang = (nextLang: "en" | "hi", explicitSlug?: string) => {
    try {
      if (typeof window === "undefined") return;
      const sp = new URLSearchParams(window.location.search);
      const slugKey = (
        explicitSlug ||
        sp.get("smartQuiz") ||
        sp.get("dailyTest") ||
        sp.get("dailyCa") ||
        sp.get("testId") ||
        sp.get("slug") ||
        sp.get("quiz") ||
        "default"
      ).trim();
      const raw = window.localStorage.getItem("eca_cbt_lang_v1");
      const map: Record<string, string> = raw ? JSON.parse(raw) : {};
      map[slugKey] = nextLang;
      map.__last = nextLang;
      const keys = Object.keys(map).filter((k) => k !== "__last");
      if (keys.length > 60) {
        keys.slice(0, keys.length - 60).forEach((k) => delete map[k]);
      }
      window.localStorage.setItem("eca_cbt_lang_v1", JSON.stringify(map));
    } catch {}
  };
  const setAndPersistLang = (nextLang: "en" | "hi") => {
    setLang(nextLang);
    persistTestLang(nextLang);
  };
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, "A" | "B" | "C" | "D" | "E">>({});
  const [markedReview, setMarkedReview] = useState<Record<number, boolean>>({});
  const [timeLeft, setTimeLeft] = useState(0);
  const timeLeftRef = React.useRef<number>(0);
  const questionTimesRef = React.useRef<Record<number, number>>({});
  const headerTimerRef = React.useRef<HTMLSpanElement | null>(null);
  const qTimerRef = React.useRef<HTMLSpanElement | null>(null);
  const [resumeToastMsg, setResumeToastMsg] = useState<string>("");
  const ecaHaptic = (ms = 8) => {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(ms);
      }
    } catch {}
  };
  const flushLiveTimerState = () => {
    setTimeLeft(timeLeftRef.current);
    setQuestionTimes({ ...questionTimesRef.current });
  };
  const [submitted, setSubmitted] = useState(false);
  const [dittoPdfLinks, setDittoPdfLinks] = useState<{ question?: string; solEn?: string; solHi?: string }>({});
  const [attemptInfo, setAttemptInfo] = useState<{ attempts: number; firstScore: number; firstMax: number } | null>(null);
  const [attemptHistory, setAttemptHistory] = useState<AttemptHistoryItem[]>([]);
  const [quizDurationSec, setQuizDurationSec] = useState<number>(3600);
  const [markingScheme, setMarkingScheme] = useState<{ maxMarks?: number; negativeFraction?: string; positiveMarks?: number; negativeMarks?: number }>({});
  const recordedSubmitRef = React.useRef<boolean>(false);
  const resumedOnceRef = React.useRef<boolean>(false);
  const allowLeaveRef = React.useRef<boolean>(false);
  const [isHydrated, setIsHydrated] = useState<boolean>(false);
  const [confirmModal, setConfirmModal] = useState<null | "submit" | "pause">(null);
  const [showPaletteDrawer, setShowPaletteDrawer] = useState<boolean>(false);
  const [showLangMenu, setShowLangMenu] = useState<boolean>(false);
  const langMenuRef = React.useRef<HTMLDivElement | null>(null);
  const swipeTouchRef = React.useRef<{ x: number; y: number } | null>(null);
  const [languageMode, setLanguageMode] = useState<"bilingual" | "hi_only" | "en_only">("bilingual");
  const [isBpscSeries, setIsBpscSeries] = useState<boolean>(false);
  const [isRoAroSeries, setIsRoAroSeries] = useState<boolean>(false);
  const [roAroPaletteTab, setRoAroPaletteTab] = useState<1 | 2>(1);
  const [showRoAroPart2Modal, setShowRoAroPart2Modal] = useState<boolean>(false);
  const hasShownRoAroPart2ModalRef = React.useRef<boolean>(false);
  const [questionTimes, setQuestionTimes] = useState<Record<number, number>>({});
  const [savedQuestions, setSavedQuestions] = useState<Record<number, any>>({});
  const [isGuestUser, setIsGuestUser] = useState<boolean>(false);
  const [dismissedGuestBanner, setDismissedGuestBanner] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string>("");
  const [cbtLockedSeries, setCbtLockedSeries] = useState<{ slug: string; title: string } | null>(null);
  const [manualCutoffMarks, setManualCutoffMarks] = useState<number | null>(null);
  const [solutionIdx, setSolutionIdx] = useState<number>(0);
  const [openExplanationMap, setOpenExplanationMap] = useState<Record<number, boolean>>({});
  const [showScorecardModal, setShowScorecardModal] = useState<boolean>(false);
  const [scorecardTab, setScorecardTab] = useState<"analysis" | "solutions" | "leaderboard">("analysis");
  const [solListFilter, setSolListFilter] = useState<"all" | "correct" | "wrong" | "skipped">("all");
  const [showScorecardDrawer, setShowScorecardDrawer] = useState<boolean>(false);
  const [drawerFilter, setDrawerFilter] = useState<"saved" | "all" | "correct" | "wrong" | "skipped">("saved");
  const [showSolFilterSheet, setShowSolFilterSheet] = useState<boolean>(false);
  const [draftSolFilter, setDraftSolFilter] = useState<"all" | "mistakes" | "correct" | "skipped" | "saved">("all");
  const returnToScorecardRef = React.useRef<{ tab: "analysis" | "solutions" | "leaderboard"; scrollIdx?: number } | null>(null);
  const suppressNextPopRef = React.useRef<boolean>(false);
  const [reattemptMode, setReattemptMode] = useState<boolean>(false);
  const [reattemptPicks, setReattemptPicks] = useState<Record<string, "A" | "B" | "C" | "D" | "E">>({});
  const isSolutionsEntryRef = React.useRef<boolean>(false);
  const isScorecardEntryRef = React.useRef<boolean>(false);
  const [downloadingPdfKey, setDownloadingPdfKey] = useState<string>("");
  const [preStartMode, setPreStartMode] = useState<"instructions" | "resume" | "started">("instructions");
  const [selectedStartLang, setSelectedStartLang] = useState<"" | "en" | "hi">("");
  const [langWarnMsg, setLangWarnMsg] = useState<string>("");
  const [showBpscSkipWarning, setShowBpscSkipWarning] = useState<boolean>(false);
  const [isAnalyzingSubmit, setIsAnalyzingSubmit] = useState<boolean>(false);
  const visitedIdsRef = React.useRef<Set<number>>(new Set());
  useEffect(() => {
    if (submitted || preStartMode !== "started") return;
    const q = questions[currentIdx];
    if (q?.id !== undefined) visitedIdsRef.current.add(q.id);
  }, [currentIdx, preStartMode, submitted, questions]);
  const prevLiveIdxRef = React.useRef<number>(0);
  const bpscSkippedIdsRef = React.useRef<Set<number>>(new Set());
  const bpscWarnShownRef = React.useRef<boolean>(false);
  const palettePanelRef = React.useRef<HTMLDivElement | null>(null);
  const paletteBackdropRef = React.useRef<HTMLDivElement | null>(null);
  const paletteDragRef = React.useRef<{
    startX: number;
    startY: number;
    lastX: number;
    startTime: number;
    axis: "none" | "x" | "y";
    dragging: boolean;
  }>({ startX: 0, startY: 0, lastX: 0, startTime: 0, axis: "none", dragging: false });

  const isStrictBpscExam = React.useMemo(() => {
    if (isBpscSeries) return true;
    if (/\bbpsc\b/i.test(testTitle || "")) return true;
    if (typeof window !== "undefined") {
      const spSeries = new URLSearchParams(window.location.search).get("series") || "";
      if (/\bbpsc\b/i.test(spSeries) || /bpsc/i.test(spSeries)) return true;
    }
    return false;
  }, [isBpscSeries, testTitle]);

  // Point 3: Strictly BPSC-Only 5-Option Negative Marking Rule:
  // - Selecting Option (E) "प्रयास नहीं किया / Not Attempted" = Skipped (0 marks, NO negative marking)
  // - Leaving a question completely blank (no option selected) = Wrong (negative marking deducted)
  const classifyQuestionOutcome = React.useCallback(
    (u: "A" | "B" | "C" | "D" | "E" | undefined, correctKey: string): "correct" | "wrong" | "skipped" => {
      if (isStrictBpscExam) {
        if (!u) return "wrong";
        if (u === correctKey) return "correct";
        if (u === "E") return "skipped";
        return "wrong";
      }
      if (!u) return "skipped";
      return u === correctKey ? "correct" : "wrong";
    },
    [isStrictBpscExam]
  );

  // #13 Strictly BPSC-Only: warn once if candidate moves forward past >2 unattempted questions
  useEffect(() => {
    if (submitted || preStartMode !== "started") {
      prevLiveIdxRef.current = currentIdx;
      return;
    }
    const prevIdx = prevLiveIdxRef.current;
    prevLiveIdxRef.current = currentIdx;
    if (!isStrictBpscExam) return;
    if (currentIdx > prevIdx && prevIdx >= 0 && prevIdx < questions.length) {
      const leftQ = questions[prevIdx];
      if (leftQ && !answers[leftQ.id]) {
        bpscSkippedIdsRef.current.add(leftQ.id);
      }
      let stillUnattempted = 0;
      bpscSkippedIdsRef.current.forEach((qId) => {
        if (!answers[qId]) stillUnattempted += 1;
      });
      if (stillUnattempted > 2 && !bpscWarnShownRef.current) {
        bpscWarnShownRef.current = true;
        setShowBpscSkipWarning(true);
      }
    }
  }, [currentIdx, preStartMode, submitted, isStrictBpscExam, questions, answers]);

  // Reset inline drag transform whenever palette opens/closes cleanly
  useEffect(() => {
    const panel = palettePanelRef.current;
    const backdrop = paletteBackdropRef.current;
    if (panel) {
      panel.style.transition = "";
      panel.style.transform = "";
    }
    if (backdrop) {
      backdrop.style.transition = "";
      backdrop.style.opacity = "";
    }
  }, [showPaletteDrawer]);

  const handlePaletteTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!showPaletteDrawer || e.touches.length !== 1) return;
    const t = e.touches[0];
    paletteDragRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      lastX: t.clientX,
      startTime: Date.now(),
      axis: "none",
      dragging: true,
    };
  };

  const handlePaletteTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const g = paletteDragRef.current;
    if (!g.dragging || !showPaletteDrawer || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - g.startX;
    const dy = t.clientY - g.startY;
    g.lastX = t.clientX;

    if (g.axis === "none") {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (dx > 0 && dx > Math.abs(dy) * 1.15) {
        g.axis = "x";
      } else {
        g.axis = "y";
        return;
      }
    }

    if (g.axis !== "x") return;
    const clampedDx = Math.max(0, dx);
    const panel = palettePanelRef.current;
    const backdrop = paletteBackdropRef.current;
    if (panel) {
      panel.style.transition = "none";
      panel.style.transform = `translate3d(${clampedDx}px, 0, 0)`;
    }
    if (backdrop && panel) {
      const ratio = Math.max(0, 1 - clampedDx / Math.max(180, panel.clientWidth));
      backdrop.style.transition = "none";
      backdrop.style.opacity = String(ratio);
    }
  };

  const handlePaletteTouchEnd = () => {
    const g = paletteDragRef.current;
    if (!g.dragging) return;
    g.dragging = false;
    if (g.axis !== "x") {
      g.axis = "none";
      return;
    }
    g.axis = "none";

    const dx = Math.max(0, g.lastX - g.startX);
    const elapsed = Math.max(16, Date.now() - g.startTime);
    const velocity = dx / elapsed;
    const panel = palettePanelRef.current;
    const backdrop = paletteBackdropRef.current;
    const panelW = panel?.clientWidth || 280;
    const shouldClose = dx >= Math.min(76, panelW * 0.26) || (dx >= 28 && velocity >= 0.35);

    if (shouldClose) {
      if (panel) {
        panel.style.transition = "transform 190ms cubic-bezier(0.22, 1, 0.36, 1)";
        panel.style.transform = `translate3d(${panelW + 16}px, 0, 0)`;
      }
      if (backdrop) {
        backdrop.style.transition = "opacity 180ms ease-out";
        backdrop.style.opacity = "0";
      }
      window.setTimeout(() => {
        setShowPaletteDrawer(false);
      }, 185);
    } else {
      if (panel) {
        panel.style.transition = "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";
        panel.style.transform = "translate3d(0, 0, 0)";
      }
      if (backdrop) {
        backdrop.style.transition = "opacity 180ms ease-out";
        backdrop.style.opacity = "1";
      }
    }
  };

  const getCbtSlugKey = () => {
    if (typeof window === "undefined") return "default";
    const sp = new URLSearchParams(window.location.search);
    return (sp.get("smartQuiz") || sp.get("dailyTest") || sp.get("dailyCa") || sp.get("testId") || sp.get("slug") || sp.get("quiz") || "default").trim();
  };

  // Load bookmarked / saved questions for this test
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const slugKey = getCbtSlugKey();
      const raw = window.localStorage.getItem("eca_saved_questions_v1");
      const all = raw ? JSON.parse(raw) : {};
      if (all?.[slugKey] && typeof all[slugKey] === "object") {
        setSavedQuestions(all[slugKey]);
      }
    } catch {}
  }, []);

  // Detect guest status quietly (never interrupts live exam; used only for gentle post-submit login strip)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sb = getSupabaseBrowserClient();
    if (!sb) return;
    let active = true;
    sb.auth.getSession().then(({ data }) => {
      if (active) setIsGuestUser(!data?.session?.user);
    }).catch(() => {});
    const { data: sub } = sb.auth.onAuthStateChange((_ev, session) => {
      if (active) setIsGuestUser(!session?.user);
    });
    return () => {
      active = false;
      sub?.subscription?.unsubscribe();
    };
  }, []);

  const toggleSaveQuestion = (qId: number) => {
    setSavedQuestions((prev) => {
      const next = { ...prev };
      if (next[qId]) {
        delete next[qId];
      } else {
        const qObj = questions.find((item) => item.id === qId);
        if (qObj) {
          const correctKey = qObj.correct;
          next[qId] = {
            n: qObj.id,
            s: String(qObj.subject || "").slice(0, 48),
            qEn: String(qObj.questionEn || "").slice(0, 420),
            qHi: String(qObj.questionHi || "").slice(0, 420),
            c: correctKey,
            ansEn: String(qObj.optionsEn?.[correctKey] || "").slice(0, 180),
            ansHi: String(qObj.optionsHi?.[correctKey] || "").slice(0, 180),
            expEn: String(qObj.explanationEn || "").slice(0, 500),
            expHi: String(qObj.explanationHi || "").slice(0, 500),
            t: String(testTitle || "").slice(0, 120),
            at: Date.now(),
          };
        } else {
          next[qId] = true;
        }
      }
      try {
        const slugKey = getCbtSlugKey();
        const raw = window.localStorage.getItem("eca_saved_questions_v1");
        const all = raw ? JSON.parse(raw) : {};
        if (Object.keys(next).length > 0) {
          all[slugKey] = next;
        } else {
          delete all[slugKey];
        }
        window.localStorage.setItem("eca_saved_questions_v1", JSON.stringify(all));
      } catch {}
      void pushStudentCloudNow();
      return next;
    });
  };

  // Close language dropdown on outside click
  useEffect(() => {
    if (!showLangMenu) return;
    const onDocClick = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setShowLangMenu(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [showLangMenu]);

  // ECA_DITTO_PDF_LOADER: Instant cache + Parallel Fetch + Safe Hydration (NEVER resets timer to 10:00 or Q.1!)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const slug = (sp.get("smartQuiz") || sp.get("slug") || "").trim();
    if (!slug) return;

    const hydrateAttemptOnce = (qList: BilingualCbtQuestion[], fullDurSec: number, totalCountHint?: number) => {
      if (resumedOnceRef.current) return;
      resumedOnceRef.current = true;
      const effectiveCount = Math.max(qList.length, totalCountHint || 0);
      const safeFullDur = fullDurSec > 0 ? fullDurSec : Math.max(600, effectiveCount * 60);
      setQuizDurationSec(safeFullDur);
      const modeParam = (new URLSearchParams(window.location.search).get("mode") || "").toLowerCase();
      const isSolMode = modeParam === "solutions" || modeParam === "scorecard";
      if (isSolMode) {
        let hasCompletedAttempt = false;
        try {
          const rawAtt = window.localStorage.getItem("eca_cbt_attempts_v1");
          const allAtt = rawAtt ? JSON.parse(rawAtt) : {};
          const attRec = allAtt?.[slug];
          if (attRec && Number(attRec.attempts) > 0) {
            hasCompletedAttempt = true;
            if (attRec.lastAnswers && typeof attRec.lastAnswers === "object") setAnswers(attRec.lastAnswers);
            if (attRec.lastQuestionTimes && typeof attRec.lastQuestionTimes === "object") setQuestionTimes(attRec.lastQuestionTimes);
            const savedTakenSec =
              typeof attRec.lastTimeTakenSec === "number" && attRec.lastTimeTakenSec > 0
                ? attRec.lastTimeTakenSec
                : attRec.lastQuestionTimes && typeof attRec.lastQuestionTimes === "object"
                ? Object.values(attRec.lastQuestionTimes as Record<string, number>).reduce(
                    (acc, v) => acc + (typeof v === "number" && v > 0 ? v : 0),
                    0
                  )
                : 0;
            if (savedTakenSec > 0) {
              setTimeLeft(Math.max(0, safeFullDur - Math.min(safeFullDur, Math.round(savedTakenSec))));
            }
            setAttemptInfo({ attempts: attRec.attempts, firstScore: attRec.firstScore, firstMax: attRec.firstMax });
          }
        } catch {}
        if (hasCompletedAttempt) {
          isSolutionsEntryRef.current = true;
          setPreStartMode("started");
          setSolutionIdx(0);
          setOpenExplanationMap({});
          let restoredTab: "analysis" | "solutions" | "leaderboard" = "analysis";
          let restoredScorecardOpen = modeParam === "scorecard";
          let restoredScrollTop = 0;
          try {
            const rawPos = window.localStorage.getItem(`eca_sol_pos_${slug}`);
            if (rawPos) {
              const parsedPos = JSON.parse(rawPos);
              if (
                parsedPos?.scorecardTab === "analysis" ||
                parsedPos?.scorecardTab === "solutions" ||
                parsedPos?.scorecardTab === "leaderboard"
              ) {
                restoredTab = parsedPos.scorecardTab;
              }
              if (typeof parsedPos?.showScorecardModal === "boolean" && modeParam === "scorecard") {
                restoredScorecardOpen = parsedPos.showScorecardModal;
              }
              if (typeof parsedPos?.scrollTop === "number" && parsedPos.scrollTop > 0) {
                restoredScrollTop = parsedPos.scrollTop;
              }
            }
          } catch {}
          if (languageMode === "bilingual") {
            const savedSolLang = readSavedTestLang(slug);
            if (savedSolLang) setLang(savedSolLang);
          }
          setScorecardTab(restoredTab);
          if (restoredScrollTop > 0) {
            scorecardScrollTopRef.current = restoredScrollTop;
          }
          setSubmitted(true);
          if (restoredScorecardOpen) {
            isScorecardEntryRef.current = true;
            setShowScorecardModal(true);
          }
          setIsHydrated(true);
          return;
        }
      }
      try {
        const curParams = new URLSearchParams(window.location.search);
        const isFreshStart = curParams.get("fresh") === "1";
        const raw = window.localStorage.getItem("eca_cbt_paused_v1");
        const all = raw ? JSON.parse(raw) : {};
        const saved = all?.[slug];

        const wipeStalePaused = () => {
          try {
            if (all && all[slug] && !all[slug]._clearedAt) {
              all[slug] = { _clearedAt: new Date().toISOString() };
              window.localStorage.setItem("eca_cbt_paused_v1", JSON.stringify(all));
              void pushStudentCloudNow(true);
            }
          } catch {}
        };

        if (isFreshStart) {
          wipeStalePaused();
          setAnswers({});
          setMarkedReview({});
          setQuestionTimes({});
          setCurrentIdx(0);
          setTimeLeft(safeFullDur);
          setPreStartMode("instructions");
        } else if (saved && typeof saved === "object" && !saved._clearedAt && typeof saved.timeLeft === "number" && saved.timeLeft > 0) {
          // Verify saved paused state is NOT stale (e.g., already submitted later or test question count changed)
          let isStale = false;
          if (typeof saved.totalQuestions === "number" && saved.totalQuestions > 0 && saved.totalQuestions !== effectiveCount) {
            isStale = true;
          }
          if (!isStale) {
            try {
              const rawAtt = window.localStorage.getItem("eca_cbt_attempts_v1");
              const attRec = rawAtt ? JSON.parse(rawAtt)?.[slug] : null;
              const attTs = Date.parse(attRec?.lastAttemptedAt || attRec?.updatedAt || "") || 0;
              const pzTs = Math.max(Date.parse(saved.pausedAt || "") || 0, Number(saved.savedAt || 0));
              if (attTs > 0 && pzTs > 0 && attTs >= pzTs) {
                isStale = true;
              }
            } catch {}
          }

          // Filter answers & markedReview strictly to valid question IDs in this test
          const validIds = new Set(qList.map((q) => String(q.id)));
          const cleanAnswers: Record<number, "A" | "B" | "C" | "D" | "E"> = {};
          if (saved.answers && typeof saved.answers === "object") {
            for (const [k, v] of Object.entries(saved.answers)) {
              if (validIds.has(String(k)) && (v === "A" || v === "B" || v === "C" || v === "D" || v === "E")) {
                cleanAnswers[Number(k)] = v;
              }
            }
          }
          const cleanMarked: Record<number, boolean> = {};
          if (saved.markedReview && typeof saved.markedReview === "object") {
            for (const [k, v] of Object.entries(saved.markedReview)) {
              if (validIds.has(String(k)) && Boolean(v)) {
                cleanMarked[Number(k)] = true;
              }
            }
          }
          const hasRealProgress =
            Object.keys(cleanAnswers).length > 0 ||
            Object.keys(cleanMarked).length > 0 ||
            saved.timeLeft < safeFullDur - 5;

          if (isStale || !hasRealProgress) {
            wipeStalePaused();
            setAnswers({});
            setMarkedReview({});
            setQuestionTimes({});
            setCurrentIdx(0);
            setTimeLeft(safeFullDur);
            setPreStartMode("instructions");
          } else {
            setAnswers(cleanAnswers);
            setMarkedReview(cleanMarked);
            if (saved.questionTimes && typeof saved.questionTimes === "object") {
              setQuestionTimes(saved.questionTimes);
              questionTimesRef.current = { ...saved.questionTimes };
            }
            if (typeof saved.currentIdx === "number" && saved.currentIdx >= 0) {
              setCurrentIdx(Math.min(qList.length - 1, saved.currentIdx));
            }
            const resumedLeft = Math.min(safeFullDur, saved.timeLeft);
            setTimeLeft(resumedLeft);
            timeLeftRef.current = resumedLeft;
            if (languageMode === "bilingual") {
              const restoredLang =
                saved.lang === "hi" || saved.lang === "en" ? saved.lang : readSavedTestLang(slug);
              if (restoredLang) {
                setLang(restoredLang);
                setSelectedStartLang(restoredLang);
              }
            }
            setPreStartMode("resume");
          }
        } else {
          setAnswers({});
          setMarkedReview({});
          setQuestionTimes({});
          setCurrentIdx(0);
          setTimeLeft(safeFullDur);
          const savedTestLang = readSavedTestLang(slug);
          if (savedTestLang) {
            setLang(savedTestLang);
            setSelectedStartLang(savedTestLang);
          }
          setPreStartMode("instructions");
        }
      } catch {
        setTimeLeft(safeFullDur);
        setPreStartMode("instructions");
      }
      setIsHydrated(true);
    };

    // 0. Instant 0ms load from in-memory Map / sessionStorage cache (eliminates ALL waiting!)
    let cachedMeta: any = null;
    try {
      const rawMeta = window.sessionStorage.getItem(`eca_cbt_meta_v1_${slug}`);
      if (rawMeta) cachedMeta = JSON.parse(rawMeta);
    } catch {}

    const modeParamAtMount = (sp.get("mode") || "").toLowerCase();
    const needsFullAtMount = modeParamAtMount === "solutions" || modeParamAtMount === "scorecard";
    const fullCachedQuiz: any = readCachedSmartQuiz(slug);
    const headCachedQuiz: any = !fullCachedQuiz && !needsFullAtMount ? readCachedSmartQuizHead(slug) : null;
    const cachedQuiz: any = fullCachedQuiz || headCachedQuiz;
    const isInitialFromHeadOnly = Boolean(!fullCachedQuiz && headCachedQuiz);
    let isLockedByProgram = false;
    let foundProgMatch = false;
    let resolvedTitle = cachedMeta?.titleEn || cachedMeta?.titleHi || "";
    let resolvedLangMode: "bilingual" | "hi_only" | "en_only" =
      cachedMeta?.languageMode === "hi_only" || cachedMeta?.languageMode === "en_only"
        ? cachedMeta.languageMode
        : "bilingual";
    let resolvedDurSec = cachedMeta?.durationMinutes ? Number(cachedMeta.durationMinutes) * 60 : 0;

    const applyProgramsMetadata = (progs: any[]): boolean => {
      for (const prog of progs) {
        const match = (prog?.tests || []).find((t: any) => t?.linkedSmartQuizSlug === slug);
        if (match) {
          const unlockSt = getItemUnlockState(prog.id);
          const isFreeSeries = Number(prog.priceInr || 0) <= 0;
          const isPublicOpen = Boolean(match.isDemoFree || match.manualOverride === "force_unlocked");
          if (!isFreeSeries && !isPublicOpen && unlockSt.status !== "approved") {
            isLockedByProgram = true;
            setCbtLockedSeries({
              slug: prog.slug || prog.id,
              title: prog.titleEn || prog.titleHi || "Paid Test Series",
            });
            setLoadError("This is a paid mock test. Please enroll & unlock the Test Series to attempt it.");
            setQuestions([]);
            return true;
          }
          const mc =
            typeof match.cutoffMarks === "number" && Number.isFinite(match.cutoffMarks) && match.cutoffMarks > 0
              ? match.cutoffMarks
              : null;
          setManualCutoffMarks(mc);
          const makeSafeDl = (variant: "qEn" | "sEn" | "sHi") => {
            const qp = new URLSearchParams({ programId: prog.id, testId: match.id, variant });
            if (unlockSt.utr) qp.set("utr", unlockSt.utr);
            return `/api/test-series-download?${qp.toString()}`;
          };
          const hasQ = Boolean(match.hasQuestionPdfEn || match.hasQuestionPdfHi || match.questionPdfEnUrl || match.questionPdfHiUrl);
          const hasSEn = Boolean(match.hasSolutionPdfEn || match.solutionPdfEnUrl);
          const hasSHi = Boolean(match.hasSolutionPdfHi || match.solutionPdfHiUrl);
          const nextQ = hasQ ? makeSafeDl("qEn") : "";
          const nextSEn = hasSEn ? makeSafeDl("sEn") : "";
          const nextSHi = hasSHi ? makeSafeDl("sHi") : "";
          if (nextQ || nextSEn || nextSHi) {
            setDittoPdfLinks((prev) => ({
              question: nextQ || prev.question,
              solEn: nextSEn || prev.solEn,
              solHi: nextSHi || prev.solHi,
            }));
          }
          resolvedTitle = match.titleEn || match.titleHi || prog.titleEn || resolvedTitle;
          if (resolvedTitle) setTestTitle(resolvedTitle);
          if (match.durationMinutes) {
            resolvedDurSec = Number(match.durationMinutes) * 60;
            setQuizDurationSec(resolvedDurSec);
          }
          foundProgMatch = true;
          setIsBpscSeries(/\bbpsc\b/i.test(String(prog.examTag || "")));
          setIsRoAroSeries(/ro[\s/-]*aro|review\s*officer|समीक्षा\s*अधिकारी/i.test(`${prog.examTag || ""} ${prog.titleEn || ""} ${prog.slug || ""}`));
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
          return true;
        }
      }
      return false;
    };

    // Instant 0ms metadata hydration from cached programs list (if present)
    const cachedPrograms = readInstantCache<any[]>("eca_ts_programs_cache_v1");
    if (Array.isArray(cachedPrograms) && cachedPrograms.length > 0) {
      applyProgramsMetadata(cachedPrograms);
    }

    if (!isLockedByProgram && cachedQuiz && Array.isArray(cachedQuiz.questions) && cachedQuiz.questions.length > 0) {
      const initTitle = resolvedTitle || cachedQuiz.titleEn || cachedQuiz.titleHi || "Mock Test";
      const initLangMode =
        resolvedLangMode !== "bilingual"
          ? resolvedLangMode
          : cachedQuiz.languageMode === "hi_only" || cachedQuiz.languageMode === "en_only"
          ? cachedQuiz.languageMode
          : "bilingual";
      const initDurMin = Number(cachedMeta?.durationMinutes || cachedQuiz.durationMinutes || 0);
      const initDurSec = resolvedDurSec || (initDurMin > 0 ? initDurMin * 60 : Math.max(600, cachedQuiz.questions.length * 60));

      setTestTitle(initTitle);
      setLanguageMode(initLangMode);
      if (cachedMeta?.examTag) {
        setIsBpscSeries(/\bbpsc\b/i.test(String(cachedMeta.examTag)));
        setIsRoAroSeries(/ro[\s/-]*aro|review\s*officer|समीक्षा\s*अधिकारी/i.test(`${cachedMeta.examTag || ""} ${cachedMeta.titleEn || ""} ${cachedMeta.slug || ""}`));
      }
      if (initLangMode === "hi_only") setLang("hi");
      else if (initLangMode === "en_only") setLang("en");
      if (cachedMeta && !foundProgMatch) {
        setMarkingScheme({
          maxMarks: cachedMeta.maxMarks ? Number(cachedMeta.maxMarks) : undefined,
          negativeFraction: cachedMeta.negativeFraction || (cachedMeta.negativeMarks === 0 ? "none" : undefined),
          negativeMarks: cachedMeta.negativeMarks !== undefined ? Number(cachedMeta.negativeMarks) : undefined,
        });
      }
      const qPdf = cachedQuiz.questionPdfEnUrl || cachedQuiz.questionPdfHiUrl || cachedQuiz.pdfUrls?.questionEn || "";
      const sEnPdf = cachedQuiz.solutionPdfEnUrl || cachedQuiz.pdfUrls?.solutionEn || "";
      const sHiPdf = cachedQuiz.solutionPdfHiUrl || cachedQuiz.pdfUrls?.solutionHi || "";
      if (qPdf || sEnPdf || sHiPdf) {
        setDittoPdfLinks((prev) => ({
          question: prev.question || qPdf,
          solEn: prev.solEn || sEnPdf,
          solHi: prev.solHi || sHiPdf,
        }));
      }
      const cachedTotalQ = Math.max(cachedQuiz.questions.length, Number(cachedQuiz.totalQuestions || 0));
      setExpectedTotalQuestions(cachedTotalQ);
      setQuestions(cachedQuiz.questions);
      hydrateAttemptOnce(cachedQuiz.questions, initDurSec, cachedTotalQ);
    }

    // 1. DECOUPLED NON-BLOCKING LOADER (Zero Promise.allSettled waterfall!):
    //    - Quiz questions render the instant fetchSmartQuizFast resolves (reusing any in-flight prefetch!)
    //    - Test Series programs metadata refreshes independently via Edge CDN (no cache-busting _t!)
    let cancelled = false;

    // 1A. 2-Stage Sequential Progressive Loader:
    //     Stage 1: Load ONLY first 10 questions (~15 KB, ~100ms) -> open test IMMEDIATELY!
    //     Stage 2: As soon as Stage 1 renders, load all remaining questions (Q.11..N + explanations)
    //              silently in the background without interrupting the student!
    // If painted at 0ms from 10-question Head cache, immediately load remaining Q.11..N in background!
    if (isInitialFromHeadOnly && !isLockedByProgram) {
      setIsLoadingRemaining(true);
      fetchSmartQuizFast(slug)
        .then((fullQuiz) => {
          if (cancelled || isLockedByProgram) return;
          if (fullQuiz && Array.isArray(fullQuiz.questions) && fullQuiz.questions.length > 0) {
            writeCachedSmartQuiz(slug, fullQuiz);
            setExpectedTotalQuestions(fullQuiz.questions.length);
            setQuestions(fullQuiz.questions);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setIsLoadingRemaining(false);
        });
    } else if (!cachedQuiz && !isLockedByProgram) {
      const modeParamNow = (sp.get("mode") || "").toLowerCase();
      const needsFullImmediately = modeParamNow === "solutions" || modeParamNow === "scorecard";
      let pausedBeyondTen = false;
      if (!needsFullImmediately && sp.get("fresh") !== "1") {
        try {
          const rawPz = window.localStorage.getItem("eca_cbt_paused_v1");
          const pzRec = rawPz ? JSON.parse(rawPz)?.[slug] : null;
          if (pzRec && !pzRec._clearedAt && typeof pzRec.currentIdx === "number" && pzRec.currentIdx >= 10) {
            pausedBeyondTen = true;
          }
        } catch {}
      }

      const applyQuizMetaAndQuestions = (q: any, isPartialSlice: boolean) => {
        const qPdf = q.questionPdfEnUrl || q.questionPdfHiUrl || q.pdfUrls?.questionEn || "";
        const sEnPdf = q.solutionPdfEnUrl || q.pdfUrls?.solutionEn || "";
        const sHiPdf = q.solutionPdfHiUrl || q.pdfUrls?.solutionHi || "";
        if (qPdf || sEnPdf || sHiPdf) {
          setDittoPdfLinks((prev) => ({
            question: prev.question || qPdf,
            solEn: prev.solEn || sEnPdf,
            solHi: prev.solHi || sHiPdf,
          }));
        }
        if (!resolvedTitle) {
          resolvedTitle = q.titleEn || q.titleHi || "Mock Test";
        }
        if (resolvedLangMode === "bilingual" && (q.languageMode === "hi_only" || q.languageMode === "en_only")) {
          resolvedLangMode = q.languageMode;
          setLanguageMode(q.languageMode);
          setLang(q.languageMode === "hi_only" ? "hi" : "en");
        }
        if (!resolvedDurSec && q.durationMinutes) {
          resolvedDurSec = Number(q.durationMinutes) * 60;
          setQuizDurationSec(resolvedDurSec);
        }
        const totalQCount = Math.max(
          Array.isArray(q.questions) ? q.questions.length : 0,
          Number(q.totalQuestions || 0)
        );
        if (!foundProgMatch) {
          setIsBpscSeries(/\bbpsc\b/i.test(String(q.commissionOrExam || "")));
          setIsRoAroSeries(/ro[\s/-]*aro|review\s*officer|समीक्षा\s*अधिकारी/i.test(`${q.commissionOrExam || ""} ${q.titleEn || ""} ${q.slug || ""}`));
          setMarkingScheme({
            maxMarks: q.maxMarks
              ? Number(q.maxMarks)
              : q.positiveMarks && totalQCount > 0
              ? Number(q.positiveMarks) * totalQCount
              : undefined,
            negativeFraction: q.negativeFraction,
            positiveMarks: q.positiveMarks ? Number(q.positiveMarks) : undefined,
            negativeMarks: q.negativeMarks !== undefined ? Number(q.negativeMarks) : undefined,
          });
        }
        if (Array.isArray(q.questions) && q.questions.length > 0) {
          if (!isPartialSlice) {
            writeCachedSmartQuiz(slug, q);
          }
          setExpectedTotalQuestions(totalQCount);
          setTestTitle(resolvedTitle || "Mock Test");
          setQuestions(q.questions);
          setLoadError("");
          hydrateAttemptOnce(q.questions, resolvedDurSec, totalQCount);
        } else {
          setLoadError("Questions for this test are not uploaded yet. Please try again later.");
        }
      };

      if (needsFullImmediately || pausedBeyondTen) {
        fetchSmartQuizFast(slug)
          .then((q) => {
            if (cancelled || isLockedByProgram) return;
            if (q) {
              applyQuizMetaAndQuestions(q, false);
            } else {
              setLoadError("This test is currently unavailable. Please return to the Test Series page.");
            }
          })
          .catch(() => {
            if (!cancelled && !isLockedByProgram) {
              setLoadError("Unable to load the test due to a network error. Please refresh.");
            }
          });
      } else {
        // Stage 1: Fetch first 10 questions ultra-fast (~15 KB)
        fetchSmartQuizHeadFast(slug, 10)
          .then(({ quiz: headQuiz, isPartial }) => {
            if (cancelled || isLockedByProgram) return;
            if (headQuiz && Array.isArray(headQuiz.questions) && headQuiz.questions.length > 0) {
              applyQuizMetaAndQuestions(headQuiz, isPartial);
              if (isPartial) {
                // Stage 2: Immediately load ALL remaining questions + explanations silently in background
                setIsLoadingRemaining(true);
                fetchSmartQuizFast(slug)
                  .then((fullQuiz) => {
                    if (cancelled || isLockedByProgram) return;
                    if (fullQuiz && Array.isArray(fullQuiz.questions) && fullQuiz.questions.length > 0) {
                      writeCachedSmartQuiz(slug, fullQuiz);
                      setExpectedTotalQuestions(fullQuiz.questions.length);
                      setQuestions(fullQuiz.questions);
                    }
                  })
                  .catch(() => {})
                  .finally(() => {
                    if (!cancelled) setIsLoadingRemaining(false);
                  });
              }
            } else {
              setLoadError("This test is currently unavailable. Please return to the Test Series page.");
            }
          })
          .catch(() => {
            if (!cancelled && !isLockedByProgram) {
              setLoadError("Unable to load the test due to a network error. Please refresh.");
            }
          });
      }
    }

    // 1B. Programs metadata & paid-lock verification (runs independently via Edge CDN, never blocks questions!)
    fetch("/api/test-series-programs")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const progs = Array.isArray(data?.programs) ? data.programs : [];
        if (progs.length > 0) {
          writeInstantCache("eca_ts_programs_cache_v1", progs);
          applyProgramsMetadata(progs);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  // Result Review Filter: all | mistakes | correct | skipped | saved
  const [reviewFilter, setReviewFilter] = useState<"all" | "mistakes" | "correct" | "skipped" | "saved">("all");
  // Font size scale: 0 = compact, 1 = default, 2 = large (persisted)
  const [cbtFontScale, setCbtFontScale] = useState<0 | 1 | 2>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    try {
      const savedFs = window.localStorage.getItem("eca_cbt_font_scale_v1");
      if (savedFs === "0" || savedFs === "1" || savedFs === "2") {
        setCbtFontScale(Number(savedFs) as 0 | 1 | 2);
      }
    } catch {}
    const onFsChange = () => {
      try {
        setIsFullscreen(Boolean(document.fullscreenElement));
      } catch {}
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const stepFontScale = (delta: -1 | 1) => {
    setCbtFontScale((cur) => {
      const next = Math.max(0, Math.min(2, cur + delta)) as 0 | 1 | 2;
      try {
        window.localStorage.setItem("eca_cbt_font_scale_v1", String(next));
      } catch {}
      return next;
    });
  };

  const toggleExamFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {}
  };

  const fontScaleClass =
    cbtFontScale === 0 ? "eca-cbt-fs-sm" : cbtFontScale === 2 ? "eca-cbt-fs-xl" : "eca-cbt-fs-md";
  // Paper Mode: always defaults to OFF for every test (never carries ON state to another test; CSS-only toggle)
  const [paperTexture, setPaperTexture] = useState<boolean>(false);
  const togglePaperTexture = () => {
    setPaperTexture((prev) => !prev);
  };

  // Post-submit Question Report / Doubt Modal (ONLY available in Solutions Mode)
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState("Wrong Answer Key");
  const [reportNote, setReportNote] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportToast, setReportToast] = useState("");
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
      const durSec = Math.max(120, matched.durationMinutes * 60);
      setTestTitle(matched.title);
      setQuestions(matched.questions);
      setQuizDurationSec(durSec);
      const slugKey = getCbtSlugKey();
      try {
        const raw = window.localStorage.getItem("eca_cbt_paused_v1");
        const all = raw ? JSON.parse(raw) : {};
        const saved = all?.[slugKey];
        if (saved && typeof saved.timeLeft === "number" && saved.timeLeft > 0) {
          if (saved.answers) setAnswers(saved.answers);
          if (saved.markedReview) setMarkedReview(saved.markedReview);
          if (typeof saved.currentIdx === "number" && saved.currentIdx >= 0) {
            setCurrentIdx(Math.min(matched.questions.length - 1, saved.currentIdx));
          }
          setTimeLeft(saved.timeLeft);
          timeLeftRef.current = saved.timeLeft;
          const localLang =
            saved.lang === "hi" || saved.lang === "en" ? saved.lang : readSavedTestLang(slugKey);
          if (localLang) {
            setLang(localLang);
            setSelectedStartLang(localLang);
          }
          setPreStartMode("resume");
        } else {
          setTimeLeft(durSec);
          setPreStartMode("instructions");
        }
      } catch {
        setTimeLeft(durSec);
        setPreStartMode("instructions");
      }
      resumedOnceRef.current = true;
      setIsHydrated(true);
    }
  }, []);

  // Keep live timer refs synced when React initializes/resets timeLeft or questionTimes
  useEffect(() => {
    timeLeftRef.current = timeLeft;
    if (headerTimerRef.current) {
      headerTimerRef.current.textContent = formatTime(timeLeft);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft]);

  useEffect(() => {
    questionTimesRef.current = { ...questionTimes };
  }, [questionTimes]);

  // Flush exact live timer values into React state whenever Pause/Submit modal opens
  useEffect(() => {
    if (confirmModal !== null) {
      flushLiveTimerState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmModal]);

  // Pixel-exact pre-paint scrollTop restoration when returning from a Question Detail back to Solutions/Scorecard list
  useLayoutEffect(() => {
    if (showScorecardModal && scorecardBodyRef.current && scorecardScrollTopRef.current > 0) {
      scorecardBodyRef.current.scrollTop = scorecardScrollTopRef.current;
    }
  }, [showScorecardModal, scorecardTab]);

  // Auto-dismiss 1-Tap Direct Resume toast after 2.4s
  useEffect(() => {
    if (!resumeToastMsg) return;
    const t = window.setTimeout(() => setResumeToastMsg(""), 2400);
    return () => window.clearTimeout(t);
  }, [resumeToastMsg]);

  // v167 120fps ZERO-RERENDER TIMER ENGINE:
  // Ticks timeLeftRef & questionTimesRef every 1s and updates ONLY the 2 tiny timer text nodes in DOM
  // -> 0 full-page React re-renders per second (cuts live-exam CPU load by ~85-90%!)
  useEffect(() => {
    if (!isHydrated || submitted || preStartMode !== "started" || questions.length === 0 || confirmModal !== null) return;
    const activeQId = questions[currentIdx]?.id;
    // Sync per-question timer display immediately on question switch
    if (qTimerRef.current && activeQId !== undefined) {
      qTimerRef.current.textContent = formatMinSec(questionTimesRef.current[activeQId] || 0);
    }
    let tickCount = 0;
    const timer = setInterval(() => {
      const next = Math.max(0, timeLeftRef.current - 1);
      timeLeftRef.current = next;
      if (headerTimerRef.current) {
        headerTimerRef.current.textContent = formatTime(next);
      }
      if (activeQId !== undefined) {
        const nextQSec = (questionTimesRef.current[activeQId] || 0) + 1;
        questionTimesRef.current[activeQId] = nextQSec;
        if (qTimerRef.current) {
          qTimerRef.current.textContent = formatMinSec(nextQSec);
        }
      }
      if (next <= 0) {
        clearInterval(timer);
        setTimeLeft(0);
        setQuestionTimes({ ...questionTimesRef.current });
        isSolutionsEntryRef.current = false;
        recordedSubmitRef.current = false;
        clearPausedState();
        setConfirmModal(null);
        setShowPaletteDrawer(false);
        setShowRoAroPart2Modal(false);
        setResumeToastMsg("Time's up! Test auto-submitted.");
        setIsAnalyzingSubmit(true);
        setSubmitted(true);
        window.setTimeout(() => {
          setIsAnalyzingSubmit(false);
          setShowScorecardModal(true);
        }, 1250);
        return;
      }
      // Lightweight background idle save every 6s without touching React state
      tickCount += 1;
      if (tickCount % 6 === 0) {
        const persistIdle = () => {
          try {
            const slugKey = getCbtSlugKey();
            const raw = window.localStorage.getItem("eca_cbt_paused_v1");
            const all = raw ? JSON.parse(raw) : {};
            all[slugKey] = {
              currentIdx,
              answers,
              markedReview,
              questionTimes: { ...questionTimesRef.current },
              timeLeft: timeLeftRef.current,
              totalQuestions: questions.length,
              testTitle: testTitle || undefined,
              pausedAt: new Date().toISOString(),
              lang,
              savedAt: Date.now(),
            };
            window.localStorage.setItem("eca_cbt_paused_v1", JSON.stringify(all));
          } catch {}
        };
        if (typeof (window as any).requestIdleCallback === "function") {
          (window as any).requestIdleCallback(persistIdle, { timeout: 1200 });
        } else {
          window.setTimeout(persistIdle, 80);
        }
      }
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, submitted, preStartMode, questions, currentIdx, confirmModal, answers, markedReview, lang, testTitle]);

  // Non-blocking auto-save via requestIdleCallback on answer/mark/question change + synchronous flush on tab close
  useEffect(() => {
    if (!isHydrated || submitted || preStartMode !== "started" || questions.length === 0 || timeLeftRef.current <= 0 || typeof window === "undefined") return;
    const saveNow = () => {
      try {
        const slugKey = getCbtSlugKey();
        const raw = window.localStorage.getItem("eca_cbt_paused_v1");
        const all = raw ? JSON.parse(raw) : {};
        all[slugKey] = {
          currentIdx,
          answers,
          markedReview,
          questionTimes: { ...questionTimesRef.current },
          timeLeft: timeLeftRef.current,
          totalQuestions: questions.length,
          testTitle: testTitle || undefined,
          pausedAt: new Date().toISOString(),
          lang,
          savedAt: Date.now(),
        };
        window.localStorage.setItem("eca_cbt_paused_v1", JSON.stringify(all));
      } catch {}
    };
    let idleId: number | null = null;
    let timerId: number | null = null;
    if (typeof (window as any).requestIdleCallback === "function") {
      idleId = (window as any).requestIdleCallback(saveNow, { timeout: 900 });
    } else {
      timerId = window.setTimeout(saveNow, 100);
    }
    window.addEventListener("beforeunload", saveNow);
    window.addEventListener("pagehide", saveNow);
    return () => {
      if (idleId !== null && typeof (window as any).cancelIdleCallback === "function") {
        (window as any).cancelIdleCallback(idleId);
      }
      if (timerId !== null) window.clearTimeout(timerId);
      window.removeEventListener("beforeunload", saveNow);
      window.removeEventListener("pagehide", saveNow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHydrated, submitted, preStartMode, questions.length, currentIdx, answers, markedReview]);

  // Pre-warm /test-series route bundle & capture exact entry params so ANY exit (phone swipe, browser Back, Backspace) returns to the exact test card
  useEffect(() => {
    try {
      router.prefetch("/test-series");
      if (typeof window !== "undefined") {
        const sp = new URLSearchParams(window.location.search);
        entryParamsRef.current = {
          series: (sp.get("series") || "").trim(),
          testId: (sp.get("testId") || "").trim(),
          slug: (sp.get("smartQuiz") || "").trim(),
        };
      }
    } catch {}
    return () => {
      try {
        if (typeof window === "undefined") return;
        const { series: epSeries, testId: epTestId, slug: epSlug } = entryParamsRef.current;
        if (!epSeries && !epTestId) return;
        window.sessionStorage.setItem("eca_returning_from_cbt_v1", "1");
        if (epTestId && epSeries) {
          let prevTab: string | undefined;
          let prevFilter: string | undefined;
          let prevScrollY: number | undefined;
          try {
            const raw = window.sessionStorage.getItem("eca_return_test_v1");
            const parsed = raw ? JSON.parse(raw) : null;
            if (parsed && parsed.testId === epTestId) {
              prevTab = parsed.tab;
              prevFilter = parsed.filter;
              if (typeof parsed.scrollY === "number") prevScrollY = parsed.scrollY;
            }
          } catch {}
          window.sessionStorage.setItem(
            "eca_return_test_v1",
            JSON.stringify({
              series: epSeries,
              testId: epTestId,
              ...(epSlug ? { slug: epSlug } : {}),
              ...(prevTab ? { tab: prevTab } : {}),
              ...(prevFilter ? { filter: prevFilter } : {}),
              ...(typeof prevScrollY === "number" ? { scrollY: prevScrollY } : {}),
            })
          );
        }
      } catch {}
    };
  }, [router]);

  // Lock background page scroll & overscroll cleanly during full-screen CBT exam mode
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!submitted) {
      const prevOverflow = document.body.style.overflow;
      const prevOverscroll = document.documentElement.style.overscrollBehavior;
      document.body.style.overflow = "hidden";
      document.documentElement.style.overscrollBehavior = "none";
      return () => {
        document.body.style.overflow = prevOverflow;
        document.documentElement.style.overscrollBehavior = prevOverscroll;
      };
    }
  }, [submitted]);

  // Desktop/Laptop (>= 1024px ONLY): auto-dock Question Palette side-by-side when live exam starts (0% mobile change)
  const desktopPaletteInitRef = React.useRef<boolean>(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!submitted && preStartMode === "started" && questions.length > 0 && !desktopPaletteInitRef.current) {
      desktopPaletteInitRef.current = true;
      if (window.innerWidth >= 1024) {
        setShowPaletteDrawer(true);
      }
    }
  }, [submitted, preStartMode, questions.length]);

  // Guard: never re-enter ANY already-exited test via browser Back button — require an explicit click
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const currentUrl = window.location.pathname + window.location.search;
      const explicitTs = Number(window.sessionStorage.getItem("eca_cbt_explicit_entry_v1") || "0");
      const isFreshExplicitClick = Number.isFinite(explicitTs) && Date.now() - explicitTs < 15000;
      const rawExited = window.sessionStorage.getItem("eca_cbt_exited_v1") || "";
      let exitedList: string[] = [];
      if (rawExited) {
        try {
          const parsed = JSON.parse(rawExited);
          exitedList = Array.isArray(parsed) ? parsed : [rawExited];
        } catch {
          exitedList = [rawExited];
        }
      }
      if (isFreshExplicitClick) {
        const filtered = exitedList.filter((u) => u !== currentUrl);
        if (filtered.length > 0) {
          window.sessionStorage.setItem("eca_cbt_exited_v1", JSON.stringify(filtered));
        } else {
          window.sessionStorage.removeItem("eca_cbt_exited_v1");
        }
        window.sessionStorage.removeItem("eca_cbt_explicit_entry_v1");
        return;
      }
      if (exitedList.includes(currentUrl)) {
        router.replace("/test-series", { scroll: false });
      }
    } catch {}
  }, [router]);

  // Intercept browser Back button / phone Back gesture during active Live Exam with strictly 1 guard entry
  useEffect(() => {
    if (submitted || preStartMode !== "started" || questions.length === 0 || typeof window === "undefined") return;

    (window as any).__ecaTestActive = true;
    if (!window.history.state?.ecaCbtGuard) {
      window.history.pushState({ ecaCbtGuard: true }, "", window.location.href);
      pushedHistoryDepthRef.current = 1;
    } else {
      pushedHistoryDepthRef.current = 1;
    }

    const onPopState = () => {
      if (allowLeaveRef.current) return;
      window.history.pushState({ ecaCbtGuard: true }, "", window.location.href);
      pushedHistoryDepthRef.current = 1;
      if (reportModalOpen) {
        setReportModalOpen(false);
        return;
      }
      if (showBpscSkipWarning) {
        setShowBpscSkipWarning(false);
        return;
      }
      if (showPaletteDrawer) {
        setShowPaletteDrawer(false);
        return;
      }
      if (confirmModal !== null) {
        setConfirmModal(null);
        return;
      }
      setConfirmModal("pause");
    };

    window.addEventListener("popstate", onPopState);
    return () => {
      (window as any).__ecaTestActive = false;
      window.removeEventListener("popstate", onPopState);
    };
  }, [submitted, preStartMode, questions.length, showPaletteDrawer, confirmModal, reportModalOpen, showBpscSkipWarning]);

  const savePausedState = () => {
    try {
      if (typeof window === "undefined" || !isHydrated || submitted || preStartMode !== "started" || questions.length === 0 || timeLeft <= 0) return;
      const slugKey = getCbtSlugKey();
      const raw = window.localStorage.getItem("eca_cbt_paused_v1");
      const all = raw ? JSON.parse(raw) : {};
      all[slugKey] = {
        answers,
        markedReview,
        questionTimes: { ...questionTimesRef.current },
        currentIdx,
        timeLeft: timeLeftRef.current,
        totalQuestions: questions.length,
        testTitle: testTitle || undefined,
        pausedAt: new Date().toISOString(),
        lang,
        savedAt: Date.now(),
      };
      window.localStorage.setItem("eca_cbt_paused_v1", JSON.stringify(all));
    } catch {}
  };

  const clearPausedState = () => {
    try {
      if (typeof window === "undefined") return;
      const slugKey = getCbtSlugKey();
      const raw = window.localStorage.getItem("eca_cbt_paused_v1");
      const all = raw ? JSON.parse(raw) : {};
      all[slugKey] = { _clearedAt: new Date().toISOString() };
      window.localStorage.setItem("eca_cbt_paused_v1", JSON.stringify(all));
      void pushStudentCloudNow(true);
    } catch {}
  };

  const persistCurrentReturnMeta = () => {
    try {
      if (typeof window === "undefined") return;
      window.sessionStorage.setItem("eca_returning_from_cbt_v1", "1");
      const sp = new URLSearchParams(window.location.search);
      const spTestId = (sp.get("testId") || "").trim();
      const spSeries = (sp.get("series") || "").trim();
      const slugKey = getCbtSlugKey();
      if (spTestId && spSeries) {
        let prevTab: string | undefined;
        let prevFilter: string | undefined;
        let prevScrollY: number | undefined;
        let prevViewportTop: number | undefined;
        try {
          const existingRaw = window.sessionStorage.getItem("eca_return_test_v1");
          const parsed = existingRaw ? JSON.parse(existingRaw) : null;
          if (parsed && parsed.testId === spTestId) {
            prevTab = parsed.tab;
            prevFilter = parsed.filter;
            if (typeof parsed.scrollY === "number") prevScrollY = parsed.scrollY;
            if (typeof parsed.viewportTop === "number") prevViewportTop = parsed.viewportTop;
          }
        } catch {}
        window.sessionStorage.setItem(
          "eca_return_test_v1",
          JSON.stringify({
            series: spSeries,
            testId: spTestId,
            slug: slugKey,
            ...(prevTab ? { tab: prevTab } : {}),
            ...(prevFilter ? { filter: prevFilter } : {}),
            ...(typeof prevScrollY === "number" ? { scrollY: prevScrollY } : {}),
            ...(typeof prevViewportTop === "number" ? { viewportTop: prevViewportTop } : {}),
          })
        );
      }
    } catch {}
  };

  const markActiveCbtSession = () => {
    try {
      if (typeof window === "undefined") return;
      const url = window.location.pathname + window.location.search;
      if (!url.startsWith("/test-series/live-cbt")) return;
      window.localStorage.setItem(
        "eca_active_cbt_session_v1",
        JSON.stringify({ url, slug: getCbtSlugKey(), savedAt: Date.now() })
      );
    } catch {}
  };

  const clearActiveCbtSession = () => {
    try {
      if (typeof window === "undefined") return;
      window.localStorage.removeItem("eca_active_cbt_session_v1");
    } catch {}
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!submitted && preStartMode === "started" && questions.length > 0) {
      markActiveCbtSession();
    } else if (submitted || preStartMode === "instructions") {
      clearActiveCbtSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted, preStartMode, questions.length]);

  const handleRefreshCurrentQuestion = async () => {
    try {
      if (!submitted && preStartMode === "started" && questions.length > 0) {
        savePausedState();
      }
      const slugKey = getCbtSlugKey();
      if (!slugKey) return;
      const res = await fetch(`/api/smart-quizzes?slug=${encodeURIComponent(slugKey)}&_t=${Date.now()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      const freshQs = Array.isArray(data?.quiz?.questions) ? data.quiz.questions : null;
      if (freshQs && freshQs.length > 0) {
        setExpectedTotalQuestions(freshQs.length);
        setQuestions(freshQs);
        setCurrentIdx((prev) => Math.max(0, Math.min(prev, freshQs.length - 1)));
      }
    } catch {}
  };

  const exitCbtSmoothly = () => {
    allowLeaveRef.current = true;
    (window as any).__ecaTestActive = false;
    clearActiveCbtSession();
    try {
      document.body.style.overflow = "";
      document.documentElement.style.overflow = "";
      document.documentElement.style.overscrollBehavior = "";
    } catch {}
    const sp = new URLSearchParams(window.location.search);
    const spSeries = (sp.get("series") || "").trim();
    // Clean series URL (return position & testId are restored accurately from eca_return_test_v1 without triggering shared-link center scroll)
    const exactSeriesUrl = spSeries
      ? `/test-series/${encodeURIComponent(spSeries)}`
      : "/test-series";
    try {
      window.sessionStorage.removeItem("eca_cbt_entry_from_series_v1");
      const exitedKey = window.location.pathname + window.location.search;
      const prevRaw = window.sessionStorage.getItem("eca_cbt_exited_v1") || "";
      let prevList: string[] = [];
      if (prevRaw) {
        try {
          const parsed = JSON.parse(prevRaw);
          prevList = Array.isArray(parsed) ? parsed : [prevRaw];
        } catch {
          prevList = [prevRaw];
        }
      }
      if (!prevList.includes(exitedKey)) prevList.push(exitedKey);
      window.sessionStorage.setItem("eca_cbt_exited_v1", JSON.stringify(prevList.slice(-12)));
      window.sessionStorage.removeItem("eca_cbt_explicit_entry_v1");
    } catch {}

    // If an ecaCbtGuard entry is still on top of history (on-screen button exit), pop it FIRST
    // so router.replace overwrites the real live-cbt entry and leaves ZERO live-cbt URL in browser history!
    const hasGuardOnTop = pushedHistoryDepthRef.current > 0 || Boolean(window.history.state?.ecaCbtGuard);
    pushedHistoryDepthRef.current = 0;
    if (hasGuardOnTop) {
      suppressNextPopRef.current = true;
      let done = false;
      const finishReplace = () => {
        if (done) return;
        done = true;
        window.removeEventListener("popstate", onGuardPopped);
        router.replace(exactSeriesUrl, { scroll: false });
      };
      const onGuardPopped = () => {
        finishReplace();
      };
      window.addEventListener("popstate", onGuardPopped, { once: true });
      window.setTimeout(finishReplace, 50);
      try {
        window.history.back();
      } catch {
        finishReplace();
      }
      return;
    }
    router.replace(exactSeriesUrl, { scroll: false });
  };

  const handleReturnToSeriesWithoutSaving = () => {
    persistCurrentReturnMeta();
    exitCbtSmoothly();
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
          questionTimes: { ...questionTimesRef.current },
          timeLeft: timeLeftRef.current,
          totalQuestions: questions.length,
          testTitle: testTitle || undefined,
          pausedAt: new Date().toISOString(),
          lang,
          savedAt: Date.now(),
        };
        window.localStorage.setItem("eca_cbt_paused_v1", JSON.stringify(all));
        pushStudentCloudNow(true);
      }
    } catch {}
    persistCurrentReturnMeta();
    setConfirmModal(null);
    exitCbtSmoothly();
  };

  // Persist exact return test card on browser Back/pagehide AND handle Backspace key cleanly
  useEffect(() => {
    if (typeof window === "undefined") return;
    const persistReturnCard = () => {
      persistCurrentReturnMeta();
    };

    const onDirectExitOrHide = () => {
      persistReturnCard();
      try {
        if (!submitted && preStartMode === "started" && questions.length > 0) {
          // Direct exit/cut during live attempt -> auto-pause at exact question & time, mark session, and show Resume modal
          savePausedState();
          markActiveCbtSession();
          setConfirmModal(null);
          setPreStartMode("resume");
        } else if (submitted) {
          // Direct exit / PDF viewer switch while in Analysis/Scorecard/Solutions -> remember exact tab, scroll & question position
          const slugKey = getCbtSlugKey();
          const curScrollTop = scorecardBodyRef.current?.scrollTop || scorecardScrollTopRef.current || 0;
          if (slugKey) {
            window.localStorage.setItem(
              `eca_sol_pos_${slugKey}`,
              JSON.stringify({ solutionIdx, showScorecardModal, scorecardTab, scrollTop: curScrollTop })
            );
          }
          const u = new URL(window.location.href);
          u.searchParams.delete("fresh");
          u.searchParams.set("mode", showScorecardModal ? "scorecard" : "solutions");
          window.history.replaceState(window.history.state, "", u.pathname + u.search);
        }
      } catch {}
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        onDirectExitOrHide();
      }
    };

    // Arm at most ONE guard entry on Instructions/Pre-Start AND Submitted views so Browser/Phone Back
    // always returns to the exact Test Card inside /test-series/<slug> instead of overshooting to /test-series
    const shouldArmBackGuard = submitted || preStartMode !== "started";
    if (shouldArmBackGuard && !window.history.state?.ecaCbtGuard) {
      try {
        window.history.pushState({ ecaCbtGuard: true }, "", window.location.href);
        pushedHistoryDepthRef.current = 1;
      } catch {}
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Backspace") return;
      const tag = ((e.target as HTMLElement | null)?.tagName || "").toLowerCase();
      const isEditable =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        Boolean((e.target as HTMLElement | null)?.isContentEditable);
      if (isEditable) return;
      e.preventDefault();
      if (reportModalOpen) {
        setReportModalOpen(false);
        return;
      }
      if (showScorecardDrawer) {
        setShowScorecardDrawer(false);
        return;
      }
      if (showSolFilterSheet) {
        setShowSolFilterSheet(false);
        return;
      }
      if (showBpscSkipWarning) {
        setShowBpscSkipWarning(false);
        return;
      }
      if (confirmModal !== null) {
        setConfirmModal(null);
        return;
      }
      if (showPaletteDrawer) {
        setShowPaletteDrawer(false);
        return;
      }
      if (showScorecardModal) {
        handleExitFromSolutions();
        return;
      }
      if (submitted) {
        const ret = returnToScorecardRef.current;
        if (ret) {
          returnToScorecardRef.current = null;
          setScorecardTab(ret.tab);
          setShowScorecardModal(true);
          const savedTop = scorecardScrollTopRef.current;
          const targetIdx = typeof solutionIdx === "number" ? solutionIdx : ret.scrollIdx;
          window.requestAnimationFrame(() => {
            if (scorecardBodyRef.current && savedTop > 0) {
              scorecardBodyRef.current.scrollTop = savedTop;
            } else if (typeof targetIdx === "number") {
              document
                .getElementById(`sol-list-item-${targetIdx}`)
                ?.scrollIntoView({ behavior: "auto", block: "center" });
            }
          });
          return;
        }
        handleExitFromSolutions();
      } else if (preStartMode !== "started" || questions.length === 0) {
        handleReturnToSeriesWithoutSaving();
      } else {
        setConfirmModal("pause");
      }
    };

    const onSolutionsPopState = () => {
      pushedHistoryDepthRef.current = 0;
      if (suppressNextPopRef.current) {
        suppressNextPopRef.current = false;
        return;
      }
      if (allowLeaveRef.current) return;
      // Instructions / Pre-Start / Resume screen: Browser/Phone Back returns cleanly to the exact Test Card inside the series
      if (!submitted && preStartMode !== "started") {
        handleReturnToSeriesWithoutSaving();
        return;
      }
      if (!submitted) return;
      if (reportModalOpen) {
        setReportModalOpen(false);
        return;
      }
      if (showScorecardDrawer) {
        setShowScorecardDrawer(false);
        return;
      }
      if (showSolFilterSheet) {
        setShowSolFilterSheet(false);
        return;
      }
      if (showScorecardModal) {
        handleExitFromSolutions();
        return;
      }
      if (!showScorecardModal && returnToScorecardRef.current) {
        const ret = returnToScorecardRef.current;
        returnToScorecardRef.current = null;
        setScorecardTab(ret.tab);
        setShowScorecardModal(true);
        const savedTop = scorecardScrollTopRef.current;
        const targetIdx = typeof solutionIdx === "number" ? solutionIdx : ret.scrollIdx;
        window.requestAnimationFrame(() => {
          if (scorecardBodyRef.current && savedTop > 0) {
            scorecardBodyRef.current.scrollTop = savedTop;
          } else if (typeof targetIdx === "number") {
            document
              .getElementById(`sol-list-item-${targetIdx}`)
              ?.scrollIntoView({ behavior: "auto", block: "center" });
          }
        });
        return;
      }
      handleExitFromSolutions();
    };

    window.addEventListener("pagehide", onDirectExitOrHide);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("popstate", onSolutionsPopState);
    return () => {
      window.removeEventListener("pagehide", onDirectExitOrHide);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("popstate", onSolutionsPopState);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showScorecardModal, showScorecardDrawer, showSolFilterSheet, reportModalOpen, confirmModal, showPaletteDrawer, showBpscSkipWarning, submitted, preStartMode, solutionIdx, scorecardTab, questions.length]);

  // Restore exact Solutions reading position when reopening Solutions after direct exit (no timeout)
  useEffect(() => {
    if (!submitted || questions.length === 0) return;
    try {
      const slugKey = getCbtSlugKey();
      if (!slugKey) return;
      const raw = window.localStorage.getItem(`eca_sol_pos_${slugKey}`);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (
        isSolutionsEntryRef.current &&
        typeof saved?.solutionIdx === "number" &&
        saved.solutionIdx >= 0 &&
        saved.solutionIdx < questions.length
      ) {
        setSolutionIdx(saved.solutionIdx);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted, questions.length]);

  // Phase 1: Laptop Keyboard Shortcuts (1-5 / A-E select option, Left/Right nav, M=Mark, C=Clear, B=Save)
  useEffect(() => {
    if (typeof window === "undefined" || questions.length === 0) return;
    const onShortcutKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = ((e.target as HTMLElement | null)?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || (e.target as HTMLElement | null)?.isContentEditable) {
        return;
      }

      // Solutions Mode: ArrowLeft / ArrowRight step cleanly through active reviewFilter
      if (submitted) {
        if (showScorecardModal) return;
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          const matchingIndices: number[] = [];
          for (let i = 0; i < questions.length; i++) {
            const q = questions[i];
            const outcome = classifyQuestionOutcome(answers[q.id], q.correct);
            const match =
              reviewFilter === "all"
                ? true
                : reviewFilter === "mistakes"
                ? outcome === "wrong"
                : reviewFilter === "correct"
                ? outcome === "correct"
                : reviewFilter === "skipped"
                ? outcome === "skipped"
                : Boolean(savedQuestions[q.id]);
            if (match) matchingIndices.push(i);
          }
          if (matchingIndices.length === 0) return;
          e.preventDefault();
          const pos = matchingIndices.indexOf(solutionIdx);
          if (e.key === "ArrowRight") {
            const nextPos = pos >= 0 ? Math.min(matchingIndices.length - 1, pos + 1) : 0;
            setSolutionIdx(matchingIndices[nextPos]);
          } else {
            const prevPos = pos >= 0 ? Math.max(0, pos - 1) : 0;
            setSolutionIdx(matchingIndices[prevPos]);
          }
        }
        return;
      }

      // Active Live CBT Mode shortcuts
      if (preStartMode !== "started" || confirmModal) return;
      const curQ = questions[currentIdx];
      if (!curQ) return;

      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (isRoAroFullLength && currentIdx === 139 && !hasShownRoAroPart2ModalRef.current) {
          hasShownRoAroPart2ModalRef.current = true;
          setShowRoAroPart2Modal(true);
        }
        setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setCurrentIdx((i) => Math.max(0, i - 1));
        return;
      }

      const lower = e.key.toLowerCase();
      const allowedKeys: Array<"A" | "B" | "C" | "D" | "E"> = isStrictBpscExam
        ? ["A", "B", "C", "D", "E"]
        : ["A", "B", "C", "D"];
      const keyMap: Record<string, "A" | "B" | "C" | "D" | "E"> = {
        "1": "A", a: "A",
        "2": "B", b: "B",
        "3": "C", c: "C",
        "4": "D", d: "D",
        "5": "E", e: "E",
      };
      if (lower === "m") {
        e.preventDefault();
        setMarkedReview((prev) => ({ ...prev, [curQ.id]: !prev[curQ.id] }));
        return;
      }
      if (lower === "x" || e.key === "Delete") {
        e.preventDefault();
        setAnswers((prev) => {
          const copy = { ...prev };
          delete copy[curQ.id];
          return copy;
        });
        return;
      }
      if (lower === "s") {
        e.preventDefault();
        toggleSaveQuestion(curQ.id);
        return;
      }
      const mappedOpt = keyMap[lower];
      if (mappedOpt && allowedKeys.includes(mappedOpt)) {
        e.preventDefault();
        setAnswers((prev) => {
          if (prev[curQ.id] === mappedOpt) {
            const copy = { ...prev };
            delete copy[curQ.id];
            return copy;
          }
          return { ...prev, [curQ.id]: mappedOpt };
        });
      }
    };

    window.addEventListener("keydown", onShortcutKey);
    return () => window.removeEventListener("keydown", onShortcutKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted, showScorecardModal, preStartMode, confirmModal, questions, currentIdx, solutionIdx, reviewFilter, answers, savedQuestions, isBpscSeries]);

  const handleSilentPdfDownload = async (key: string, url: string | undefined, fallbackName: string) => {
    if (!url || downloadingPdfKey === key) return;
    try {
      if (typeof window !== "undefined" && submitted) {
        const slugKey = getCbtSlugKey();
        const curScrollTop = scorecardBodyRef.current?.scrollTop || scorecardScrollTopRef.current || 0;
        if (slugKey) {
          window.localStorage.setItem(
            `eca_sol_pos_${slugKey}`,
            JSON.stringify({ solutionIdx, showScorecardModal, scorecardTab, scrollTop: curScrollTop })
          );
        }
        const u = new URL(window.location.href);
        u.searchParams.delete("fresh");
        u.searchParams.set("mode", showScorecardModal ? "scorecard" : "solutions");
        window.history.replaceState(window.history.state, "", u.pathname + u.search);
      }
    } catch {}
    setDownloadingPdfKey(key);
    try {
      await silentDownloadPdf(url, fallbackName);
    } finally {
      setDownloadingPdfKey((cur) => (cur === key ? "" : cur));
    }
  };

  const handleSubmitFinal = async () => {
    ecaHaptic(14);
    flushLiveTimerState();
    if (isLoadingRemaining) {
      const slugKey = getCbtSlugKey();
      const fullQuiz = await fetchSmartQuizFast(slugKey).catch(() => null);
      if (fullQuiz && Array.isArray(fullQuiz.questions) && fullQuiz.questions.length > 0) {
        setExpectedTotalQuestions(fullQuiz.questions.length);
        setQuestions(fullQuiz.questions);
      }
      setIsLoadingRemaining(false);
    }
    isSolutionsEntryRef.current = false;
    recordedSubmitRef.current = false;
    clearPausedState();
    clearActiveCbtSession();
    setConfirmModal(null);
    setSolutionIdx(0);
    setOpenExplanationMap({});
    setScorecardTab("analysis");
    try {
      if (typeof window !== "undefined") {
        const slugKey = getCbtSlugKey();
        if (slugKey) {
          window.localStorage.setItem(
            `eca_sol_pos_${slugKey}`,
            JSON.stringify({ solutionIdx: 0, showScorecardModal: true, scorecardTab: "analysis", scrollTop: 0 })
          );
        }
        const u = new URL(window.location.href);
        u.searchParams.delete("fresh");
        u.searchParams.set("mode", "scorecard");
        window.history.replaceState(window.history.state, "", u.pathname + u.search);
      }
    } catch {}
    setIsAnalyzingSubmit(true);
    setSubmitted(true);
    window.setTimeout(() => {
      setIsAnalyzingSubmit(false);
      setShowScorecardModal(true);
    }, 1250);
  };

  const handleExitFromSolutions = () => {
    persistCurrentReturnMeta();
    exitCbtSmoothly();
  };

  const handleSwipeStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return;
    swipeTouchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleSwipeEnd = (e: React.TouchEvent<HTMLElement>) => {
    if (!swipeTouchRef.current || e.changedTouches.length === 0) return;
    const dx = e.changedTouches[0].clientX - swipeTouchRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeTouchRef.current.y;
    swipeTouchRef.current = null;
    if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0) {
      // Swipe Left -> Save & Next (selected answer is already saved in state)
      setCurrentIdx((i) => (i < questions.length - 1 ? i + 1 : i));
    } else {
      // Swipe Right -> Previous (saved answers remain completely intact)
      setCurrentIdx((i) => (i > 0 ? i - 1 : i));
    }
  };

  const formatTime = (secs: number) => {
    const safe = Math.max(0, Math.floor(secs));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const formatMinSec = (secs: number) => {
    const safe = Math.max(0, Math.floor(secs));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const currentQ = questions[currentIdx] || questions[0];
  const isRoAroFullLength = isRoAroSeries && questions.length === 200;
  const activeRoAroPart: 1 | 2 = isRoAroFullLength && currentIdx >= 140 ? 2 : 1;
  const roAroPart1Answered = isRoAroFullLength
    ? questions.slice(0, 140).filter((q) => !!answers[q.id]).length
    : 0;
  const roAroPart2Answered = isRoAroFullLength
    ? questions.slice(140, 200).filter((q) => !!answers[q.id]).length
    : 0;
  const roAroPart1Review = isRoAroFullLength
    ? questions.slice(0, 140).filter((q) => !!markedReview[q.id]).length
    : 0;

  const getDisplayQNo = (idx: number) =>
    isRoAroFullLength && idx >= 140 ? idx - 139 : idx + 1;

  const navigateLiveIdx = (nextIdx: number) => {
    const bounded = Math.max(0, Math.min(questions.length - 1, nextIdx));
    if (isRoAroFullLength && currentIdx === 139 && bounded === 140 && !hasShownRoAroPart2ModalRef.current) {
      hasShownRoAroPart2ModalRef.current = true;
      setShowRoAroPart2Modal(true);
    }
    if (isRoAroFullLength) {
      setRoAroPaletteTab(bounded >= 140 ? 2 : 1);
    }
    setCurrentIdx(bounded);
  };

  // Keep RO/ARO Question Palette tab synced on ALL navigation paths (keyboard arrows, resume, swipe)
  useEffect(() => {
    if (isRoAroFullLength) {
      setRoAroPaletteTab(currentIdx >= 140 ? 2 : 1);
    }
  }, [isRoAroFullLength, currentIdx]);

  const getAnalytics = () => {
    let correct = 0;
    let wrong = 0;
    const subjectStats: Record<string, { total: number; correct: number; wrong: number; skipped: number }> = {};

    questions.forEach((q) => {
      if (!subjectStats[q.subject]) {
        subjectStats[q.subject] = { total: 0, correct: 0, wrong: 0, skipped: 0 };
      }
      subjectStats[q.subject].total++;
      const outcome = classifyQuestionOutcome(answers[q.id], q.correct);
      if (outcome === "correct") {
        correct++;
        subjectStats[q.subject].correct++;
      } else if (outcome === "wrong") {
        wrong++;
        subjectStats[q.subject].wrong++;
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
    if (isSolutionsEntryRef.current) {
      try {
        const slugKey = getCbtSlugKey();
        const raw = window.localStorage.getItem("eca_cbt_attempts_v1");
        const all: Record<string, any> = raw ? JSON.parse(raw) : {};
        const existing = all[slugKey];
        if (existing) {
          if (Array.isArray(existing.history) && existing.history.length > 0) {
            setAttemptHistory(existing.history);
          } else if (existing.attempts > 0) {
            const analytics = getAnalytics();
            setAttemptHistory([
              {
                attemptNo: 1,
                score: Number(existing.firstScore ?? analytics.score),
                maxMarks: Number(existing.firstMax ?? analytics.max),
                attempted: analytics.correct + analytics.wrong,
                correct: analytics.correct,
                wrong: analytics.wrong,
                skipped: analytics.skipped,
                accuracy: analytics.accuracy,
                timeTakenSec: Number(existing.lastTimeTakenSec ?? 1),
                submittedAt: existing.firstSubmittedAt || existing.lastSubmittedAt,
              },
            ]);
          }
        }
      } catch {}
      return;
    }
    clearPausedState();
    try {
      const sp = new URLSearchParams(window.location.search);
      const slugKey = (sp.get("smartQuiz") || sp.get("dailyTest") || sp.get("dailyCa") || sp.get("testId") || sp.get("slug") || "default").trim();
      const analytics = getAnalytics();
      const raw = window.localStorage.getItem("eca_cbt_attempts_v1");
      const all: Record<string, any> = raw ? JSON.parse(raw) : {};
      const prev = all[slugKey];
      const nowIso = new Date().toISOString();
      const timeSec = Math.max(1, (quizDurationSec || 7200) - timeLeft);
      // Point 4: First-Attempt Only storage — never persist 2nd/3rd re-attempts to localStorage or Supabase
      if (prev && prev.attempts > 0) {
        const firstOnlyHistory: AttemptHistoryItem[] =
          Array.isArray(prev.history) && prev.history.length > 0
            ? [prev.history[0]]
            : [
                {
                  attemptNo: 1,
                  score: Number(prev.firstScore ?? prev.lastScore ?? 0),
                  maxMarks: Number(prev.firstMax ?? prev.lastMax ?? analytics.max),
                  attempted: Number(prev.firstAttempted ?? Object.keys(prev.lastAnswers || {}).length),
                  correct: Number(prev.firstCorrect ?? 0),
                  wrong: Number(prev.firstWrong ?? 0),
                  skipped: Number(prev.firstSkipped ?? 0),
                  accuracy: Number(prev.firstAccuracy ?? 0),
                  timeTakenSec: Number(prev.lastTimeTakenSec ?? timeSec),
                  submittedAt: prev.firstSubmittedAt || prev.lastSubmittedAt || nowIso,
                },
              ];
        setAttemptInfo({
          attempts: 1,
          firstScore: Number(prev.firstScore ?? analytics.score),
          firstMax: Number(prev.firstMax ?? analytics.max),
        });
        setAttemptHistory(firstOnlyHistory);
      } else {
        const firstEntry: AttemptHistoryItem = {
          attemptNo: 1,
          score: Number(analytics.score),
          maxMarks: Number(analytics.max),
          attempted: analytics.correct + analytics.wrong,
          correct: analytics.correct,
          wrong: analytics.wrong,
          skipped: analytics.skipped,
          accuracy: analytics.accuracy,
          timeTakenSec: timeSec,
          submittedAt: nowIso,
        };
        const nextRec = {
          attempts: 1,
          firstScore: analytics.score,
          firstMax: analytics.max,
          firstAttempted: analytics.correct + analytics.wrong,
          firstCorrect: analytics.correct,
          firstWrong: analytics.wrong,
          firstSkipped: analytics.skipped,
          firstAccuracy: analytics.accuracy,
          lastScore: analytics.score,
          lastMax: analytics.max,
          lastAnswers: answers,
          lastQuestionTimes: questionTimes,
          lastTimeTakenSec: timeSec,
          testTitle: testTitle || undefined,
          firstSubmittedAt: nowIso,
          lastSubmittedAt: nowIso,
          history: [firstEntry],
        };
        all[slugKey] = nextRec;
        window.localStorage.setItem("eca_cbt_attempts_v1", JSON.stringify(all));
        pushStudentCloudNow(true);
        setAttemptInfo({
          attempts: 1,
          firstScore: Number(nextRec.firstScore),
          firstMax: Number(nextRec.firstMax),
        });
        setAttemptHistory([firstEntry]);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted]);

  // Auto-scroll active question circle into view in Solutions top bar
  useEffect(() => {
    if (!submitted || questions.length === 0) return;
    try {
      document.getElementById(`sol-circle-${solutionIdx}`)?.scrollIntoView({
        behavior: "smooth",
        inline: "center",
        block: "nearest",
      });
    } catch {}
  }, [solutionIdx, submitted, questions.length]);

  if (submitted && questions.length > 0) {
    const res = getAnalytics();
    const savedCount = questions.filter((q) => Boolean(savedQuestions[q.id])).length;
    const filteredSolIndices: number[] = [];
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      const outcome = classifyQuestionOutcome(answers[q.id], q.correct);
      const match =
        reviewFilter === "all"
          ? true
          : reviewFilter === "mistakes"
          ? outcome === "wrong"
          : reviewFilter === "correct"
          ? outcome === "correct"
          : reviewFilter === "skipped"
          ? outcome === "skipped"
          : Boolean(savedQuestions[q.id]);
      if (match) filteredSolIndices.push(i);
    }
    const activeSolIdx =
      filteredSolIndices.length > 0 && !filteredSolIndices.includes(solutionIdx)
        ? filteredSolIndices[0]
        : solutionIdx;
    const filteredPos = filteredSolIndices.indexOf(activeSolIdx);
    const solQ = questions[activeSolIdx] || questions[0];
    const solUserAns = answers[solQ.id];
    const solOutcome = classifyQuestionOutcome(solUserAns, solQ.correct);
    const solIsCorrect = solOutcome === "correct";
    const solIsWrong = solOutcome === "wrong";
    const solQText = lang === "hi" ? solQ.questionHi || solQ.questionEn : solQ.questionEn || solQ.questionHi;
    const solOpts = lang === "hi" ? solQ.optionsHi || solQ.optionsEn : solQ.optionsEn || solQ.optionsHi;
    const solExp = (lang === "hi" ? solQ.explanationHi || solQ.explanationEn : solQ.explanationEn || solQ.explanationHi) || "";
    const isExpOpen = openExplanationMap[solQ.id] !== false;
    const solOptionKeys = (isStrictBpscExam ? ["A", "B", "C", "D", "E"] : ["A", "B", "C", "D"]) as Array<"A" | "B" | "C" | "D" | "E">;
    const solSaved = Boolean(savedQuestions[solQ.id]);
    const solQSec = questionTimes[solQ.id] || 0;

    const AVAILABLE_SOL_LANGS: Array<{ code: "en" | "hi"; label: string }> = [
      { code: "en", label: "English" },
      { code: "hi", label: "हिन्दी" },
    ];

    const mistakesPayload: MistakeExportItem[] = questions
      .filter((q) => classifyQuestionOutcome(answers[q.id], q.correct) === "wrong")
      .map((q, idx) => {
        const picked = answers[q.id];
        return {
          questionNo: idx + 1,
          subject: q.subject,
          questionEn: q.questionEn,
          questionHi: q.questionHi,
          yourChoice: picked
            ? `${picked} (${(lang === "hi" ? q.optionsHi[picked] : q.optionsEn[picked]) || (picked === "E" ? (lang === "hi" ? "प्रयास नहीं किया" : "Not Attempted") : "")})`
            : lang === "hi"
            ? "छोड़ा गया (BPSC नेगेटिव)"
            : "Left Blank (BPSC Negative)",
          correctChoice: `${q.correct} (${lang === "hi" ? q.optionsHi[q.correct] : q.optionsEn[q.correct]})`,
          explanationEn: q.explanationEn,
          explanationHi: q.explanationHi,
        };
      });

    const handleSolSwipeEnd = (e: React.TouchEvent<HTMLElement>) => {
      if (!swipeTouchRef.current || e.changedTouches.length === 0) return;
      const dx = e.changedTouches[0].clientX - swipeTouchRef.current.x;
      const dy = e.changedTouches[0].clientY - swipeTouchRef.current.y;
      swipeTouchRef.current = null;
      if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      if (dx < 0) {
        setSolutionIdx((i) => (i < questions.length - 1 ? i + 1 : i));
      } else {
        setSolutionIdx((i) => (i > 0 ? i - 1 : i));
      }
    };

    if (isAnalyzingSubmit) {
      return (
        <div className={`eca-cbt-shell ${paperTexture ? "eca-paper-texture" : ""} fixed inset-0 z-[10020] bg-slate-50 flex flex-col items-center justify-center p-6 text-center`}>
          <div className="relative w-36 h-28 flex items-end justify-center gap-2.5 pb-2">
            <div className="eca-analyze-bar w-4 h-12 rounded-t-md bg-sky-500/80" style={{ animationDelay: "0ms" }} />
            <div className="eca-analyze-bar w-4 h-20 rounded-t-md bg-[#122344]/85 dark:bg-sky-400/90" style={{ animationDelay: "180ms" }} />
            <div className="eca-analyze-bar w-4 h-16 rounded-t-md bg-emerald-500/80" style={{ animationDelay: "340ms" }} />
            <div className="eca-analyze-bar w-4 h-24 rounded-t-md bg-[#1D4ED8]/85 dark:bg-blue-400/90" style={{ animationDelay: "500ms" }} />
            <div className="eca-analyze-bar w-4 h-14 rounded-t-md bg-amber-500/80" style={{ animationDelay: "260ms" }} />
            {/* Floating magnifying lens */}
            <div className="eca-lens-float absolute top-2 left-1/2 -ml-6 w-12 h-12 rounded-full border-[3.5px] border-[#0E1B36] dark:border-sky-300 bg-white/35 dark:bg-sky-900/25 backdrop-blur-[1.5px] shadow-lg flex items-center justify-center">
              <div className="w-7 h-7 rounded-full border border-sky-400/60" />
              <div className="absolute -bottom-3 -right-2.5 w-3.5 h-5 rounded-full bg-[#0E1B36] dark:bg-sky-300 -rotate-45 origin-top" />
            </div>
          </div>
          <h2 className="mt-5 text-lg font-extrabold text-[#0B1B3D] dark:text-white tracking-tight">
            Analyzing Your Performance...
          </h2>
          <p className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-300">
            Calculating score, accuracy &amp; detailed subject analysis
          </p>
        </div>
      );
    }

    return (
      <div className={`eca-cbt-shell eca-cbt-screen-enter ${fontScaleClass} ${paperTexture ? "eca-paper-texture" : ""} fixed inset-0 z-[9999] bg-slate-50 flex flex-col h-[100dvh] w-full overflow-hidden`}>
        {/* 1. Top Header: Back + Subject + Compact Score | Scorecard + Re-Attempt */}
        <header className="eca-cbt-header bg-[#0B1B3D] text-white border-b border-slate-700/70 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 shrink-0 shadow-xs">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                const ret = returnToScorecardRef.current;
                if (ret) {
                  returnToScorecardRef.current = null;
                  setScorecardTab(ret.tab);
                  setShowScorecardModal(true);
                  const savedTop = scorecardScrollTopRef.current;
                  const targetIdx = typeof solutionIdx === "number" ? solutionIdx : ret.scrollIdx;
                  window.requestAnimationFrame(() => {
                    if (scorecardBodyRef.current && savedTop > 0) {
                      scorecardBodyRef.current.scrollTop = savedTop;
                    } else if (typeof targetIdx === "number") {
                      document
                        .getElementById(`sol-list-item-${targetIdx}`)
                        ?.scrollIntoView({ behavior: "auto", block: "center" });
                    }
                  });
                  return;
                }
                handleExitFromSolutions();
              }}
              aria-label="Back"
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white shrink-0 transition"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="text-xs sm:text-sm font-extrabold text-white truncate leading-tight">
                {formatCbtSubjectTitle(testTitle, lang)}
              </h1>
              <div className="flex items-center gap-2 mt-1">
                <div className="inline-flex items-center rounded-md border border-white/25 bg-white/10 overflow-hidden" title="Adjust Font Size">
                  <button
                    type="button"
                    disabled={cbtFontScale === 0}
                    onClick={() => stepFontScale(-1)}
                    aria-label="Decrease font size"
                    className="px-2 py-0.5 text-[11px] font-extrabold text-white hover:bg-white/20 disabled:opacity-35 transition"
                  >
                    A-
                  </button>
                  <span className="w-px h-3 bg-white/25" />
                  <button
                    type="button"
                    disabled={cbtFontScale === 2}
                    onClick={() => stepFontScale(1)}
                    aria-label="Increase font size"
                    className="px-2 py-0.5 text-[11px] font-extrabold text-white hover:bg-white/20 disabled:opacity-35 transition"
                  >
                    A+
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowScorecardModal(true);
              }}
              className="inline-flex items-center gap-1 bg-white/10 hover:bg-white/20 border border-white/25 text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg transition"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Scorecard</span>
            </button>
            <button
              type="button"
              onClick={() => {
                isSolutionsEntryRef.current = false;
                recordedSubmitRef.current = false;
                clearPausedState();
                setAnswers({});
                setMarkedReview({});
                setQuestionTimes({});
                setCurrentIdx(0);
                setSolutionIdx(0);
                setOpenExplanationMap({});
                setTimeLeft(quizDurationSec || 600);
                setSelectedStartLang("");
                setLangWarnMsg("");
                returnToScorecardRef.current = null;
                setShowScorecardModal(false);
                setShowScorecardDrawer(false);
                setShowSolFilterSheet(false);
                setReportModalOpen(false);
                try {
                  const slugKey = getCbtSlugKey();
                  if (slugKey) window.localStorage.removeItem(`eca_sol_pos_${slugKey}`);
                  const u = new URL(window.location.href);
                  u.searchParams.delete("mode");
                  window.history.replaceState(window.history.state, "", u.pathname + u.search);
                } catch {}
                setPreStartMode("instructions");
                setSubmitted(false);
                setReviewFilter("all");
              }}
              className="inline-flex items-center gap-1 bg-[#C81E1E] hover:bg-[#B01818] text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Re-Attempt</span>
            </button>
          </div>
        </header>

        {/* 2. Horizontal Scrollable Question Circles Bar + Pinned Right-Side Premium Filters Button */}
        <div className="eca-cbt-strip bg-white border-b border-slate-200 flex items-center shrink-0">
          <div className="flex-1 pl-3 pr-2 sm:pl-5 py-2 flex items-center gap-2 overflow-x-auto eca-no-scrollbar min-w-0">
            {filteredSolIndices.length === 0 ? (
              <span className="text-xs font-bold text-slate-500 py-1">
                No questions in this filter.
              </span>
            ) : (
              filteredSolIndices.map((idx) => {
                const q = questions[idx];
                const circleOut = classifyQuestionOutcome(answers[q.id], q.correct);
                const isOk = circleOut === "correct";
                const isBad = circleOut === "wrong";
                const isActive = idx === activeSolIdx;
                return (
                  <button
                    key={q.id}
                    id={`sol-circle-${idx}`}
                    type="button"
                    onClick={() => setSolutionIdx(idx)}
                    className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full shrink-0 text-xs font-extrabold border-2 flex items-center justify-center transition ${
                      isOk
                        ? "bg-emerald-600 border-emerald-600 text-white"
                        : isBad
                        ? "bg-[#DC2626] border-[#DC2626] text-white"
                        : "eca-cbt-sol-unattempted bg-slate-100 border-slate-300 text-slate-700"
                    } ${isActive ? "ring-2 ring-offset-2 ring-[#0B1B3D] dark:ring-amber-400 scale-105" : "opacity-85 hover:opacity-100"}`}
                  >
                    <span>{idx + 1}</span>
                    {isOk && (
                      <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-white text-emerald-700 border border-emerald-600 flex items-center justify-center">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="shrink-0 border-l border-slate-200 px-2.5 sm:px-3.5 py-2 flex items-center">
            <button
              type="button"
              onClick={() => {

                setDraftSolFilter(reviewFilter);
                setShowSolFilterSheet(true);
              }}
              aria-label="Filter Questions"
              className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-extrabold border transition ${
                reviewFilter !== "all"
                  ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                  : "bg-slate-50 hover:bg-slate-100 text-[#0B1B3D] border-slate-300"
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>Filters</span>
              {reviewFilter !== "all" && (
                <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
              )}
            </button>
          </div>
        </div>

        {/* Premium Filters Bottom-Sheet Modal (All / Wrong / Correct / Skipped / Saved + OK) */}
        {showSolFilterSheet && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[10020] bg-slate-950/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowSolFilterSheet(false)}
          >
            <div
              className="eca-cbt-card bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">Filters</h3>
                <button
                  type="button"
                  onClick={() => setShowSolFilterSheet(false)}
                  aria-label="Close Filters"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="divide-y divide-slate-100 px-5 py-1">
                {([
                  ["all", "All", questions.length, "bg-[#0B1B3D]"],
                  ["mistakes", "Wrong", res.wrong, "bg-[#DC2626]"],
                  ["correct", "Correct", res.correct, "bg-emerald-600"],
                  ["skipped", "Skipped", res.skipped, "bg-slate-400"],
                  ["saved", "Saved", savedCount, "bg-amber-500"],
                ] as Array<["all" | "mistakes" | "correct" | "skipped" | "saved", string, number, string]>).map(
                  ([fk, label, count, dotClass]) => {
                    const checked = draftSolFilter === fk;
                    return (
                      <button
                        key={fk}
                        type="button"
                        onClick={() => setDraftSolFilter(fk)}
                        className="w-full py-3.5 flex items-center justify-between gap-3 text-left"
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition ${
                              checked
                                ? "bg-[#14347A] border-[#14347A] text-white"
                                : "border-slate-300 bg-white"
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </span>
                          <span className={`w-2.5 h-2.5 rounded-full ${dotClass}`} />
                          <span className="text-sm font-bold text-slate-800">{label}</span>
                        </div>
                        <span className="text-xs font-extrabold text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full">
                          {count}
                        </span>
                      </button>
                    );
                  }
                )}
              </div>
              <div className="eca-cbt-filter-footer flex items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-200 bg-slate-50">
                <button
                  type="button"
                  onClick={() => setDraftSolFilter("all")}
                  className="px-4 py-2 text-xs sm:text-sm font-extrabold text-[#14347A] hover:underline"
                >
                  Clear All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReviewFilter(draftSolFilter);
                    const firstIdx = questions.findIndex((q) => {
                      const out = classifyQuestionOutcome(answers[q.id], q.correct);
                      if (draftSolFilter === "all") return true;
                      if (draftSolFilter === "mistakes") return out === "wrong";
                      if (draftSolFilter === "correct") return out === "correct";
                      if (draftSolFilter === "skipped") return out === "skipped";
                      return Boolean(savedQuestions[q.id]);
                    });
                    if (firstIdx >= 0) setSolutionIdx(firstIdx);
                    setShowSolFilterSheet(false);
                  }}
                  className="px-6 py-2.5 rounded-xl bg-[#14347A] hover:bg-[#0B1B3D] text-white text-xs sm:text-sm font-extrabold shadow-xs transition"
                >
                  OK
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 3. Question Meta Strip: [Q Circle | Status | Time | Save] -- [ECA Logo] -- [Lang | Dark/Light] */}
        <div className="eca-cbt-strip bg-white border-b border-slate-200 px-3 sm:px-5 py-1.5 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold border-2 ${
                solIsCorrect
                  ? "bg-emerald-600 border-emerald-600 text-white"
                  : solIsWrong
                  ? "bg-[#DC2626] border-[#DC2626] text-white"
                  : "eca-cbt-sol-unattempted bg-slate-100 border-slate-300 text-[#0B1B3D]"
              }`}
            >
              {activeSolIdx + 1}
            </span>
            <span
              className={`text-[10px] sm:text-[11px] font-extrabold px-2 py-0.5 rounded-full ${
                solIsCorrect
                  ? "bg-emerald-100 text-emerald-800"
                  : solIsWrong
                  ? "bg-red-100 text-red-700"
                  : "bg-slate-200 text-slate-700"
              }`}
            >
              {solIsCorrect ? "✓ Correct" : solIsWrong ? (isStrictBpscExam && !solUserAns ? "✗ Wrong (Blank)" : "✗ Wrong") : (isStrictBpscExam && solUserAns === "E" ? "Skipped (Opt E)" : "Skipped")}
            </span>
            {solQSec > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono font-bold text-slate-500">
                <Clock className="w-3 h-3" /> {formatMinSec(solQSec)}
              </span>
            )}
            <button
              type="button"
              onClick={() => toggleSaveQuestion(solQ.id)}
              aria-label={solSaved ? "Remove Saved Question" : "Save Question"}
              className={`p-1 rounded-lg border transition ${
                solSaved
                  ? "bg-amber-50 border-amber-400 text-amber-600"
                  : "border-transparent text-slate-500 hover:bg-slate-100"
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${solSaved ? "fill-amber-500 text-amber-500" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => {

                setReportReason("Wrong Answer Key");
                setReportNote("");
                setReportModalOpen(true);
              }}
              aria-label="Report Question or Doubt"
              title="Report Question / Answer Doubt"
              className="p-1 rounded-lg border border-transparent text-slate-500 hover:bg-red-50 hover:text-[#DC2626] transition"
            >
              <AlertTriangle className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-center min-w-0 px-1">
            <EcaCbtBrandLogo />
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {languageMode === "bilingual" && (
              <div className="relative" ref={langMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowLangMenu((v) => !v)}
                  aria-label="Change Question Language"
                  className="inline-flex items-center gap-0.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[#0B1B3D] px-2 py-1.5 rounded-lg text-xs font-extrabold transition"
                >
                  <EcaTranslateIcon className="w-[18px] h-[18px]" />
                  <ChevronDown className="w-3 h-3 opacity-75" />
                </button>
                {showLangMenu && (
                  <div className="eca-cbt-lang-menu absolute right-0 mt-1.5 w-40 bg-white border border-slate-200 rounded-xl shadow-lg py-1 z-[10002]">
                    {AVAILABLE_SOL_LANGS.map((item) => {
                      const active = lang === item.code;
                      return (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => {
                            setAndPersistLang(item.code);
                            setShowLangMenu(false);
                          }}
                          className={`w-full px-3 py-2 text-left text-xs font-bold flex items-center justify-between transition ${
                            active ? "bg-amber-50 text-[#0B1B3D]" : "text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <span>{item.label}</span>
                          {active && <Check className="w-3.5 h-3.5 text-[#E60000]" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          <DarkModeToggle />
          </div>
        </div>

        {/* 4. Scrollable Question + Options + Toggleable Explanation Area (Real Book-Page Continuous Swipe) */}
        {(() => {
          const renderSolPage = (targetIdx: number, interactive: boolean) => {
            const pageQ = questions[targetIdx];
            if (!pageQ) return null;
            const pageUserAns = answers[pageQ.id];
            const pageQText = lang === "hi" ? pageQ.questionHi || pageQ.questionEn : pageQ.questionEn || pageQ.questionHi;
            const pageOpts = lang === "hi" ? pageQ.optionsHi || pageQ.optionsEn : pageQ.optionsEn || pageQ.optionsHi;
            const pageExp = (lang === "hi" ? pageQ.explanationHi || pageQ.explanationEn : pageQ.explanationEn || pageQ.explanationHi) || "";
            const pageExpOpen = openExplanationMap[pageQ.id] !== false;
            const rePick = reattemptPicks[pageQ.id];
            const hideAnswersForReattempt = reattemptMode && !rePick;
            const activeUserPick = reattemptMode ? rePick : pageUserAns;

            return (
              <div className="max-w-3xl md:max-w-5xl lg:max-w-6xl xl:max-w-[96vw] mx-auto eca-cbt-card bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-6 lg:p-8 space-y-5">
                <div className="eca-q-stem text-[16.5px] sm:text-[19px] font-normal text-slate-900 leading-[1.75]">
                  {renderExamStem(pageQText)}
                </div>

                {reattemptMode && (
                  <div className="eca-cbt-reattempt-banner h-10 rounded-xl bg-blue-50 border border-blue-200 px-3.5 flex items-center justify-between gap-2 text-xs font-bold text-[#14347A]">
                    <span className="truncate">
                      {rePick ? "Answer locked for this question." : "Re-Attempt ON — Select an option below."}
                    </span>
                    {rePick && (
                      <button
                        type="button"
                        disabled={!interactive}
                        onClick={(e) => {
                          if (!interactive) return;
                          e.currentTarget.blur();
                          setReattemptPicks((prev) => {
                            const copy = { ...prev };
                            delete copy[pageQ.id];
                            return copy;
                          });
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#14347A] text-white text-[11px] font-extrabold hover:bg-[#0B1B3D] shrink-0 transition"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Try Again</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-3">
                  {solOptionKeys.map((key) => {
                    const rawOptText = (pageOpts as any)?.[key];
                    if (!rawOptText && !(isStrictBpscExam && key === "E")) return null;
                    const optText =
                      rawOptText ||
                      (key === "E"
                        ? lang === "hi"
                          ? "प्रयास नहीं किया"
                          : "Not Attempted"
                        : "");
                    const isRightOpt = !hideAnswersForReattempt && key === pageQ.correct;
                    const isUserWrongOpt =
                      !hideAnswersForReattempt && key === activeUserPick && activeUserPick !== pageQ.correct && !(isStrictBpscExam && activeUserPick === "E");

                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={!interactive || !reattemptMode || Boolean(rePick)}
                        onClick={(e) => {
                          if (!interactive || !reattemptMode || rePick) return;
                          e.currentTarget.blur();
                          setReattemptPicks((prev) => ({ ...prev, [pageQ.id]: key }));
                        }}
                        className={`w-full text-left p-4 sm:p-4.5 rounded-xl border flex items-start gap-3.5 transition ${
                          reattemptMode && !rePick ? "cursor-pointer hover:border-[#14347A]" : "cursor-default"
                        } ${
                          isRightOpt
                            ? "eca-cbt-sol-opt-correct"
                            : isUserWrongOpt
                            ? "eca-cbt-sol-opt-wrong"
                            : "eca-cbt-opt border-slate-200 bg-white text-slate-800"
                        }`}
                      >
                        <span
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-[13px] font-extrabold shrink-0 mt-0.5 ${
                            isRightOpt
                              ? "eca-cbt-sol-badge-correct"
                              : isUserWrongOpt
                              ? "eca-cbt-sol-badge-wrong"
                              : "eca-cbt-opt-badge bg-slate-100 text-slate-700"
                          }`}
                        >
                          {key}
                        </span>
                        <div className="flex-1 min-w-0">
                          <span className="eca-q-opt-text text-[15px] sm:text-[17px] font-medium leading-[1.6] block">
                            {renderInlineBold(optText)}
                          </span>
                          {reattemptMode ? (
                            <span className="h-[18px] mt-1 flex items-center text-[11px] font-semibold leading-none">
                              {isRightOpt ? (
                                <span className="eca-cbt-sol-tag-correct inline-flex items-center gap-1">
                                  <Check className="w-3.5 h-3.5 stroke-[2.2]" />
                                  {activeUserPick === key ? "Correct Answer (Your Choice)" : "Correct Answer"}
                                </span>
                              ) : isUserWrongOpt ? (
                                <span className="eca-cbt-sol-tag-wrong inline-flex items-center gap-1">
                                  <X className="w-3.5 h-3.5 stroke-[2.2]" />
                                  Your Answer (Wrong)
                                </span>
                              ) : (
                                <span aria-hidden="true">&nbsp;</span>
                              )}
                            </span>
                          ) : (
                            <>
                              {isRightOpt && (
                                <span className="eca-cbt-sol-tag-correct inline-flex items-center gap-1 mt-1.5 text-[11px] font-semibold">
                                  <Check className="w-3.5 h-3.5 stroke-[2.2]" />
                                  {activeUserPick === key
                                    ? "Correct Answer (Your Choice)"
                                    : "Correct Answer"}
                                </span>
                              )}
                              {isUserWrongOpt && (
                                <span className="eca-cbt-sol-tag-wrong inline-flex items-center gap-1 mt-1.5 text-[11px] font-semibold">
                                  <X className="w-3.5 h-3.5 stroke-[2.2]" />
                                  Your Answer (Wrong)
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {!hideAnswersForReattempt && (
                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={!interactive}
                      onClick={() => {
                        if (!interactive) return;
                        setOpenExplanationMap((prev) => ({ ...prev, [pageQ.id]: prev[pageQ.id] === false ? true : false }));
                      }}
                      className="eca-cbt-sol-exp-btn w-full flex items-center justify-between gap-2 px-4.5 py-3.5 rounded-xl border-2 border-[#0B1B3D]/25 bg-slate-50 hover:bg-slate-100 text-[#0B1B3D] text-sm sm:text-[15px] font-extrabold transition"
                    >
                      <span className="inline-flex items-center gap-2">
                        <FileText className="w-4 h-4 text-[#E60000]" />
                        {pageExpOpen ? "Hide Explanation" : "View Explanation"}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform duration-200 ${pageExpOpen ? "rotate-180" : ""}`}
                      />
                    </button>

                    {pageExpOpen && (
                      <div className="eca-cbt-sol-exp-box mt-3 p-4.5 sm:p-6 rounded-xl border border-slate-200 bg-slate-50/80 text-[15.5px] sm:text-[17px] text-slate-800 leading-[1.85]">
                        {pageExp ? (
                          renderExamExplanation(pageExp)
                        ) : (
                          <span className="text-slate-500 font-semibold">
                            Detailed explanation is not available for this question.
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          };

          const prevSolIdx = filteredPos > 0 ? filteredSolIndices[filteredPos - 1] : undefined;
          const nextSolIdx =
            filteredPos >= 0 && filteredPos < filteredSolIndices.length - 1
              ? filteredSolIndices[filteredPos + 1]
              : undefined;

          return (
            <CbtSwipeDeck
              currentIndex={filteredPos >= 0 ? filteredPos : 0}
              totalCount={Math.max(1, filteredSolIndices.length)}
              onIndexChange={(pos) => {
                const nextIdx = filteredSolIndices[pos];
                if (typeof nextIdx === "number") setSolutionIdx(nextIdx);
              }}
              className="flex-1 min-h-0"
              pageClassName="px-3 sm:px-6 pt-2.5 pb-4 sm:pt-3 sm:pb-5"
              prevPage={typeof prevSolIdx === "number" ? renderSolPage(prevSolIdx, false) : null}
              nextPage={typeof nextSolIdx === "number" ? renderSolPage(nextSolIdx, false) : null}
            >
              {renderSolPage(activeSolIdx, true)}
            </CbtSwipeDeck>
          );
        })()}

        {/* 5. Bottom Navigation Bar: Previous | Q X / N | Next */}
        <footer className="eca-cbt-footer bg-white border-t border-slate-200 px-3 sm:px-5 py-2.5 shrink-0">
          <div className="max-w-3xl md:max-w-5xl lg:max-w-6xl xl:max-w-[96vw] mx-auto flex items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={filteredPos <= 0}
              onClick={() => {
                if (filteredPos > 0) setSolutionIdx(filteredSolIndices[filteredPos - 1]);
              }}
              className="eca-cbt-btn-prev flex-1 max-w-[160px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold border-2 border-slate-400 text-[#0B1B3D] bg-white hover:bg-slate-100 disabled:opacity-40 transition text-center"
            >
              Previous
            </button>

            <button
              type="button"
              onClick={() => {
                setReattemptMode((prev) => {
                  const next = !prev;
                  if (next) setReattemptPicks({});
                  return next;
                });
              }}
              className={`px-3 py-2 rounded-xl text-[11px] sm:text-xs font-extrabold border-2 transition whitespace-nowrap inline-flex items-center gap-1.5 ${
                reattemptMode
                  ? "bg-[#14347A] border-[#14347A] text-white shadow-xs"
                  : "bg-slate-50 border-slate-300 text-[#0B1B3D] hover:bg-slate-100"
              }`}
              title="Practice questions again while keeping your original Green/Red indicators"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{reattemptMode ? "Re-Attempt: ON" : "Re-Attempt Mode"}</span>
            </button>

            <button
              type="button"
              disabled={filteredPos < 0 || filteredPos >= filteredSolIndices.length - 1}
              onClick={() => {
                if (filteredPos >= 0 && filteredPos < filteredSolIndices.length - 1) {
                  setSolutionIdx(filteredSolIndices[filteredPos + 1]);
                }
              }}
              className="eca-cbt-btn-next flex-1 max-w-[160px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold border-2 border-[#0B1B3D] text-[#0B1B3D] bg-slate-50 hover:bg-slate-100 disabled:opacity-40 transition text-center"
            >
              Next →
            </button>
          </div>
        </footer>

        {/* Post-Submit Question Report / Doubt Modal (Solutions Mode Only) */}
        {reportModalOpen && (
          <div role="dialog" aria-modal="true" className="fixed inset-0 z-[10010] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="eca-cbt-card bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div className="flex items-center gap-2">
                  <Flag className="w-4 h-4 text-[#DC2626]" />
                  <h3 className="text-sm font-extrabold text-[#0B1B3D]">
                    {`Report Question #${activeSolIdx + 1}`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReportModalOpen(false)}
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                  aria-label="Close Report Modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  "Wrong Answer Key",
                  "Typo / Translation Error",
                  "Question Incomplete",
                  "Explanation Doubt",
                ].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReportReason(r)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                      reportReason === r
                        ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>

              <div>
                <textarea
                  rows={2}
                  value={reportNote}
                  onChange={(e) => setReportNote(e.target.value)}
                  placeholder="Add a brief note (optional)..."
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-[#0B1B3D]"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={reportBusy}
                  onClick={async () => {
                    setReportBusy(true);
                    try {
                      const resp = await fetch("/api/question-reports", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          slug: getCbtSlugKey(),
                          testTitle: formatCbtSubjectTitle(testTitle, lang),
                          questionNo: activeSolIdx + 1,
                          questionId: solQ.id,
                          questionPreview: (solQText || "").slice(0, 160),
                          reason: reportReason,
                          note: reportNote.trim(),
                          lang,
                        }),
                      });
                      if (!resp.ok) {
                        throw new Error("Report submission failed");
                      }
                      setReportModalOpen(false);
                      setReportToast("Report submitted — our academic team will review it.");
                      window.setTimeout(() => setReportToast(""), 3000);
                    } catch {
                      setReportToast("Could not submit report. Please check your connection and try again.");
                      window.setTimeout(() => setReportToast(""), 3500);
                    } finally {
                      setReportBusy(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0B1B3D] hover:bg-[#DC2626] text-white text-xs font-extrabold transition disabled:opacity-60"
                >
                  {reportBusy ? "Submitting..." : "Submit Report"}
                </button>
              </div>
            </div>
          </div>
        )}

        {reportToast && (
          <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-[10020] pointer-events-none">
            <div className="inline-flex items-center gap-2 bg-[#0B1B3D]/95 text-white border border-white/15 px-3.5 py-2 rounded-full shadow-lg text-xs font-semibold">
              <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>{reportToast}</span>
            </div>
          </div>
        )}

        {/* Scorecard & Full Analytics Modal (Leaderboard, Strong/Weak Areas, Subject Breakdown, PDFs) */}
        {showScorecardModal && (
          <div className="eca-scorecard-modal eca-cbt-shell eca-cbt-screen-enter fixed inset-0 z-[10005] bg-slate-50 flex flex-col h-[100dvh] w-full overflow-hidden">
            {/* Full-Screen Scorecard Sticky Top Header */}
            <header className="eca-cbt-header bg-[#0B1B3D] text-white border-b border-slate-700/70 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3 shrink-0 shadow-xs">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={handleExitFromSolutions}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white shrink-0 transition"
                  aria-label="Back"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="text-xs sm:text-sm font-extrabold text-white truncate">
                    {formatCbtSubjectTitle(testTitle, lang)}
                  </div>
                  <div className="text-[11px] font-bold text-slate-300">
                    Score: <span className="text-amber-300 font-extrabold">{res.score}</span> / {res.max}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <DarkModeToggle />
                <button
                  type="button"
                  onClick={() => {
                    const hasSavedOrMarked = questions.some(
                      (q) => Boolean(savedQuestions[q.id]) || Boolean(markedReview[q.id])
                    );

                    setDrawerFilter(hasSavedOrMarked ? "saved" : "all");
                    setShowScorecardDrawer(true);
                  }}
                  aria-label="Open Marked & Saved Questions"
                  title="Marked & Saved Questions"
                  className="p-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white shrink-0 transition"
                >
                  <Menu className="w-5 h-5" strokeWidth={2.75} />
                </button>
              </div>
            </header>

            {/* Full-Screen Scrollable Scorecard Body */}
            <div ref={scorecardBodyRef} className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 sm:py-6">
              <div className="max-w-4xl md:max-w-5xl lg:max-w-6xl xl:max-w-[96vw] mx-auto space-y-5">

              {isGuestUser && !dismissedGuestBanner && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <span className="font-semibold text-slate-700">
                    {"Sign in to save your score, solutions & bookmarked questions across devices."}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new Event("eca-open-login-modal"))}
                      className="px-3 py-1.5 rounded-lg bg-[#0B1B3D] hover:bg-[#14347A] text-white text-[11px] font-extrabold transition"
                    >
                      "Sign In / Register"
                    </button>
                    <button
                      type="button"
                      onClick={() => setDismissedGuestBanner(true)}
                      aria-label="Dismiss login prompt"
                      className="p-1 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 transition"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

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
                testTitle={formatCbtSubjectTitle(testTitle, lang)}
                examTag={`${testTitle || ""} ${getCbtSlugKey()}`}
                manualGeneralCutoff={manualCutoffMarks}
                subjectBreakdown={(() => {
                  const uniqueRaw = new Set(questions.map((q) => (q.subject || "General Studies").trim()));
                  const singleRaw = uniqueRaw.size === 1 ? Array.from(uniqueRaw)[0] : "";
                  const isGenericGs =
                    uniqueRaw.size === 1 &&
                    questions.length >= 15 &&
                    /(general studies|सामान्य अध्ययन|gs\s*paper|prelims|full\s*length|mock)/i.test(singleRaw);

                  const inferGsTopic = (q: any): string => {
                    const text = `${q.questionEn || ""} ${q.questionHi || ""} ${q.explanationEn || ""} ${q.explanationHi || ""}`.toLowerCase();
                    if (/(constitution|article|parliament|supreme court|president|governor|panchayat|schedule|amendment|fundamental right|संविधान|अनुच्छेद|संसद|न्यायालय|राष्ट्रपति|राज्यपाल|अनुसूची|संशोधन|दल-बदल)/.test(text)) {
                      return "Indian Polity";
                    }
                    if (/(harappa|vedic|maurya|gupta|mughal|british|gandhi|congress|revolt|1857|viceroy|dynasty|inscription|हड़प्पा|वैदिक|मौर्य|गुप्त|मुगल|गांधी|कांग्रेस|1857|विद्रोह|अभिलेख|इतिहास|बौद्ध|जैन)/.test(text)) {
                      return "History & Culture";
                    }
                    if (/(monsoon|river|mountain|plateau|soil|cyclone|latitude|ocean|glacier|tributary|pass|मानसून|नदी|पर्वत|पठार|मिट्टी|चक्रवात|महासागर|हिमनद|दर्रा|भूगोल)/.test(text)) {
                      return "Geography";
                    }
                    if (/(biodiversity|national park|biosphere|ramsar|climate change|cop2|wetland|iucn|ecosystem|pollution|जैव विविधता|राष्ट्रीय उद्यान|रामसर|जलवायु|पर्यावरण|पारिस्थितिकी|प्रदूषण)/.test(text)) {
                      return "Environment & Ecology";
                    }
                    if (/(rbi|gdp|inflation|fiscal|monetary|repo rate|budget|sebi|balance of payments|wto|imf|मुद्रास्फीति|बजट|राजकोषीय|मौद्रिक|अर्थव्यवस्था|आरबीआई)/.test(text)) {
                      return "Economy";
                    }
                    if (/(isro|dna|rna|vaccine|quantum|satellite|enzyme|vitamin|nuclear|ai |semiconductor|इसरो|उपग्रह|विटामिन|एंजाइम|परमाणु|विज्ञान|प्रौद्योगिकी)/.test(text)) {
                      return "Science & Tech";
                    }
                    return "Current Affairs & Misc.";
                  };

                  const map = new Map<string, { total: number; correct: number; wrong: number; skipped: number }>();
                  for (const q of questions) {
                    const subj = isGenericGs ? inferGsTopic(q) : (q.subject || "General Studies").trim();
                    const cur = map.get(subj) || { total: 0, correct: 0, wrong: 0, skipped: 0 };
                    cur.total += 1;
                    const out = classifyQuestionOutcome(answers[q.id], q.correct);
                    if (out === "skipped") cur.skipped += 1;
                    else if (out === "correct") cur.correct += 1;
                    else cur.wrong += 1;
                    map.set(subj, cur);
                  }
                  return Array.from(map.entries()).map(([subject, s]) => ({
                    subject,
                    ...s,
                    pct: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
                  }));
                })()}
                attemptHistory={attemptHistory}
                activeTabOverride={scorecardTab}
                onTabChange={(t) => setScorecardTab(t)}
                onOpenSolutions={() => setScorecardTab("solutions")}
                solutionsListSlot={
                  <div className="space-y-3.5">
                    {/* Exact Filter Order: All -> Correct -> Wrong -> Skipped */}
                    <div className="flex items-center gap-1.5 overflow-x-auto eca-no-scrollbar pb-1">
                      {([
                        ["all", `All (${questions.length})`],
                        ["correct", `Correct (${res.correct})`],
                        ["wrong", `Wrong (${res.wrong})`],
                        ["skipped", `Skipped (${res.skipped})`],
                      ] as Array<["all" | "correct" | "wrong" | "skipped", string]>).map(([fk, label]) => {
                        const on = solListFilter === fk;
                        return (
                          <button
                            key={fk}
                            type="button"
                            onClick={() => setSolListFilter(fk)}
                            className={`px-3 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap border transition ${
                              on
                                ? fk === "correct"
                                  ? "bg-emerald-600 text-white border-emerald-600"
                                  : fk === "wrong"
                                  ? "bg-[#DC2626] text-white border-[#DC2626]"
                                  : "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                                : "bg-white text-slate-700 border-slate-200 hover:border-slate-400"
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Long Scrollable Question List */}
                    <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100 overflow-hidden shadow-xs">
                      {(() => {
                        const listItems = questions
                          .map((q, idx) => ({ q, idx }))
                          .filter(({ q }) => {
                            const out = classifyQuestionOutcome(answers[q.id], q.correct);
                            if (solListFilter === "all") return true;
                            if (solListFilter === "correct") return out === "correct";
                            if (solListFilter === "wrong") return out === "wrong";
                            return out === "skipped";
                          });

                        if (listItems.length === 0) {
                          return (
                            <div className="py-10 text-center text-xs font-bold text-slate-500">
                              No questions in this filter.
                            </div>
                          );
                        }

                        return listItems.map(({ q, idx }) => {
                          const itemOut = classifyQuestionOutcome(answers[q.id], q.correct);
                          const isOk = itemOut === "correct";
                          const isBad = itemOut === "wrong";
                          const isSavedItem = Boolean(savedQuestions[q.id]);
                          const rawStem = (lang === "hi" ? q.questionHi : q.questionEn) || q.questionEn || q.questionHi || "";
                          const snippet = rawStem.replace(/\s+/g, " ").trim();
                          const openSolItem = () => {
                            if (scorecardBodyRef.current) {
                              scorecardScrollTopRef.current = scorecardBodyRef.current.scrollTop;
                            }
                            returnToScorecardRef.current = { tab: "solutions", scrollIdx: idx };

                            setReviewFilter("all");
                            setSolutionIdx(idx);
                            setShowScorecardModal(false);
                          };
                          return (
                            <div
                              key={q.id}
                              id={`sol-list-item-${idx}`}
                              role="button"
                              tabIndex={0}
                              onClick={openSolItem}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  openSolItem();
                                }
                              }}
                              className="eca-cbt-sol-list-row w-full px-4 sm:px-5 py-4 min-h-[78px] text-left flex items-center gap-3.5 hover:bg-slate-50 transition cursor-pointer"
                            >
                              <span
                                className={`w-8 h-8 rounded-full shrink-0 text-xs font-black flex items-center justify-center ${
                                  isOk
                                    ? "bg-emerald-600 text-white"
                                    : isBad
                                    ? "bg-[#DC2626] text-white"
                                    : "bg-slate-200 text-slate-700"
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <div className="flex-1 min-w-0">
                                <p className="text-[14.5px] sm:text-[16px] font-semibold text-slate-800 line-clamp-2 leading-[1.65]">
                                  {snippet}
                                </p>
                              </div>
                              <div className="shrink-0 flex items-center gap-1.5">
                                {isOk ? (
                                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 font-black">
                                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                                  </span>
                                ) : isBad ? (
                                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-red-100 text-[#DC2626] font-black">
                                    <X className="w-3.5 h-3.5 stroke-[3]" />
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                                    Skipped
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleSaveQuestion(q.id);
                                  }}
                                  aria-label={isSavedItem ? "Remove Saved Question" : "Save Question"}
                                  title={isSavedItem ? "Saved" : "Save Question"}
                                  className={`p-1.5 rounded-lg border transition ${
                                    isSavedItem
                                      ? "bg-amber-50 border-amber-300 text-amber-600"
                                      : "border-transparent text-slate-400 hover:bg-slate-100 hover:text-[#0B1B3D]"
                                  }`}
                                >
                                  <Bookmark className={`w-4 h-4 ${isSavedItem ? "fill-amber-500 text-amber-500" : ""}`} />
                                </button>
                                <ChevronRight className="w-4 h-4 text-slate-400" />
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  </div>
                }
              />

              {/* PDF Downloads Hub */}
              <div className="eca-cbt-pdf-hub bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                <div className="text-xs font-extrabold text-[#0B1B3D] uppercase flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-[#E60000]" /> Download PDFs
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => exportMistakesPdfReport(testTitle, mistakesPayload, lang)}
                    disabled={mistakesPayload.length === 0}
                    className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 disabled:opacity-40 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl"
                  >
                    <Download className="w-3.5 h-3.5" /> My Mistakes PDF ({mistakesPayload.length})
                  </button>
                  {dittoPdfLinks.question && (
                    <button
                      type="button"
                      disabled={downloadingPdfKey === "q"}
                      onClick={() => handleSilentPdfDownload("q", dittoPdfLinks.question, "ECA_Question_Paper.pdf")}
                      className="inline-flex items-center gap-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-[#0B1B3D] text-xs font-extrabold px-3.5 py-2 rounded-xl disabled:opacity-60 transition"
                    >
                      <Download className="w-3.5 h-3.5" /> {downloadingPdfKey === "q" ? "Downloading..." : "Q. Paper PDF"}
                    </button>
                  )}
                  {dittoPdfLinks.solHi && (
                    <button
                      type="button"
                      disabled={downloadingPdfKey === "sHi"}
                      onClick={() => handleSilentPdfDownload("sHi", dittoPdfLinks.solHi, "ECA_Vyakhya_Hindi.pdf")}
                      className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl disabled:opacity-60 transition"
                    >
                      <Download className="w-3.5 h-3.5" /> {downloadingPdfKey === "sHi" ? "Downloading..." : "Solutions PDF (HI)"}
                    </button>
                  )}
                  {dittoPdfLinks.solEn && (
                    <button
                      type="button"
                      disabled={downloadingPdfKey === "sEn"}
                      onClick={() => handleSilentPdfDownload("sEn", dittoPdfLinks.solEn, "ECA_Solutions_English.pdf")}
                      className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl disabled:opacity-60 transition"
                    >
                      <Download className="w-3.5 h-3.5" /> {downloadingPdfKey === "sEn" ? "Downloading..." : "Sol-PDF (EN)"}
                    </button>
                  )}
                </div>
              </div>
              </div>
            </div>

            {/* Right-Side Slide-Over Drawer (More than half screen, NOT full screen — Saved/Marked + Filter) */}
            {showScorecardDrawer && (
              <div
                role="dialog"
                aria-modal="true"
                className="fixed inset-0 z-[10015] bg-slate-950/55 flex justify-end"
                onClick={() => setShowScorecardDrawer(false)}
              >
                <aside
                  className="eca-cbt-card eca-cbt-drawer bg-white w-[82vw] max-w-[420px] h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
                    <h3 className="text-sm font-extrabold text-[#0B1B3D]">
                      Saved &amp; Marked Questions
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowScorecardDrawer(false)}
                      aria-label="Close Drawer"
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Drawer Filter Strip */}
                  <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto eca-no-scrollbar shrink-0">
                    {(() => {
                      const markedOrSavedCount = questions.filter(
                        (q) => Boolean(savedQuestions[q.id]) || Boolean(markedReview[q.id])
                      ).length;
                      return (
                        [
                          ["saved", `Saved/Marked (${markedOrSavedCount})`, "bg-amber-500"],
                          ["all", `All (${questions.length})`, "bg-[#0B1B3D]"],
                          ["correct", `Correct (${res.correct})`, "bg-emerald-600"],
                          ["wrong", `Wrong (${res.wrong})`, "bg-[#DC2626]"],
                          ["skipped", `Skipped (${res.skipped})`, "bg-slate-400"],
                        ] as Array<["saved" | "all" | "correct" | "wrong" | "skipped", string, string]>
                      ).map(([fk, label, dot]) => {
                        const active = drawerFilter === fk;
                        return (
                          <button
                            key={fk}
                            type="button"
                            onClick={() => setDrawerFilter(fk)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-extrabold whitespace-nowrap border transition ${
                              active
                                ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                                : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400"
                            }`}
                          >
                            <span className={`w-2 h-2 rounded-full ${dot}`} />
                            <span>{label}</span>
                          </button>
                        );
                      });
                    })()}
                  </div>

                  {/* Drawer Question List */}
                  <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                    {(() => {
                      const drawerItems = questions
                        .map((q, idx) => ({ q, idx }))
                        .filter(({ q }) => {
                          const out = classifyQuestionOutcome(answers[q.id], q.correct);
                          if (drawerFilter === "saved") {
                            return Boolean(savedQuestions[q.id]) || Boolean(markedReview[q.id]);
                          }
                          if (drawerFilter === "all") return true;
                          if (drawerFilter === "correct") return out === "correct";
                          if (drawerFilter === "wrong") return out === "wrong";
                          return out === "skipped";
                        });

                      if (drawerItems.length === 0) {
                        return (
                          <div className="px-4 py-12 text-center text-xs font-bold text-slate-500">
                            {drawerFilter === "saved"
                              ? "No saved or marked questions in this test yet."
                              : "No questions in this filter."}
                          </div>
                        );
                      }

                      return drawerItems.map(({ q, idx }) => {
                        const dOut = classifyQuestionOutcome(answers[q.id], q.correct);
                        const isOk = dOut === "correct";
                        const isBad = dOut === "wrong";
                        const rawStem = (lang === "hi" ? q.questionHi : q.questionEn) || q.questionEn || q.questionHi || "";
                        const snippet = rawStem.replace(/\s+/g, " ").trim();
                        return (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => {
                              if (scorecardBodyRef.current) {
                                scorecardScrollTopRef.current = scorecardBodyRef.current.scrollTop;
                              }
                              returnToScorecardRef.current = { tab: scorecardTab, scrollIdx: idx };

                              setShowScorecardDrawer(false);
                              setReviewFilter("all");
                              setSolutionIdx(idx);
                              setShowScorecardModal(false);
                            }}
                            className="eca-cbt-sol-list-row w-full px-4 py-3 text-left flex items-start gap-3 hover:bg-slate-50 transition"
                          >
                            <span
                              className={`w-7 h-7 rounded-full shrink-0 text-xs font-extrabold flex items-center justify-center mt-0.5 ${
                                isOk
                                  ? "bg-emerald-600 text-white"
                                  : isBad
                                  ? "bg-[#DC2626] text-white"
                                  : "bg-amber-500 text-white"
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-semibold text-slate-800 line-clamp-2 leading-snug">
                                {snippet}
                              </p>
                            </div>
                          </button>
                        );
                      });
                    })()}
                  </div>
                </aside>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // Minimal zero-logo loading spinner (smooth resume without flashing website logo/header)
  if (questions.length === 0) {
    return (
      <div className={`eca-cbt-shell ${paperTexture ? "eca-paper-texture" : ""} fixed inset-0 z-[9999] bg-slate-50 dark:bg-[#0E1420] flex items-center justify-center h-[100dvh] w-full overflow-hidden px-4`}>
        {loadError ? (
          <div className="eca-cbt-card max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 mx-auto text-[#C23B3B]" />
            <div className="text-sm sm:text-base font-extrabold text-[#122344]">{loadError}</div>
            <button
              type="button"
              onClick={handleReturnToSeriesWithoutSaving}
              className="inline-flex items-center gap-1.5 bg-[#122344] text-white text-xs font-extrabold px-5 py-2.5 rounded-xl"
            >
              ← Back to Test Series
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3">
            <div className="w-9 h-9 rounded-full border-[3px] border-[#122344]/20 dark:border-slate-600/40 border-t-[#122344] dark:border-t-slate-200 animate-spin" />
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Loading...</span>
          </div>
        )}
      </div>
    );
  }

  const questionText = lang === "hi" ? currentQ.questionHi : currentQ.questionEn;
  const optionsMap = lang === "hi" ? currentQ.optionsHi : currentQ.optionsEn;
  const answeredCount = Object.keys(answers).length;
  const markedCount = Object.values(markedReview).filter(Boolean).length;
  const displayTotalQ = Math.max(questions.length, expectedTotalQuestions);
  const leftCount = Math.max(0, displayTotalQ - answeredCount);
  const optionKeys = (isStrictBpscExam ? ["A", "B", "C", "D", "E"] : ["A", "B", "C", "D"]) as Array<"A" | "B" | "C" | "D" | "E">;
  const AVAILABLE_LANGUAGES: Array<{ code: "en" | "hi"; label: string }> = [
    { code: "en", label: "English" },
    { code: "hi", label: "हिन्दी" },
  ];

  const isCurrentAttempted = Boolean(answers[currentQ.id]);
  const isCurrentSaved = Boolean(savedQuestions[currentQ.id]);
  const currentQSec = questionTimes[currentQ.id] || 0;

  // Dynamic real exam metrics for Instructions & Resume screens
  const instrTotalQ = displayTotalQ;
  const instrDurationMins = Math.max(1, Math.round((quizDurationSec || instrTotalQ * 60) / 60));
  const instrMaxMarks =
    markingScheme.maxMarks && markingScheme.maxMarks > 0 ? markingScheme.maxMarks : instrTotalQ;
  const instrMarksPerQ =
    markingScheme.positiveMarks && markingScheme.positiveMarks > 0
      ? markingScheme.positiveMarks
      : instrTotalQ > 0
      ? Number((instrMaxMarks / instrTotalQ).toFixed(2))
      : 1;
  const instrNegFrac = (markingScheme.negativeFraction || "").toLowerCase();
  const instrHasNoNeg = instrNegFrac === "none" || markingScheme.negativeMarks === 0;
  const instrNegText = instrHasNoNeg
    ? "There is no negative marking for wrongly selected options in this test."
    : instrNegFrac === "1/4"
    ? `There is 1/4 (${Number((instrMarksPerQ / 4).toFixed(2))}) negative marking for every wrongly selected option in this test.`
    : instrNegFrac === "1/2"
    ? `There is 1/2 (${Number((instrMarksPerQ / 2).toFixed(2))}) negative marking for every wrongly selected option in this test.`
    : markingScheme.negativeMarks && markingScheme.negativeMarks > 0
    ? `There is ${markingScheme.negativeMarks} negative marking for every wrongly selected option in this test.`
    : `There is 1/3 (${Number((instrMarksPerQ / 3).toFixed(2))}) negative marking for every wrongly selected option in this test.`;

  const effectiveStartLang: "" | "en" | "hi" =
    languageMode === "hi_only"
      ? "hi"
      : languageMode === "en_only"
      ? "en"
      : selectedStartLang;

  // PRE-START SCREEN 1: New Test Instructions + Default Language Picker
  if (preStartMode === "instructions") {
    return (
      <div className={`eca-cbt-prestart-bg eca-cbt-screen-enter ${paperTexture ? "eca-paper-texture" : ""} fixed inset-0 z-[9999] bg-slate-50 flex flex-col h-[100dvh] w-full overflow-hidden`}>
        {/* Top Bar */}
        <header className="eca-cbt-header bg-[#0B1B3D] text-white border-b border-slate-700/60 px-3 sm:px-5 py-3 flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleReturnToSeriesWithoutSaving}
            aria-label="Back to Test Series"
            className="eca-back-rect-btn inline-flex items-center justify-center w-9 h-8 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white shrink-0"
          >
            <ChevronLeft className="w-5 h-5" strokeWidth={2.5} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-sm sm:text-base font-extrabold text-white truncate">
              {testTitle || "Test Instructions"}
            </h1>
          </div>
          <DarkModeToggle />
        </header>

        {/* Scrollable Real Instructions */}
        <main className="flex-1 overflow-y-auto px-5 sm:px-8 py-5 sm:py-8">
          <div className="max-w-3xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl mx-auto space-y-5 sm:space-y-6">
            <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-200 text-sm sm:text-base font-extrabold text-slate-800">
              <span>Duration: {instrDurationMins} Mins.</span>
              <span>Maximum Marks: {Number(instrMaxMarks).toFixed(1)}</span>
            </div>

            <ul className="space-y-4 sm:space-y-5 text-[16px] sm:text-[17.5px] text-slate-800 leading-relaxed list-disc pl-6">
              <li>
                The test contains <strong className="text-slate-900">{instrTotalQ} total questions</strong>.
              </li>
              <li>
                Each question has <strong className="text-slate-900">{isStrictBpscExam ? "5 options (A–E)" : "4 options"}</strong> out of which only one is correct.{isStrictBpscExam ? " Selecting Option (E) — Not Attempted / प्रयास नहीं किया carries 0 negative marks, whereas leaving a question blank attracts negative marking." : ""}
              </li>
              <li>
                You have to finish the test in <strong className="text-slate-900">{instrDurationMins} minutes</strong>.
              </li>
              <li>
                You will be awarded <strong className="text-slate-900">{instrMarksPerQ} {instrMarksPerQ === 1 ? "mark" : "marks"}</strong> for each correct answer.
              </li>
              <li>{instrNegText}</li>
              {languageMode === "bilingual" && (
                <li>
                  You can switch between <strong className="text-slate-900">English</strong> and <strong className="text-slate-900">हिन्दी</strong> anytime during the test.
                </li>
              )}
              <li>
                Make sure that you complete the test before you submit. You can pause and resume the test anytime from the top timer bar.
              </li>
              <li>
                I have read all the instructions carefully and understood them. I agree to follow fair examination conduct on Eternal Civil Academy.
              </li>
            </ul>
          </div>
        </main>

        {/* Sticky Bottom Language Dropdown + Agree and Continue Button */}
        <footer className="eca-cbt-footer bg-white border-t border-slate-200 px-4 sm:px-6 pt-3.5 pb-4 sm:pb-5 shrink-0 shadow-[0_-4px_14px_rgba(0,0,0,0.06)]">
          <div className="max-w-2xl md:max-w-4xl lg:max-w-5xl xl:max-w-6xl mx-auto space-y-3">
            {languageMode === "bilingual" ? (
              <div className="relative">
                <select
                  value={selectedStartLang}
                  onChange={(e) => {
                    const v = e.target.value as "" | "en" | "hi";
                    setSelectedStartLang(v);
                    if (v) setLangWarnMsg("");
                  }}
                  aria-label="Select language"
                  className={`eca-cbt-prestart-select w-full appearance-none rounded-xl border-[1.5px] px-4 py-3 pr-10 text-sm font-bold bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 transition ${
                    langWarnMsg ? "border-[#E60000] ring-2 ring-[#E60000]/30" : "border-slate-300"
                  }`}
                >
                  <option value="">Select language</option>
                  <option value="en">English</option>
                  <option value="hi">हिन्दी</option>
                </select>
                <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
              </div>
            ) : (
              <div className="text-xs font-bold text-slate-600 px-1">
                Language: <span className="text-slate-900">{languageMode === "hi_only" ? "हिन्दी" : "English"}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 px-1">
              <span className="text-[11px] font-bold text-slate-500">Reading Comfort</span>
              <button
                type="button"
                onClick={togglePaperTexture}
                aria-pressed={paperTexture}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold border transition ${
                  paperTexture
                    ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Paper Mode: {paperTexture ? "ON" : "OFF"}</span>
              </button>
            </div>

            {langWarnMsg && (
              <p className="text-xs font-extrabold text-[#E60000] px-1">{langWarnMsg}</p>
            )}

            <button
              type="button"
              onClick={() => {
                if (!effectiveStartLang) {
                  setLangWarnMsg("Please select your Default Language (English or हिन्दी) to start.");
                  return;
                }
                setAndPersistLang(effectiveStartLang);
                setPreStartMode("started");
              }}
              className="w-full py-3.5 rounded-xl bg-[#4A89F3] hover:bg-[#3B78E7] text-white text-sm sm:text-base font-extrabold shadow-md transition"
            >
              Agree and Continue
            </button>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className={`eca-cbt-shell ${fontScaleClass} ${paperTexture ? "eca-paper-texture" : ""} fixed inset-0 z-[9999] bg-slate-50 flex flex-col h-[100dvh] w-full overflow-hidden`}>
      {/* 1. Compact App Top Bar: Test Title + HH:MM:SS Timer | Pause, Submit, 3-Dots Palette (Far-Right Corner) */}
      <header className="eca-cbt-header bg-[#0B1B3D] text-white border-b border-slate-700/70 px-3 sm:px-5 lg:px-6 py-2.5 lg:h-[58px] flex items-center justify-between gap-2 lg:gap-4 shrink-0 shadow-xs relative z-[10001]">
        <div className="min-w-0 flex-1 lg:flex lg:items-center lg:gap-4">
          <h1 className="text-xs sm:text-sm lg:text-[15px] font-extrabold text-white truncate leading-tight">
            {formatCbtSubjectTitle(testTitle, lang)}
          </h1>
          <button
            type="button"
            onClick={() => setConfirmModal("pause")}
            title="Pause Test"
            aria-label="Pause Test"
            className="inline-flex items-center gap-1.5 text-[13px] sm:text-sm font-black text-white hover:text-slate-100 tracking-wide tabular-nums mt-0.5 lg:mt-0 py-0.5 lg:py-1 pr-1.5 lg:px-3 -ml-0.5 lg:ml-0 rounded-md lg:rounded-lg lg:bg-white/10 lg:border lg:border-white/20 hover:bg-white/15 transition shrink-0"
          >
            <span className="inline-flex items-center justify-center w-[21px] h-[21px] rounded-full border-[1.75px] border-white/95 bg-white/15 shrink-0">
              <EcaCrispPauseIcon />
            </span>
            <span ref={headerTimerRef} className="font-black text-white">{formatTime(timeLeft)}</span>
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0 self-end lg:self-center translate-y-[2px] lg:translate-y-0">
          <button
            type="button"
            onClick={toggleExamFullscreen}
            aria-label={isFullscreen ? "Exit Fullscreen" : "Fullscreen Exam Mode"}
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Exam Mode (Shortcuts: 1-4/A-D, ← →, M, S)"}
            className="hidden sm:inline-flex items-center justify-center p-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white transition"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <div className="inline-flex items-center rounded-lg border border-white/25 bg-white/10 overflow-hidden" title="Adjust Font Size">
            <button
              type="button"
              disabled={cbtFontScale === 0}
              onClick={() => stepFontScale(-1)}
              aria-label="Decrease font size"
              className="px-1.5 sm:px-2 py-1 sm:py-1.5 text-[10px] sm:text-[11px] font-extrabold text-white hover:bg-white/20 disabled:opacity-35 transition"
            >
              A-
            </button>
            <span className="w-px h-3.5 bg-white/25" />
            <button
              type="button"
              disabled={cbtFontScale === 2}
              onClick={() => stepFontScale(1)}
              aria-label="Increase font size"
              className="px-1.5 sm:px-2 py-1 sm:py-1.5 text-[10px] sm:text-[11px] font-extrabold text-white hover:bg-white/20 disabled:opacity-35 transition"
            >
              A+
            </button>
          </div>
          <button
            type="button"
            onClick={() => setConfirmModal("pause")}
            className="bg-white/10 hover:bg-white/20 border border-white/25 text-white text-[10px] sm:text-xs font-bold px-2 sm:px-3.5 py-1.5 sm:py-2 rounded-lg transition whitespace-nowrap"
          >
            Pause / Exit
          </button>
          <button
            type="button"
            onClick={() => setConfirmModal("submit")}
            className="bg-[#C81E1E] hover:bg-[#B01818] text-white text-[10px] sm:text-xs font-bold px-2 sm:px-3.5 py-1.5 sm:py-2 rounded-lg transition whitespace-nowrap"
          >
            Submit
          </button>
          {/* Far-Right Corner Question Palette Button: Clean Three-Lines ONLY */}
          <button
            type="button"
            onClick={() => setShowPaletteDrawer((v) => !v)}
            aria-label="Open Question Palette"
            title="Question Palette"
            className="p-1.5 sm:p-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white transition inline-flex items-center justify-center"
          >
            <Menu className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
          </button>
        </div>
      </header>

      {/* 1-Tap Direct Resume Toast (2.4s calm pill) */}
      {resumeToastMsg && (
        <div className="pointer-events-none fixed top-[64px] left-1/2 -translate-x-1/2 z-[10012] eca-cbt-modal-card">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#0E1B36]/95 text-white text-[11px] sm:text-xs font-extrabold shadow-lg border border-sky-400/35 whitespace-nowrap">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            <span>{resumeToastMsg}</span>
          </div>
        </div>
      )}

      {/* 2. Question Meta Strip: [Q Circle | Timer | Save + Report] -- [ECA Logo] -- [Translate | Theme] */}
      <div className={`eca-cbt-strip bg-white border-b border-slate-200 px-2.5 sm:px-5 lg:px-6 py-2 flex items-center justify-between gap-1 sm:gap-2 shrink-0 transition-[padding] duration-200 ${showPaletteDrawer ? "lg:pr-[340px]" : ""}`}>
        {/* Left: Question Number Circle + Per-Question Timer + Compact Save & Report Pair */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <span
            title={isCurrentAttempted ? "Attempted" : "Not Attempted"}
            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-[11px] sm:text-sm font-extrabold border-2 transition ${
              isCurrentAttempted
                ? "bg-[#1D4ED8] border-[#1D4ED8] dark:bg-[#2563EB] dark:border-[#38BDF8] text-white shadow-xs"
                : "bg-slate-100 border-slate-300 text-[#0B1B3D]"
            }`}
          >
            {getDisplayQNo(currentIdx)}
          </span>

          <span className="h-3.5 w-px bg-slate-300/70" />

          <div
            title="Time spent on this question"
            className="inline-flex items-center gap-0.5 sm:gap-1 text-[11px] sm:text-xs font-mono font-bold text-slate-600"
          >
            <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 opacity-80 shrink-0" />
            <span ref={qTimerRef}>{formatMinSec(questionTimesRef.current[currentQ.id] ?? currentQSec)}</span>
          </div>

          <div className="inline-flex items-center gap-0.5 sm:gap-1 -ml-0.5 sm:ml-0">
            <button
              type="button"
              onClick={() => toggleSaveQuestion(currentQ.id)}
              aria-label={isCurrentSaved ? "Remove Saved Question" : "Save Question"}
              title={isCurrentSaved ? "Saved Question" : "Save Question"}
              className={`p-1 sm:p-1.5 rounded-lg border transition ${
                isCurrentSaved
                  ? "bg-amber-50 border-amber-400 text-amber-600"
                  : "border-transparent text-slate-500 hover:bg-slate-100 hover:text-[#0B1B3D]"
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isCurrentSaved ? "fill-amber-500 text-amber-500" : ""}`} />
            </button>

            <button
              type="button"
              onClick={() => {
                setReportReason("Wrong Answer Key");
                setReportNote("");
                setReportModalOpen(true);
              }}
              aria-label="Report Question or Doubt"
              title="Report Question / Doubt"
              className="p-1 sm:p-1.5 rounded-lg border border-transparent text-slate-500 hover:bg-red-50 hover:text-[#DC2626] transition"
            >
              <AlertTriangle className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Center: Cleanly Centered Eternal Civil Academy Brand Emblem (zero overlap with Report or Translate icon) */}
        <div className="flex items-center justify-center min-w-0 px-1 sm:px-2 shrink overflow-hidden">
          <EcaCbtBrandLogo />
        </div>

        {/* Right: Language Icon Dropdown + Homepage Dark/Light Mode Toggle */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {isRoAroFullLength && (
            <span
              className={`hidden sm:inline-flex items-center px-2 py-1 rounded-lg text-[10px] font-extrabold border whitespace-nowrap ${
                activeRoAroPart === 2
                  ? "bg-amber-50 border-amber-300 text-amber-900"
                  : "bg-blue-50 border-blue-200 text-[#0B1B3D]"
              }`}
            >
              {activeRoAroPart === 2 ? "भाग 2 • सामान्य हिंदी" : "भाग 1 • सामान्य अध्ययन"}
            </span>
          )}

          {isRoAroFullLength && activeRoAroPart === 2 ? (
            <span
              title="भाग 2 (सामान्य हिंदी) केवल हिंदी में उपलब्ध है"
              className="inline-flex items-center gap-1 bg-amber-50 border border-amber-300 text-amber-900 px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-extrabold whitespace-nowrap"
            >
              हिं • केवल हिंदी
            </span>
          ) : languageMode === "bilingual" && (
            <div className="relative" ref={langMenuRef}>
              <button
                type="button"
                onClick={() => setShowLangMenu((v) => !v)}
                aria-label="Change Question Language"
                title="Change Question Language"
                className="inline-flex items-center gap-0.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[#0B1B3D] px-1.5 sm:px-2 py-1 sm:py-1.5 rounded-lg text-xs font-extrabold transition"
              >
                <EcaTranslateIcon className="w-[18px] h-[18px]" />
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>
              {showLangMenu && (
                <div className="eca-cbt-lang-menu absolute right-0 mt-1.5 w-40 bg-white border border-slate-200 rounded-xl shadow-lg py-1 z-[10002]">
                  {AVAILABLE_LANGUAGES.map((item) => {
                    const active = lang === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => {
                          setAndPersistLang(item.code);
                          setShowLangMenu(false);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs font-extrabold flex items-center justify-between transition ${
                          active ? "bg-blue-50 text-[#0B1B3D]" : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <span>{item.label}</span>
                        {active && <Check className="w-3.5 h-3.5 text-[#E60000]" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <DarkModeToggle />
        </div>
      </div>

      {/* 3. Main Scrollable Exam Question & Options Area (Real Book-Page Continuous 2-Page Swipe) */}
      {(() => {
        const renderLivePage = (targetIdx: number, interactive: boolean) => {
          const pageQ = questions[targetIdx];
          if (!pageQ) return null;
          const pageLang: "en" | "hi" = isRoAroFullLength && targetIdx >= 140 ? "hi" : lang;
          const pageText = pageLang === "hi" ? (pageQ.questionHi || pageQ.questionEn) : (pageQ.questionEn || pageQ.questionHi);
          const pageOpts = pageLang === "hi" ? (pageQ.optionsHi || pageQ.optionsEn) : (pageQ.optionsEn || pageQ.optionsHi);
          return (
            <div className="eca-cbt-card max-w-4xl lg:max-w-none mx-auto bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 lg:p-8 xl:p-10 shadow-xs">
              <div className="eca-q-stem text-base sm:text-lg lg:text-[19px] font-normal text-slate-900 leading-relaxed lg:leading-[1.8]">
                {renderExamStem(pageText)}
              </div>

              <div className="mt-5 lg:mt-6 space-y-2.5 sm:space-y-3 lg:space-y-3.5">
                {optionKeys.map((opt) => {
                  const selected = answers[pageQ.id] === opt;
                  return (
                    <button
                      key={`${pageQ.id}-${opt}`}
                      type="button"
                      disabled={!interactive}
                      onClick={(e) => {
                        if (!interactive) return;
                        e.currentTarget.blur();
                        ecaHaptic(8);
                        setAnswers((prev) => {
                          if (prev[pageQ.id] === opt) {
                            const copy = { ...prev };
                            delete copy[pageQ.id];
                            return copy;
                          }
                          return { ...prev, [pageQ.id]: opt };
                        });
                      }}
                      className={`w-full text-left p-3.5 lg:p-4 rounded-xl border-[1.5px] flex items-start gap-3 lg:gap-4 transition duration-150 active:scale-[0.988] ${
                        selected
                          ? "eca-cbt-opt-selected border-[#14347A] bg-blue-50/80 font-bold shadow-xs"
                          : "eca-cbt-opt border-slate-200 hover:border-slate-300 lg:hover:border-[#14347A]/50 lg:hover:bg-slate-50/80 bg-white"
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5 transition ${
                          selected
                            ? "eca-cbt-opt-badge-selected bg-[#14347A] text-white"
                            : "eca-cbt-opt-badge bg-slate-100 text-slate-700"
                        }`}
                      >
                        {opt}
                      </span>
                      <span className="eca-q-opt-text text-sm sm:text-base lg:text-[16.5px] leading-snug lg:leading-relaxed">
                        {renderInlineBold(
                          pageOpts[opt] || (opt === "E" ? (lang === "hi" ? "प्रयास नहीं किया" : "Not Attempted") : "")
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        };

        return (
          <CbtSwipeDeck
            currentIndex={currentIdx}
            totalCount={questions.length}
            onIndexChange={(idx) => navigateLiveIdx(idx)}
            onPullRefresh={handleRefreshCurrentQuestion}
            className={`flex-1 min-h-0 transition-[padding] duration-200 ${showPaletteDrawer ? "md:pr-[340px]" : ""}`}
            pageClassName="px-3 sm:px-6 pt-2.5 pb-4 sm:pt-3 sm:pb-5"
            prevPage={currentIdx > 0 ? renderLivePage(currentIdx - 1, false) : null}
            nextPage={currentIdx < questions.length - 1 ? renderLivePage(currentIdx + 1, false) : null}
          >
            {renderLivePage(currentIdx, true)}
          </CbtSwipeDeck>
        );
      })()}

      {/* 4. Single-Row Premium Bottom Bar: ONLY 3 Bold, Clean Outlined Buttons (Mark Review | Previous | Save & Next) — NO Clear Button */}
      <footer className={`eca-cbt-footer bg-white border-t border-slate-200 shrink-0 shadow-[0_-2px_10px_rgba(0,0,0,0.05)] transition-[padding] duration-200 ${showPaletteDrawer ? "md:pr-[328px]" : ""}`}>
        <div className="max-w-4xl lg:max-w-none mx-auto px-3 sm:px-6 py-2.5 sm:py-3 grid grid-cols-3 lg:flex lg:items-center lg:justify-between gap-2 sm:gap-3">
          <div className="contents lg:flex lg:items-center lg:gap-4 min-w-0">
            <button
              type="button"
              onClick={() => {
                ecaHaptic(8);
                setMarkedReview((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }));
              }}
              className={`w-full lg:w-auto lg:min-w-[132px] shrink-0 whitespace-nowrap py-2.5 sm:py-3 lg:py-2.5 px-2 sm:px-4 lg:px-5 rounded-xl text-xs sm:text-sm font-extrabold border-[1.5px] flex items-center justify-center gap-1.5 transition duration-150 active:scale-[0.97] ${
                markedReview[currentQ.id]
                  ? "eca-cbt-btn-active border-[#0B1B3D] bg-[#0B1B3D] text-white"
                  : "eca-cbt-btn border-slate-400 bg-white text-[#0B1B3D] hover:bg-slate-50"
              }`}
            >
              <Flag className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Mark Review</span>
            </button>
            <span className="hidden 2xl:inline-flex items-center text-[11px] font-semibold text-slate-400 select-none truncate">
              Shortcuts: A–D / 1–4 Select • ← → Navigate • M Mark
            </span>
          </div>

          <div className="contents lg:flex lg:items-center lg:gap-3 shrink-0">
            <button
              type="button"
              disabled={currentIdx === 0}
              onClick={() => navigateLiveIdx(currentIdx - 1)}
              className="eca-cbt-btn w-full lg:w-auto lg:min-w-[112px] shrink-0 whitespace-nowrap py-2.5 sm:py-3 lg:py-2.5 px-2 sm:px-4 lg:px-5 rounded-xl text-xs sm:text-sm font-extrabold border-[1.5px] border-slate-400 bg-white text-[#0B1B3D] hover:bg-slate-50 disabled:opacity-40 transition duration-150 active:scale-[0.97]"
            >
              Previous
            </button>

            {currentIdx < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => {
                  ecaHaptic(6);
                  navigateLiveIdx(currentIdx + 1);
                }}
                className="eca-cbt-btn eca-cbt-btn-primary w-full lg:w-auto lg:min-w-[144px] shrink-0 whitespace-nowrap py-2.5 sm:py-3 lg:py-2.5 px-2 sm:px-4 lg:px-6 rounded-xl text-xs sm:text-sm font-extrabold border-[1.5px] border-[#0B1B3D] bg-white text-[#0B1B3D] hover:bg-slate-50 transition duration-150 active:scale-[0.97]"
              >
                Save &amp; Next
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmModal("submit")}
                className="eca-cbt-btn eca-cbt-btn-primary w-full lg:w-auto lg:min-w-[155px] shrink-0 whitespace-nowrap py-2.5 sm:py-3 lg:py-2.5 px-2 sm:px-4 lg:px-6 rounded-xl text-xs sm:text-sm font-extrabold border-[1.5px] border-[#0B1B3D] bg-white text-[#0B1B3D] hover:bg-slate-50 flex items-center justify-center gap-1 transition"
              >
                <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Finish &amp; Submit</span>
              </button>
            )}
          </div>
        </div>
        {/* Subtle Bottom Breathing Strip above phone navigation bar */}
        <div className="eca-cbt-footer-strip lg:hidden bg-slate-100 border-t border-slate-200 h-3 sm:h-3.5 pb-[env(safe-area-inset-bottom)]" />
      </footer>

      {/* #10 Shutter-Style Slide-In Question Palette (Smooth Right Slide + Swipe-Right-Anywhere to Close) */}
      <div
        aria-hidden={!showPaletteDrawer}
        className={`fixed inset-0 lg:top-[58px] z-[10000] flex justify-end transition-opacity duration-200 ${
          showPaletteDrawer ? "pointer-events-auto md:pointer-events-none" : "pointer-events-none"
        }`}
      >
        {/* Mobile dim backdrop (fades smoothly with open/close & swipe-drag) */}
        <div
          ref={paletteBackdropRef}
          onClick={() => setShowPaletteDrawer(false)}
          className={`absolute inset-0 bg-black/20 md:hidden transition-opacity duration-200 ${
            showPaletteDrawer ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
        />
        <div
          ref={palettePanelRef}
          onTouchStart={handlePaletteTouchStart}
          onTouchMove={handlePaletteTouchMove}
          onTouchEnd={handlePaletteTouchEnd}
          onTouchCancel={handlePaletteTouchEnd}
          onClick={(e) => e.stopPropagation()}
          className={`eca-cbt-drawer relative z-10 w-1/2 min-w-[215px] max-w-[320px] md:w-[320px] bg-white h-full shadow-2xl lg:shadow-none flex flex-col border-l border-slate-200 will-change-transform transition-transform duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            showPaletteDrawer ? "translate-x-0 pointer-events-auto" : "translate-x-full pointer-events-none"
          }`}
        >
          <div className="eca-cbt-header bg-[#0B1B3D] text-white px-3.5 py-3 flex items-center justify-between gap-2 select-none">
            <div className="min-w-0">
              <h2 className="font-extrabold text-xs sm:text-sm truncate">Question Palette</h2>
              <div className="text-[10px] sm:text-[11px] text-slate-300 font-semibold mt-0.5">
                Ans: {answeredCount} • Rev: {markedCount} • Left: {leftCount}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPaletteDrawer(false)}
              aria-label="Close Question Palette"
              title="Close"
              className="inline-flex items-center justify-center w-8 h-8 bg-white/20 hover:bg-white/30 border border-white/25 text-white rounded-lg shrink-0 transition"
            >
              <X className="w-4 h-4 text-white stroke-[2.5]" />
            </button>
          </div>

          <div className="eca-cbt-strip px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2.5 text-[10px] font-bold text-slate-700">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-[#0284C7] inline-block" /> Answered</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-purple-600 inline-block" /> Review</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-slate-300 inline-block" /> Left</span>
          </div>

          {isRoAroFullLength && (
            <div className="grid grid-cols-2 gap-1.5 p-2 bg-slate-100 border-b border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setRoAroPaletteTab(1);
                  if (currentIdx >= 140) setCurrentIdx(0);
                }}
                className={`px-2 py-1.5 rounded-lg text-[10px] font-extrabold transition border ${
                  roAroPaletteTab === 1
                    ? "bg-[#0B1B3D] text-white border-[#0B1B3D] shadow-xs"
                    : "bg-white text-[#0B1B3D] border-slate-300 hover:bg-slate-50"
                }`}
              >
                <div>भाग 1: GS</div>
                <div className="opacity-80 font-bold">{roAroPart1Answered}/140</div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setRoAroPaletteTab(2);
                  if (currentIdx < 140) navigateLiveIdx(140);
                }}
                className={`px-2 py-1.5 rounded-lg text-[10px] font-extrabold transition border ${
                  roAroPaletteTab === 2
                    ? "bg-amber-600 text-white border-amber-600 shadow-xs"
                    : "bg-white text-amber-900 border-amber-300 hover:bg-amber-50"
                }`}
              >
                <div>भाग 2: हिंदी</div>
                <div className="opacity-80 font-bold">{roAroPart2Answered}/60</div>
              </button>
            </div>
          )}

          <div className="p-3 overflow-y-auto flex-1 touch-pan-y">
            <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
              {questions.map((q, idx) => {
                if (isRoAroFullLength) {
                  if (roAroPaletteTab === 1 && idx >= 140) return null;
                  if (roAroPaletteTab === 2 && idx < 140) return null;
                }
                const isAns = !!answers[q.id];
                const isRev = !!markedReview[q.id];
                let bg = "bg-slate-100 text-slate-700 hover:bg-slate-200";
                if (isRev) bg = "bg-purple-600 text-white";
                else if (isAns) bg = "bg-[#0284C7] text-white";
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => navigateLiveIdx(idx)}
                    className={`h-9 rounded-lg text-xs font-extrabold transition ${bg} ${
                      idx === currentIdx ? "eca-palette-active-ring" : ""
                    }`}
                  >
                    {getDisplayQNo(idx)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3 border-t border-slate-200 flex gap-2">
            <button
              type="button"
              onClick={() => {
                setShowPaletteDrawer(false);
                setConfirmModal("pause");
              }}
              className="eca-cbt-btn flex-1 border border-slate-400 bg-white text-[#0B1B3D] text-xs font-extrabold py-2 rounded-lg"
            >
              Pause
            </button>
            <button
              type="button"
              onClick={() => {
                setShowPaletteDrawer(false);
                setConfirmModal("submit");
              }}
              className="flex-1 bg-[#C81E1E] hover:bg-[#B01818] text-white text-xs font-extrabold py-2 rounded-lg"
            >
              Submit
            </button>
          </div>
        </div>
      </div>

      {/* #13 Strictly BPSC-Only Unattempted Negative Marking Warning Modal */}
      {showBpscSkipWarning && isStrictBpscExam && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[10002] bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setShowBpscSkipWarning(false)}
        >
          <div
            className="eca-cbt-card bg-white rounded-2xl border-2 border-[#C23B3B]/40 shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-red-50 border border-red-200 text-[#C23B3B] shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-extrabold text-[#0B1B3D] leading-snug">
                  {lang === "hi"
                    ? "BPSC नेगेटिव मार्किंग चेतावनी"
                    : "BPSC Negative Marking Warning"}
                </h3>
                <p className="text-[11px] font-bold text-[#C23B3B] mt-0.5">
                  {lang === "hi"
                    ? "BPSC Negative Marking Alert"
                    : "BPSC नेगेटिव मार्किंग अलर्ट"}
                </p>
              </div>
            </div>

            <div className="space-y-2 text-xs sm:text-[13px] leading-relaxed text-slate-700 font-medium">
              {lang === "hi" ? (
                <>
                  <p>
                    आपने <strong className="text-slate-900">2 से अधिक प्रश्न</strong> बिना कोई विकल्प चुने छोड़ दिए हैं। BPSC परीक्षा पैटर्न में किसी प्रश्न को बिना विकल्प चुने (या विकल्प <strong className="text-slate-900">E — प्रयास नहीं किया</strong> चुने बिना) छोड़ने पर भी <strong className="text-[#C23B3B]">नेगेटिव मार्किंग (Negative Marking)</strong> लागू होती है।
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Note: Leaving questions unattempted without selecting an option (including Option E) attracts negative marking in BPSC.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    You have moved past <strong className="text-slate-900">more than 2 questions</strong> without selecting any option. Under the BPSC exam pattern, leaving a question unattempted without marking an option (including <strong className="text-slate-900">Option E — Not Attempted</strong>) counts as <strong className="text-[#C23B3B]">Negative Marking</strong>.
                  </p>
                  <p className="text-[11px] text-slate-500">
                    नोट: BPSC पैटर्न में बिना कोई विकल्प (या विकल्प E) चुने प्रश्न छोड़ने पर नेगेटिव मार्किंग लागू होती है।
                  </p>
                </>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowBpscSkipWarning(false);
                  setCurrentIdx((i) => Math.max(0, i - 1));
                }}
                className="eca-cbt-btn w-full border border-slate-300 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs sm:text-sm font-extrabold py-2.5 rounded-xl transition"
              >
                {lang === "hi" ? "पिछले प्रश्न पर जाएँ" : "Previous Q"}
              </button>
              <button
                type="button"
                onClick={() => setShowBpscSkipWarning(false)}
                className="w-full bg-[#C23B3B] hover:bg-[#A83232] text-white text-xs sm:text-sm font-extrabold py-2.5 rounded-xl shadow-xs transition"
              >
                {lang === "hi" ? "समझ गया" : "I Understand"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RO/ARO Full-Length Part 1 (GS) -> Part 2 (General Hindi) Transition Modal */}
      {isRoAroFullLength && showRoAroPart2Modal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[10003] bg-black/60 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setShowRoAroPart2Modal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-amber-300 shadow-2xl max-w-sm w-full p-5 sm:p-6 space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="inline-flex items-center px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-[11px] font-extrabold">
              RO / ARO फुल लेंथ टेस्ट
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-extrabold text-[#0B1B3D]">
                भाग 1 पूर्ण हुआ • अब भाग 2
              </h3>
              <p className="text-xs font-medium text-slate-600 leading-relaxed">
                सामान्य अध्ययन (1–140 प्रश्न) समाप्त। अब आप <strong>भाग 2: सामान्य हिंदी (1–60 प्रश्न)</strong> में प्रवेश कर रहे हैं — यह भाग <strong>केवल हिंदी</strong> में है।
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div>
                <div className="font-extrabold text-[#0284C7] text-base">{roAroPart1Answered}</div>
                <div className="text-[10px] font-bold text-slate-500">हल किए</div>
              </div>
              <div>
                <div className="font-extrabold text-purple-700 text-base">{roAroPart1Review}</div>
                <div className="text-[10px] font-bold text-slate-500">रिव्यू</div>
              </div>
              <div>
                <div className="font-extrabold text-slate-700 text-base">{Math.max(0, 140 - roAroPart1Answered)}</div>
                <div className="text-[10px] font-bold text-slate-500">छूटे हुए</div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowRoAroPart2Modal(false);
                  setRoAroPaletteTab(1);
                  setCurrentIdx(139);
                }}
                className="flex-1 py-2.5 px-3 rounded-xl border border-slate-300 bg-white text-[#0B1B3D] text-xs font-extrabold hover:bg-slate-50 transition"
              >
                ← भाग 1 देखें
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowRoAroPart2Modal(false);
                  setRoAroPaletteTab(2);
                  setCurrentIdx(140);
                }}
                className="flex-1 py-2.5 px-3 rounded-xl bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold transition"
              >
                भाग 2 शुरू करें →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Simple Submit & Pause Summary Modal (Navy in Light Mode, Crisp White in Dark Mode) */}
      {confirmModal && (() => {
        const isSubmitModal = confirmModal === "submit";
        let skippedCount = 0;
        visitedIdsRef.current.forEach((qId) => {
          if (!answers[qId]) skippedCount += 1;
        });
        const unattemptedCount = Math.max(0, displayTotalQ - answeredCount);
        const rows: Array<{ label: string; value: string | number; mono?: boolean }> = [
          { label: "Attempted", value: answeredCount },
          { label: "Unattempted", value: unattemptedCount },
          { label: "Marked for Review", value: markedCount },
          { label: "Skipped", value: skippedCount },
          { label: "Time Left", value: formatTime(timeLeft), mono: true },
        ];
        return (
          <div
            role="dialog"
            aria-modal="true"
            className="eca-cbt-modal-backdrop fixed inset-0 z-[10001] bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
            onClick={() => setConfirmModal(null)}
          >
            <div
              className="eca-simple-confirm-modal eca-cbt-modal-card rounded-2xl border shadow-2xl max-w-sm w-full p-5 sm:p-6 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="text-center space-y-1">
                <h3 className="eca-simple-confirm-title text-lg font-extrabold tracking-tight">
                  {isSubmitModal ? "Submit Test?" : "Pause Test?"}
                </h3>
                <p className="eca-simple-confirm-sub text-xs font-medium">
                  {isSubmitModal
                    ? "Review your summary before final submission."
                    : "Your answers and remaining time will be saved."}
                </p>
              </div>

              <div className="eca-simple-confirm-list rounded-xl border overflow-hidden divide-y">
                {rows.map((row) => (
                  <div
                    key={row.label}
                    className="eca-simple-confirm-row flex items-center justify-between px-4 py-2.5 text-xs sm:text-sm"
                  >
                    <span className="eca-simple-confirm-label font-semibold">{row.label}</span>
                    <span className={`eca-simple-confirm-val font-extrabold tabular-nums ${row.mono ? "font-mono" : ""}`}>
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>

              {!isSubmitModal && (
                <div className="eca-simple-confirm-list rounded-xl border px-3.5 py-2 flex items-center justify-between gap-2">
                  <span className="eca-simple-confirm-label text-xs font-bold inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 opacity-80" />
                    <span>Paper Mode</span>
                  </span>
                  <button
                    type="button"
                    onClick={togglePaperTexture}
                    aria-pressed={paperTexture}
                    className={`px-3 py-1 rounded-lg text-[11px] font-extrabold border-[1.5px] transition active:scale-[0.98] ${
                      paperTexture ? "eca-simple-confirm-primary" : "eca-simple-confirm-cancel"
                    }`}
                  >
                    {paperTexture ? "ON" : "OFF"}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmModal(null)}
                  className="eca-simple-confirm-cancel w-full border-[1.5px] text-sm font-extrabold py-2.5 rounded-xl transition duration-150 active:scale-[0.98]"
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={isSubmitModal ? handleSubmitFinal : handlePauseAndExit}
                  className="eca-simple-confirm-primary w-full border-[1.5px] text-sm font-extrabold py-2.5 rounded-xl shadow-xs transition duration-150 active:scale-[0.98]"
                >
                  {isSubmitModal ? "Yes, Submit" : "Yes, Pause"}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* Unified Simple Resume Test Summary Modal overlaid directly on the exact paused question (NO website footer behind) */}
      {preStartMode === "resume" && (() => {
        const resumeAttempted = Object.keys(answers).length;
        const resumeMarked = Object.values(markedReview).filter(Boolean).length;
        const resumeUnattempted = Math.max(0, displayTotalQ - resumeAttempted);
        let resumeSkipped = 0;
        questions.forEach((q, idx) => {
          if (answers[q.id]) return;
          if (visitedIdsRef.current.has(q.id) || (questionTimes[q.id] || 0) > 0 || idx < currentIdx) {
            resumeSkipped += 1;
          }
        });

        const resumeRows: Array<{ label: string; value: string | number; mono?: boolean }> = [
          { label: "Attempted", value: resumeAttempted },
          { label: "Unattempted", value: resumeUnattempted },
          { label: "Marked for Review", value: resumeMarked },
          { label: "Skipped", value: resumeSkipped },
          { label: "Time Left", value: formatTime(timeLeft), mono: true },
        ];

        return (
          <div
            role="dialog"
            aria-modal="true"
            className="eca-cbt-resume-backdrop fixed inset-0 z-[10020] bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4 h-[100dvh] w-full"
          >
            <div className="eca-simple-confirm-modal eca-cbt-modal-card rounded-2xl border shadow-2xl max-w-sm w-full p-5 sm:p-6 space-y-4">
              <div className="text-center space-y-1">
                <h2 className="eca-simple-confirm-title text-lg font-extrabold tracking-tight">
                  Resume Test?
                </h2>
                <p className="eca-simple-confirm-sub text-xs font-medium">
                  Continue from where you paused.
                </p>
              </div>

              <div className="eca-simple-confirm-list rounded-xl border overflow-hidden divide-y">
                {resumeRows.map((row) => (
                  <div
                    key={row.label}
                    className="eca-simple-confirm-row flex items-center justify-between px-4 py-2.5 text-xs sm:text-sm"
                  >
                    <span className="eca-simple-confirm-label font-semibold">{row.label}</span>
                    <span className={`eca-simple-confirm-val font-extrabold tabular-nums ${row.mono ? "font-mono" : ""}`}>
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>

              <div className="eca-simple-confirm-list rounded-xl border px-3.5 py-2 flex items-center justify-between gap-2">
                <span className="eca-simple-confirm-label text-xs font-bold inline-flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 opacity-80" />
                  <span>Paper Mode</span>
                </span>
                <button
                  type="button"
                  onClick={togglePaperTexture}
                  aria-pressed={paperTexture}
                  className={`px-3 py-1 rounded-lg text-[11px] font-extrabold border-[1.5px] transition active:scale-[0.98] ${
                    paperTexture ? "eca-simple-confirm-primary" : "eca-simple-confirm-cancel"
                  }`}
                >
                  {paperTexture ? "ON" : "OFF"}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleReturnToSeriesWithoutSaving}
                  className="eca-simple-confirm-cancel w-full border-[1.5px] text-sm font-extrabold py-2.5 rounded-xl transition duration-150 active:scale-[0.98]"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => {
                    ecaHaptic(8);
                    setPreStartMode("started");
                  }}
                  className="eca-simple-confirm-primary w-full border-[1.5px] text-sm font-extrabold py-2.5 rounded-xl shadow-xs transition duration-150 active:scale-[0.98]"
                >
                  Resume Test
                </button>
              </div>

              <div className="pt-0.5 text-center">
                <button
                  type="button"
                  onClick={() => {
                    clearPausedState();
                    setAnswers({});
                    setMarkedReview({});
                    setQuestionTimes({});
                    questionTimesRef.current = {};
                    visitedIdsRef.current.clear();
                    setCurrentIdx(0);
                    prevLiveIdxRef.current = 0;
                    bpscSkippedIdsRef.current.clear();
                    bpscWarnShownRef.current = false;
                    setShowBpscSkipWarning(false);
                    const freshDur = quizDurationSec > 0 ? quizDurationSec : Math.max(600, questions.length * 60);
                    setTimeLeft(freshDur);
                    timeLeftRef.current = freshDur;
                    setPreStartMode("instructions");
                  }}
                  className="eca-simple-confirm-sub inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-[11px] font-semibold underline-offset-2 hover:underline opacity-75 hover:opacity-100 transition"
                >
                  Start Fresh (Reset Progress)
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* Live Exam Question Report / Doubt Modal (v153 #7) */}
      {reportModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setReportModalOpen(false)}
          className="eca-cbt-modal-backdrop fixed inset-0 z-[10015] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="eca-cbt-card eca-cbt-modal-card bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#DC2626]" />
                <h3 className="text-sm font-extrabold text-[#0B1B3D]">
                  {isRoAroFullLength && activeRoAroPart === 2 ? `Report Question (भाग 2 - हिंदी) #${getDisplayQNo(currentIdx)}` : `Report Question #${getDisplayQNo(currentIdx)}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                aria-label="Close Report Modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {["Wrong Answer Key", "Typo / Translation Error", "Question Incomplete", "Explanation Doubt"].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReportReason(r)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                    reportReason === r
                      ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              placeholder="Add a brief note (optional)..."
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-[#0B1B3D]"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={reportBusy}
                onClick={async () => {
                  setReportBusy(true);
                  try {
                    const resp = await fetch("/api/question-reports", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        slug: getCbtSlugKey(),
                        testTitle: formatCbtSubjectTitle(testTitle, lang),
                        questionNo: getDisplayQNo(currentIdx),
                        questionId: currentQ.id,
                        questionPreview: (questionText || "").slice(0, 160),
                        reason: reportReason,
                        note: reportNote.trim(),
                        lang,
                      }),
                    });
                    if (!resp.ok) throw new Error("Report failed");
                    setReportModalOpen(false);
                    setReportToast("Report submitted — our academic team will review it.");
                    window.setTimeout(() => setReportToast(""), 3000);
                  } catch {
                    setReportToast("Could not submit report. Please try again.");
                    window.setTimeout(() => setReportToast(""), 3500);
                  } finally {
                    setReportBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-[#0B1B3D] text-white text-xs font-extrabold hover:bg-[#14347A] disabled:opacity-50"
              >
                {reportBusy ? "Submitting..." : "Submit Report"}
              </button>
            </div>
          </div>
        </div>
      )}

      {reportToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[10020] bg-[#0B1B3D] text-white text-xs font-bold px-4 py-2.5 rounded-xl shadow-lg">
          {reportToast}
        </div>
      )}

    </div>
  );
}
