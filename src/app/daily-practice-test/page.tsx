"use client";

import { renderExamStem, renderExamExplanation } from "@/lib/examTextFormat";
import { NCERT_SUBJECT_ORDER, NCERT_SUB_FILTERS, formatNcertTopicTitle, inferNcertSubjectAndSub } from "@/lib/ncertDisplay";
import SmartQuizzesFeed from "@/components/SmartQuizzesFeed";
import DarkModeToggle from "@/components/DarkModeToggle";
import EcaCbtBrandLogo from "@/components/EcaCbtBrandLogo";
import CbtSwipeDeck from "@/components/CbtSwipeDeck";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Filter,
  Languages,
  RotateCcw,
  Trophy,
  XCircle,
  ChevronDown,
  Check,
  Menu,
  Bookmark,
  Flag,
  Pause,
} from "lucide-react";

interface DailyTestMeta {
  id: string;
  slug?: string;
  date: string;
  title: string;
  subject?: string;
  subSubject?: string;
  phase?: string;
  totalQuestions: number;
  jsonUrl: string;
  englishPdfUrl: string;
  hindiPdfUrl: string;
}

function getTestKey(t: DailyTestMeta): string {
  const s = String(t.slug || "").trim();
  return s || t.date;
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

interface DailyTestPayload {
  date: string;
  title: string;
  questions: DailyQuestion[];
}

interface SavedAttempt {
  answers: Record<number, "A" | "B" | "C" | "D">;
  submitted: boolean;
  score: number;
  total: number;
  completedAt: string;
  secondsLeft?: number;
  currentIdx?: number;
}

const STORAGE_PREFIX = "eca_daily_25mcq_attempt_v1_";

function formatDateLabel(iso: string): string {
  try {
    const [y, m, d] = iso.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return iso;
  }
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

export default function DailyPracticeTestPage() {
  const router = useRouter();
  const [tests, setTests] = useState<DailyTestMeta[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedMeta, setSelectedMeta] = useState<DailyTestMeta | null>(null);
  const [dateFilter, setDateFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("All");
  const [subSubjectFilter, setSubSubjectFilter] = useState("All");

  const [testData, setTestData] = useState<DailyTestPayload | null>(null);
  const [loadingTest, setLoadingTest] = useState(false);
  const [lang, setLang] = useState<"en" | "hi">("en");

  const [answers, setAnswers] = useState<Record<number, "A" | "B" | "C" | "D">>({});
  const [submitted, setSubmitted] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(20 * 60);
  const [analysisFilter, setAnalysisFilter] = useState<"all" | "mistakes" | "skipped" | "correct">("all");
  const [savedScores, setSavedScores] = useState<Record<string, { score: number; total: number }>>({});
  const [isExamActive, setIsExamActive] = useState(false);
  const [hasPausedAttempt, setHasPausedAttempt] = useState(false);
  const [showPaletteDrawer, setShowPaletteDrawer] = useState(false);
  const [confirmModal, setConfirmModal] = useState<null | "submit" | "pause">(null);
  const [showLangMenu, setShowLangMenu] = useState(false);
  const [markedReview, setMarkedReview] = useState<Record<number, boolean>>({});
  const [questionTimes, setQuestionTimes] = useState<Record<number, number>>({});
  const [savedQuestions, setSavedQuestions] = useState<Record<number, boolean>>({});
  const [cbtFontScale, setCbtFontScale] = useState<0 | 1 | 2>(1);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("eca_cbt_font_scale_v1");
      if (saved === "0" || saved === "1" || saved === "2") {
        setCbtFontScale(Number(saved) as 0 | 1 | 2);
      }
    } catch {}
  }, []);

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
  const langMenuRef = useRef<HTMLDivElement | null>(null);
  const swipeTouchRef = useRef<{ x: number; y: number } | null>(null);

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

  useEffect(() => {
    let active = true;
    fetch("/api/cms-state?key=daily_practice_tests")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active) return;
        const arr: DailyTestMeta[] = Array.isArray(d?.value) ? d.value : [];
        const sorted = [...arr].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
        setTests(sorted);
        try {
          window.sessionStorage.setItem("eca_daily_ncert_list_v1", JSON.stringify(sorted));
        } catch {}
        const scores: Record<string, { score: number; total: number }> = {};
        let cbtAttempts: Record<string, any> = {};
        try {
          const rawCbt = localStorage.getItem("eca_cbt_attempts_v1");
          if (rawCbt) cbtAttempts = JSON.parse(rawCbt) || {};
        } catch {}
        sorted.forEach((t) => {
          const key = getTestKey(t);
          const cbtRec = cbtAttempts?.[key];
          if (cbtRec && Number(cbtRec.attempts) > 0) {
            scores[key] = {
              score: Number(cbtRec.firstScore ?? 0),
              total: Number(cbtRec.firstMax || t.totalQuestions || 20),
            };
            return;
          }
          try {
            const raw = localStorage.getItem(STORAGE_PREFIX + key);
            if (raw) {
              const parsed: SavedAttempt = JSON.parse(raw);
              if (parsed.submitted) scores[key] = { score: parsed.score, total: parsed.total };
            }
          } catch {}
        });
        setSavedScores(scores);
        const sp = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
        const reqKey = sp ? (sp.get("test") || sp.get("date")) : null;
        const match = reqKey ? sorted.find((x) => getTestKey(x) === reqKey || x.date === reqKey) : null;
        if (match) setSelectedMeta(match);
        else if (sorted.length > 0) setSelectedMeta(sorted[0]);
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
    if (!selectedMeta?.jsonUrl) return;
    let active = true;
    setLoadingTest(true);
    setTestData(null);
    setCurrentIdx(0);
    setAnalysisFilter("all");
    setIsExamActive(false);
    setHasPausedAttempt(false);
    setShowPaletteDrawer(false);
    setConfirmModal(null);

    fetch("/api/daily-test-data?url=" + encodeURIComponent(selectedMeta.jsonUrl))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: DailyTestPayload | null) => {
        if (!active || !data || !Array.isArray(data.questions)) return;
        setTestData(data);
        const selKey = getTestKey(selectedMeta);
        try {
          window.sessionStorage.setItem(`eca_daily_ncert_q_v1_${selKey}`, JSON.stringify(data.questions));
        } catch {}
        try {
          const rawPaused = localStorage.getItem("eca_cbt_paused_v1");
          const pz = rawPaused ? JSON.parse(rawPaused)?.[selKey] : null;
          if (pz && !pz._clearedAt && typeof pz.timeLeft === "number" && pz.timeLeft > 0) {
            setHasPausedAttempt(true);
            setSubmitted(false);
            return;
          }
        } catch {}
        try {
          const rawCbt = localStorage.getItem("eca_cbt_attempts_v1");
          const attRec = rawCbt ? JSON.parse(rawCbt)?.[selKey] : null;
          if (attRec && Number(attRec.attempts) > 0) {
            setAnswers(attRec.lastAnswers || {});
            setSubmitted(true);
            setHasPausedAttempt(false);
            return;
          }
        } catch {}
        try {
          const raw = localStorage.getItem(STORAGE_PREFIX + selKey);
          if (raw) {
            const saved: SavedAttempt = JSON.parse(raw);
            setAnswers(saved.answers || {});
            setSubmitted(Boolean(saved.submitted));
            if (!saved.submitted) {
              setSecondsLeft(typeof saved.secondsLeft === "number" && saved.secondsLeft > 0 ? saved.secondsLeft : 20 * 60);
              setCurrentIdx(typeof saved.currentIdx === "number" ? saved.currentIdx : 0);
              setHasPausedAttempt(true);
            } else {
              setSecondsLeft(20 * 60);
              setHasPausedAttempt(false);
            }
            return;
          }
        } catch {}
        setAnswers({});
        setSubmitted(false);
        setSecondsLeft(20 * 60);
        setHasPausedAttempt(false);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingTest(false);
      });

    return () => {
      active = false;
    };
  }, [selectedMeta]);

  useEffect(() => {
    if (!testData || submitted || !isExamActive || confirmModal !== null) return;
    const qId = testData.questions[currentIdx]?.id;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
      if (qId !== undefined) {
        setQuestionTimes((prev) => ({ ...prev, [qId]: (prev[qId] || 0) + 1 }));
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [testData, submitted, isExamActive, confirmModal, currentIdx]);

  useEffect(() => {
    if (!isExamActive || submitted) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isExamActive, submitted]);

  // Guard Phone Back, Browser Back, and Keyboard Backspace during active Daily Practice Test
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!isExamActive || submitted) {
      (window as any).__ecaTestActive = false;
      return;
    }

    (window as any).__ecaTestActive = true;
    try {
      if (!window.history.state?.ecaDptGuard) {
        window.history.pushState({ ecaDptGuard: true }, "", window.location.href);
      }
    } catch {}

    const onPopState = () => {
      try {
        window.history.pushState({ ecaDptGuard: true }, "", window.location.href);
      } catch {}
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

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Backspace") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
      e.preventDefault();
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
    window.addEventListener("keydown", onKeyDown);
    return () => {
      (window as any).__ecaTestActive = false;
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyDown);
      try {
        if (window.history.state?.ecaDptGuard) {
          window.history.replaceState({}, "", window.location.href);
        }
      } catch {}
    };
  }, [isExamActive, submitted, showPaletteDrawer, confirmModal]);

  const handleSubmit = () => {
    if (!testData || !selectedMeta) return;
    let correctCount = 0, wrongCount = 0;
    testData.questions.forEach((q) => {
      const picked = answers[q.id];
      if (picked === q.correct) correctCount += 1;
      else if (picked) wrongCount += 1;
    });
    const netScore = Number((correctCount - wrongCount / 3).toFixed(2));
    const payload: SavedAttempt = {
      answers,
      submitted: true,
      score: netScore,
      total: testData.questions.length,
      completedAt: new Date().toISOString(),
    };
    setSubmitted(true);
    setIsExamActive(false);
    setHasPausedAttempt(false);
    setConfirmModal(null);
    setShowPaletteDrawer(false);
    setAnalysisFilter("all");
    setSavedScores((prev) => ({
      ...prev,
      [getTestKey(selectedMeta)]: { score: netScore, total: testData.questions.length },
    }));
    try {
      localStorage.setItem(STORAGE_PREFIX + getTestKey(selectedMeta), JSON.stringify(payload));
    } catch {}
  };

  const handlePauseExam = () => {
    if (testData && selectedMeta) {
      const payload: SavedAttempt = {
        answers,
        submitted: false,
        score: 0,
        total: testData.questions.length,
        completedAt: new Date().toISOString(),
        secondsLeft,
        currentIdx,
      };
      try {
        localStorage.setItem(STORAGE_PREFIX + getTestKey(selectedMeta), JSON.stringify(payload));
      } catch {}
      setHasPausedAttempt(true);
    }
    setConfirmModal(null);
    setShowPaletteDrawer(false);
    setIsExamActive(false);
  };

  const handleReattempt = () => {
    if (!selectedMeta) return;
    setAnswers({});
    setSubmitted(false);
    setCurrentIdx(0);
    setSecondsLeft(20 * 60);
    setAnalysisFilter("all");
    setHasPausedAttempt(false);
    setConfirmModal(null);
    setShowPaletteDrawer(false);
    setIsExamActive(true);
    try {
      localStorage.removeItem(STORAGE_PREFIX + getTestKey(selectedMeta));
    } catch {}
  };

  const stats = useMemo(() => {
    if (!testData) return { correct: 0, wrong: 0, skipped: 0, accuracy: 0, netScore: 0, penalty: 0, bySubject: [] as { subject: string; correct: number; total: number }[] };
    let correct = 0;
    let wrong = 0;
    let skipped = 0;
    const subMap: Record<string, { correct: number; total: number }> = {};

    testData.questions.forEach((q) => {
      const sub = q.subject || "General Studies";
      if (!subMap[sub]) subMap[sub] = { correct: 0, total: 0 };
      subMap[sub].total += 1;
      const picked = answers[q.id];
      if (!picked) skipped += 1;
      else if (picked === q.correct) {
        correct += 1;
        subMap[sub].correct += 1;
      } else {
        wrong += 1;
      }
    });

    const attempted = correct + wrong;
    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
    const bySubject = Object.entries(subMap).map(([subject, v]) => ({ subject, ...v }));
    const penalty = Number((wrong / 3).toFixed(2));
    const netScore = Number((correct - wrong / 3).toFixed(2));
    return { correct, wrong, skipped, accuracy, netScore, penalty, bySubject };
  }, [testData, answers]);

  const filteredQuestions = useMemo(() => {
    if (!testData) return [];
    return testData.questions.filter((q) => {
      const picked = answers[q.id];
      if (analysisFilter === "mistakes") return Boolean(picked && picked !== q.correct);
      if (analysisFilter === "skipped") return !picked;
      if (analysisFilter === "correct") return picked === q.correct;
      return true;
    });
  }, [testData, answers, analysisFilter]);

  const subjectList = NCERT_SUBJECT_ORDER;

  const activeSubFilters = useMemo(() => NCERT_SUB_FILTERS[subjectFilter] || [], [subjectFilter]);

  const visibleTests = useMemo(() => {
    return tests.filter((t) => {
      const { subject, subSubject } = inferNcertSubjectAndSub(t);
      if (dateFilter && t.date !== dateFilter) return false;
      if (subjectFilter !== "All" && subject !== subjectFilter) return false;
      if (subSubjectFilter !== "All" && subSubject !== subSubjectFilter) return false;
      return true;
    });
  }, [tests, dateFilter, subjectFilter, subSubjectFilter]);

  const hrs = String(Math.floor(secondsLeft / 3600)).padStart(2, "0");
  const mins = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");
  const fmtQTime = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const activeQ = testData?.questions?.[currentIdx];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <span className="inline-block bg-red-50 text-[#E60000] text-xs font-extrabold px-3 py-1 rounded-full uppercase tracking-wider">
            Daily 7:00 AM Live NCERT Quiz
          </span>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1B3D] mt-2">
            Daily NCERT Quiz (20 MCQs) &amp; Past Archive
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            20 Subject-wise Class 6-12 NCERT MCQs every morning at 7:00 AM IST (+1 Correct, -1/3 Negative Marking). Attempt today&apos;s or any past date quiz anytime.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setLang("en")}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition flex items-center gap-1.5 ${
              lang === "en" ? "bg-[#0B1B3D] text-white border-[#0B1B3D]" : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <Languages className="w-3.5 h-3.5" /> English
          </button>
          <button
            type="button"
            onClick={() => setLang("hi")}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
              lang === "hi" ? "bg-[#0B1B3D] text-white border-[#0B1B3D]" : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            हिन्दी
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="order-2 lg:order-1 lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-extrabold text-[#0B1B3D] flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-[#E60000]" /> All NCERT Quizzes ({tests.length})
              </h2>
              {(dateFilter || subjectFilter !== "All" || subSubjectFilter !== "All") && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFilter("");
                    setSubjectFilter("All");
                    setSubSubjectFilter("All");
                  }}
                  className="text-[11px] font-bold text-[#E60000] hover:underline"
                >
                  Reset
                </button>
              )}
            </div>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#0B1B3D]"
            />
            {subjectList.length > 0 && (
              <div className="space-y-2">
                <select
                  value={subjectFilter}
                  onChange={(e) => {
                    setSubjectFilter(e.target.value);
                    setSubSubjectFilter("All");
                  }}
                  className="w-full px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl bg-white text-[#0B1B3D] focus:outline-none focus:border-[#0B1B3D]"
                >
                  <option value="All">All Subjects ({tests.length})</option>
                  {subjectList.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
                {activeSubFilters.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSubSubjectFilter("All")}
                      className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border transition ${
                        subSubjectFilter === "All"
                          ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      All {subjectFilter}
                    </button>
                    {activeSubFilters.map((ss) => (
                      <button
                        key={ss}
                        type="button"
                        onClick={() => setSubSubjectFilter(ss)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border transition ${
                          subSubjectFilter === ss
                            ? "bg-[#E60000] text-white border-[#E60000]"
                            : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {ss}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            {loadingList ? (
              <p className="text-xs text-slate-500 py-4 text-center">Loading daily tests...</p>
            ) : visibleTests.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No tests available yet. Daily NCERT Quiz auto-publishes at 7:00 AM IST.
              </p>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {visibleTests.map((t) => {
                  const tKey = getTestKey(t);
                  const isSel = selectedMeta ? getTestKey(selectedMeta) === tKey : false;
                  const done = savedScores[tKey];
                  return (
                    <button
                      key={tKey}
                      type="button"
                      onClick={() => {
                        setSelectedMeta(t);
                        if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition ${
                        isSel
                          ? "bg-[#0B1B3D] text-white border-[#0B1B3D] shadow-sm"
                          : "bg-slate-50/70 hover:bg-slate-100 text-slate-800 border-slate-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold">{formatDateLabel(t.date)}</span>
                        {done ? (
                          <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${isSel ? "bg-green-500 text-white" : "bg-green-100 text-green-800"}`}>
                            Score: {done.score}/{done.total}
                          </span>
                        ) : (
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isSel ? "bg-white/15 text-white" : "bg-red-50 text-[#E60000]"}`}>
                            20 MCQs
                          </span>
                        )}
                      </div>
                      <p className={`text-[11px] mt-1 line-clamp-1 ${isSel ? "text-slate-200" : "text-slate-600"}`}>
                        {formatNcertTopicTitle(t)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        <section className="order-1 lg:order-2 lg:col-span-8 space-y-5">
          {!selectedMeta ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center">
              <p className="text-base font-bold text-[#0B1B3D]">Daily NCERT Quiz Launches at 7:00 AM IST</p>
              <p className="text-xs text-slate-600 mt-1">Select any date from the left archive to attempt the full 20-MCQ NCERT quiz and download branded PDFs.</p>
            </div>
          ) : loadingTest || !testData ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
              Loading 20 MCQs for {formatDateLabel(selectedMeta.date)}...
            </div>
          ) : !submitted ? (
            !isExamActive ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm text-center space-y-5">
                <div className="inline-flex items-center gap-2 bg-red-50 text-[#E60000] text-xs font-extrabold px-3.5 py-1.5 rounded-full">
                  <Calendar className="w-3.5 h-3.5" /> {formatDateLabel(selectedMeta.date)}
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#0B1B3D]">
                    {formatNcertTopicTitle(selectedMeta)}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600">
                    {testData.questions.length} MCQs &bull; 20 Minutes &bull; +1 Correct, -1/3 Negative Marking &bull; Bilingual (EN / HI)
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      const tKey = getTestKey(selectedMeta);
                      try {
                        window.sessionStorage.setItem("eca_cbt_explicit_entry_v1", String(Date.now()));
                      } catch {}
                      router.push(`/daily-practice-test/live-cbt?dailyTest=${encodeURIComponent(tKey)}`);
                    }}
                    className="bg-[#E60000] hover:bg-red-700 text-white text-sm font-extrabold px-7 py-3 rounded-xl shadow-sm transition"
                  >
                    {hasPausedAttempt ? "Resume Live CBT Test" : "Start Live CBT Test"}
                  </button>
                  {hasPausedAttempt && (
                    <button
                      type="button"
                      onClick={() => {
                        const tKey = getTestKey(selectedMeta);
                        try {
                          window.sessionStorage.setItem("eca_cbt_explicit_entry_v1", String(Date.now()));
                        } catch {}
                        router.push(`/daily-practice-test/live-cbt?dailyTest=${encodeURIComponent(tKey)}&fresh=1`);
                      }}
                      className="bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-extrabold px-4 py-3 rounded-xl transition"
                    >
                      Restart Fresh
                    </button>
                  )}
                </div>
                {(selectedMeta.englishPdfUrl || selectedMeta.hindiPdfUrl) && (
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    {selectedMeta.englishPdfUrl && (
                      <a
                        href={`/api/download-pdf?url=${encodeURIComponent(selectedMeta.englishPdfUrl)}`}
                        download
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold px-4 py-2 rounded-xl transition"
                      >
                        <Download className="w-3.5 h-3.5" /> English PDF
                      </a>
                    )}
                    {selectedMeta.hindiPdfUrl && (
                      <a
                        href={`/api/download-pdf?url=${encodeURIComponent(selectedMeta.hindiPdfUrl)}`}
                        download
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] border border-slate-200 text-xs font-extrabold px-4 py-2 rounded-xl transition"
                      >
                        <Download className="w-3.5 h-3.5" /> Hindi PDF
                      </a>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className={`eca-cbt-shell ${fontScaleClass} fixed inset-0 z-[9999] bg-slate-50 flex flex-col h-[100dvh] w-full overflow-hidden`}>
                {/* 1. Compact App Top Bar: HH:MM:SS Timer + Title | Pause, Submit, 3-Dots Palette */}
                <header className="eca-cbt-header bg-[#0B1B3D] text-white border-b border-slate-700/70 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 shrink-0 shadow-xs">
                  <div className="min-w-0 flex-1">
                    <h2 className="text-xs sm:text-sm font-extrabold text-white truncate leading-tight">
                      {formatCbtSubjectTitle(selectedMeta.title, lang)} ({formatDateLabel(selectedMeta.date)})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setConfirmModal("pause")}
                      title="Pause Test"
                      aria-label="Pause Test"
                      className="inline-flex items-center gap-1.5 text-[13px] sm:text-sm font-black text-white hover:text-slate-100 tracking-wide tabular-nums mt-0.5 py-0.5 pr-1.5 -ml-0.5 rounded-md hover:bg-white/10 transition"
                    >
                      <span className="inline-flex items-center justify-center w-[18px] h-[18px] rounded-full border-2 border-white bg-white/15 shrink-0">
                        <Pause className="w-2.5 h-2.5 fill-white text-white" strokeWidth={3} />
                      </span>
                      <span className="font-black text-white">{hrs}:{mins}:{secs}</span>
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
                      onClick={() => setConfirmModal("pause")}
                      className="bg-white/10 hover:bg-white/20 border border-white/25 text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg transition"
                    >
                      Pause / Exit
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmModal("submit")}
                      className="bg-[#C81E1E] hover:bg-[#B01818] text-white text-[11px] sm:text-xs font-bold px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg transition"
                    >
                      Submit
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPaletteDrawer((v) => !v)}
                      aria-label="Open Question Palette"
                      title="Question Palette"
                      className="p-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white transition inline-flex items-center justify-center"
                    >
                      <Menu className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                    </button>
                  </div>
                </header>

                {/* 2. Question Meta Strip: [Circle | Per-Q Timer | Save] -- [ECA Logo] -- [Lang Icon | Dark/Light] */}
                <div className="eca-cbt-strip bg-white border-b border-slate-200 px-3 sm:px-5 py-2 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center text-xs sm:text-sm font-extrabold border-2 transition ${
                        activeQ && answers[activeQ.id]
                          ? "bg-emerald-600 border-emerald-600 text-white shadow-xs"
                          : "bg-slate-100 border-slate-300 text-[#0B1B3D]"
                      }`}
                    >
                      {currentIdx + 1}
                    </span>
                    <span className="h-4 w-px bg-slate-300/70" />
                    <div className="inline-flex items-center gap-1 text-xs font-mono font-bold text-slate-600">
                      <Clock className="w-3.5 h-3.5 opacity-80 shrink-0" />
                      <span>{fmtQTime(activeQ ? questionTimes[activeQ.id] || 0 : 0)}</span>
                    </div>
                    {activeQ && (
                      <button
                        type="button"
                        onClick={() =>
                          setSavedQuestions((prev) => ({ ...prev, [activeQ.id]: !prev[activeQ.id] }))
                        }
                        aria-label="Save Question"
                        title="Save Question"
                        className={`p-1.5 rounded-lg border transition ${
                          savedQuestions[activeQ.id]
                            ? "bg-amber-50 border-amber-400 text-amber-600"
                            : "border-transparent text-slate-500 hover:bg-slate-100 hover:text-[#0B1B3D]"
                        }`}
                      >
                        <Bookmark className={`w-4 h-4 ${savedQuestions[activeQ.id] ? "fill-amber-500 text-amber-500" : ""}`} />
                      </button>
                    )}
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

                {/* 3. Continuous Book-Page Swipe Question Area (Prev + Current + Next live side-by-side) */}
                {(() => {
                  const renderDptPage = (targetIdx: number, interactive: boolean) => {
                    const pageQ = testData.questions[targetIdx];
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
                      currentIndex={currentIdx}
                      totalCount={testData.questions.length}
                      onIndexChange={(idx) => setCurrentIdx(idx)}
                      className="flex-1 min-h-0"
                      pageClassName="px-3 sm:px-6 pt-2.5 pb-4 sm:pt-3 sm:pb-5"
                      prevPage={currentIdx > 0 ? renderDptPage(currentIdx - 1, false) : null}
                      nextPage={currentIdx < testData.questions.length - 1 ? renderDptPage(currentIdx + 1, false) : null}
                    >
                      {renderDptPage(currentIdx, true)}
                    </CbtSwipeDeck>
                  );
                })()}

                {/* 4. Single-Row Premium Bottom Bar: ONLY 3 Bold Outlined Buttons (NO Clear Button) */}
                <footer className="eca-cbt-footer bg-white border-t border-slate-200 shrink-0 shadow-[0_-2px_10px_rgba(0,0,0,0.05)]">
                  <div className="max-w-4xl mx-auto px-3 sm:px-6 py-2.5 sm:py-3 grid grid-cols-3 gap-2 sm:gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        activeQ &&
                        setMarkedReview((prev) => ({ ...prev, [activeQ.id]: !prev[activeQ.id] }))
                      }
                      className={`w-full py-2.5 sm:py-3 px-2 sm:px-4 rounded-xl text-xs sm:text-sm font-extrabold border-[1.5px] flex items-center justify-center gap-1.5 transition ${
                        activeQ && markedReview[activeQ.id]
                          ? "eca-cbt-btn-active border-[#0B1B3D] bg-[#0B1B3D] text-white"
                          : "eca-cbt-btn border-slate-400 bg-white text-[#0B1B3D] hover:bg-slate-50"
                      }`}
                    >
                      <Flag className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Mark Review</span>
                    </button>

                    <button
                      type="button"
                      disabled={currentIdx === 0}
                      onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                      className="eca-cbt-btn w-full py-2.5 sm:py-3 px-2 sm:px-4 rounded-xl border-[1.5px] border-slate-400 bg-white text-xs sm:text-sm font-extrabold text-[#0B1B3D] hover:bg-slate-50 disabled:opacity-40 transition"
                    >
                      Previous
                    </button>

                    {currentIdx < testData.questions.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => setCurrentIdx((i) => Math.min(testData.questions.length - 1, i + 1))}
                        className="eca-cbt-btn eca-cbt-btn-primary w-full py-2.5 sm:py-3 px-2 sm:px-4 rounded-xl border-[1.5px] border-[#0B1B3D] bg-white text-[#0B1B3D] text-xs sm:text-sm font-extrabold hover:bg-slate-50 transition"
                      >
                        Save &amp; Next
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmModal("submit")}
                        className="eca-cbt-btn eca-cbt-btn-primary w-full py-2.5 sm:py-3 px-2 sm:px-4 rounded-xl border-[1.5px] border-[#0B1B3D] bg-white text-[#0B1B3D] text-xs sm:text-sm font-extrabold hover:bg-slate-50 transition"
                      >
                        Finish &amp; Submit
                      </button>
                    )}
                  </div>
                  <div className="eca-cbt-footer-strip bg-slate-100 border-t border-slate-200 h-3 sm:h-3.5 pb-[env(safe-area-inset-bottom)]" />
                </footer>

                {/* Half-Screen Right-Side Question Palette Drawer (50% width) */}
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
                            Ans: {Object.keys(answers).length} &bull; Left: {testData.questions.length - Object.keys(answers).length}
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
                          {testData.questions.map((q, idx) => {
                            const answered = Boolean(answers[q.id]);
                            const rev = Boolean(markedReview[q.id]);
                            const active = idx === currentIdx;
                            return (
                              <button
                                key={q.id}
                                type="button"
                                onClick={() => setCurrentIdx(idx)}
                                className={`h-9 rounded-lg text-xs font-extrabold transition ${
                                  rev
                                    ? "bg-purple-600 text-white"
                                    : answered
                                      ? "bg-emerald-600 text-white"
                                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                                } ${active ? "ring-2 ring-offset-1 ring-[#E60000]" : ""}`}
                              >
                                {idx + 1}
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
                )}

                {/* Simple 2-Button Yes/No Confirmation Modal */}
                {confirmModal && (
                  <div
                    className="fixed inset-0 z-[10001] bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
                    onClick={() => setConfirmModal(null)}
                  >
                    <div
                      className="eca-cbt-card bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-6 space-y-4 text-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {confirmModal === "submit" ? (
                        <>
                          <h3 className="text-lg font-extrabold text-[#0B1B3D]">
                            Do you want to submit the test?
                          </h3>
                          <p className="text-xs font-semibold text-slate-600">
                            Answered: {Object.keys(answers).length} / {testData.questions.length}
                          </p>
                          <div className="grid grid-cols-2 gap-3 pt-1">
                            <button
                              type="button"
                              onClick={() => setConfirmModal(null)}
                              className="eca-cbt-btn w-full border border-slate-300 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-sm font-extrabold py-2.5 rounded-xl transition"
                            >
                              No
                            </button>
                            <button
                              type="button"
                              onClick={handleSubmit}
                              className="w-full bg-[#C81E1E] hover:bg-[#B01818] text-white text-sm font-extrabold py-2.5 rounded-xl shadow-xs transition"
                            >
                              Yes, Submit
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <h3 className="text-lg font-extrabold text-[#0B1B3D]">
                            Do you want to pause the test?
                          </h3>
                          <p className="text-xs font-semibold text-slate-600">
                            Your remaining time, current question, and answers will be saved so you can resume later.
                          </p>
                          <div className="grid grid-cols-2 gap-3 pt-1">
                            <button
                              type="button"
                              onClick={() => setConfirmModal(null)}
                              className="eca-cbt-btn w-full border border-slate-300 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-sm font-extrabold py-2.5 rounded-xl transition"
                            >
                              No
                            </button>
                            <button
                              type="button"
                              onClick={handlePauseExam}
                              className="w-full bg-[#0B1B3D] hover:bg-slate-800 text-white text-sm font-extrabold py-2.5 rounded-xl shadow-xs transition"
                            >
                              Yes, Pause
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          ) : (
            <div className="space-y-5">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Trophy className="w-6 h-6 text-[#E60000]" />
                    <div>
                      <h2 className="text-lg font-extrabold text-[#0B1B3D]">
                        Result &amp; Performance Analysis
                      </h2>
                      <p className="text-xs text-slate-500">{formatDateLabel(selectedMeta.date)}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const tKey = getTestKey(selectedMeta);
                        try {
                          window.sessionStorage.setItem("eca_cbt_explicit_entry_v1", String(Date.now()));
                        } catch {}
                        router.push(`/daily-practice-test/live-cbt?dailyTest=${encodeURIComponent(tKey)}&mode=scorecard`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold transition"
                    >
                      <Trophy className="w-3.5 h-3.5" /> Full Scorecard &amp; Solutions
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const tKey = getTestKey(selectedMeta);
                        try {
                          window.sessionStorage.setItem("eca_cbt_explicit_entry_v1", String(Date.now()));
                        } catch {}
                        router.push(`/daily-practice-test/live-cbt?dailyTest=${encodeURIComponent(tKey)}&fresh=1`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Re-Attempt
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-blue-50/70 rounded-xl p-3.5 text-center border border-blue-100">
                    <p className="text-[11px] font-bold text-slate-600">Net Score (-1/3)</p>
                    <p className="text-xl font-extrabold text-[#0B1B3D] mt-0.5">{stats.netScore}/{testData.questions.length}</p>
                    <p className="text-[10px] font-semibold text-slate-500">Penalty: -{stats.penalty}</p>
                  </div>
                  <div className="bg-green-50 rounded-xl p-3.5 text-center border border-green-100">
                    <p className="text-[11px] font-bold text-green-700">Correct</p>
                    <p className="text-xl font-extrabold text-green-700 mt-0.5">{stats.correct}</p>
                  </div>
                  <div className="bg-red-50 rounded-xl p-3.5 text-center border border-red-100">
                    <p className="text-[11px] font-bold text-[#E60000]">Mistakes</p>
                    <p className="text-xl font-extrabold text-[#E60000] mt-0.5">{stats.wrong}</p>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3.5 text-center border border-slate-200">
                    <p className="text-[11px] font-bold text-slate-600">Accuracy</p>
                    <p className="text-xl font-extrabold text-[#0B1B3D] mt-0.5">{stats.accuracy}%</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5 pt-2">
                  {selectedMeta.englishPdfUrl && (
                    <a
                      href={`/api/download-pdf?url=${encodeURIComponent(selectedMeta.englishPdfUrl)}`}
                      download
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
                    >
                      <Download className="w-4 h-4" /> Download English PDF
                    </a>
                  )}
                  {selectedMeta.hindiPdfUrl && (
                    <a
                      href={`/api/download-pdf?url=${encodeURIComponent(selectedMeta.hindiPdfUrl)}`}
                      download
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
                    >
                      <Download className="w-4 h-4" /> Download Hindi PDF
                    </a>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100">
                  <p className="text-xs font-extrabold text-[#0B1B3D] mb-2">Subject-wise Breakdown</p>
                  <div className="flex flex-wrap gap-2">
                    {stats.bySubject.map((s) => (
                      <span key={s.subject} className="text-[11px] font-bold bg-slate-100 text-slate-800 px-2.5 py-1 rounded-lg">
                        {s.subject}: {s.correct}/{s.total}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-[#0B1B3D] flex items-center gap-1.5">
                    <Filter className="w-4 h-4 text-[#E60000]" /> Detailed Question Analysis
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["all", `Full Analysis (${testData.questions.length})`],
                        ["mistakes", `See Mistakes Only (${stats.wrong})`],
                        ["skipped", `Skipped (${stats.skipped})`],
                        ["correct", `Correct (${stats.correct})`],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setAnalysisFilter(k)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold border transition ${
                          analysisFilter === k
                            ? k === "mistakes"
                              ? "bg-[#E60000] text-white border-[#E60000]"
                              : "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                            : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredQuestions.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">No questions in this filter.</p>
                ) : (
                  <div className="space-y-4">
                    {filteredQuestions.map((q) => {
                      const picked = answers[q.id];
                      const isCorrect = picked === q.correct;
                      const opts = lang === "hi" ? q.optionsHi : q.optionsEn;
                      return (
                        <div key={q.id} className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold text-[#0B1B3D] bg-blue-50 px-2.5 py-0.5 rounded">
                              Q{q.id} &bull; {q.subject}
                            </span>
                            {isCorrect ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-green-700">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Correct
                              </span>
                            ) : picked ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#E60000]">
                                <XCircle className="w-3.5 h-3.5" /> Wrong (Your Answer: {picked})
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold text-slate-500">Skipped</span>
                            )}
                          </div>
                          <div className="text-sm sm:text-base font-normal text-slate-900 leading-relaxed">
                            {renderExamStem(lang === "hi" ? q.questionHi : q.questionEn)}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                            {(["A", "B", "C", "D"] as const).map((o) => {
                              const right = q.correct === o;
                              const wrongPick = picked === o && !right;
                              return (
                                <div
                                  key={o}
                                  className={`px-3 py-2 rounded-lg border ${
                                    right
                                      ? "bg-green-50 border-green-400 text-green-900 font-bold"
                                      : wrongPick
                                        ? "bg-red-50 border-red-400 text-red-900 font-bold"
                                        : "bg-slate-50 border-slate-200 text-slate-700"
                                  }`}
                                >
                                  <span className="font-extrabold mr-1.5">{o}.</span>
                                  {opts?.[o]}
                                </div>
                              );
                            })}
                          </div>
                          <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-4 text-[15px] sm:text-base text-slate-800 leading-[1.75]">
                            <span className="font-extrabold text-[#0B1B3D] block mb-1">
                              {lang === "hi" ? "व्याख्या:" : "Explanation:"}
                            </span>
                            {renderExamExplanation(lang === "hi" ? q.explanationHi : q.explanationEn)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    
      <SmartQuizzesFeed targetSection="daily_practice" />
</div>
  );
}
