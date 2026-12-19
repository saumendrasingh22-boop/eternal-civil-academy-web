"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Trophy,
  Clock,
  Target,
  Award,
  Lock,
  Flag,
  UserCheck,
  ClipboardList,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Share2,
  BarChart3,
  SlidersHorizontal,
  BookOpen,
} from "lucide-react";
import {
  computeExamCutoff,
  type CutoffCategory,
} from "@/lib/examCutoffEngine";

interface RankedEntry {
  rank: number;
  studentKey: string;
  studentName: string;
  score: number;
  maxMarks: number;
  correct: number;
  wrong: number;
  skipped: number;
  accuracy: number;
  timeTakenSec: number;
  submittedAt: string;
}

interface CohortStats {
  score: number;
  accuracy: number;
  correct: number;
  wrong: number;
  attempted: number;
  timeTakenSec: number;
}

export interface SubjectPerfItem {
  subject: string;
  total: number;
  correct: number;
  wrong: number;
  skipped: number;
  pct: number;
}

export interface AttemptHistoryItem {
  attemptNo: number;
  score: number;
  maxMarks: number;
  attempted: number;
  correct: number;
  wrong: number;
  skipped: number;
  accuracy: number;
  timeTakenSec: number;
  submittedAt?: string;
}

interface CbtLeaderboardCardProps {
  slug: string;
  score: number;
  maxMarks: number;
  correct: number;
  wrong: number;
  skipped: number;
  accuracy: number;
  timeTakenSec: number;
  lang?: "en" | "hi";
  testTitle?: string;
  examTag?: string;
  manualGeneralCutoff?: number | null;
  subjectBreakdown?: SubjectPerfItem[];
  onOpenSolutions?: () => void;
  solutionsListSlot?: React.ReactNode;
  activeTabOverride?: "analysis" | "solutions" | "leaderboard";
  onTabChange?: (tab: "analysis" | "solutions" | "leaderboard") => void;
  attemptHistory?: AttemptHistoryItem[];
}

type CompareMetric = "score" | "accuracy" | "attempted" | "correct" | "wrong" | "time";
type StrengthFilter = "all" | "weak" | "average" | "strong";

const CATEGORIES: CutoffCategory[] = ["General", "OBC / EWS", "SC", "ST"];

function formatDuration(sec: number): string {
  const s = Math.max(1, Math.round(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${rem}s`;
  return `${rem}s`;
}

function formatNum(n: number): string {
  if (!Number.isFinite(n)) return "0";
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}

function getOrCreateStudentKey(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = window.localStorage.getItem("eca_student_profile_v1");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.studentKey) return String(parsed.studentKey);
      const key = `stu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      window.localStorage.setItem("eca_student_profile_v1", JSON.stringify({ ...parsed, studentKey: key }));
      return key;
    }
    const key = `stu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem("eca_student_profile_v1", JSON.stringify({ studentKey: key, studentName: "" }));
    return key;
  } catch {
    return `stu-${Date.now().toString(36)}`;
  }
}

export default function CbtLeaderboardCard({
  slug,
  score,
  maxMarks,
  correct,
  wrong,
  skipped,
  accuracy,
  timeTakenSec,
  lang = "en",
  testTitle = "",
  examTag = "",
  manualGeneralCutoff = null,
  subjectBreakdown = [],
  onOpenSolutions,
  solutionsListSlot,
  activeTabOverride,
  onTabChange,
  attemptHistory = [],
}: CbtLeaderboardCardProps) {
  // #23 Strictly English-only Scorecard UI (0 Hindi UI labels)
  const isHi = false;
  void lang;
  const totalQs = Math.max(1, correct + wrong + skipped);
  const attemptedQs = correct + wrong;

  const [internalTab, setInternalTab] = useState<"analysis" | "solutions" | "leaderboard">(activeTabOverride || "analysis");
  const activeTab = activeTabOverride || internalTab;
  const setActiveTab = (t: "analysis" | "solutions" | "leaderboard") => {
    setInternalTab(t);
    if (onTabChange) onTabChange(t);
  };
  const [category, setCategory] = useState<CutoffCategory>("General");
  const [compareMetric, setCompareMetric] = useState<CompareMetric>("score");
  const [strengthFilter, setStrengthFilter] = useState<StrengthFilter>("all");
  const [simMarks, setSimMarks] = useState<number>(Math.max(0, Math.min(maxMarks, score)));

  const [studentKey, setStudentKey] = useState("");
  const [studentName, setStudentName] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [hasUnlockedRank, setHasUnlockedRank] = useState(false);
  const [profileChecked, setProfileChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [rank, setRank] = useState<number | null>(null);
  const [totalParticipants, setTotalParticipants] = useState<number>(0);
  const [percentile, setPercentile] = useState<number | null>(null);
  const [avgScore, setAvgScore] = useState<number | null>(null);
  const [bestScore, setBestScore] = useState<number | null>(null);
  const [topperStats, setTopperStats] = useState<CohortStats | null>(null);
  const [avgStats, setAvgStats] = useState<CohortStats | null>(null);
  const [allScores, setAllScores] = useState<number[]>([]);
  const [top20, setTop20] = useState<RankedEntry[]>([]);
  const [myEntry, setMyEntry] = useState<RankedEntry | null>(null);

  useEffect(() => {
    setSimMarks(Math.max(0, Math.min(maxMarks, score)));
  }, [score, maxMarks]);

  const submitAndLoad = async (sKey: string, sName: string) => {
    if (!slug || !sName.trim()) {
      setLoading(false);
      return;
    }
    setSavingName(true);
    setLoading(true);
    setErrorMsg("");
    try {
      let alreadySubmitted = false;
      try {
        const rawSub = window.localStorage.getItem("eca_lb_submitted_v1");
        if (rawSub) {
          const parsedSub = JSON.parse(rawSub);
          alreadySubmitted = Boolean(parsedSub && parsedSub[slug]);
        }
      } catch {}

      const postOnce = () =>
        alreadySubmitted
          ? fetch(
              `/api/test-series-leaderboard?slug=${encodeURIComponent(slug)}&studentKey=${encodeURIComponent(sKey)}`
            )
          : fetch("/api/test-series-leaderboard", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                slug,
                studentKey: sKey,
                studentName: sName.trim(),
                score,
                maxMarks,
                correct,
                wrong,
                skipped,
                accuracy,
                timeTakenSec,
                alreadySubmitted: false,
              }),
            });
      let res: Response;
      try {
        res = await postOnce();
      } catch {
        await new Promise((r) => setTimeout(r, 1400));
        res = await postOnce();
      }
      const d = await res.json();
      if (d?.ok) {
        setRank(d.rank);
        setTotalParticipants(d.totalParticipants || 0);
        setPercentile(d.percentile);
        setAvgScore(typeof d.avgScore === "number" ? d.avgScore : null);
        setBestScore(typeof d.bestScore === "number" ? d.bestScore : null);
        setTopperStats(d.topperStats || null);
        setAvgStats(d.avgStats || null);
        setAllScores(Array.isArray(d.allScores) ? d.allScores : []);
        setTop20(Array.isArray(d.top20) ? d.top20 : []);
        setMyEntry(d.myEntry || null);
        setHasUnlockedRank(true);
        try {
          const rawSub = window.localStorage.getItem("eca_lb_submitted_v1");
          const parsedSub = rawSub ? JSON.parse(rawSub) : {};
          if (parsedSub && typeof parsedSub === "object") {
            parsedSub[slug] = true;
            window.localStorage.setItem("eca_lb_submitted_v1", JSON.stringify(parsedSub));
          }
        } catch {}
      } else {
        setErrorMsg(d?.error || "Could not submit rank. Please try again.");
      }
    } catch {
      setErrorMsg("Network error. Please try again.");
    } finally {
      setSavingName(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const key = getOrCreateStudentKey();
    setStudentKey(key);
    let savedName = "";
    try {
      const raw = window.localStorage.getItem("eca_student_profile_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        savedName = String(parsed?.fullName || parsed?.studentName || "").trim();
      }
    } catch {}
    if (savedName) {
      setStudentName(savedName);
      setNameInput(savedName);
      submitAndLoad(key, savedName);
    }
    setProfileChecked(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameInput.trim();
    if (!cleaned) return;
    const key = studentKey || getOrCreateStudentKey();
    setStudentName(cleaned);
    try {
      const raw = window.localStorage.getItem("eca_student_profile_v1");
      const prev = raw ? JSON.parse(raw) : {};
      window.localStorage.setItem(
        "eca_student_profile_v1",
        JSON.stringify({ ...prev, studentKey: key, studentName: cleaned, fullName: prev.fullName || cleaned })
      );
    } catch {}
    await submitAndLoad(key, cleaned);
  };

  // Exam-calibrated dynamic Cut-off + 3-Color Bottle Logic
  const cutoff = useMemo(
    () =>
      computeExamCutoff({
        score,
        maxMarks,
        examHint: `${examTag} ${testTitle} ${slug}`,
        avgScore,
        totalParticipants,
        category,
        manualGeneralCutoff,
      }),
    [score, maxMarks, examTag, testTitle, slug, avgScore, totalParticipants, category, manualGeneralCutoff]
  );

  // Exact proportional fill percentage: strictly 0% if no questions attempted or score <= 0
  const hasAttemptedAny = (Number(correct || 0) + Number(wrong || 0)) > 0;
  const scoreFillPct = hasAttemptedAny
    ? Math.max(0, Math.min(100, (Math.max(0, score) / Math.max(1, maxMarks)) * 100))
    : 0;
  const [animatedFillPct, setAnimatedFillPct] = useState<number>(0);
  useEffect(() => {
    setAnimatedFillPct(0);
    if (scoreFillPct <= 0) return;
    const t = window.setTimeout(() => {
      setAnimatedFillPct(scoreFillPct);
    }, 90);
    return () => window.clearTimeout(t);
  }, [scoreFillPct, slug]);
  const bottleFillClass =
    cutoff.bottleStatus === "green"
      ? "bg-gradient-to-r from-emerald-500 to-green-500"
      : cutoff.bottleStatus === "yellow"
      ? "bg-gradient-to-r from-amber-400 to-yellow-400"
      : "bg-gradient-to-r from-[#E60000] to-rose-500";

  const bottleBadgeClass =
    cutoff.bottleStatus === "green"
      ? "bg-emerald-500/15 text-emerald-700 border-emerald-300"
      : cutoff.bottleStatus === "yellow"
      ? "bg-amber-400/20 text-amber-800 border-amber-300"
      : "bg-red-500/15 text-[#E60000] border-red-300";

  const bottleStatusText =
    cutoff.bottleStatus === "green"
      ? `Cut-off Cleared! (+${formatNum(cutoff.gapMarks)} above)`
      : cutoff.bottleStatus === "yellow"
      ? `Very Close! Just ${formatNum(Math.abs(cutoff.gapMarks))} marks behind Cut-off`
      : `${formatNum(Math.abs(cutoff.gapMarks))} marks behind Cut-off`;

  // Compare chart values: You vs Topper vs Average
  const compareData = useMemo(() => {
    const youStats: CohortStats = {
      score: Math.max(0, score),
      accuracy,
      correct,
      wrong,
      attempted: attemptedQs,
      timeTakenSec,
    };
    const top: CohortStats = topperStats || youStats;
    const avg: CohortStats = avgStats || youStats;

    const getVal = (st: CohortStats) => {
      switch (compareMetric) {
        case "score":
          return Math.max(0, st.score);
        case "accuracy":
          return st.accuracy;
        case "attempted":
          return st.attempted;
        case "correct":
          return st.correct;
        case "wrong":
          return st.wrong;
        case "time":
          return Math.round(st.timeTakenSec / 60); // minutes
      }
    };

    const youV = getVal(youStats);
    const topV = getVal(top);
    const avgV = getVal(avg);
    const unit =
      compareMetric === "accuracy" ? "%" : compareMetric === "time" ? "m" : "";
    const maxScale = Math.max(
      1,
      compareMetric === "score"
        ? maxMarks
        : compareMetric === "accuracy"
        ? 100
        : Math.max(youV, topV, avgV) * 1.15
    );

    return { youV, topV, avgV, maxScale, unit };
  }, [compareMetric, score, accuracy, correct, wrong, attemptedQs, timeTakenSec, topperStats, avgStats, maxMarks]);

  // Live Marks vs Rank prediction using actual leaderboard distribution
  const hasCohortData = hasUnlockedRank && allScores.length > 0 && totalParticipants >= 1;
  const simulatedRank = useMemo(() => {
    if (!hasCohortData) return null;
    let ahead = 0;
    for (const sc of allScores) {
      if (sc > simMarks) ahead++;
    }
    return Math.min(Math.max(1, totalParticipants), ahead + 1);
  }, [hasCohortData, allScores, simMarks, totalParticipants]);

  const filteredSubjects = useMemo(() => {
    return subjectBreakdown.filter((s) => {
      if (strengthFilter === "weak") return s.pct < 45;
      if (strengthFilter === "average") return s.pct >= 45 && s.pct < 70;
      if (strengthFilter === "strong") return s.pct >= 70;
      return true;
    });
  }, [subjectBreakdown, strengthFilter]);

  const handleChallengeWhatsApp = () => {
    const shareUrl =
      typeof window !== "undefined" ? `${window.location.origin}/test-series` : "https://www.eternalcivilacademy.com/test-series";
    const text = `🏆 I scored ${formatNum(score)}/${maxMarks} (${accuracy}% Accuracy)${
      rank ? ` — Rank #${rank}` : ""
    } in ${testTitle || "Live Mock Test"} on Eternal Civil Academy!\n\nCan you beat my score? Attempt now:\n${shareUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  };

  const isMyRowInTop20 = Boolean(myEntry && top20.some((e) => e.studentKey === myEntry.studentKey));

  // Point 4: Mobile horizontal swipe across Analysis | Solutions | Scoreboard tabs
  const tabSwipeRef = useRef<{ x: number; y: number; ts: number } | null>(null);
  const availableTabs: Array<"analysis" | "solutions" | "leaderboard"> =
    solutionsListSlot || onOpenSolutions
      ? ["analysis", "solutions", "leaderboard"]
      : ["analysis", "leaderboard"];

  const handleTabSwipeStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      tabSwipeRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target) {
      // Never hijack range sliders or horizontally scrollable tables/strips
      if (target.closest('input[type="range"], input, textarea, select')) {
        tabSwipeRef.current = null;
        return;
      }
      let cur: HTMLElement | null = target;
      while (cur && cur !== e.currentTarget) {
        if (cur.scrollWidth > cur.clientWidth + 6) {
          const ovx = window.getComputedStyle(cur).overflowX;
          if (ovx === "auto" || ovx === "scroll") {
            tabSwipeRef.current = null;
            return;
          }
        }
        cur = cur.parentElement;
      }
    }
    const t = e.touches[0];
    tabSwipeRef.current = { x: t.clientX, y: t.clientY, ts: Date.now() };
  };

  const handleTabSwipeEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = tabSwipeRef.current;
    tabSwipeRef.current = null;
    if (!start || e.changedTouches.length === 0) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    const dt = Date.now() - start.ts;
    if (dt > 650 || Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.45) return;
    const curIdx = availableTabs.indexOf(activeTab);
    if (curIdx < 0) return;
    const nextIdx = dx < 0 ? curIdx + 1 : curIdx - 1;
    if (nextIdx < 0 || nextIdx >= availableTabs.length) return;
    const nextTab = availableTabs[nextIdx];
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(6);
      }
    } catch {}
    if (nextTab === "solutions" && !solutionsListSlot && onOpenSolutions) {
      onOpenSolutions();
    } else {
      setActiveTab(nextTab);
    }
  };

  return (
    <div
      className="space-y-5 touch-pan-y"
      onTouchStart={handleTabSwipeStart}
      onTouchEnd={handleTabSwipeEnd}
    >
      {/* #24 Larger 3-Tab Switcher: Analysis | Solutions | Scoreboard (#25) */}
      <div className="flex items-center border-b-2 border-slate-200 bg-slate-50/80 rounded-t-xl px-1.5 pt-1.5 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab("analysis")}
          className={`flex-1 py-3.5 text-[15px] sm:text-base font-black tracking-tight border-b-[3px] -mb-[2px] rounded-t-lg transition ${
            activeTab === "analysis"
              ? "border-[#122344] text-[#0B1B3D] bg-white shadow-2xs"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Analysis
        </button>

        {(solutionsListSlot || onOpenSolutions) && (
          <button
            type="button"
            onClick={() => {
              if (solutionsListSlot) {
                setActiveTab("solutions");
              } else if (onOpenSolutions) {
                onOpenSolutions();
              }
            }}
            className={`flex-1 py-3.5 text-[15px] sm:text-base font-black tracking-tight border-b-[3px] -mb-[2px] rounded-t-lg transition ${
              activeTab === "solutions"
                ? "border-[#122344] text-[#0B1B3D] bg-white shadow-2xs"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Solutions
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab("leaderboard")}
          className={`flex-1 py-3.5 text-[15px] sm:text-base font-black tracking-tight border-b-[3px] -mb-[2px] rounded-t-lg transition ${
            activeTab === "leaderboard"
              ? "border-[#122344] text-[#0B1B3D] bg-white shadow-2xs"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Scoreboard
        </button>
      </div>

      {/* #26 Multi-Attempt History Strip (Shown across Analysis, Solutions & Scoreboard; 1st attempt official rank preserved) */}
      {attemptHistory.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white/95 p-3.5 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              Attempt History ({attemptHistory.length})
            </span>
            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-[#122344]">
              1st Attempt = Official Rank
            </span>
          </div>
          <div className="flex items-stretch gap-2 overflow-x-auto eca-no-scrollbar pb-0.5">
            {attemptHistory.map((att) => (
              <div
                key={att.attemptNo}
                className={`shrink-0 min-w-[146px] rounded-xl border px-3 py-2 text-left ${
                  att.attemptNo === 1
                    ? "border-[#122344]/30 bg-slate-50/90"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-black text-[#0B1B3D]">
                    Attempt {att.attemptNo}
                  </span>
                  {att.attemptNo === 1 && (
                    <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-[#122344] text-white">
                      Rank
                    </span>
                  )}
                </div>
                <div className="mt-1 text-sm font-black text-[#0B1B3D] tabular-nums">
                  {formatNum(att.score)}
                  <span className="text-[11px] font-bold text-slate-400">/{att.maxMarks}</span>
                </div>
                <div className="mt-0.5 text-[10px] font-bold text-slate-500 tabular-nums">
                  Att: {att.attempted} • Right: {att.correct}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Inline Name Gate if candidate hasn't submitted name yet (Rank & Leaderboard unlock) */}
      {profileChecked && (!studentName || (!hasUnlockedRank && !loading && !savingName)) && (
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50/70 p-4 space-y-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0B1B3D] text-[#FF9933] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D]">
              {isHi
                ? "Enter your Name to unlock Live Rank, Percentile & Scoreboard"
                : "Enter your Name to unlock Live Rank, Percentile & Scoreboard"}
            </div>
          </div>
          <form onSubmit={handleSaveName} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Enter your Full Name..."
              className="flex-1 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-bold text-[#0B1B3D]"
            />
            <button
              type="submit"
              disabled={savingName || nameInput.trim().length < 2}
              className="bg-[#E60000] hover:bg-red-700 disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold px-4 py-2 rounded-xl transition shrink-0"
            >
              {savingName ? "..." : "Unlock Rank →"}
            </button>
          </form>
          {errorMsg && <div className="text-xs font-bold text-[#E60000]">{errorMsg}</div>}
        </div>
      )}

      {/* ==================== TAB 2: SOLUTIONS LIST ==================== */}
      {activeTab === "solutions" && solutionsListSlot && (
        <div key="tab-solutions" className="eca-tab-panel-enter">{solutionsListSlot}</div>
      )}

      {/* ==================== TAB 1: ANALYSIS ==================== */}
      {activeTab === "analysis" && (
        <div key="tab-analysis" className="eca-tab-panel-enter space-y-5">
          {/* QUICK SUMMARY HEADER + CATEGORY PICKER + CUT-OFF */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-base font-black tracking-wider uppercase text-[#0B1B3D]">
                QUICK SUMMARY
              </h3>
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-600">
                {cutoff.difficulty} Paper
              </span>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CutoffCategory)}
                aria-label="Select Category for Cut-off"
                className="text-xs font-extrabold px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-[#14347A] focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <span className="text-xs font-extrabold text-[#0B1B3D] bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-lg tabular-nums">
                Cut off: {cutoff.cutoffLow === cutoff.cutoffHigh ? formatNum(cutoff.cutoffLow) : `${formatNum(cutoff.cutoffLow)}–${formatNum(cutoff.cutoffHigh)}`}
              </span>
            </div>
          </div>

          {/* 1. SCORE CARD WITH 3-COLOR CUT-OFF BOTTLE ON TOP */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
            {/* Cut-Off Bottle Meter right above Score */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs sm:text-[13px] font-extrabold text-slate-600">
                  Cut-off Score Meter ({cutoff.category})
                </span>
                <span className={`text-xs font-extrabold px-3 py-0.5 rounded-full border ${bottleBadgeClass}`}>
                  {bottleStatusText}
                </span>
              </div>

              {/* Liquid Bottle Capsule Bar with Cut-off Pin */}
              <div className="relative pt-1 pb-1">
                <div className="eca-score-track relative h-[6px] w-full rounded-full bg-slate-200 overflow-hidden">
                  {scoreFillPct > 0 && (
                    <div
                      className={`h-full rounded-full transition-all duration-700 ease-out ${bottleFillClass}`}
                      style={{ width: `${animatedFillPct}%` }}
                    />
                  )}
                  {/* Exact Cut-off Marker Line */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-[#0B1B3D] z-10"
                    style={{ left: `${Math.min(96, Math.max(8, cutoff.cutoffPct))}%` }}
                    title={`Cut-off: ${formatNum(cutoff.cutoffLow)}`}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] sm:text-xs font-bold text-slate-500 mt-1.5">
                  <span>0</span>
                  <span className="font-extrabold text-[#0B1B3D]">
                    ▲ Cut-off: {formatNum(cutoff.cutoffLow)}–{formatNum(cutoff.cutoffHigh)}
                  </span>
                  <span>{maxMarks}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                  <Trophy className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs sm:text-[13px] font-black uppercase tracking-wider text-slate-500">Score</div>
                  <div className="text-xs sm:text-[13px] font-semibold text-slate-500 mt-0.5">
                    Average Score: <strong className="text-[#0B1B3D]">{avgScore !== null ? formatNum(avgScore) : "--"}</strong>
                    {"  |  "}
                    Best Score: <strong className="text-[#0B1B3D]">{bestScore !== null ? formatNum(bestScore) : "--"}</strong>
                  </div>
                </div>
              </div>
              <div className="text-right tabular-nums">
                <span className="text-[28px] sm:text-4xl font-black text-[#0B1B3D]">{formatNum(score)}</span>
                <span className="text-sm font-bold text-slate-400">/{maxMarks}</span>
              </div>
            </div>
          </div>

          {/* 2. RANK CARD */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-[#E60000] flex items-center justify-center shrink-0">
                <Flag className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs sm:text-[13px] font-black uppercase tracking-wider text-slate-500">All-India Rank</div>
                <div className="text-xs sm:text-[13px] font-semibold text-slate-500">
                  {hasUnlockedRank
                    ? "All-India Live Rank"
                    : studentName || loading || savingName
                    ? "Calculating rank..."
                    : "Enter name above to unlock"}
                </div>
              </div>
            </div>
            <div className="text-right tabular-nums">
              {hasUnlockedRank && rank ? (
                <>
                  <span className="text-2xl sm:text-3xl font-black text-[#0B1B3D]">{rank}</span>
                  <span className="text-sm font-bold text-slate-400">/{totalParticipants}</span>
                </>
              ) : (
                <span className="text-sm font-extrabold text-slate-400">--</span>
              )}
            </div>
          </div>

          {/* 3. PERCENTILE + ACCURACY + QS ATTEMPTED CARD */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-fuchsia-100 text-fuchsia-700 flex items-center justify-center shrink-0">
                  <UserCheck className="w-4 h-4" />
                </div>
                <span className="text-[13px] sm:text-[15px] font-black uppercase tracking-wide text-[#0B1B3D]">Percentile</span>
              </div>
              <span className="text-xl sm:text-2xl font-black text-[#0B1B3D] tabular-nums">
                {hasUnlockedRank && percentile !== null ? `${percentile}%` : "--"}
              </span>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Target className="w-4 h-4" />
                </div>
                <span className="text-[13px] sm:text-[15px] font-black uppercase tracking-wide text-[#0B1B3D]">Accuracy</span>
              </div>
              <span className="text-xl sm:text-2xl font-black text-[#0B1B3D] tabular-nums">{accuracy}%</span>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-100 text-[#14347A] flex items-center justify-center shrink-0">
                  <ClipboardList className="w-4 h-4" />
                </div>
                <span className="text-[13px] sm:text-[15px] font-black uppercase tracking-wide text-[#0B1B3D]">Questions Attempted</span>
              </div>
              <span className="text-xl sm:text-2xl font-black text-[#0B1B3D] tabular-nums">
                {attemptedQs}
                <span className="text-xs font-bold text-slate-400">/{totalQs}</span>
              </span>
            </div>

            {/* Correct / Incorrect / Unattempted 3 Pills */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 py-2.5 px-2.5 text-xs sm:text-sm font-extrabold text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Correct: {correct}</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-red-50 border border-red-200 py-2.5 px-2.5 text-xs sm:text-sm font-extrabold text-red-800">
                <XCircle className="w-3.5 h-3.5 text-[#E60000] shrink-0" />
                <span>Wrong: {wrong}</span>
              </div>
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 border border-slate-200 py-2.5 px-2.5 text-xs sm:text-sm font-extrabold text-slate-700">
                <HelpCircle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <span>Left: {skipped}</span>
              </div>
            </div>
          </div>

          {/* 4. CHALLENGE YOUR FRIENDS (WhatsApp Card) */}
          <div className="rounded-2xl bg-gradient-to-r from-[#0B1B3D] via-[#102552] to-[#14347A] text-white p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div>
              <h4 className="text-sm sm:text-base font-black">
                Challenge your Friends!
              </h4>
              <p className="text-xs text-slate-300 mt-0.5">
                Invite friends to take this mock test &amp; compare scores live!
              </p>
            </div>
            <button
              type="button"
              onClick={handleChallengeWhatsApp}
              className="inline-flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white text-xs sm:text-sm font-black px-4 py-2.5 rounded-xl shadow transition shrink-0"
            >
              <Share2 className="w-4 h-4" />
              <span>WhatsApp Challenge</span>
            </button>
          </div>

          {/* 5. COMPARE: YOU vs TOPPER vs AVERAGE (Interactive Bar Chart) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#14347A]" />
              <h3 className="text-sm sm:text-base font-black tracking-wider uppercase text-[#0B1B3D]">
                COMPARE (YOU vs TOPPER vs AVERAGE)
              </h3>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ["score", "Score"],
                  ["accuracy", "Accuracy"],
                  ["attempted", "Attempt"],
                  ["correct", "Correct"],
                  ["wrong", "Incorrect"],
                  ["time", "Time (min)"],
                ] as Array<[CompareMetric, string]>
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setCompareMetric(k)}
                  className={`px-3 py-1.5 rounded-full text-xs font-extrabold border transition ${
                    compareMetric === k
                      ? "bg-[#14347A] text-white border-[#14347A]"
                      : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {/* Vertical 3-Bar Chart (guarded when rank not unlocked or cohort empty) */}
            {!hasCohortData ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-5 text-center space-y-1">
                <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D]">
                  Unlock your All-India Rank above to compare with Topper &amp; Average
                </div>
                <p className="text-[11px] text-slate-500">
                  Your Score: {formatNum(score)} / {maxMarks} • Accuracy: {accuracy}%
                </p>
              </div>
            ) : (
            <div className="pt-4 pb-1 px-2 sm:px-6">
              <div className="h-44 flex items-end justify-around gap-4 border-b border-slate-200 pb-2">
                {[
                  {
                    label: "You",
                    val: compareData.youV,
                    color:
                      cutoff.bottleStatus === "green"
                        ? "bg-emerald-500"
                        : cutoff.bottleStatus === "yellow"
                        ? "bg-amber-400"
                        : "bg-[#E60000]",
                  },
                  { label: "Topper", val: compareData.topV, color: "bg-violet-500" },
                  { label: "Average", val: compareData.avgV, color: "bg-[#14347A]" },
                ].map((bar) => {
                  const hPct = Math.max(6, Math.min(100, (bar.val / compareData.maxScale) * 100));
                  return (
                    <div key={bar.label} className="flex flex-col items-center gap-1.5 w-20 sm:w-24 h-full justify-end">
                      <span className="text-xs font-black text-[#0B1B3D] tabular-nums">
                        {formatNum(bar.val)}
                        {compareData.unit}
                      </span>
                      <div className="w-11 sm:w-14 flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t-xl transition-all duration-300 ${bar.color}`}
                          style={{ height: `${hPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex items-center justify-around gap-4 pt-2 text-xs font-extrabold text-slate-600">
                <span className="w-20 sm:w-24 text-center">You</span>
                <span className="w-20 sm:w-24 text-center">Topper</span>
                <span className="w-20 sm:w-24 text-center">Average</span>
              </div>
            </div>
            )}
          </div>

          {/* 6. MARKS VS RANK INTERACTIVE SIMULATOR SLIDER */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#14347A]" />
                <h3 className="text-sm sm:text-base font-black tracking-wider uppercase text-[#0B1B3D]">
                  MARKS VS RANK SIMULATOR
                </h3>
              </div>
              <div className="bg-[#0B1B3D] text-white px-3 py-1 rounded-xl text-center">
                <div className="text-sm sm:text-base font-black leading-none tabular-nums">
                  {simulatedRank !== null ? `#${simulatedRank}` : "—"}
                </div>
                <div className="text-[9px] font-bold text-slate-300 uppercase">
                  {simulatedRank !== null ? "Predicted Rank" : "Unlock Rank"}
                </div>
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={maxMarks}
              step={maxMarks >= 50 ? 1 : 0.5}
              value={simMarks}
              onChange={(e) => setSimMarks(Number(e.target.value))}
              aria-label="Simulate Marks vs Rank"
              className="w-full accent-[#14347A] cursor-pointer"
            />

            <div className="flex items-center justify-between text-xs font-extrabold text-slate-600">
              <span>Marks: {formatNum(simMarks)} / {maxMarks}</span>
              <span className="text-[#14347A]">
                {simMarks >= cutoff.cutoffLow
                  ? "✓ Above Cut-off"
                  : `+${formatNum(cutoff.cutoffLow - simMarks)} for Cut-off`}
              </span>
            </div>
          </div>

          {/* 7. STRENGTHS AND WEAKNESSES (Subject/Topic Breakdown) */}
          {subjectBreakdown.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#14347A]" />
                  <h3 className="text-sm sm:text-base font-black tracking-wider uppercase text-[#0B1B3D]">
                    STRENGTHS &amp; WEAKNESSES
                  </h3>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["all", "All"],
                      ["weak", "Weak"],
                      ["average", "Average"],
                      ["strong", "Strong"],
                    ] as Array<[StrengthFilter, string]>
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setStrengthFilter(k)}
                      className={`px-3 py-1 rounded-full text-[11px] font-extrabold border transition ${
                        strengthFilter === k
                          ? k === "weak"
                            ? "bg-[#E60000] text-white border-[#E60000]"
                            : k === "strong"
                            ? "bg-emerald-600 text-white border-emerald-600"
                            : "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                          : "bg-slate-50 text-slate-600 border-slate-200"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {filteredSubjects.length === 0 ? (
                <div className="text-xs font-semibold text-slate-500 py-3 text-center">
                  No topics in this filter.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredSubjects.map((sub) => {
                    const barColor =
                      sub.pct >= 70 ? "bg-emerald-500" : sub.pct >= 45 ? "bg-amber-400" : "bg-[#E60000]";
                    return (
                      <div
                        key={sub.subject}
                        className="p-3.5 sm:p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 text-[13.5px] sm:text-[15px] font-extrabold text-[#0B1B3D]">
                          <span className="truncate">{sub.subject}</span>
                          <span className="tabular-nums shrink-0">
                            {sub.correct}/{sub.total} ({sub.pct}%)
                          </span>
                        </div>
                        <div className="eca-score-track h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${Math.max(0, Math.min(100, sub.pct))}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: SCOREBOARD (TOP 30) ==================== */}
      {activeTab === "leaderboard" && (
        <div key="tab-leaderboard" className="eca-tab-panel-enter space-y-4 pb-24">
          {!hasUnlockedRank ? (
            <div className="text-center py-8 text-xs sm:text-sm font-bold text-slate-500">
              {isHi
                ? "Submit your name above to view the Live Scoreboard."
                : "Submit your name above to view the Live Scoreboard."}
            </div>
          ) : loading ? (
            <div className="text-center py-8 text-xs font-bold text-slate-500">Loading Scoreboard...</div>
          ) : (
            <>
              {/* Top 3 Podium */}
              {top20.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-2">
                  {[top20[1], top20[0], top20[2]].map((entry, slot) => {
                    if (!entry) return <div key={slot} />;
                    const isFirst = entry.rank === 1;
                    const medal = entry.rank === 1 ? "🥇" : entry.rank === 2 ? "🥈" : "🥉";
                    return (
                      <div
                        key={entry.studentKey}
                        className={`rounded-2xl border p-3 text-center flex flex-col items-center justify-end ${
                          isFirst
                            ? "bg-gradient-to-b from-amber-50 to-white border-amber-300 shadow-sm -mt-2"
                            : "bg-slate-50/80 border-slate-200 mt-2"
                        }`}
                      >
                        <div className="text-xl mb-1">{medal}</div>
                        <div
                          className={`w-10 h-10 rounded-full flex items-center justify-center font-black text-sm mb-1.5 ${
                            isFirst ? "bg-[#FF9933] text-[#0B1B3D]" : "bg-[#0B1B3D] text-white"
                          }`}
                        >
                          {entry.studentName.charAt(0).toUpperCase()}
                        </div>
                        <div className="text-[13px] sm:text-sm font-extrabold text-[#0B1B3D] truncate w-full">
                          {entry.studentName}
                        </div>
                        <div className="text-sm sm:text-base font-black text-[#E60000] mt-0.5 tabular-nums">
                          {formatNum(entry.score)}/{entry.maxMarks}
                        </div>
                        <div className="text-[11px] sm:text-xs font-bold text-slate-500 tabular-nums">
                          {entry.accuracy}% • {formatDuration(entry.timeTakenSec)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Full Top 20 Table */}
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
                <div className="bg-[#0B1B3D] text-white px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm sm:text-base font-extrabold">
                    <Award className="w-4 h-4 text-[#FF9933]" />
                    <span>Scoreboard (Top 30)</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-300">{totalParticipants} Aspirants</span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-xs sm:text-[13px] font-extrabold text-slate-600 uppercase">
                        <th className="py-2.5 px-3">Rank</th>
                        <th className="py-2.5 px-3">Student</th>
                        <th className="py-2.5 px-3 text-right">Score</th>
                        <th className="py-2.5 px-3 text-right">Accuracy</th>
                        <th className="py-2.5 px-3 text-right">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-[13.5px] sm:text-[15px]">
                      {top20.map((entry) => {
                        const isMe = entry.studentKey === studentKey;
                        return (
                          <tr key={entry.studentKey} className={isMe ? "bg-amber-50/80 font-extrabold" : "hover:bg-slate-50/70"}>
                            <td className="py-2.5 px-3 font-black text-[#0B1B3D] tabular-nums">#{entry.rank}</td>
                            <td className="py-2.5 px-3 font-bold text-slate-800">
                              <span className="truncate">{entry.studentName}</span>
                              {isMe && (
                                <span className="ml-1.5 text-[10px] font-black bg-[#0B1B3D] text-white px-1.5 py-0.5 rounded">
                                  YOU
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-black text-[#E60000] tabular-nums">
                              {formatNum(entry.score)}/{entry.maxMarks}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-emerald-700 tabular-nums">
                              {entry.accuracy}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-slate-500 tabular-nums">
                              {formatDuration(entry.timeTakenSec)}
                            </td>
                          </tr>
                        );
                      })}

                      {myEntry && !isMyRowInTop20 && (
                        <tr className="bg-amber-50 border-t-2 border-amber-300 font-extrabold">
                          <td className="py-2.5 px-3 font-black text-[#0B1B3D] tabular-nums">#{myEntry.rank}</td>
                          <td className="py-2.5 px-3 text-[#0B1B3D]">
                            {myEntry.studentName}{" "}
                            <span className="ml-1 text-[10px] font-black bg-[#0B1B3D] text-white px-1.5 py-0.5 rounded">
                              YOU
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-black text-[#E60000] tabular-nums">
                            {formatNum(myEntry.score)}/{myEntry.maxMarks}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-emerald-700 tabular-nums">
                            {myEntry.accuracy}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-semibold text-slate-600 tabular-nums">
                            {formatDuration(myEntry.timeTakenSec)}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* #25 Fixed Bottom Footer Bar: ALWAYS pinned at bottom showing current candidate's own Name, Rank (even #500) & Marks */}
              {(myEntry || studentName) && (
                <div className="fixed bottom-0 left-0 right-0 z-[10010] px-3 sm:px-6 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2 bg-gradient-to-t from-slate-100/95 via-slate-100/85 to-transparent dark:from-[#0E1420]/95 dark:via-[#0E1420]/85 pointer-events-none">
                <div className="pointer-events-auto max-w-4xl mx-auto rounded-2xl bg-[#0B1B3D] text-white border border-sky-400/40 shadow-[0_-6px_24px_rgba(11,27,61,0.35)] px-4 py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex items-center justify-center min-w-[44px] h-9 px-2 rounded-xl bg-sky-500/20 border border-sky-300/40 text-sky-200 text-xs sm:text-sm font-black tabular-nums shrink-0">
                      #{myEntry?.rank ?? rank ?? "--"}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs sm:text-sm font-black text-white truncate">
                          {myEntry?.studentName || studentName || "You"}
                        </span>
                        <span className="text-[9px] font-black uppercase bg-sky-400 text-[#0B1B3D] px-1.5 py-0.5 rounded shrink-0">
                          YOU
                        </span>
                      </div>
                      <div className="text-[10px] font-semibold text-slate-300 tabular-nums">
                        Accuracy: {myEntry?.accuracy ?? accuracy}% • {formatDuration(myEntry?.timeTakenSec ?? timeTakenSec)}
                      </div>
                    </div>
                  </div>
                  <div className="text-right tabular-nums shrink-0">
                    <div className="text-sm sm:text-base font-black text-white leading-tight">
                      {formatNum(myEntry?.score ?? score)}
                      <span className="text-xs font-bold text-slate-300">/{myEntry?.maxMarks ?? maxMarks}</span>
                    </div>
                    <div className="text-[10px] font-bold text-sky-300 uppercase tracking-wider">
                      Official Score
                    </div>
                  </div>
                </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
