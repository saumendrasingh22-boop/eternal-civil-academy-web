"use client";
import DeepShareButton from "@/components/DeepShareButton";
import { readInstantCache, writeInstantCache } from "@/lib/instantCache";
import { renderExamStem, renderExamExplanation } from "@/lib/examTextFormat";
import DarkModeToggle from "@/components/DarkModeToggle";
import EcaCbtBrandLogo from "@/components/EcaCbtBrandLogo";
import CbtSwipeDeck from "@/components/CbtSwipeDeck";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Trophy,
  XCircle,
  Menu,
  Flag,
  Pause,
  Languages,
  ChevronDown,
  Check,
} from "lucide-react";

interface DailyTestMeta {
  id: string;
  date: string;
  title: string;
  totalQuestions: number;
  jsonUrl: string;
  englishPdfUrl: string;
  hindiPdfUrl: string;
}

interface DailyQuestion {
  id: number;
  subject: string;
  questionEn: string;
  questionHi: string;
  optionsEn: { A: string; B: string; C: string; D: string };
  optionsHi: { A: string; B: string; C: string; D: string };
  correct: "A" | "B" | "C" | "D";
  explanationEn: string;
  explanationHi: string;
}

interface SavedAttempt {
  answers: Record<number, "A" | "B" | "C" | "D">;
  submitted: boolean;
  score: number;
  total: number;
}

const STORAGE_PREFIX = "eca_daily_25mcq_attempt_v1_";
const DEFAULT_DURATION_SEC = 20 * 60;

function fmtDate(iso: string): string {
  try {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return iso;
  }
}

function fmtTimer(sec: number): string {
  const s = Math.max(0, sec);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function renderInlineBold(text: string) {
  const parts = String(text || "").split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={i} className="font-extrabold text-[#0B1B3D]">
          {part.slice(2, -2).replace(/\*\*/g, "")}
        </strong>
      );
    }
    return <span key={i}>{part.replace(/\*\*/g, "")}</span>;
  });
}

function renderRichLines(text: string) {
  return String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, li) => (
      <div key={li} className="mb-1.5 last:mb-0">
        {renderInlineBold(line)}
      </div>
    ));
}

export default function HomeNcertQuizCard() {
  const router = useRouter();
  const [tests, setTests] = useState<DailyTestMeta[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedDate, setSelectedDate] = useState("");
  const [questions, setQuestions] = useState<DailyQuestion[]>([]);
  const [loadingQ, setLoadingQ] = useState(false);

  const [lang, setLang] = useState<"en" | "hi">("hi");
  const [isExpanded, setIsExpanded] = useState(false);
  const [started, setStarted] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(DEFAULT_DURATION_SEC);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<number, "A" | "B" | "C" | "D">>({});
  const [submitted, setSubmitted] = useState(false);
  const [filter, setFilter] = useState<"all" | "mistakes">("all");
  const [savedScores, setSavedScores] = useState<Record<string, { score: number; total: number }>>({});
  const [showExitModal, setShowExitModal] = useState(false);
  const [showPaletteDrawer, setShowPaletteDrawer] = useState(false);
  const [markedReview, setMarkedReview] = useState<Record<number, boolean>>({});
  const [showLangMenu, setShowLangMenu] = useState(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const [cbtFontScale, setCbtFontScale] = useState<0 | 1 | 2>(1);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("eca_cbt_font_scale_v1");
      if (saved === "0" || saved === "1" || saved === "2") {
        setCbtFontScale(Number(saved) as 0 | 1 | 2);
      }
    } catch {}
  }, []);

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

  const stepFontScale = (delta: -1 | 1) => {
    setCbtFontScale((prev) => {
      const next = Math.max(0, Math.min(2, prev + delta)) as 0 | 1 | 2;
      try {
        window.localStorage.setItem("eca_cbt_font_scale_v1", String(next));
      } catch {}
      return next;
    });
  };
  const fontScaleClass =
    cbtFontScale === 0 ? "eca-cbt-fs-sm" : cbtFontScale === 2 ? "eca-cbt-fs-xl" : "eca-cbt-fs-md";
  const [pausedState, setPausedState] = useState<{
    idx: number;
    answers: Record<number, "A" | "B" | "C" | "D">;
    secondsLeft: number;
    pausedAt: string;
  } | null>(null);
  const guardPushedRef = useRef(false);

  const selectedMeta = useMemo(
    () => tests.find((t) => t.date === selectedDate) || null,
    [tests, selectedDate]
  );

  const savePausedProgress = useCallback(() => {
    if (!selectedMeta || !started || submitted || questions.length === 0) return;
    const snap = {
      idx,
      answers,
      secondsLeft,
      pausedAt: new Date().toISOString(),
    };
    setPausedState(snap);
    try {
      localStorage.setItem(STORAGE_PREFIX + "paused_" + selectedMeta.date, JSON.stringify(snap));
    } catch {}
  }, [selectedMeta, started, submitted, questions.length, idx, answers, secondsLeft]);

  const clearPausedProgress = useCallback((dateKey?: string) => {
    const key = dateKey || selectedMeta?.date;
    setPausedState(null);
    if (!key) return;
    try {
      localStorage.removeItem(STORAGE_PREFIX + "paused_" + key);
    } catch {}
  }, [selectedMeta]);

  const handleExitFullscreen = useCallback(() => {
    if (started && !submitted) {
      setShowExitModal(true);
      return;
    }
    setIsExpanded(false);
  }, [started, submitted]);

  const handlePauseAndExit = useCallback(() => {
    savePausedProgress();
    setShowExitModal(false);
    setStarted(false);
    setIsExpanded(false);
    if (typeof window !== "undefined") {
      (window as any).__ecaTestActive = false;
      if (guardPushedRef.current && window.history.state?.ecaQuizGuard) {
        guardPushedRef.current = false;
        window.history.back();
      }
    }
  }, [savePausedProgress]);

  const handleDiscardAndExit = useCallback(() => {
    clearPausedProgress();
    setShowExitModal(false);
    setStarted(false);
    setIsExpanded(false);
    setAnswers({});
    setMarkedReview({});
    setShowPaletteDrawer(false);
    setIdx(0);
    setSecondsLeft(questions.length > 0 ? questions.length * 60 : DEFAULT_DURATION_SEC);
    if (typeof window !== "undefined") {
      (window as any).__ecaTestActive = false;
      if (guardPushedRef.current && window.history.state?.ecaQuizGuard) {
        guardPushedRef.current = false;
        window.history.back();
      }
    }
  }, [clearPausedProgress, questions.length]);

  // Continuous auto-pause on answer/question/timer change + direct close (beforeunload / pagehide / visibilitychange)
  useEffect(() => {
    if (!started || submitted || !selectedMeta || questions.length === 0) return;
    savePausedProgress();
    const onHide = () => savePausedProgress();
    const onVis = () => {
      if (document.visibilityState === "hidden") savePausedProgress();
    };
    window.addEventListener("beforeunload", onHide);
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("beforeunload", onHide);
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, submitted, selectedMeta?.date, questions.length, idx, answers, Math.floor(secondsLeft / 2)]);

  // Lock body scroll + intercept Back button, Backspace, and Escape while test is running
  useEffect(() => {
    if (!isExpanded) return;
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    if (started && !submitted) {
      (window as any).__ecaTestActive = true;
      if (!guardPushedRef.current) {
        try {
          window.history.pushState({ ecaQuizGuard: true }, "", window.location.href);
          guardPushedRef.current = true;
        } catch {}
      }
    }

    const onPopState = () => {
      if (started && !submitted) {
        try {
          window.history.pushState({ ecaQuizGuard: true }, "", window.location.href);
        } catch {}
        setShowExitModal(true);
      } else {
        setIsExpanded(false);
      }
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleExitFullscreen();
        return;
      }
      if (e.key === "Backspace" && started && !submitted) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toUpperCase() || "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
        e.preventDefault();
        setShowExitModal(true);
      }
    };

    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKey);
      if (!started || submitted) {
        (window as any).__ecaTestActive = false;
        guardPushedRef.current = false;
      }
    };
  }, [isExpanded, started, submitted, handleExitFullscreen]);

  useEffect(() => {
    let active = true;
    const cachedArr = readInstantCache<DailyTestMeta[]>("eca_home_ncert_quizzes_cache_v1");
    if (Array.isArray(cachedArr) && cachedArr.length > 0) {
      const cachedSorted = [...cachedArr].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      setTests(cachedSorted);
      const cachedSc: Record<string, { score: number; total: number }> = {};
      cachedSorted.forEach((t) => {
        try {
          const raw = localStorage.getItem(STORAGE_PREFIX + t.date);
          if (raw) {
            const p: SavedAttempt = JSON.parse(raw);
            if (p.submitted) cachedSc[t.date] = { score: p.score, total: p.total };
          }
        } catch {}
      });
      setSavedScores(cachedSc);
    }
    fetch("/api/cms-state?key=daily_practice_tests")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active) return;
        const arr: DailyTestMeta[] = Array.isArray(d?.value) ? d.value : [];
        if (arr.length > 0) writeInstantCache("eca_home_ncert_quizzes_cache_v1", arr);
        const sorted = [...arr].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
        setTests(sorted);
        const sc: Record<string, { score: number; total: number }> = {};
        try {
          window.sessionStorage.setItem("eca_daily_ncert_list_v1", JSON.stringify(sorted));
        } catch {}
        let cbtAtts: Record<string, any> = {};
        try {
          const rawCbt = localStorage.getItem("eca_cbt_attempts_v1");
          if (rawCbt) cbtAtts = JSON.parse(rawCbt) || {};
        } catch {}
        sorted.forEach((t) => {
          const tKey = String((t as any).slug || "").trim() || t.date;
          const cbtRec = cbtAtts?.[tKey] || cbtAtts?.[t.date];
          if (cbtRec && Number(cbtRec.attempts) > 0) {
            sc[t.date] = {
              score: Number(cbtRec.firstScore ?? 0),
              total: Number(cbtRec.firstMax || t.totalQuestions || 20),
            };
            return;
          }
          try {
            const raw = localStorage.getItem(STORAGE_PREFIX + t.date);
            if (raw) {
              const p: SavedAttempt = JSON.parse(raw);
              if (p.submitted) sc[t.date] = { score: p.score, total: p.total };
            }
          } catch {}
        });
        setSavedScores(sc);
        if (sorted.length > 0) {
          try {
            const sp = new URLSearchParams(window.location.search);
            const qOpen = (sp.get("openQuiz") || "").toLowerCase();
            const qDate = (sp.get("date") || "").trim();
            if (qOpen === "ncert") {
              const match = qDate ? sorted.find((x: any) => x.date === qDate) : null;
              setSelectedDate(match ? match.date : sorted[0].date);
              window.setTimeout(() => {
                const el = document.getElementById("eca-ncert-quiz-card");
                if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
              }, 350);
            } else {
              setSelectedDate(sorted[0].date);
            }
          } catch {
            setSelectedDate(sorted[0].date);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, []);


  useEffect(() => {
    if (!selectedMeta?.jsonUrl) {
      setQuestions([]);
      setStarted(false);
      return;
    }
    let active = true;
    setLoadingQ(true);
    setStarted(false);
    setIdx(0);
    setFilter("all");
    fetch("/api/daily-test-data?url=" + encodeURIComponent(selectedMeta.jsonUrl))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active) return;
        const qs: DailyQuestion[] = Array.isArray(d?.questions) ? d.questions : [];
        setQuestions(qs);
        setSecondsLeft(qs.length > 0 ? qs.length * 60 : DEFAULT_DURATION_SEC);
        try {
          const raw = localStorage.getItem(STORAGE_PREFIX + selectedMeta.date);
          if (raw) {
            const p: SavedAttempt = JSON.parse(raw);
            setAnswers(p.answers || {});
            setSubmitted(Boolean(p.submitted));
            return;
          }
        } catch {}
        try {
          const pausedRaw = localStorage.getItem(STORAGE_PREFIX + "paused_" + selectedMeta.date);
          if (pausedRaw) {
            const ps = JSON.parse(pausedRaw);
            if (ps && typeof ps.secondsLeft === "number" && ps.secondsLeft > 0) {
              setPausedState(ps);
              setAnswers(ps.answers || {});
              setIdx(Math.min(Math.max(0, Number(ps.idx || 0)), Math.max(0, qs.length - 1)));
              setSecondsLeft(ps.secondsLeft);
              setSubmitted(false);
              return;
            }
          }
        } catch {}
        setPausedState(null);
        setAnswers({});
        setSubmitted(false);
      })
      .catch(() => {
        if (active) setQuestions([]);
      })
      .finally(() => {
        if (active) setLoadingQ(false);
      });
    return () => {
      active = false;
    };
  }, [selectedMeta]);

  const stats = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    questions.forEach((q) => {
      const p = answers[q.id];
      if (!p) skipped += 1;
      else if (p === q.correct) correct += 1;
      else wrong += 1;
    });
    const penalty = Number((wrong / 3).toFixed(2));
    const netScore = Number((correct - wrong / 3).toFixed(2));
    const attempted = correct + wrong;
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
    return { correct, wrong, skipped, penalty, netScore, accuracy };
  }, [questions, answers]);

  const handleSubmit = useCallback(() => {
    if (!selectedMeta || questions.length === 0) return;
    setSubmitted(true);
    setStarted(false);
    setShowExitModal(false);
    clearPausedProgress(selectedMeta.date);
    if (typeof window !== "undefined") (window as any).__ecaTestActive = false;
    setFilter("all");
    const payload: SavedAttempt = {
      answers,
      submitted: true,
      score: stats.netScore,
      total: questions.length,
    };
    setSavedScores((prev) => ({
      ...prev,
      [selectedMeta.date]: { score: stats.netScore, total: questions.length },
    }));
    try {
      localStorage.setItem(STORAGE_PREFIX + selectedMeta.date, JSON.stringify(payload));
    } catch {}
  }, [selectedMeta, questions.length, answers, stats.netScore, clearPausedProgress]);

  // Countdown timer: runs ONLY after Start Test is clicked
  useEffect(() => {
    if (!started || submitted || showExitModal || questions.length === 0) return;
    if (secondsLeft <= 0) {
      handleSubmit();
      return;
    }
    const t = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [started, submitted, showExitModal, questions.length, secondsLeft, handleSubmit]);

  const launchDittoNcertCbt = (extraQuery = "") => {
    if (!selectedMeta) return;
    const tKey = String((selectedMeta as any).slug || "").trim() || selectedMeta.date;
    try {
      if (questions.length > 0) {
        window.sessionStorage.setItem(`eca_daily_ncert_q_v1_${tKey}`, JSON.stringify(questions));
      }
      window.sessionStorage.setItem("eca_cbt_explicit_entry_v1", String(Date.now()));
    } catch {}
    router.push(`/daily-practice-test/live-cbt?dailyTest=${encodeURIComponent(tKey)}&from=home${extraQuery}`);
  };

  const handleStartTest = () => {
    if (!selectedMeta) return;
    clearPausedProgress();
    launchDittoNcertCbt("&fresh=1");
  };

  const handleResumeTest = () => {
    if (!selectedMeta) return;
    launchDittoNcertCbt("");
  };

  const handleReattempt = () => {
    if (!selectedMeta) return;
    try {
      localStorage.removeItem(STORAGE_PREFIX + selectedMeta.date);
      localStorage.removeItem(STORAGE_PREFIX + "paused_" + selectedMeta.date);
      setPausedState(null);
    } catch {}
    launchDittoNcertCbt("&fresh=1");
  };

  const currentQ = questions[idx];
  const reviewQs = useMemo(
    () =>
      questions.filter((q) =>
        filter === "mistakes" ? Boolean(answers[q.id] && answers[q.id] !== q.correct) : true
      ),
    [questions, answers, filter]
  );

  const totalMins = Math.max(1, questions.length || 20);
  const isLiveExamMode = started && !submitted;

  const hrs = String(Math.floor(secondsLeft / 3600)).padStart(2, "0");
  const mins = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  if (isExpanded && isLiveExamMode) {
    return (
      <div className={`eca-cbt-shell ${fontScaleClass} fixed inset-0 z-[9999] bg-slate-50 flex flex-col h-[100dvh] w-full overflow-hidden`}>
        {/* 1. Exact Paid CBT Top Bar: Title + Timer | A-/A+, Pause/Exit, Submit, 3-Lines Palette */}
        <header className="eca-cbt-header bg-[#0B1B3D] text-white border-b border-slate-700/70 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 shrink-0 shadow-xs">
          <div className="min-w-0 flex-1">
            <h2 className="text-xs sm:text-sm font-extrabold text-white truncate leading-tight">
              {selectedMeta?.title || "Daily NCERT Quiz"} {selectedMeta ? `(${fmtDate(selectedMeta.date)})` : ""}
            </h2>
            <button
              type="button"
              onClick={handleExitFullscreen}
              title="Pause Test"
              aria-label="Pause Test"
              className="inline-flex items-center gap-1.5 text-[13px] sm:text-sm font-black text-white hover:text-slate-100 tracking-wide tabular-nums mt-0.5 py-0.5 pr-1.5 -ml-0.5 rounded-md hover:bg-white/10 transition"
            >
              <span className="inline-flex items-center justify-center w-[18px] h-[18px] rounded-full border-2 border-white bg-white/15 shrink-0">
                <Pause className="w-2.5 h-2.5 fill-white text-white" strokeWidth={3} />
              </span>
              <span className={secondsLeft <= 60 ? "font-black text-red-300 animate-pulse" : "font-black text-white"}>
                {hrs}:{mins}:{secs}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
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
              onClick={handleExitFullscreen}
              className="bg-white/10 hover:bg-white/20 border border-white/25 text-white text-[10px] sm:text-xs font-bold px-2 sm:px-3.5 py-1.5 sm:py-2 rounded-lg transition whitespace-nowrap"
            >
              Pause / Exit
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="bg-[#C81E1E] hover:bg-[#B01818] text-white text-[10px] sm:text-xs font-bold px-2 sm:px-3.5 py-1.5 sm:py-2 rounded-lg transition whitespace-nowrap"
            >
              Submit
            </button>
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

        {/* 2. Exact Paid CBT Meta Strip: [Q Circle | Subject] -- [ECA Logo] -- [Lang Icon | Dark/Light] */}
        <div className="eca-cbt-strip bg-white border-b border-slate-200 px-3 sm:px-5 py-2 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0 min-w-0">
            <span
              className={`w-8 h-8 rounded-full flex items-center justify-center text-xs sm:text-sm font-extrabold border-2 transition shrink-0 ${
                currentQ && answers[currentQ.id]
                  ? "bg-emerald-600 border-emerald-600 text-white shadow-xs"
                  : "bg-slate-100 border-slate-300 text-[#0B1B3D]"
              }`}
            >
              {idx + 1}
            </span>
            <span className="hidden sm:inline-block text-[11px] font-bold text-slate-600 truncate max-w-[160px]">
              {currentQ?.subject || ""}
            </span>
          </div>

          <div className="flex items-center justify-center min-w-0 px-1">
            <EcaCbtBrandLogo />
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="relative" ref={langMenuRef}>
              <button
                type="button"
                onClick={() => setShowLangMenu((v) => !v)}
                aria-label="Change Question Language"
                title="Change Question Language"
                className="inline-flex items-center gap-0.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[#0B1B3D] px-2 py-1.5 rounded-lg text-xs font-extrabold transition"
              >
                <Languages className="w-4 h-4" />
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>
              {showLangMenu && (
                <div className="eca-cbt-lang-menu absolute right-0 mt-1.5 w-40 bg-white border border-slate-200 rounded-xl shadow-lg py-1 z-[10002]">
                  {(
                    [
                      { code: "en", label: "English" },
                      { code: "hi", label: "हिन्दी" },
                    ] as const
                  ).map((item) => {
                    const active = lang === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => {
                          setLang(item.code);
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
            <DarkModeToggle />
          </div>
        </div>

        {/* 3. Continuous Book-Page Swipe Deck (Prev + Current + Next rendered live side-by-side) */}
        {(() => {
          const renderQuizPage = (targetIdx: number, interactive: boolean) => {
            const pageQ = questions[targetIdx];
            if (!pageQ) return null;
            return (
              <div className="eca-cbt-card max-w-4xl mx-auto bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs space-y-5">
                <div className="eca-q-stem text-base sm:text-lg lg:text-[19px] font-normal text-slate-900 leading-relaxed lg:leading-[1.8]">
                  {renderExamStem(lang === "hi" ? pageQ.questionHi : pageQ.questionEn)}
                </div>
                <div className="space-y-2.5 sm:space-y-3">
                  {(["A", "B", "C", "D"] as const).map((opt) => {
                    const picked = answers[pageQ.id] === opt;
                    const txt = lang === "hi" ? pageQ.optionsHi?.[opt] : pageQ.optionsEn?.[opt];
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={!interactive}
                        onClick={
                          interactive
                            ? () =>
                                setAnswers((prev) => {
                                  if (prev[pageQ.id] === opt) {
                                    const cp = { ...prev };
                                    delete cp[pageQ.id];
                                    return cp;
                                  }
                                  return { ...prev, [pageQ.id]: opt };
                                })
                            : undefined
                        }
                        className={`w-full text-left p-3.5 rounded-xl border-[1.5px] text-sm sm:text-base transition flex items-start gap-3 ${
                          picked
                            ? "eca-cbt-opt-selected border-[#14347A] bg-blue-50/80 font-bold"
                            : "eca-cbt-opt border-slate-200 hover:border-slate-300 bg-white"
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-full text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5 transition ${
                            picked
                              ? "eca-cbt-opt-badge-selected bg-[#14347A] text-white"
                              : "eca-cbt-opt-badge bg-slate-100 text-slate-700"
                          }`}
                        >
                          {opt}
                        </span>
                        <span className="eca-q-opt-text text-sm sm:text-base lg:text-[16.5px] leading-snug lg:leading-relaxed">{txt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          };

          return (
            <CbtSwipeDeck
              currentIndex={idx}
              totalCount={questions.length}
              onIndexChange={(nextIdx) => setIdx(nextIdx)}
              className="flex-1 min-h-0"
              pageClassName="px-3 sm:px-6 pt-2.5 pb-4 sm:pt-3 sm:pb-5"
              prevPage={idx > 0 ? renderQuizPage(idx - 1, false) : null}
              nextPage={idx < questions.length - 1 ? renderQuizPage(idx + 1, false) : null}
            >
              {renderQuizPage(idx, true)}
            </CbtSwipeDeck>
          );
        })()}

        {/* 4. Exact Paid CBT Bottom Bar: Mark Review | Previous | Save & Next */}
        <footer className="eca-cbt-footer bg-white border-t border-slate-200 shrink-0 shadow-[0_-2px_10px_rgba(0,0,0,0.05)]">
          <div className="max-w-4xl mx-auto px-3 sm:px-6 py-2.5 sm:py-3 grid grid-cols-3 gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() =>
                currentQ &&
                setMarkedReview((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))
              }
              className={`w-full py-2.5 sm:py-3 px-2 sm:px-4 rounded-xl text-xs sm:text-sm font-extrabold border-[1.5px] flex items-center justify-center gap-1.5 transition ${
                currentQ && markedReview[currentQ.id]
                  ? "eca-cbt-btn-active border-[#0B1B3D] bg-[#0B1B3D] text-white"
                  : "eca-cbt-btn border-slate-400 bg-white text-[#0B1B3D] hover:bg-slate-50"
              }`}
            >
              <Flag className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Mark Review</span>
            </button>

            <button
              type="button"
              disabled={idx === 0}
              onClick={() => setIdx((i) => Math.max(0, i - 1))}
              className="eca-cbt-btn w-full py-2.5 sm:py-3 px-2 sm:px-4 rounded-xl border-[1.5px] border-slate-400 bg-white text-xs sm:text-sm font-extrabold text-[#0B1B3D] hover:bg-slate-50 disabled:opacity-40 transition"
            >
              Previous
            </button>

            {idx < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setIdx((i) => Math.min(questions.length - 1, i + 1))}
                className="eca-cbt-btn eca-cbt-btn-primary w-full py-2.5 sm:py-3 px-2 sm:px-4 rounded-xl border-[1.5px] border-[#0B1B3D] bg-white text-[#0B1B3D] text-xs sm:text-sm font-extrabold hover:bg-slate-50 transition"
              >
                Save &amp; Next
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                className="eca-cbt-btn eca-cbt-btn-primary w-full py-2.5 sm:py-3 px-2 sm:px-4 rounded-xl border-[1.5px] border-[#0B1B3D] bg-white text-[#0B1B3D] text-xs sm:text-sm font-extrabold hover:bg-slate-50 transition"
              >
                Finish &amp; Submit
              </button>
            )}
          </div>
          <div className="eca-cbt-footer-strip bg-slate-100 border-t border-slate-200 h-3 sm:h-3.5 pb-[env(safe-area-inset-bottom)]" />
        </footer>

        {/* 5. Exact Paid CBT Right-Side Slide-In Question Palette Drawer */}
        {showPaletteDrawer && (
          <div
            className="fixed inset-0 z-[10000] bg-black/15 flex justify-end"
            onClick={() => setShowPaletteDrawer(false)}
          >
            <div
              className="eca-cbt-drawer w-1/2 min-w-[205px] max-w-[320px] bg-white h-full shadow-2xl flex flex-col border-l border-slate-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="eca-cbt-header bg-[#0B1B3D] text-white px-3.5 py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-extrabold text-xs sm:text-sm truncate">Question Palette</h3>
                  <div className="text-[10px] sm:text-[11px] text-slate-300 font-semibold mt-0.5">
                    Ans: {Object.keys(answers).length} &bull; Left: {questions.length - Object.keys(answers).length}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPaletteDrawer(false)}
                  className="bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold px-2.5 py-1 rounded-lg shrink-0"
                >
                  ✕
                </button>
              </div>

              <div className="p-3 overflow-y-auto flex-1">
                <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                  {questions.map((q, qIdx) => {
                    const answered = Boolean(answers[q.id]);
                    const rev = Boolean(markedReview[q.id]);
                    const active = qIdx === idx;
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => {
                          setIdx(qIdx);
                          setShowPaletteDrawer(false);
                        }}
                        className={`h-9 rounded-lg text-xs font-extrabold border transition ${
                          active
                            ? "bg-[#0B1B3D] text-white border-[#0B1B3D] ring-2 ring-blue-300"
                            : rev
                              ? "bg-amber-500 text-white border-amber-600"
                              : answered
                                ? "bg-emerald-600 text-white border-emerald-700"
                                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {qIdx + 1}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 border-t border-slate-200 bg-slate-50/80 space-y-2">
                <div className="flex flex-wrap gap-2 text-[10px] font-bold text-slate-600">
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-600" /> Answered</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-amber-500" /> Review</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-slate-200" /> Left</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowPaletteDrawer(false);
                    handleSubmit();
                  }}
                  className="w-full py-2.5 rounded-xl bg-[#C81E1E] hover:bg-[#B01818] text-white text-xs font-extrabold transition"
                >
                  Submit Test
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 6. Preserve Existing Exit / Pause Confirmation Modal */}
        {showExitModal && (
          <div
            className="fixed inset-0 z-[10010] bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setShowExitModal(false)}
          >
            <div
              className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-[#0B1B3D]">
                  {lang === "hi" ? "टेस्ट से बाहर निकलें?" : "Pause & Exit Quiz?"}
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {lang === "hi"
                    ? "आपका बचा हुआ समय और उत्तर सुरक्षित रहेंगे। आप बाद में यहीं से जारी रख सकते हैं।"
                    : "Your remaining time and selected answers will be saved so you can resume anytime."}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setShowExitModal(false)}
                  className="w-full py-2.5 rounded-xl bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold transition"
                >
                  {lang === "hi" ? "टेस्ट जारी रखें (Continue)" : "Continue Test"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    savePausedProgress();
                    setShowExitModal(false);
                    setStarted(false);
                    setIsExpanded(false);
                  }}
                  className="w-full py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold transition"
                >
                  {lang === "hi" ? "पॉज़ करके बाहर निकलें (Pause & Exit)" : "Pause & Exit"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExitModal(false);
                    handleSubmit();
                  }}
                  className="w-full py-2.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-[#E60000] text-xs font-extrabold transition"
                >
                  {lang === "hi" ? "अभी सबमिट करें (Submit Now)" : "Submit Now"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={
        isExpanded
          ? `eca-cbt-shell ${fontScaleClass} fixed inset-0 z-[9999] h-[100dvh] w-screen bg-slate-50 flex flex-col justify-between overflow-hidden`
          : "lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col justify-between"
      }
    >
      <div className={isExpanded ? "flex-1 flex flex-col overflow-hidden" : ""}>
        <div
          className={
            isExpanded
              ? "bg-[#0B1B3D] text-white px-4 sm:px-8 py-3.5 shadow-md border-b-2 border-[#E60000] shrink-0"
              : "bg-[#0B1B3D] text-white px-4 py-3 flex items-center justify-between gap-2"
          }
        >
          <div
            className={
              isExpanded
                ? "max-w-4xl mx-auto w-full flex items-center justify-between gap-3"
                : "flex items-center justify-between gap-2 w-full"
            }
          >
            <div>
              <h2 className={isExpanded ? "font-extrabold text-base sm:text-lg uppercase tracking-wider" : "font-extrabold text-sm uppercase tracking-wider"}>
                Daily NCERT Quiz
              </h2>
              <p className={isExpanded ? "text-[11px] sm:text-xs text-slate-300" : "text-[10px] text-slate-300"}>
                {questions.length || 20} MCQs &bull; +1 / -1/3 Negative Marking
                {selectedMeta && isExpanded ? ` • ${fmtDate(selectedMeta.date)}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {isLiveExamMode && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-extrabold tabular-nums ${
                    secondsLeft <= 60
                      ? "bg-[#E60000] text-white animate-pulse"
                      : "bg-amber-400 text-[#0B1B3D]"
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {fmtTimer(secondsLeft)}
                </span>
              )}
              <div className="flex items-center gap-1 bg-white/10 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setLang("en")}
                  className={`px-2 py-1 rounded text-[11px] font-extrabold transition ${
                    lang === "en" ? "bg-[#E60000] text-white" : "text-slate-200 hover:text-white"
                  }`}
                >
                  EN
                </button>
                <button
                  type="button"
                  onClick={() => setLang("hi")}
                  className={`px-2 py-1 rounded text-[11px] font-extrabold transition ${
                    lang === "hi" ? "bg-[#E60000] text-white" : "text-slate-200 hover:text-white"
                  }`}
                >
                  हिन्दी
                </button>
              </div>
              <button
                type="button"
                onClick={() => (isExpanded ? handleExitFullscreen() : setIsExpanded(true))}
                title={isExpanded ? "Exit Test Window" : "Expand Fullscreen"}
                aria-label={isExpanded ? "Exit Test Window" : "Expand Fullscreen"}
                className={
                  isExpanded
                    ? "px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold flex items-center gap-1.5 transition"
                    : "p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition"
                }
              >
                {isExpanded ? (
                  <>
                    <Minimize2 className="w-4 h-4" />
                    <span className="hidden sm:inline">{lang === "hi" ? "बाहर निकलें" : "Exit"}</span>
                  </>
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Hide date selector while live test is running for a distraction-free exam experience */}
        {tests.length > 0 && !isLiveExamMode && (
          <div className={isExpanded ? "bg-white border-b border-slate-200 px-4 sm:px-8 py-2.5 shrink-0" : "px-4 py-2.5 bg-slate-50 border-b border-slate-100"}>
            <div className={isExpanded ? "max-w-4xl mx-auto w-full flex items-center gap-2.5" : "flex items-center gap-2"}>
              <Calendar className="w-4 h-4 text-[#E60000] shrink-0" />
              <select
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                aria-label="Select NCERT Quiz Date"
                className={
                  isExpanded
                    ? "w-full sm:max-w-sm text-xs sm:text-sm font-bold text-[#0B1B3D] bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:border-[#0B1B3D]"
                    : "w-full text-xs font-bold text-[#0B1B3D] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#0B1B3D]"
                }
              >
                {tests.map((t) => {
                  const sc = savedScores[t.date];
                  return (
                    <option key={t.date} value={t.date}>
                      {fmtDate(t.date)} ({t.totalQuestions || 20} MCQs{sc ? ` • Score: ${sc.score}/${sc.total}` : ""})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
        )}

        <div className={isExpanded ? "flex-1 overflow-y-auto px-3 sm:px-8 py-4 sm:py-6" : ""}>
          <div className={isExpanded ? "max-w-4xl mx-auto w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-7" : ""}>
            {loadingList || loadingQ ? (
              <div className="p-6 text-center text-xs sm:text-sm text-slate-500">Loading Daily NCERT Quiz...</div>
            ) : questions.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <p className="text-xs sm:text-sm font-extrabold text-[#0B1B3D]">Daily NCERT Quiz (20 MCQs) Publishes at 7:00 AM IST</p>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  Today&apos;s quiz &amp; branded English/Hindi PDFs will appear here automatically.
                </p>
              </div>
            ) : !submitted && !started ? (
              <div className={isExpanded ? "py-10 text-center space-y-5 max-w-md mx-auto" : "p-5 text-center space-y-4"}>
                <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 text-[#0B1B3D] flex items-center justify-center mx-auto">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                    {lang === "hi" ? "डेली NCERT प्रैक्टिस टेस्ट" : "Daily NCERT Practice Quiz"}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500">
                    {lang === "hi"
                      ? "Daily 20 NCERT Quiz, Eternal Civil Academy टीम द्वारा शुरू किया गया एक निःशुल्क (Free) इनिशिएटिव है।"
                      : "Daily 20 NCERT Quiz is a free initiative by the Eternal Civil Academy team."}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2">
                    <p className="text-[10px] font-bold text-slate-500">{lang === "hi" ? "प्रश्न" : "Questions"}</p>
                    <p className="text-xs sm:text-sm font-extrabold text-[#0B1B3D]">{questions.length} MCQs</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2">
                    <p className="text-[10px] font-bold text-slate-500">{lang === "hi" ? "समय" : "Timer"}</p>
                    <p className="text-xs sm:text-sm font-extrabold text-[#E60000]">{totalMins} Min</p>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2">
                    <p className="text-[10px] font-bold text-slate-500">{lang === "hi" ? "मार्किंग" : "Marking"}</p>
                    <p className="text-xs sm:text-sm font-extrabold text-[#0B1B3D]">+1 / -1/3</p>
                  </div>
                </div>
                {pausedState ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={handleResumeTest}
                      className="w-full inline-flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-extrabold px-5 py-3 rounded-xl shadow-sm transition"
                    >
                      <Play className="w-4 h-4 fill-white" />
                      <span>
                        {lang === "hi"
                          ? `टेस्ट जारी रखें (Resume • Q.${pausedState.idx + 1} • ${fmtTimer(pausedState.secondsLeft)})`
                          : `Resume Test (Q.${pausedState.idx + 1} • ${fmtTimer(pausedState.secondsLeft)})`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStartTest}
                      className="w-full text-[11px] font-extrabold text-slate-600 hover:text-[#E60000] py-1.5 transition"
                    >
                      {lang === "hi" ? "नए सिरे से टेस्ट शुरू करें (Start Fresh)" : "Start Fresh Attempt"}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartTest}
                    className="w-full inline-flex items-center justify-center gap-2 bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs sm:text-sm font-extrabold px-5 py-3 rounded-xl shadow-sm transition"
                  >
                    <Play className="w-4 h-4 fill-white" />
                    <span>{lang === "hi" ? "टेस्ट शुरू करें (Start Test)" : "Start Test"}</span>
                  </button>
                )}
                <div className="flex items-center justify-end pt-1">
                  <DeepShareButton
                    path={`/?openQuiz=ncert${selectedDate ? `&date=${encodeURIComponent(selectedDate)}` : ""}`}
                    title="Daily 20 NCERT Quiz"
                    subtitle={selectedDate ? `Date: ${selectedDate}` : "Free Live Quiz"}
                  />
                </div>
              </div>
            ) : !submitted ? (
              <div className={isExpanded ? "space-y-5" : "p-4 space-y-3"}>
                <div className={isExpanded ? "grid grid-cols-10 sm:grid-cols-20 gap-1.5" : "grid grid-cols-10 gap-1"}>
                  {questions.map((q, i) => {
                    const ans = Boolean(answers[q.id]);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => setIdx(i)}
                        className={`${isExpanded ? "h-8 text-xs rounded-lg" : "h-6 text-[10px] rounded"} font-extrabold border transition ${
                          i === idx
                            ? "bg-[#0B1B3D] text-white border-[#0B1B3D] shadow-sm"
                            : ans
                              ? "bg-green-50 text-green-800 border-green-400"
                              : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {i + 1}
                      </button>
                    );
                  })}
                </div>

                {currentQ && (
                  <div className={isExpanded ? "space-y-4 pt-2 border-t border-slate-100" : "space-y-2.5 pt-1"}>
                    <div className="flex items-center justify-between">
                      <span className={isExpanded ? "inline-block bg-blue-50 text-[#0B1B3D] text-xs font-extrabold px-3 py-1 rounded-lg" : "inline-block bg-blue-50 text-[#0B1B3D] text-[10px] font-extrabold px-2 py-0.5 rounded"}>
                        Q{idx + 1}/{questions.length} &bull; {currentQ.subject}
                      </span>
                      <span className={isExpanded ? "text-xs font-bold text-slate-500" : "text-[10px] font-bold text-slate-500"}>
                        Attempted: {Object.keys(answers).length}/{questions.length}
                      </span>
                    </div>
                    <p className={isExpanded ? "text-sm sm:text-base font-bold text-slate-900 leading-relaxed whitespace-pre-line" : "text-xs font-bold text-slate-900 leading-relaxed whitespace-pre-line"}>
                      {renderInlineBold(lang === "hi" ? currentQ.questionHi : currentQ.questionEn)}
                    </p>
                    <div className={isExpanded ? "space-y-2.5" : "space-y-1.5"}>
                      {(["A", "B", "C", "D"] as const).map((opt) => {
                        const picked = answers[currentQ.id] === opt;
                        const txt = lang === "hi" ? currentQ.optionsHi?.[opt] : currentQ.optionsEn?.[opt];
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setAnswers((prev) => ({ ...prev, [currentQ.id]: opt }))}
                            className={`w-full text-left ${isExpanded ? "p-3.5 text-sm rounded-xl gap-3" : "p-2.5 text-xs rounded-xl gap-2"} border transition flex items-start ${
                              picked
                                ? "border-[#0B1B3D] bg-blue-50 text-[#0B1B3D] font-bold shadow-sm"
                                : "border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-800"
                            }`}
                          >
                            <span
                              className={`${isExpanded ? "w-7 h-7 text-xs" : "w-5 h-5 text-[10px]"} rounded-full font-extrabold flex items-center justify-center shrink-0 ${
                                picked ? "bg-[#0B1B3D] text-white" : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {opt}
                            </span>
                            <span className="leading-snug">{renderInlineBold(txt || "")}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className={isExpanded ? "space-y-5" : "p-4 space-y-3"}>
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="bg-blue-50 rounded-xl p-2.5 sm:p-3.5 border border-blue-100">
                    <p className="text-[10px] sm:text-xs font-bold text-slate-600">Net (-1/3)</p>
                    <p className="text-sm sm:text-xl font-extrabold text-[#0B1B3D]">{stats.netScore}/{questions.length}</p>
                  </div>
                  <div className="bg-green-50 rounded-xl p-2.5 sm:p-3.5 border border-green-100">
                    <p className="text-[10px] sm:text-xs font-bold text-green-700">Correct</p>
                    <p className="text-sm sm:text-xl font-extrabold text-green-700">{stats.correct}</p>
                  </div>
                  <div className="bg-red-50 rounded-xl p-2.5 sm:p-3.5 border border-red-100">
                    <p className="text-[10px] sm:text-xs font-bold text-[#E60000]">Mistakes</p>
                    <p className="text-sm sm:text-xl font-extrabold text-[#E60000]">{stats.wrong}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFilter("all")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border ${
                      filter === "all" ? "bg-[#0B1B3D] text-white border-[#0B1B3D]" : "bg-white text-slate-700 border-slate-200"
                    }`}
                  >
                    Full Analysis ({questions.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter("mistakes")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border ${
                      filter === "mistakes" ? "bg-[#E60000] text-white border-[#E60000]" : "bg-white text-slate-700 border-slate-200"
                    }`}
                  >
                    See Mistakes ({stats.wrong})
                  </button>
                  <button
                    type="button"
                    onClick={handleReattempt}
                    className="ml-auto inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-200 text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Retry
                  </button>
                </div>

                <div className={`space-y-3 ${isExpanded ? "" : "max-h-[300px] overflow-y-auto"} pr-1`}>
                  {reviewQs.length === 0 ? (
                    <p className="text-xs sm:text-sm text-slate-500 text-center py-6 flex items-center justify-center gap-1.5">
                      <Trophy className="w-4 h-4 text-green-600" /> Zero mistakes!
                    </p>
                  ) : (
                    reviewQs.map((q) => {
                      const picked = answers[q.id];
                      const ok = picked === q.correct;
                      const opts = lang === "hi" ? q.optionsHi : q.optionsEn;
                      return (
                        <div key={q.id} className={`rounded-xl border border-slate-200 ${isExpanded ? "p-4 text-xs sm:text-sm space-y-2" : "p-2.5 text-[11px] space-y-1.5"}`}>
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-extrabold text-[#0B1B3D]">Q{q.id} &bull; {q.subject}</span>
                            {ok ? (
                              <span className="inline-flex items-center gap-1 text-green-700 font-bold"><CheckCircle2 className="w-3.5 h-3.5" /> Right</span>
                            ) : picked ? (
                              <span className="inline-flex items-center gap-1 text-[#E60000] font-bold"><XCircle className="w-3.5 h-3.5" /> Yours: {picked}</span>
                            ) : (
                              <span className="text-slate-500 font-bold">Skipped</span>
                            )}
                          </div>
                          <div className="font-normal text-slate-900 leading-relaxed">
                            {renderExamStem(lang === "hi" ? q.questionHi : q.questionEn)}
                          </div>
                          <p className="text-green-800 font-bold">
                            {lang === "hi" ? "सही उत्तर:" : "Answer:"} ({q.correct}) {renderInlineBold(opts?.[q.correct] || "")}
                          </p>
                          <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-slate-700 leading-relaxed">
                            {renderExamExplanation(lang === "hi" ? q.explanationHi : q.explanationEn)}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <div
        className={
          isExpanded
            ? "bg-white border-t border-slate-200 px-4 sm:px-8 py-3.5 shadow-[0_-4px_14px_rgba(0,0,0,0.06)] shrink-0"
            : "px-4 py-3 bg-slate-50 border-t border-slate-100"
        }
      >
        <div className={isExpanded ? "max-w-4xl mx-auto w-full flex flex-wrap items-center justify-between gap-3" : "flex flex-wrap items-center justify-between gap-2"}>
          {!submitted && started && questions.length > 0 ? (
            <>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => setIdx((i) => Math.max(0, i - 1))}
                  className={
                    isExpanded
                      ? "px-5 py-2.5 rounded-xl border-2 border-slate-300 bg-white hover:bg-slate-50 text-sm font-extrabold text-[#0B1B3D] disabled:opacity-40 transition"
                      : "px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-extrabold text-[#0B1B3D] disabled:opacity-40 transition"
                  }
                >
                  &larr; Prev
                </button>
                <button
                  type="button"
                  disabled={idx >= questions.length - 1}
                  onClick={() => setIdx((i) => Math.min(questions.length - 1, i + 1))}
                  className={
                    isExpanded
                      ? "px-6 py-2.5 rounded-xl bg-[#0B1B3D] hover:bg-slate-800 text-white text-sm font-extrabold disabled:opacity-40 transition shadow-sm"
                      : "px-4 py-2 rounded-xl bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold disabled:opacity-40 transition"
                  }
                >
                  Next &rarr;
                </button>
              </div>
              <button
                type="button"
                onClick={handleSubmit}
                className={
                  isExpanded
                    ? "px-6 py-2.5 rounded-xl bg-[#E60000] hover:bg-red-700 text-white text-sm font-extrabold transition shadow-sm"
                    : "px-4 py-2 rounded-xl bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold transition"
                }
              >
                Submit Quiz
              </button>
            </>
          ) : submitted ? (
            <div className="flex flex-wrap items-center gap-2.5 w-full">
              {selectedMeta?.englishPdfUrl && (
                <a
                  href={`/api/download-pdf?url=${encodeURIComponent(selectedMeta.englishPdfUrl)}`}
                  download
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[#0B1B3D] text-white text-xs sm:text-sm font-extrabold px-4 py-2.5 rounded-xl hover:bg-slate-800 transition"
                >
                  <Download className="w-4 h-4" /> English PDF
                </a>
              )}
              {selectedMeta?.hindiPdfUrl && (
                <a
                  href={`/api/download-pdf?url=${encodeURIComponent(selectedMeta.hindiPdfUrl)}`}
                  download
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[#E60000] text-white text-xs sm:text-sm font-extrabold px-4 py-2.5 rounded-xl hover:bg-red-700 transition"
                >
                  <Download className="w-4 h-4" /> Hindi PDF
                </a>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between w-full text-[11px] font-bold text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#0B1B3D]" />
                {lang === "hi" ? `${totalMins} मिनट टाइमर` : `${totalMins} Min Timed Test`}
              </span>
              <span>{selectedMeta ? fmtDate(selectedMeta.date) : "Daily 7:00 AM IST"}</span>
            </div>
          )}
        </div>
      </div>

      {/* Pause / Submit / Close Confirmation Modal */}
      {showExitModal && (
        <div
          className="fixed inset-0 z-[130] bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
          onClick={() => setShowExitModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-[#0B1B3D]">
                {lang === "hi" ? "टेस्ट पॉज़ करें, सबमिट करें या बंद करें?" : "Pause, Submit, or Close Test?"}
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                {lang === "hi"
                  ? `हल किए गए प्रश्न: ${Object.keys(answers).length}/${questions.length} • शेष समय: ${fmtTimer(secondsLeft)}`
                  : `Answered ${Object.keys(answers).length}/${questions.length} • Time Left: ${fmtTimer(secondsLeft)}`}
              </p>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={handlePauseAndExit}
                className="w-full bg-amber-500 hover:bg-amber-600 text-white text-xs sm:text-sm font-extrabold py-2.5 px-4 rounded-xl shadow-xs transition"
              >
                ⏸ {lang === "hi" ? "टेस्ट पॉज़ करें (बाद में यहीं से रिज़्यूम करें)" : "Pause Test (Resume Later from Here)"}
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                className="w-full bg-[#E60000] hover:bg-red-700 text-white text-xs sm:text-sm font-extrabold py-2.5 px-4 rounded-xl shadow-xs transition"
              >
                ✓ {lang === "hi" ? "टेस्ट सबमिट करें और रिज़ल्ट देखें" : "Submit Test & View Result"}
              </button>
              <button
                type="button"
                onClick={handleDiscardAndExit}
                className="w-full bg-red-50 hover:bg-red-100 text-[#E60000] border border-red-200 text-xs sm:text-sm font-extrabold py-2.5 px-4 rounded-xl transition"
              >
                ✕ {lang === "hi" ? "टेस्ट काटें / बंद करें" : "Close / Discard Test"}
              </button>
              <button
                type="button"
                onClick={() => setShowExitModal(false)}
                className="w-full bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-extrabold py-2 px-4 rounded-xl transition"
              >
                {lang === "hi" ? "वापस टेस्ट जारी रखें" : "Continue Test"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
