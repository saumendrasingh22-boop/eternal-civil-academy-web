"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Lock,
  Play,
  ArrowLeft,
  Unlock,
  ExternalLink,
  ClipboardList,
  BookOpen,
  Timer,
  FileDown,
  Award,
  Loader2,
} from "lucide-react";
import {
  formatIstDateOnly,
  formatIstDateTime,
  isScheduleSoon,
  isProgramPurchaseOpen,
  isTestTimeReached,
  type ScheduledSeriesTest,
  type TestSeriesProgram,
} from "@/lib/testSeriesProgramsTypes";
import { getItemUnlockState } from "@/lib/paymentOrdersStore";
import { computeExamCutoff } from "@/lib/examCutoffEngine";
import { silentDownloadPdf } from "@/lib/silentPdfDownload";
import RazorpayPayButton from "@/components/RazorpayPayButton";
import SeriesOverallLeaderboard from "@/components/SeriesOverallLeaderboard";
import DeepShareButton from "@/components/DeepShareButton";
import { readInstantCache, writeInstantCache, prewarmSmartQuiz, prewarmSmartQuizBatch } from "@/lib/instantCache";

function resolveBannerDisplayUrl(rawUrl?: string, programId?: string): string {
  const u = String(rawUrl || "").trim();
  if (!u) return "";
  if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\//i.test(u)) {
    const params = new URLSearchParams({ variant: "banner", url: u });
    if (programId) params.set("programId", programId);
    return `/api/test-series-download?${params.toString()}`;
  }
  return u;
}

function isRoAroProgram(prog?: TestSeriesProgram | null): boolean {
  if (!prog) return false;
  const hay = `${prog.examTag || ""} ${prog.titleEn || ""} ${prog.titleHi || ""} ${prog.slug || ""}`.toLowerCase();
  return /\bro[\s/\-]*aro\b|समीक्षा\s*अधिकारी|samiksha\s*adhikari/.test(hay);
}

function isHindiSectionalTest(t: ScheduledSeriesTest): boolean {
  if (t.languageMode === "hi_only") return true;
  const raw = `${t.titleEn || ""} ${t.titleHi || ""} ${t.syllabus || ""}`;
  const cleaned = raw.replace(
    /(?:bilingual|hindi\s*[&+/]\s*english|english\s*[&+/]\s*hindi|हिंदी\s*[&+/]\s*अंग्रेज़ी|अंग्रेज़ी\s*[&+/]\s*हिंदी)/gi,
    " "
  );
  return /(सामान्य\s*हिंदी|सामान्य\s*हिन्दी|general\s*hindi|only\s*hindi|\bhindi\s*(?:sectional|test|paper|grammar|vyakaran|special)\b|विलोम|तद्भव|तत्सम|पर्यायवाची|वर्तनी|विशेष्य|विशेषण|अनेक\s*शब्दों|वाक्यांश|शुद्धि)/i.test(
    cleaned
  );
}

function renderHighlightIcon(text: string) {
  const t = String(text || "").toLowerCase();
  if (/(bilingual|hindi|english|medium|द्विभाषी|हिंदी)/.test(t)) {
    return (
      <span className="inline-flex items-center justify-center w-5 h-5 text-[11px] font-black text-amber-400 leading-none shrink-0 tracking-tight">
        A/अ
      </span>
    );
  }
  if (/(pdf|download|revision|solution|paper|पीडीएफ)/.test(t)) {
    return <FileDown className="w-4 h-4 text-amber-400 shrink-0" />;
  }
  if (/(full[-\s]?length|full\s+test|mock|exam[-\s]?level|speed|accuracy|timer|फुल)/.test(t)) {
    return <Timer className="w-4 h-4 text-amber-400 shrink-0" />;
  }
  if (/(sectional|subject[-\s]?wise|topic|सेक्शनल|विषय)/.test(t)) {
    return <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />;
  }
  if (/(total|syllabus|scheduled|complete|coverage|टेस्ट)/.test(t)) {
    return <ClipboardList className="w-4 h-4 text-amber-400 shrink-0" />;
  }
  if (/(rank|leaderboard|analysis|topper|रैंक)/.test(t)) {
    return <Award className="w-4 h-4 text-amber-400 shrink-0" />;
  }
  return <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />;
}

export default function ProTestSeriesShowcase({
  lang = "en",
  initialSeriesSlug,
  initialPrograms,
}: {
  lang?: "en" | "hi";
  initialSeriesSlug?: string;
  initialPrograms?: TestSeriesProgram[];
}) {
  const router = useRouter();
  const ssrPrograms = Array.isArray(initialPrograms) && initialPrograms.length > 0 ? initialPrograms : [];
  const ssrMatchedId = (() => {
    if (!initialSeriesSlug || ssrPrograms.length === 0) return null;
    const q = initialSeriesSlug.trim().toLowerCase();
    const hit = ssrPrograms.find(
      (pr) => (pr.slug || "").toLowerCase() === q || (pr.id || "").toLowerCase() === q
    );
    return hit ? hit.id : null;
  })();
  const [programs, setPrograms] = useState<TestSeriesProgram[]>(ssrPrograms);
  const programsRef = useRef<TestSeriesProgram[]>(ssrPrograms);
  const returningFromCbtRef = useRef<boolean>(false);
  const openedSeriesFromRootRef = useRef<boolean>(false);
  const [loading, setLoading] = useState(ssrPrograms.length === 0);
  const [attemptStats, setAttemptStats] = useState<Record<string, { attempts: number; firstScore: number; firstMax: number; lastScore?: number; lastMax?: number }>>({});
  const [pausedStats, setPausedStats] = useState<Record<string, { currentIdx: number; timeLeft: number; totalQuestions?: number }>>({});

  const lastPausedRawRef = useRef<string | null>(null);
  const lastAttemptsRawRef = useRef<string | null>(null);

  useIsomorphicLayoutEffect(() => {
    const syncLocalProgress = () => {
      try {
        const rawPaused = window.localStorage.getItem("eca_cbt_paused_v1") || "";
        if (rawPaused !== lastPausedRawRef.current) {
          lastPausedRawRef.current = rawPaused;
          setPausedStats(rawPaused ? JSON.parse(rawPaused) : {});
        }
        const raw = window.localStorage.getItem("eca_cbt_attempts_v1") || "";
        if (raw !== lastAttemptsRawRef.current) {
          lastAttemptsRawRef.current = raw;
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object") setAttemptStats(parsed);
          }
        }
        // Consume CBT return flag ONCE (pre-paint) so exact scroll position restores with zero jump
        if (window.sessionStorage.getItem("eca_returning_from_cbt_v1") === "1") {
          returningFromCbtRef.current = true;
          const rawRet = window.sessionStorage.getItem("eca_return_test_v1");
          window.sessionStorage.removeItem("eca_returning_from_cbt_v1");
          window.sessionStorage.removeItem("eca_return_test_v1");
          if (rawRet) {
            const ret = JSON.parse(rawRet);
            // Only apply series from return payload if URL doesn't already lock a different series
            const urlParts = (window.location.pathname || "").split("/").filter(Boolean);
            const urlSlug =
              urlParts.length === 2 && urlParts[0] === "test-series" && urlParts[1] !== "live-cbt" && urlParts[1] !== "mistakes"
                ? decodeURIComponent(urlParts[1]).trim().toLowerCase()
                : (new URLSearchParams(window.location.search).get("series") || "").trim().toLowerCase();
            const sLow = String(ret?.series || "").trim().toLowerCase();
            if (sLow && (!urlSlug || urlSlug === sLow) && programsRef.current.length > 0) {
              const matchedProg = programsRef.current.find(
                (pr) => (pr.slug || "").toLowerCase() === sLow || (pr.id || "").toLowerCase() === sLow
              );
              if (matchedProg) {
                lastOpenedSeriesIdRef.current = matchedProg.id;
                setSelectedId(matchedProg.id);
              }
            }
            if (ret?.tab === "full" || ret?.tab === "sectional") {
              setActiveSectionTab(ret.tab);
            }
            if (
              ret?.filter === "all" ||
              ret?.filter === "unattempted" ||
              ret?.filter === "paused" ||
              ret?.filter === "attempted"
            ) {
              setTestStatusFilter(ret.filter);
            }
            if (ret?.testId) {
              setPendingReturnTest({
                testId: ret.testId,
                tab: ret.tab,
                scrollY: typeof ret.scrollY === "number" ? ret.scrollY : undefined,
                viewportTop: typeof ret.viewportTop === "number" ? ret.viewportTop : undefined,
              });
              setSharedTargetTestId(ret.testId);
            }
          }
        }
      } catch {}
    };
    syncLocalProgress();
    const onVis = () => {
      if (document.visibilityState === "visible") syncLocalProgress();
    };
    window.addEventListener("pageshow", syncLocalProgress);
    window.addEventListener("focus", syncLocalProgress);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pageshow", syncLocalProgress);
      window.removeEventListener("focus", syncLocalProgress);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);
  const [selectedId, setSelectedId] = useState<string | null>(ssrMatchedId);
  const [selectedExamFilter, setSelectedExamFilter] = useState<string>("ALL");
  const [activeSectionTab, setActiveSectionTab] = useState<"sectional" | "full">(() => {
    try {
      if (typeof window !== "undefined" && window.sessionStorage.getItem("eca_returning_from_cbt_v1") === "1") {
        const raw = window.sessionStorage.getItem("eca_return_test_v1");
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed?.tab === "full" || parsed?.tab === "sectional") return parsed.tab;
      }
    } catch {}
    return "sectional";
  });
  const [roAroSubTab, setRoAroSubTab] = useState<"gs" | "hindi">(() => {
    try {
      if (typeof window !== "undefined" && window.sessionStorage.getItem("eca_returning_from_cbt_v1") === "1") {
        const raw = window.sessionStorage.getItem("eca_return_test_v1");
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed?.subTab === "hindi" || parsed?.subTab === "gs") return parsed.subTab;
      }
    } catch {}
    return "gs";
  });
  const [testStatusFilter, setTestStatusFilter] = useState<"all" | "unattempted" | "paused" | "attempted">(() => {
    try {
      if (typeof window !== "undefined" && window.sessionStorage.getItem("eca_returning_from_cbt_v1") === "1") {
        const raw = window.sessionStorage.getItem("eca_return_test_v1");
        const parsed = raw ? JSON.parse(raw) : null;
        if (
          parsed?.filter === "all" ||
          parsed?.filter === "unattempted" ||
          parsed?.filter === "paused" ||
          parsed?.filter === "attempted"
        ) {
          return parsed.filter;
        }
      }
    } catch {}
    return "all";
  });
  const [activeSubjectTabId, setActiveSubjectTabId] = useState<string>("");
  const [activeSubSubject, setActiveSubSubject] = useState<string>("ALL");
  const [showScheduleModalId, setShowScheduleModalId] = useState<string | null>(null);

  useEffect(() => {
    setActiveSubjectTabId("");
    setActiveSubSubject("ALL");
  }, [selectedId]);
  const [sharedTargetTestId, setSharedTargetTestId] = useState<string | null>(null);
  const [highlightedReturnTestId, setHighlightedReturnTestId] = useState<string | null>(null);
  const [pendingReturnTest, setPendingReturnTest] = useState<{
    testId: string;
    tab?: "sectional" | "full"; subTab?: "gs" | "hindi";
    scrollY?: number;
    viewportTop?: number;
  } | null>(null);
  const [returnMaskActive, setReturnMaskActive] = useState<boolean>(() => {
    try {
      return typeof window !== "undefined" && window.sessionStorage.getItem("eca_returning_from_cbt_v1") === "1";
    } catch {
      return false;
    }
  });

  // Safety failsafe so return mask can never stay hidden
  useEffect(() => {
    if (!returnMaskActive) return;
    const t = window.setTimeout(() => setReturnMaskActive(false), 450);
    return () => window.clearTimeout(t);
  }, [returnMaskActive]);

  const lastOpenedSeriesIdRef = useRef<string | null>(null);

  // Stop browser native scrollRestoration from clamping scrollY onto the bottom footer while programs load
  useEffect(() => {
    if (typeof window === "undefined" || !("scrollRestoration" in window.history)) return;
    window.history.scrollRestoration = "manual";
  }, []);

  // Scroll directly to the exact test card BEFORE paint (zero visible jump) once DOM is ready
  useIsomorphicLayoutEffect(() => {
    if (loading || !selectedId || !pendingReturnTest?.testId) return;
    const targetId = pendingReturnTest.testId;
    if (pendingReturnTest.tab && pendingReturnTest.tab !== activeSectionTab) {
      setActiveSectionTab(pendingReturnTest.tab);
      return;
    }
    if (pendingReturnTest.subTab && pendingReturnTest.subTab !== roAroSubTab) {
      setRoAroSubTab(pendingReturnTest.subTab);
      return;
    }
    // Auto-detect tab if return payload didn't record tab (e.g., direct link / browser Back)
    if (!pendingReturnTest.tab) {
      const curProg = programsRef.current.find((p) => p.id === selectedId);
      const matched = (curProg?.tests || []).find(
        (t) =>
          (t.id || "").toLowerCase() === targetId.toLowerCase() ||
          (t.linkedSmartQuizSlug || "").toLowerCase() === targetId.toLowerCase()
      );
      if (matched) {
        const ttl = `${matched.titleEn || ""} ${matched.titleHi || ""} ${matched.syllabus || ""}`.toLowerCase();
        const isFull =
          ttl.includes("full") ||
          ttl.includes("flt") ||
          ttl.includes("mock") ||
          ttl.includes("general studies paper-1") ||
          ttl.includes("general studies paper-2") ||
          ttl.includes("csat") ||
          ttl.includes("सामान्य अध्ययन पेपर-1") ||
          ttl.includes("सामान्य अध्ययन पेपर-2") ||
          ttl.includes("पेपर-2") ||
          ttl.includes("सीसैट");
        const detectedTab: "sectional" | "full" = isFull ? "full" : "sectional";
        if (detectedTab !== activeSectionTab) {
          setActiveSectionTab(detectedTab);
          return;
        }
      }
    }
    let cancelled = false;
    let userScrolled = false;
    let glowTimer: number | null = null;
    const settleTimers: number[] = [];

    // Auto-select the returned test's custom Subject Tab & Sub-Subject if configured on this series
    const curProgForSubj = programsRef.current.find((p) => p.id === selectedId);
    if (curProgForSubj && Array.isArray(curProgForSubj.subjectTabs) && curProgForSubj.subjectTabs.length > 0) {
      const matchedForSubj = (curProgForSubj.tests || []).find(
        (t) =>
          (t.id || "").toLowerCase() === targetId.toLowerCase() ||
          (t.linkedSmartQuizSlug || "").toLowerCase() === targetId.toLowerCase()
      );
      if (matchedForSubj?.subjectTabId) {
        const tabExists = curProgForSubj.subjectTabs.some((s) => s.id === matchedForSubj.subjectTabId);
        if (tabExists && activeSubjectTabId !== matchedForSubj.subjectTabId) {
          setActiveSubjectTabId(matchedForSubj.subjectTabId);
          setActiveSubSubject(matchedForSubj.subSubjectName || "ALL");
          return;
        }
        if (matchedForSubj.subSubjectName && activeSubSubject !== matchedForSubj.subSubjectName && activeSubSubject !== "ALL") {
          setActiveSubSubject(matchedForSubj.subSubjectName);
          return;
        }
      }
    }

    // If the returned test card is hidden by a status filter (e.g. was "unattempted", now "paused"/"attempted"),
    // reset filter to "all" so the exact card is visible and anchored cleanly.
    if (testStatusFilter !== "all" && !document.getElementById(`shared-test-${targetId}`)) {
      setTestStatusFilter("all");
      return;
    }

    const cancelOnUserInput = () => {
      userScrolled = true;
      settleTimers.forEach((id) => window.clearTimeout(id));
      settleTimers.length = 0;
    };
    window.addEventListener("wheel", cancelOnUserInput, { passive: true, once: true });
    window.addEventListener("touchstart", cancelOnUserInput, { passive: true, once: true });
    window.addEventListener("pointerdown", cancelOnUserInput, { passive: true, once: true });

    const doScroll = () => {
      if (cancelled || userScrolled) return false;
      const el = document.getElementById(`shared-test-${targetId}`);
      // 1. Exact pixel viewport anchor (accepts any finite viewportTop, including slightly negative tops on mobile)
      if (el && typeof pendingReturnTest.viewportTop === "number" && Number.isFinite(pendingReturnTest.viewportTop)) {
        const currentRectTop = el.getBoundingClientRect().top;
        const exactY = Math.max(0, Math.round(window.scrollY + (currentRectTop - pendingReturnTest.viewportTop)));
        window.scrollTo({ top: exactY, behavior: "auto" });
        return true;
      }
      // 2. Fallback: exact recorded scrollY
      if (typeof pendingReturnTest.scrollY === "number" && pendingReturnTest.scrollY >= 0) {
        if (el || pendingReturnTest.scrollY > 0) {
          window.scrollTo({ top: pendingReturnTest.scrollY, behavior: "auto" });
          return true;
        }
      }
      // 3. Fallback for shared links with no recorded scrollY
      if (el) {
        el.scrollIntoView({ behavior: "auto", block: "center" });
        return true;
      }
      return false;
    };

    doScroll();
    const raf = requestAnimationFrame(() => {
      doScroll();
    });
    // Re-lock across Next.js mobile popstate/replace settle window (50ms, 110ms, 220ms) — cancelled immediately if user touches screen
    settleTimers.push(window.setTimeout(() => { doScroll(); }, 50));
    settleTimers.push(
      window.setTimeout(() => {
        doScroll();
        if (cancelled) return;
        try {
          window.sessionStorage.removeItem("eca_returning_from_cbt_v1");
        } catch {}
        setReturnMaskActive(false);
        setHighlightedReturnTestId(targetId);
        glowTimer = window.setTimeout(() => {
          setHighlightedReturnTestId((cur) => (cur === targetId ? null : cur));
        }, 1350);
      }, 110)
    );
    settleTimers.push(
      window.setTimeout(() => {
        doScroll();
        if (!cancelled) setPendingReturnTest(null);
      }, 220)
    );

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      settleTimers.forEach((id) => window.clearTimeout(id));
      if (glowTimer) window.clearTimeout(glowTimer);
      window.removeEventListener("wheel", cancelOnUserInput);
      window.removeEventListener("touchstart", cancelOnUserInput);
      window.removeEventListener("pointerdown", cancelOnUserInput);
    };
  }, [loading, selectedId, activeSectionTab, roAroSubTab, activeSubjectTabId, activeSubSubject, testStatusFilter, pendingReturnTest]);

  // Exact pixel scroll restoration on /test-series front page BEFORE paint when returning from inside a Test Series
  useIsomorphicLayoutEffect(() => {
    if (typeof window === "undefined" || loading || selectedId || programs.length === 0) return;
    let savedYStr: string | null = null;
    let savedCardId = "";
    let savedCardTopStr: string | null = null;
    try {
      savedYStr = window.sessionStorage.getItem("eca_series_front_scrollY_v1");
      savedCardId = window.sessionStorage.getItem("eca_last_series_card_v1") || "";
      savedCardTopStr = window.sessionStorage.getItem("eca_series_front_card_top_v1");
    } catch {}
    if (savedYStr === null && savedCardTopStr === null) return;

    const savedY = savedYStr !== null ? Number(savedYStr) : NaN;
    const savedCardTop = savedCardTopStr !== null ? Number(savedCardTopStr) : NaN;
    let cancelled = false;

    const cancelOnInput = () => {
      cancelled = true;
    };
    window.addEventListener("wheel", cancelOnInput, { passive: true, once: true });
    window.addEventListener("touchstart", cancelOnInput, { passive: true, once: true });

    const restoreExact = () => {
      if (cancelled) return;
      if (savedCardId && Number.isFinite(savedCardTop)) {
        const cardEl = document.getElementById(`series-card-${savedCardId}`);
        if (cardEl) {
          const curTop = cardEl.getBoundingClientRect().top;
          const exactY = Math.max(0, Math.round(window.scrollY + (curTop - savedCardTop)));
          window.scrollTo({ top: exactY, behavior: "auto" });
          return;
        }
      }
      if (Number.isFinite(savedY) && savedY >= 0) {
        window.scrollTo({ top: savedY, behavior: "auto" });
      }
    };

    restoreExact();
    const raf = requestAnimationFrame(() => {
      restoreExact();
    });
    const t1 = window.setTimeout(() => {
      restoreExact();
    }, 60);
    const timer = window.setTimeout(() => {
      restoreExact();
      try {
        window.sessionStorage.removeItem("eca_series_front_scrollY_v1");
        window.sessionStorage.removeItem("eca_series_front_card_top_v1");
      } catch {}
    }, 160);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(t1);
      window.clearTimeout(timer);
      window.removeEventListener("wheel", cancelOnInput);
      window.removeEventListener("touchstart", cancelOnInput);
    };
  }, [loading, selectedId, programs.length]);

  const [enrollmentGateTest, setEnrollmentGateTest] = useState<ScheduledSeriesTest | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [refreshTick, setRefreshTick] = useState(0);
  const [lockedHint, setLockedHint] = useState<string>("");
  const lockedHintTimerRef = useRef<number | null>(null);

  const showLockedHint = (msg: string) => {
    setLockedHint(msg);
    if (lockedHintTimerRef.current) window.clearTimeout(lockedHintTimerRef.current);
    lockedHintTimerRef.current = window.setTimeout(() => setLockedHint(""), 2600);
  };

  const isHi = lang === "hi";

  // Layer 1: Preload Live CBT route JS bundle as soon as Test Series opens
  useEffect(() => {
    try {
      router.prefetch("/test-series/live-cbt");
    } catch {}
  }, [router]);

  // Layer 2: Auto-prefetch Paused test + first 3 unlocked tests silently in background when opening a series
  useEffect(() => {
    if (!selectedId || programs.length === 0) return;
    const prog = programs.find((p) => p.id === selectedId);
    if (!prog || !Array.isArray(prog.tests) || prog.tests.length === 0) return;

    const unlockSt = getItemUnlockState(prog.id);
    const isFreeSeries = Number(prog.priceInr || 0) <= 0;
    const seriesUnlocked = isFreeSeries || unlockSt.status === "approved";

    const prioritySlugs: string[] = [];
    // 1st priority: any paused test in this series
    for (const t of prog.tests) {
      const sk = (t.linkedSmartQuizSlug || "").trim();
      if (sk && pausedStats[sk]) {
        prioritySlugs.push(sk);
      }
    }
    // 2nd priority: first unlocked/demo-free tests in the currently active tab
    const isFullTest = (t: ScheduledSeriesTest) => {
      const syl = (t.syllabus || "").toLowerCase();
      if (syl.includes("sectional")) return false;
      if (syl.includes("full")) return true;
      const ttl = (t.titleEn || "").toLowerCase();
      return (
        ttl.includes("general studies paper-1") ||
        ttl.includes("general studies paper-2") ||
        ttl.includes("csat")
      );
    };
    const tabTests = prog.tests.filter((t) =>
      activeSectionTab === "full" ? isFullTest(t) : !isFullTest(t)
    );
    const orderedTests = tabTests.length > 0 ? tabTests : prog.tests;
    for (const t of orderedTests) {
      const sk = (t.linkedSmartQuizSlug || "").trim();
      if (!sk) continue;
      const isOpen =
        seriesUnlocked || Boolean(t.isDemoFree || t.manualOverride === "force_unlocked");
      if (isOpen && isTestTimeReached(t)) {
        prioritySlugs.push(sk);
      }
      if (prioritySlugs.length >= 2) break;
    }

    if (prioritySlugs.length === 0) return;
    let cancelBatch: (() => void) | null = null;
    const idleTimer = window.setTimeout(() => {
      cancelBatch = prewarmSmartQuizBatch(prioritySlugs, 2);
    }, 800);
    return () => {
      window.clearTimeout(idleTimer);
      if (cancelBatch) cancelBatch();
    };
  }, [selectedId, programs, activeSectionTab, pausedStats, refreshTick]);

  useEffect(() => {
    let urlApplied = false;
    const applyInitialUrl = (list: TestSeriesProgram[]) => {
      if (urlApplied || !Array.isArray(list) || list.length === 0) return;
      try {
        const sp = new URLSearchParams(window.location.search);
        const pathParts = (window.location.pathname || "").split("/").filter(Boolean);
        const pathSlug =
          pathParts.length === 2 &&
          pathParts[0] === "test-series" &&
          pathParts[1] !== "live-cbt" &&
          pathParts[1] !== "mistakes"
            ? decodeURIComponent(pathParts[1]).trim()
            : "";
        let qSeries = (sp.get("series") || initialSeriesSlug || pathSlug || "").trim();
        const qTest = (sp.get("test") || sp.get("testId") || "").trim();
        const isReturningFromCbt =
          returningFromCbtRef.current || window.sessionStorage.getItem("eca_returning_from_cbt_v1") === "1";
        if (!qSeries && isReturningFromCbt) {
          try {
            const rawRet = window.sessionStorage.getItem("eca_return_test_v1");
            if (rawRet) {
              const ret = JSON.parse(rawRet);
              if (ret?.series) qSeries = String(ret.series).trim();
            }
          } catch {}
        }
        if (!qSeries) {
          urlApplied = true;
          return;
        }
        const qLower = qSeries.toLowerCase();
        const found = list.find(
          (p: TestSeriesProgram) =>
            (p.slug || "").toLowerCase() === qLower || (p.id || "").toLowerCase() === qLower
        );
        if (!found) return;
        urlApplied = true;
        const cleanSeriesSlug = found.slug || found.id;
        const isDedicatedSlugPath =
          typeof window !== "undefined" &&
          window.location.pathname.startsWith("/test-series/") &&
          !window.location.pathname.startsWith("/test-series/live-cbt") &&
          !window.location.pathname.startsWith("/test-series/mistakes");
        const cleanSeriesUrl = isDedicatedSlugPath
          ? `/test-series/${encodeURIComponent(cleanSeriesSlug)}`
          : `/test-series?series=${encodeURIComponent(cleanSeriesSlug)}`;

        if (!isDedicatedSlugPath) {
          try {
            // Never push duplicate /test-series entries; cleanly tag the current entry in-place
            window.history.replaceState(
              { ...(window.history.state || {}), ecaSeriesId: found.id, ecaSeriesSlug: cleanSeriesSlug },
              "",
              cleanSeriesUrl
            );
          } catch {}
        }

        lastOpenedSeriesIdRef.current = found.id;
        try { window.sessionStorage.setItem("eca_last_series_card_v1", found.id); } catch {}
        setSelectedId(found.id);

        try {
          if (isReturningFromCbt) {
            returningFromCbtRef.current = false;
            const rawRet = window.sessionStorage.getItem("eca_return_test_v1");
            if (rawRet) {
              const ret = JSON.parse(rawRet);
              if (ret?.tab === "full" || ret?.tab === "sectional") {
                setActiveSectionTab(ret.tab);
              }
              if (
                ret?.filter === "all" ||
                ret?.filter === "unattempted" ||
                ret?.filter === "paused" ||
                ret?.filter === "attempted"
              ) {
                setTestStatusFilter(ret.filter);
              }
              if (ret?.testId) {
                setPendingReturnTest({
                  testId: ret.testId,
                  tab: ret.tab,
                  scrollY: typeof ret.scrollY === "number" ? ret.scrollY : undefined,
                  viewportTop: typeof ret.viewportTop === "number" ? ret.viewportTop : undefined,
                });
                setSharedTargetTestId(ret.testId);
              }
            }
          }
        } catch {}

        if (qTest && !isReturningFromCbt) {
          const qtLower = qTest.toLowerCase();
          const target = (found.tests || []).find(
            (t: ScheduledSeriesTest) =>
              (t.id || "").toLowerCase() === qtLower ||
              (t.linkedSmartQuizSlug || "").toLowerCase() === qtLower ||
              String(t.testNumber) === qTest
          );
          if (target) {
            const ttl = `${target.titleEn || ""} ${target.titleHi || ""} ${target.syllabus || ""}`.toLowerCase();
            const isFull =
              ttl.includes("full") ||
              ttl.includes("flt") ||
              ttl.includes("mock") ||
              ttl.includes("general studies paper-1") ||
              ttl.includes("general studies paper-2") ||
              ttl.includes("csat") ||
              ttl.includes("सामान्य अध्ययन पेपर-1") ||
              ttl.includes("सामान्य अध्ययन पेपर-2") ||
              ttl.includes("पेपर-2") ||
              ttl.includes("सीसैट");

            const targetTab: "sectional" | "full" = isFull ? "full" : "sectional";
            setActiveSectionTab(targetTab);
            setSharedTargetTestId(target.id);
            setPendingReturnTest({ testId: target.id, tab: targetTab });
          }
        }
      } catch {}
    };

    // 0ms Instant Paint from SSR initialPrograms or Stale-While-Revalidate cache
    if (programsRef.current.length > 0) {
      writeInstantCache("eca_ts_programs_cache_v1", programsRef.current);
      applyInitialUrl(programsRef.current);
    } else {
      const cachedPrograms = readInstantCache<TestSeriesProgram[]>("eca_ts_programs_cache_v1");
      if (Array.isArray(cachedPrograms) && cachedPrograms.length > 0) {
        programsRef.current = cachedPrograms;
        setPrograms(cachedPrograms);
        setLoading(false);
        applyInitialUrl(cachedPrograms);
      }
    }

    // Silent background refresh for 100% fresh data (skip React re-render if identical to cache to prevent scroll jank)
    fetch("/api/test-series-programs")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.programs)) {
          const prevJson = programsRef.current.length > 0 ? JSON.stringify(programsRef.current) : "";
          const nextJson = JSON.stringify(d.programs);
          if (nextJson !== prevJson) {
            programsRef.current = d.programs;
            setPrograms(d.programs);
            writeInstantCache("eca_ts_programs_cache_v1", d.programs);
          }
          applyInitialUrl(d.programs);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    const iv = setInterval(() => setNowMs(Date.now()), 60000);
    const upiHandler = () => setRefreshTick((t) => t + 1);
    const onPopState = () => {
      try {
        const sp = new URLSearchParams(window.location.search);
        const popParts = (window.location.pathname || "").split("/").filter(Boolean);
        const popSlug =
          popParts.length === 2 &&
          popParts[0] === "test-series" &&
          popParts[1] !== "live-cbt" &&
          popParts[1] !== "mistakes"
            ? decodeURIComponent(popParts[1]).trim()
            : "";
        const qSeries = (sp.get("series") || popSlug || "").trim();
        if (!qSeries) {
          setSelectedId(null);
          setPendingReturnTest(null);
          setEnrollmentGateTest(null);
          setSharedTargetTestId(null);
          setActiveSectionTab("sectional");
          const lastId = lastOpenedSeriesIdRef.current || window.sessionStorage.getItem("eca_last_series_card_v1") || "";
          const scrollBackToCard = () => {
            try {
              const savedFrontY = Number(window.sessionStorage.getItem("eca_series_front_scrollY_v1"));
              if (Number.isFinite(savedFrontY) && savedFrontY >= 0 && window.sessionStorage.getItem("eca_series_front_scrollY_v1") !== null) {
                window.scrollTo({ top: savedFrontY, behavior: "auto" });
                return;
              }
            } catch {}
            if (lastId) {
              const cardEl = document.getElementById(`series-card-${lastId}`);
              if (cardEl) {
                const navH =
                  parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--eca-nav-h")) || 96;
                const stickyBar = document.querySelector(".eca-ts-sticky-bar") as HTMLElement | null;
                const stickyH = stickyBar ? stickyBar.getBoundingClientRect().height : 54;
                const topSafe = navH + stickyH + 10;
                const bottomSafe = window.innerWidth < 1024 ? 72 : 16;
                const availH = Math.max(120, window.innerHeight - topSafe - bottomSafe);
                const rect = cardEl.getBoundingClientRect();
                const cardTopAbs = window.scrollY + rect.top;
                const targetY =
                  rect.height <= availH
                    ? cardTopAbs - topSafe - (availH - rect.height) / 2
                    : cardTopAbs - topSafe;
                window.scrollTo({ top: Math.max(0, Math.round(targetY)), behavior: "auto" });
                return;
              }
            }
            window.scrollTo({ top: 0, behavior: "auto" });
          };
          requestAnimationFrame(() => {
            scrollBackToCard();
          });
        } else {
          const qLower = qSeries.toLowerCase();
          const matched = programsRef.current.find(
            (p) => (p.slug || "").toLowerCase() === qLower || (p.id || "").toLowerCase() === qLower
          );
          if (matched) setSelectedId(matched.id);
        }
      } catch {}
    };
    const onTabReset = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.href === "/test-series") {
        setSelectedId(null);
        setEnrollmentGateTest(null);
        setSharedTargetTestId(null);
        setActiveSectionTab("sectional");
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete("series");
          url.searchParams.delete("test");
          window.history.replaceState({ ecaSeriesRoot: true }, "", url.toString());
          window.scrollTo({ top: 0, behavior: "auto" });
        } catch {}
      }
    };
    window.addEventListener("eca-upi-orders-updated", upiHandler);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("eca-tab-reset", onTabReset);
    return () => {
      clearInterval(iv);
      window.removeEventListener("eca-upi-orders-updated", upiHandler);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("eca-tab-reset", onTabReset);
    };
  }, []);

  const openProgram = (prog: TestSeriesProgram) => {
    lastOpenedSeriesIdRef.current = prog.id;
    openedSeriesFromRootRef.current = true;
    setPendingReturnTest(null);
    setTestStatusFilter("all");
    setActiveSectionTab("sectional");
    try {
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem("eca_last_series_card_v1", prog.id);
        window.sessionStorage.setItem("eca_series_front_scrollY_v1", String(Math.round(window.scrollY || 0)));
        const cardEl = document.getElementById(`series-card-${prog.id}`);
        if (cardEl) {
          window.sessionStorage.setItem("eca_series_front_card_top_v1", String(Math.round(cardEl.getBoundingClientRect().top)));
        } else {
          window.sessionStorage.removeItem("eca_series_front_card_top_v1");
        }
        window.sessionStorage.removeItem("eca_returning_from_cbt_v1");
        const cleanSlug = prog.slug || prog.id;
        // Navigate directly without pre-mutating selectedId on /test-series so there is ZERO double-mount jhatka/flash
        router.push(`/test-series/${encodeURIComponent(cleanSlug)}`, { scroll: true });
        return;
      }
    } catch {}
    setSelectedId(prog.id);
  };

  const closeProgram = () => {
    setSelectedId(null);
    setPendingReturnTest(null);
    setActiveSectionTab("sectional");
    try {
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem("eca_returning_from_cbt_v1");
        window.sessionStorage.removeItem("eca_return_test_v1");
        // Always replace back to /test-series so exited series/tests never stack in browser history
        router.replace("/test-series", { scroll: false });
      }
    } catch {}
  };

  const [downloadingPdfKey, setDownloadingPdfKey] = useState<string>("");

  const downloadTestPdf = (
    programId: string,
    testId: string,
    variant: "qEn" | "qHi" | "sEn" | "sHi" | "schedule",
    utr?: string
  ) => {
    const busyKey = `${programId}:${testId}:${variant}`;
    if (downloadingPdfKey === busyKey) return;
    setDownloadingPdfKey(busyKey);
    const params = new URLSearchParams({ programId, variant, _t: String(Date.now()) });
    if (testId) params.set("testId", testId);
    if (utr) params.set("utr", utr);
    const url = `/api/test-series-download?${params.toString()}`;
    const fallbackName =
      variant === "sHi"
        ? "ECA_Vyakhya_Hindi.pdf"
        : variant === "sEn"
        ? "ECA_Solutions_English.pdf"
        : variant === "qHi"
        ? "ECA_Question_Paper_Hindi.pdf"
        : variant === "schedule"
        ? "ECA_Test_Series_Schedule.pdf"
        : "ECA_Question_Paper.pdf";
    void silentDownloadPdf(url, fallbackName);
    window.setTimeout(() => {
      setDownloadingPdfKey((cur) => (cur === busyKey ? "" : cur));
    }, 1200);
  };

  if (loading) {
    return (
      <div className="py-10 text-center text-xs font-bold text-slate-500">
        {isHi ? "टेस्ट सीरीज़ लोड हो रही हैं..." : "Loading Test Series Programs..."}
      </div>
    );
  }

  if (programs.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
        <div className="text-sm font-extrabold text-[#0B1B3D]">
          {isHi ? "जल्द आ रही हैं नई पेड टेस्ट सीरीज़" : "Flagship Test Series Launching Soon"}
        </div>
        <p className="text-xs text-slate-600">
          {isHi
            ? "नई शेड्यूल्ड टेस्ट सीरीज़ जल्द ही लाइव होंगी। कृपया थोड़ी देर बाद पुनः देखें।"
            : "New scheduled UPSC & State PCS Test Series are being published shortly."}
        </p>
      </div>
    );
  }

  const activeProgram =
    programs.find((p) => p.id === selectedId) ||
    (initialSeriesSlug
      ? programs.find(
          (p) =>
            (p.slug || "").toLowerCase() === initialSeriesSlug.trim().toLowerCase() ||
            (p.id || "").toLowerCase() === initialSeriesSlug.trim().toLowerCase()
        ) || null
      : null);
  const schedulePreviewProg = programs.find((p) => p.id === showScheduleModalId) || null;

  // INSIDE TEST SERIES DETAIL VIEW (Date-Wise Schedule + Auto-Unlock + Demo/Paid Lock)
  if (activeProgram) {
    const unlockState = getItemUnlockState(activeProgram.id);
    const isSeriesPaidUnlocked = unlockState.status === "approved" || activeProgram.priceInr === 0;
    const isPurchaseOpen = isProgramPurchaseOpen(activeProgram);
    const purchaseOpenText = activeProgram.purchaseOpenAtIso
      ? formatIstDateTime(activeProgram.purchaseOpenAtIso)
      : "";
    const tests = (activeProgram.tests || []).slice().sort((a, b) => a.testNumber - b.testNumber);

    return (
      <div data-eca-series-detail="1" className={`space-y-5 transition-opacity duration-150 ease-out ${returnMaskActive ? "opacity-0" : "opacity-100"}`} data-tick={refreshTick}>

        {/* Smart Enrollment Gate Banner: Shown automatically when a non-enrolled user opens a shared paid test link */}
        {enrollmentGateTest && !isSeriesPaidUnlocked && (
          <div className="bg-amber-50 border-2 border-[#FF9933] rounded-2xl p-4 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#E60000]">
                <Lock className="w-3.5 h-3.5" />
                <span>{isHi ? "टेस्ट खोलने के लिए एनरोलमेंट आवश्यक है" : "Enrollment Required to Attempt This Test"}</span>
              </div>
              <div className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                {isHi ? enrollmentGateTest.titleHi || enrollmentGateTest.titleEn : enrollmentGateTest.titleEn}
              </div>
              <p className="text-xs font-semibold text-slate-700">
                {isHi
                  ? `इस टेस्ट और सीरीज़ के सभी टेस्ट तुरंत अनलॉक करने के लिए नीचे ₹${activeProgram.priceInr} में एनरोल करें।`
                  : `Enroll in this Test Series (₹${activeProgram.priceInr}) to unlock this test and all scheduled tests immediately.`}
              </p>
            </div>
            <div className="shrink-0">
              {!isPurchaseOpen ? (
                <div className="inline-flex items-center justify-center gap-1.5 bg-amber-100 border border-amber-300 text-amber-900 text-xs font-extrabold px-4 py-2.5 rounded-xl">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  {isHi ? `एडमिशन ${purchaseOpenText} को खुलेंगे` : `Admissions Open ${purchaseOpenText}`}
                </div>
              ) : activeProgram.customPaymentUrl ? (
                <a
                  href={activeProgram.customPaymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl shadow transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  {isHi ? `₹${activeProgram.priceInr} में एनरोल करें` : `Enroll & Unlock — ₹${activeProgram.priceInr}`}
                </a>
              ) : (
                <RazorpayPayButton
                  itemId={activeProgram.id}
                  itemType="test_series"
                  itemTitle={activeProgram.titleEn}
                  priceInr={activeProgram.priceInr}
                  unlockStatus={unlockState.status}
                  pendingUtr={unlockState.utr}
                  buttonLabel={isHi ? `₹${activeProgram.priceInr} में एनरोल करें` : `Enroll & Unlock`}
                  onUnlocked={() => {
                    setEnrollmentGateTest(null);
                    setRefreshTick((t) => t + 1);
                  }}
                />
              )}
            </div>
          </div>
        )}

        {/* Series Banner */}
        <div className="bg-[#0B1B3D] text-white rounded-2xl overflow-hidden shadow-md border-b-4 border-[#E60000]">
          {activeProgram.bannerUrl && (
            <div className="w-full aspect-video max-h-[340px] bg-slate-950 overflow-hidden border-b border-white/15">
              <img
                src={resolveBannerDisplayUrl(activeProgram.bannerUrl, activeProgram.id)}
                alt={activeProgram.titleEn}
                className="w-full h-full object-cover"
              />
            </div>
          )}
          <div className="p-5 sm:p-7 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2 max-w-3xl">
              <div className="flex items-start justify-between gap-2 w-full">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="bg-[#E60000] text-white text-[11px] font-extrabold px-2.5 py-0.5 rounded-full uppercase">
                    {activeProgram.examTag}
                  </span>
                  <span className="bg-white/15 text-amber-200 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full">
                    {tests.length} {isHi ? "निर्धारित टेस्ट" : "Scheduled Tests"}
                  </span>
                  {tests.some((t) => t.isDemoFree) && (
                    <span className="bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full">
                      {isHi ? "फ्री डेमो" : "Free Demo"}
                    </span>
                  )}
                </div>
                <div className="shrink-0">
                  <DeepShareButton
                    path={`/t/${encodeURIComponent(activeProgram.slug || activeProgram.id)}`}
                    title={isHi ? activeProgram.titleHi || activeProgram.titleEn : activeProgram.titleEn}
                    subtitle={`${activeProgram.examTag} Test Series`}
                    details={[
                      `${Math.max(activeProgram.tests.length, activeProgram.totalPlannedTests || 0)} Tests • Bilingual CBT`,
                      "Instant Scorecard, Solutions & PDFs",
                      Number(activeProgram.priceInr) > 0 ? `Fee: ₹${activeProgram.priceInr}` : "100% Free",
                    ]}
                    ctaLabel="Click here to visit"
                    tone="dark"
                  />
                </div>
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold leading-snug">
                {isHi ? activeProgram.titleHi || activeProgram.titleEn : activeProgram.titleEn}
              </h2>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                {isHi ? activeProgram.introHi || activeProgram.introEn : activeProgram.introEn}
              </p>
            </div>

            <div className="bg-white/10 rounded-xl px-3.5 py-2.5 border border-white/15 w-fit max-w-full space-y-2">
              {isSeriesPaidUnlocked ? (
                <div className="inline-flex items-center gap-1.5 text-emerald-300 text-xs font-extrabold">
                  <CheckCircle2 className="w-4 h-4" />
                  {isHi ? "टेस्ट सीरीज़ अनलॉक है" : "Enrolled & Unlocked"}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-xl font-black text-white leading-none">₹{activeProgram.priceInr}</span>
                    {activeProgram.originalPriceInr && activeProgram.originalPriceInr > activeProgram.priceInr && (
                      <span className="text-[11px] text-slate-300 line-through leading-none">₹{activeProgram.originalPriceInr}</span>
                    )}
                  </div>
                  {!isPurchaseOpen ? (
                    <div className="inline-flex items-center justify-center gap-1.5 bg-amber-400/20 border border-amber-300/60 text-amber-100 text-[11px] font-extrabold px-3 py-1.5 rounded-lg">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      {isHi ? `खुलने की तिथि: ${purchaseOpenText}` : `Opens ${purchaseOpenText}`}
                    </div>
                  ) : activeProgram.customPaymentUrl ? (
                    <a
                      href={activeProgram.customPaymentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-3.5 py-2 rounded-lg shadow transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      {isHi ? "अभी पेमेंट करें" : "Enroll & Unlock"}
                    </a>
                  ) : (
                    <RazorpayPayButton
                      itemId={activeProgram.id}
                      itemType="test_series"
                      itemTitle={activeProgram.titleEn}
                      priceInr={activeProgram.priceInr}
                      unlockStatus={unlockState.status}
                      pendingUtr={unlockState.utr}
                      buttonLabel={isHi ? "अनलॉक करें" : "Enroll & Unlock"}
                      compact
                      hidePriceInButton
                      onUnlocked={() => setRefreshTick((t) => t + 1)}
                    />
                  )}
                </div>
              )}

              {activeProgram.schedulePdfUrl && (
                <button
                  type="button"
                  onClick={() => downloadTestPdf(activeProgram.id, "", "schedule")}
                  className="w-full inline-flex items-center justify-center gap-1.5 bg-white text-[#0B1B3D] hover:bg-slate-100 text-[11px] font-extrabold px-3 py-1.5 rounded-lg transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isHi ? "पूरा शेड्यूल PDF डाउनलोड करें" : "Download Schedule PDF"}
                </button>
              )}
            </div>
          </div>

          {activeProgram.highlights.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-3 border-t border-white/15">
              {activeProgram.highlights.map((h, i) => (
                <div
                  key={i}
                  className="flex items-center gap-2.5 bg-white/10 border border-white/10 text-slate-100 text-xs font-bold px-3.5 py-2.5 rounded-xl"
                >
                  {renderHighlightIcon(h)}
                  <span className="leading-snug">{h}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        </div>

        {/* SECTIONAL TESTS & FULL LENGTH TESTS 2-Box Switcher */}
        {(() => {
          const isRoAroSeries = isRoAroProgram(activeProgram);
          const isFullLengthTest = (t: ScheduledSeriesTest) => {
            if (t.testType === "full") return true;
            if (t.testType === "sectional") return false;
            const syl = (t.syllabus || "").toLowerCase();
            if (syl.includes("sectional")) return false;
            if (syl.includes("full")) return true;
            const ttl = (t.titleEn || "").toLowerCase();
            return (
              ttl.includes("general studies paper-1") ||
              ttl.includes("general studies paper-2") ||
              ttl.includes("csat") ||
              ttl.includes("सामान्य अध्ययन पेपर-1") ||
              ttl.includes("सामान्य अध्ययन पेपर-2") ||
              ttl.includes("सीसैट")
            );
          };
          const sectionalTests = tests.filter((t) => !isFullLengthTest(t));
          const fullLengthTests = tests.filter((t) => isFullLengthTest(t));
          const roAroHindiSectional = isRoAroSeries ? sectionalTests.filter(isHindiSectionalTest) : [];
          const roAroGsSectional = isRoAroSeries ? sectionalTests.filter((t) => !isHindiSectionalTest(t)) : [];

          const renderTestCard = (t: ScheduledSeriesTest, displayNum: number) => {
              const timeOpen = isTestTimeReached(t, nowMs);
              const isFreeDemo = t.isDemoFree || t.manualOverride === "force_unlocked";
              const canAccess = timeOpen && (isFreeDemo || isSeriesPaidUnlocked);
              const hasAnyPdf = t.hasQuestionPdfEn || t.hasQuestionPdfHi || t.hasSolutionPdfEn || t.hasSolutionPdfHi ||
                Boolean(t.questionPdfEnUrl || t.questionPdfHiUrl || t.solutionPdfEnUrl || t.solutionPdfHiUrl);

              const isSharedTarget = sharedTargetTestId === t.id;
              const slugKey = t.linkedSmartQuizSlug || "";
              const st = slugKey ? attemptStats[slugKey] : undefined;
              const pz = slugKey ? pausedStats[slugKey] : undefined;
              const isPaused = Boolean(pz && !(pz as any)._clearedAt && pz.timeLeft > 0);
              const isAttempted = Boolean(st && st.attempts > 0);
              const rawScoreVal = st ? Number(st.lastScore ?? st.firstScore ?? 0) : 0;
              const rawMaxVal = st ? Number(st.lastMax ?? st.firstMax ?? t.maxMarks ?? t.totalQuestions ?? 100) : Number(t.maxMarks ?? t.totalQuestions ?? 100);
              const safeMaxVal = rawMaxVal > 0 ? rawMaxVal : 100;
              const scorePct = Math.max(0, Math.min(100, (rawScoreVal / safeMaxVal) * 100));
              const formattedScoreVal = Number.isInteger(rawScoreVal) ? String(rawScoreVal) : rawScoreVal.toFixed(2).replace(/\.?0+$/, "");

              const saveCbtNavMeta = () => {
                if (!slugKey) return;
                try {
                  const sSlug = activeProgram.slug || activeProgram.id;
                  window.sessionStorage.setItem("eca_cbt_entry_from_series_v1", "1");
                        window.sessionStorage.setItem("eca_cbt_explicit_entry_v1", String(Date.now()));
                        window.sessionStorage.removeItem("eca_cbt_exited_v1");
                  window.sessionStorage.setItem(
                    "eca_return_test_v1",
                    JSON.stringify({
                      series: sSlug,
                      testId: t.id,
                      tab: activeSectionTab,
                            subTab: roAroSubTab,
                      filter: testStatusFilter,
                      scrollY: Math.round(window.scrollY || 0),
                      viewportTop: (() => {
                        const cardEl = document.getElementById(`shared-test-${t.id}`);
                        return cardEl ? Math.round(cardEl.getBoundingClientRect().top) : undefined;
                      })(),
                      slug: slugKey,
                    })
                  );
                  window.sessionStorage.setItem(
                    `eca_cbt_meta_v1_${slugKey}`,
                    JSON.stringify({
                      programId: activeProgram.id,
                      examTag: activeProgram.examTag || "",
                      testId: t.id,
                      titleEn: t.titleEn || "",
                      titleHi: t.titleHi || "",
                      progTitleEn: activeProgram.titleEn || "",
                      durationMinutes: t.durationMinutes || 0,
                      languageMode: t.languageMode || "bilingual",
                      maxMarks: t.maxMarks,
                      negativeFraction: t.negativeFraction,
                      negativeMarks: t.negativeMarks,
                      hasQ: Boolean(t.hasQuestionPdfEn || t.hasQuestionPdfHi || t.questionPdfEnUrl || t.questionPdfHiUrl),
                      hasSEn: Boolean(t.hasSolutionPdfEn || t.solutionPdfEnUrl),
                      hasSHi: Boolean(t.hasSolutionPdfHi || t.solutionPdfHiUrl),
                    })
                  );
                } catch {}
              };

              return (
                <div
                  key={t.id}
                  id={`shared-test-${t.id}`}
                  className={`eca-card-perf relative bg-white rounded-2xl border p-4 sm:p-5 shadow-xs flex flex-col gap-3.5 transition ${
                    highlightedReturnTestId === t.id ? "eca-return-card-glow" : ""
                  } ${
                    isSharedTarget
                      ? "eca-sky-selected-card"
                      : canAccess
                      ? "border-slate-200"
                      : "border-slate-200 bg-slate-50/50"
                  }`}
                >
                  {/* Top Row: Badges on Left + Share Button on Top-Right (North-East corner) */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px] min-w-0">
                      <span className="bg-[#0B1B3D] text-white font-extrabold px-2.5 py-0.5 rounded-md">
                        TEST {displayNum}
                      </span>
                      <span className={`inline-flex items-center gap-1 font-extrabold px-2.5 py-0.5 rounded-md border ${
                        timeOpen && isScheduleSoon(t.scheduledAtIso)
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : "bg-amber-50 text-amber-900 border-amber-200"
                      }`}>
                        <Calendar className="w-3 h-3" />{" "}
                        {isScheduleSoon(t.scheduledAtIso)
                          ? timeOpen
                            ? isHi
                              ? "लाइव"
                              : "Live"
                            : isHi
                            ? "जल्द आ रहा है"
                            : "Coming Soon"
                          : formatIstDateOnly(t.scheduledAtIso)}
                      </span>
                      {isFreeDemo ? (
                        <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 font-extrabold px-2.5 py-0.5 rounded-md">
                          <Unlock className="w-3 h-3" /> {isHi ? "फ्री डेमो" : "FREE DEMO"}
                        </span>
                      ) : isSeriesPaidUnlocked ? (
                        <span className="inline-flex items-center gap-1 bg-blue-50 text-blue-800 font-extrabold px-2.5 py-0.5 rounded-md">
                          <CheckCircle2 className="w-3 h-3" /> {isHi ? "अनलॉक" : "UNLOCKED"}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 bg-red-50 text-[#E60000] font-extrabold px-2.5 py-0.5 rounded-md">
                          <Lock className="w-3 h-3" /> {isHi ? "लॉक्ड (पेड)" : "LOCKED (PAID)"}
                        </span>
                      )}
                      {!timeOpen && (
                        <span className="inline-flex items-center gap-1 bg-slate-200 text-slate-700 font-extrabold px-2.5 py-0.5 rounded-md">
                          <Clock className="w-3 h-3" /> {isHi ? "आगामी" : "UPCOMING"}
                        </span>
                      )}
                    </div>

                    <div className="shrink-0">
                      <DeepShareButton
                        path={`/t/${encodeURIComponent(activeProgram.slug || activeProgram.id)}/${encodeURIComponent(String(t.testNumber || t.id))}`}
                        title={isHi ? t.titleHi || t.titleEn : t.titleEn}
                        subtitle={isHi ? activeProgram.titleHi || activeProgram.titleEn : activeProgram.titleEn}
                        details={[
                          `${t.totalQuestions} MCQs • ${t.durationMinutes} Mins`,
                          t.syllabus ? `${t.syllabus} • Bilingual (EN + HI)` : "Bilingual CBT • Instant Solutions & PDFs",
                          isFreeDemo || Number(activeProgram.priceInr) <= 0 ? "Free Demo Test" : `${activeProgram.examTag} Test Series`,
                        ]}
                        ctaLabel="Click here to visit"
                      />
                    </div>
                  </div>

                  {/* Test Info + Score Progress Bar (when attempted) */}
                  <div className="space-y-1.5">
                    <h4 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                      {isHi ? t.titleHi || t.titleEn : t.titleEn}
                    </h4>

                    {t.syllabus && (
                      <p className="text-xs text-slate-600 font-medium">
                        <strong className="text-slate-800">TEST TYPE:</strong> <span className="uppercase">{t.syllabus}</span>
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 font-semibold">
                      <span>{t.totalQuestions} MCQs • {t.durationMinutes} min</span>
                      <span className={`font-extrabold px-2 py-0.5 rounded-md ${timeOpen ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900 border border-amber-200"}`}>
                        {timeOpen
                          ? isScheduleSoon(t.scheduledAtIso)
                            ? isHi
                              ? "✓ लाइव • उपलब्ध"
                              : "✓ Live • Available Now"
                            : `✓ ${isHi ? "लाइव" : "Live"} • ${formatIstDateOnly(t.scheduledAtIso)}`
                          : isScheduleSoon(t.scheduledAtIso)
                          ? isHi
                            ? "⏳ जल्द आ रहा है • तिथि शीघ्र घोषित होगी"
                            : "⏳ Coming Soon • Date to be announced"
                          : isHi
                          ? `🔒 अनलॉक तिथि: ${formatIstDateTime(t.scheduledAtIso)}`
                          : `🔒 Unlocks on: ${formatIstDateTime(t.scheduledAtIso)}`}
                      </span>
                    </div>

                    {/* Cut-off Calibrated 3-Color Score Bottle (Green >= Cut-off, Yellow within 3 marks, Red below) */}
                    {canAccess && isAttempted && (() => {
                      const cardCutoff = computeExamCutoff({
                        score: rawScoreVal,
                        maxMarks: safeMaxVal,
                        examHint: `${activeProgram.examTag || ""} ${activeProgram.titleEn || ""} ${t.titleEn || ""}`,
                      });
                      const bottleBg =
                        cardCutoff.bottleStatus === "green"
                          ? "bg-gradient-to-r from-emerald-500 to-green-500"
                          : cardCutoff.bottleStatus === "yellow"
                          ? "bg-gradient-to-r from-amber-400 to-yellow-400"
                          : "bg-gradient-to-r from-[#E60000] to-rose-500";
                      return (
                        <div className="pt-1.5 flex items-center gap-3">
                          <div className="eca-score-track relative flex-1 h-[5px] bg-slate-200 rounded-full overflow-hidden">
                            {scorePct > 0 && (
                              <div
                                className={`h-full rounded-full transition-all duration-500 ease-out ${bottleBg}`}
                                style={{ width: `${Math.min(100, scorePct)}%` }}
                              />
                            )}
                            <div
                              className="absolute top-0 bottom-0 w-0.5 bg-[#0B1B3D]/80"
                              style={{ left: `${Math.min(96, Math.max(8, cardCutoff.cutoffPct))}%` }}
                              title={`Cut-off: ${cardCutoff.cutoffLow}–${cardCutoff.cutoffHigh}`}
                            />
                          </div>
                          <span className="text-xs font-extrabold text-[#0B1B3D] whitespace-nowrap tabular-nums inline-flex items-center gap-1.5">
                            <span>{formattedScoreVal} / {safeMaxVal}</span>
                            {st && Number(st.attempts) >= 2 && Number(st.lastScore ?? 0) > Number(st.firstScore ?? 0) && (
                              <span
                                title={isHi ? "पहले अटेम्प्ट से सुधार" : "Improved since 1st attempt"}
                                className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md"
                              >
                                +{(Number(st.lastScore) - Number(st.firstScore)).toFixed(1).replace(/\.0$/, "")} ↑
                              </span>
                            )}
                          </span>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Action Rows: Row 1 = [Resume/Attempt] + [Solutions] | Row 2 = [Question Paper PDF] + [व्याख्या PDF (HI)] + [Sol-PDF (EN)] */}
                  <div className="flex flex-col gap-2 pt-0.5">
                    {!timeOpen ? (
                      <div className="inline-flex items-center gap-1.5 w-fit bg-slate-100 border border-slate-300 text-slate-700 text-xs font-extrabold px-3.5 py-2.5 rounded-xl">
                        <Clock className="w-4 h-4 text-[#E60000]" />
                        {isScheduleSoon(t.scheduledAtIso)
                          ? isHi
                            ? "जल्द आ रहा है (तिथि शीघ्र)"
                            : "Coming Soon (Date TBA)"
                          : isHi
                          ? `लॉक्ड • ${formatIstDateTime(t.scheduledAtIso)}`
                          : `Opens ${formatIstDateTime(t.scheduledAtIso)}`}
                      </div>
                    ) : !canAccess ? (
                      <div className="w-fit">
                        {!isPurchaseOpen ? (
                          <div className="inline-flex items-center justify-center gap-1.5 bg-amber-50 border border-amber-300 text-amber-900 text-xs font-extrabold px-3.5 py-2 rounded-xl">
                            <Lock className="w-3.5 h-3.5 shrink-0" />
                            {isHi ? `खरीद ${purchaseOpenText} को खुलेगी` : `Purchase Opens ${purchaseOpenText}`}
                          </div>
                        ) : activeProgram.customPaymentUrl ? (
                          <a
                            href={activeProgram.customPaymentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl shadow transition"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            {isHi ? `पेमेंट कर अनलॉक करें (₹${activeProgram.priceInr})` : `Unlock via Payment (₹${activeProgram.priceInr})`}
                          </a>
                        ) : (
                          <RazorpayPayButton
                            itemId={activeProgram.id}
                            itemType="test_series"
                            itemTitle={activeProgram.titleEn}
                            priceInr={activeProgram.priceInr}
                            unlockStatus={unlockState.status}
                            pendingUtr={unlockState.utr}
                            buttonLabel={isHi ? "पेमेंट कर अनलॉक करें" : "Unlock Test Series"}
                            onUnlocked={() => setRefreshTick((t) => t + 1)}
                          />
                        )}
                      </div>
                    ) : (
                      <>
                        {/* Row 1: 3-Button Action Strip: [Attempt/Resume/Re-Attempt] + [Solutions] + [Scorecard] */}
                        {slugKey && (
                          <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-nowrap sm:items-center sm:gap-2">
                            <Link
                              replace
                              href={`/test-series/live-cbt?smartQuiz=${encodeURIComponent(slugKey)}&series=${encodeURIComponent(activeProgram.slug || activeProgram.id)}&testId=${encodeURIComponent(t.id)}&lang=${lang}${isPaused ? "" : "&fresh=1"}`}
                              onMouseEnter={() => prewarmSmartQuiz(slugKey)}
                              onFocus={() => prewarmSmartQuiz(slugKey)}
                              onPointerDown={() => prewarmSmartQuiz(slugKey)}
                              onTouchStart={() => prewarmSmartQuiz(slugKey)}
                              onClick={saveCbtNavMeta}
                              className="eca-card-outline-btn inline-flex items-center justify-center gap-1 text-[11px] sm:text-xs font-extrabold px-2 sm:px-3.5 py-2 rounded-xl transition whitespace-nowrap"
                            >
                              <Play className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {isPaused
                                  ? isHi
                                    ? "रिज़्यूम"
                                    : "Resume"
                                  : isAttempted
                                  ? isHi
                                    ? "री-अटेम्प्ट"
                                    : "Re-Attempt"
                                  : isHi
                                  ? "टेस्ट दें"
                                  : "Attempt"}
                              </span>
                            </Link>

                            {isAttempted ? (
                              <Link
                                replace
                                href={`/test-series/live-cbt?smartQuiz=${encodeURIComponent(slugKey)}&series=${encodeURIComponent(activeProgram.slug || activeProgram.id)}&testId=${encodeURIComponent(t.id)}&lang=${lang}&mode=solutions`}
                                onMouseEnter={() => prewarmSmartQuiz(slugKey)}
                                onFocus={() => prewarmSmartQuiz(slugKey)}
                                onPointerDown={() => prewarmSmartQuiz(slugKey)}
                                onTouchStart={() => prewarmSmartQuiz(slugKey)}
                                onClick={saveCbtNavMeta}
                                className="eca-card-outline-btn inline-flex items-center justify-center gap-1 text-[11px] sm:text-xs font-extrabold px-2 sm:px-3.5 py-2 rounded-xl transition whitespace-nowrap"
                              >
                                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                                <span>{isHi ? "सॉल्यूशन" : "Solutions"}</span>
                              </Link>
                            ) : (
                              <button
                                type="button"
                                aria-disabled="true"
                                onClick={() =>
                                  showLockedHint(
                                    isHi
                                      ? "सॉल्यूशन देखने के लिए पहले टेस्ट सबमिट करें।"
                                      : "Submit the test first to unlock Solutions."
                                  )
                                }
                                title={isHi ? "सॉल्यूशन देखने के लिए पहले टेस्ट सबमिट करें" : "Submit the test first to unlock Solutions"}
                                className="eca-sol-btn-locked inline-flex items-center justify-center gap-1 bg-slate-200 text-slate-400 border border-slate-300 text-[11px] sm:text-xs font-extrabold px-2 sm:px-3.5 py-2 rounded-xl cursor-not-allowed opacity-80 select-none whitespace-nowrap"
                              >
                                <Lock className="w-3.5 h-3.5 shrink-0" />
                                <span>{isHi ? "सॉल्यूशन" : "Solutions"}</span>
                              </button>
                            )}

                            {isAttempted ? (
                              <Link
                                replace
                                href={`/test-series/live-cbt?smartQuiz=${encodeURIComponent(slugKey)}&series=${encodeURIComponent(activeProgram.slug || activeProgram.id)}&testId=${encodeURIComponent(t.id)}&lang=${lang}&mode=scorecard`}
                                onMouseEnter={() => prewarmSmartQuiz(slugKey)}
                                onFocus={() => prewarmSmartQuiz(slugKey)}
                                onPointerDown={() => prewarmSmartQuiz(slugKey)}
                                onTouchStart={() => prewarmSmartQuiz(slugKey)}
                                onClick={saveCbtNavMeta}
                                className="eca-card-outline-btn inline-flex items-center justify-center gap-1 text-[11px] sm:text-xs font-extrabold px-2 sm:px-3.5 py-2 rounded-xl transition whitespace-nowrap"
                              >
                                <Award className="w-3.5 h-3.5 shrink-0" />
                                <span>{isHi ? "स्कोरकार्ड" : "Scorecard"}</span>
                              </Link>
                            ) : (
                              <button
                                type="button"
                                aria-disabled="true"
                                onClick={() =>
                                  showLockedHint(
                                    isHi
                                      ? "स्कोरकार्ड देखने के लिए पहले टेस्ट सबमिट करें।"
                                      : "Submit the test first to unlock Scorecard."
                                  )
                                }
                                title={isHi ? "स्कोरकार्ड देखने के लिए पहले टेस्ट सबमिट करें" : "Submit the test first to unlock Scorecard"}
                                className="eca-sol-btn-locked inline-flex items-center justify-center gap-1 bg-slate-200 text-slate-400 border border-slate-300 text-[11px] sm:text-xs font-extrabold px-2 sm:px-3.5 py-2 rounded-xl cursor-not-allowed opacity-80 select-none whitespace-nowrap"
                              >
                                <Lock className="w-3.5 h-3.5 shrink-0" />
                                <span>{isHi ? "स्कोरकार्ड" : "Scorecard"}</span>
                              </button>
                            )}
                          </div>
                        )}

                        {/* Row 2 (Single Line): Q. Paper PDF -> व्याख्या PDF (HI) -> Sol-PDF (EN) — locked like Solutions until test is submitted */}
                        {hasAnyPdf && (() => {
                          const pdfsUnlocked = true;
                          const lockedTip = isHi
                            ? "PDF डाउनलोड करने के लिए पहले टेस्ट सबमिट करें"
                            : "Submit the test first to unlock PDFs";
                          const lockedCls =
                            "eca-sol-btn-locked flex-1 sm:flex-none inline-flex items-center justify-center gap-1 bg-slate-200 text-slate-400 border border-slate-300 text-[10.5px] sm:text-[11px] font-extrabold px-2 sm:px-2.5 py-1.5 rounded-lg cursor-not-allowed opacity-80 select-none whitespace-nowrap";
                          return (
                            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar">
                              {(t.hasQuestionPdfEn || t.questionPdfEnUrl) && (
                                pdfsUnlocked ? (
                                  <button
                                    type="button"
                                    onClick={() => downloadTestPdf(activeProgram.id, t.id, "qEn", unlockState.utr)}
                                    className="eca-card-outline-btn flex-1 sm:flex-none inline-flex items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-extrabold px-2 sm:px-2.5 py-1.5 rounded-lg transition whitespace-nowrap"
                                  >
                                    {downloadingPdfKey === `${activeProgram.id}:${t.id}:qEn` ? <Loader2 className="w-3 h-3 shrink-0 animate-spin" /> : <Download className="w-3 h-3 shrink-0" />}
                                    <span>{!(t.hasQuestionPdfHi || t.questionPdfHiUrl) ? "Q. Paper PDF" : "Q-PDF (EN)"}</span>
                                  </button>
                                ) : (
                                  <button type="button" aria-disabled="true" onClick={() => showLockedHint(lockedTip)} title={lockedTip} className={lockedCls}>
                                    <Lock className="w-3 h-3 shrink-0" />
                                    <span>{!(t.hasQuestionPdfHi || t.questionPdfHiUrl) ? "Q. Paper PDF" : "Q-PDF (EN)"}</span>
                                  </button>
                                )
                              )}
                              {(t.hasQuestionPdfHi || t.questionPdfHiUrl) && (
                                pdfsUnlocked ? (
                                  <button
                                    type="button"
                                    onClick={() => downloadTestPdf(activeProgram.id, t.id, "qHi", unlockState.utr)}
                                    className="eca-card-outline-btn flex-1 sm:flex-none inline-flex items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-extrabold px-2 sm:px-2.5 py-1.5 rounded-lg transition whitespace-nowrap"
                                  >
                                    {downloadingPdfKey === `${activeProgram.id}:${t.id}:qHi` ? <Loader2 className="w-3 h-3 shrink-0 animate-spin" /> : <Download className="w-3 h-3 shrink-0" />}
                                    <span>प्रश्न PDF (HI)</span>
                                  </button>
                                ) : (
                                  <button type="button" aria-disabled="true" onClick={() => showLockedHint(lockedTip)} title={lockedTip} className={lockedCls}>
                                    <Lock className="w-3 h-3 shrink-0" />
                                    <span>प्रश्न PDF (HI)</span>
                                  </button>
                                )
                              )}
                              {(t.hasSolutionPdfHi || t.solutionPdfHiUrl) && (
                                pdfsUnlocked ? (
                                  <button
                                    type="button"
                                    onClick={() => downloadTestPdf(activeProgram.id, t.id, "sHi", unlockState.utr)}
                                    className="eca-card-outline-btn flex-1 sm:flex-none inline-flex items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-extrabold px-2 sm:px-2.5 py-1.5 rounded-lg transition whitespace-nowrap"
                                  >
                                    {downloadingPdfKey === `${activeProgram.id}:${t.id}:sHi` ? <Loader2 className="w-3 h-3 shrink-0 animate-spin" /> : <FileText className="w-3 h-3 shrink-0" />}
                                    <span>व्याख्या PDF (HI)</span>
                                  </button>
                                ) : (
                                  <button type="button" aria-disabled="true" onClick={() => showLockedHint(lockedTip)} title={lockedTip} className={lockedCls}>
                                    <Lock className="w-3 h-3 shrink-0" />
                                    <span>व्याख्या PDF (HI)</span>
                                  </button>
                                )
                              )}
                              {(t.hasSolutionPdfEn || t.solutionPdfEnUrl) && (
                                pdfsUnlocked ? (
                                  <button
                                    type="button"
                                    onClick={() => downloadTestPdf(activeProgram.id, t.id, "sEn", unlockState.utr)}
                                    className="eca-card-outline-btn flex-1 sm:flex-none inline-flex items-center justify-center gap-1 text-[10.5px] sm:text-[11px] font-extrabold px-2 sm:px-2.5 py-1.5 rounded-lg transition whitespace-nowrap"
                                  >
                                    {downloadingPdfKey === `${activeProgram.id}:${t.id}:sEn` ? <Loader2 className="w-3 h-3 shrink-0 animate-spin" /> : <FileText className="w-3 h-3 shrink-0" />}
                                    <span>Sol-PDF (EN)</span>
                                  </button>
                                ) : (
                                  <button type="button" aria-disabled="true" onClick={() => showLockedHint(lockedTip)} title={lockedTip} className={lockedCls}>
                                    <Lock className="w-3 h-3 shrink-0" />
                                    <span>Sol-PDF (EN)</span>
                                  </button>
                                )
                              )}
                            </div>
                          );
                        })()}

                        {!slugKey && !hasAnyPdf && (
                          <span className="text-[11px] font-bold text-slate-500">
                            {isHi ? "पेपर अपलोड हो रहा है..." : "Paper uploading soon..."}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
          };

          const firstPausedTest = tests.find((t) => {
            const sk = (t.linkedSmartQuizSlug || "").trim();
            return Boolean(sk && pausedStats[sk] && Number(pausedStats[sk].timeLeft) > 0);
          });
          const matchesStatusFilter = (t: ScheduledSeriesTest) => {
            if (testStatusFilter === "all") return true;
            const sk = (t.linkedSmartQuizSlug || "").trim();
            const isP = Boolean(sk && pausedStats[sk] && Number(pausedStats[sk].timeLeft) > 0);
            const isA = Boolean(sk && attemptStats[sk] && Number(attemptStats[sk].attempts) > 0);
            if (testStatusFilter === "paused") return isP;
            if (testStatusFilter === "attempted") return isA;
            return !isA && !isP;
          };
          const visibleSectional = sectionalTests.filter(matchesStatusFilter);
          const visibleFull = fullLengthTests.filter(matchesStatusFilter);
          const visibleRoAroGs = roAroGsSectional.filter(matchesStatusFilter);
          const visibleRoAroHindi = roAroHindiSectional.filter(matchesStatusFilter);
          const effectiveRoAroSubTab: "gs" | "hindi" =
            roAroSubTab === "hindi" && (roAroHindiSectional.length > 0 || roAroGsSectional.length === 0)
              ? "hindi"
              : roAroSubTab === "gs" && roAroGsSectional.length === 0 && roAroHindiSectional.length > 0
              ? "hindi"
              : roAroSubTab;

          const customSubjectTabs = Array.isArray(activeProgram.subjectTabs)
            ? activeProgram.subjectTabs.filter((s) => s && s.id && String(s.name || "").trim())
            : [];
          const hasCustomSubjectTabs = customSubjectTabs.length > 0;
          const customTabIdSet = new Set(customSubjectTabs.map((s) => s.id));

          const renderCustomSubjectSection = (sectionTests: ScheduledSeriesTest[], emptyFallback: string) => {
            const unassignedCount = sectionTests.filter((t) => !t.subjectTabId || !customTabIdSet.has(t.subjectTabId)).length;
            const countsByTab = new Map<string, number>();
            for (const tab of customSubjectTabs) {
              countsByTab.set(tab.id, sectionTests.filter((t) => t.subjectTabId === tab.id).length);
            }
            const firstPopulatedTab = customSubjectTabs.find((tab) => (countsByTab.get(tab.id) || 0) > 0);
            const effectiveSubjId =
              activeSubjectTabId === "__all__" && unassignedCount > 0
                ? "__all__"
                : activeSubjectTabId && customTabIdSet.has(activeSubjectTabId)
                ? activeSubjectTabId
                : firstPopulatedTab
                ? firstPopulatedTab.id
                : unassignedCount > 0
                ? "__all__"
                : customSubjectTabs[0]?.id || "__all__";

            const activeSubjObj = customSubjectTabs.find((s) => s.id === effectiveSubjId) || null;
            const subjTests =
              effectiveSubjId === "__all__"
                ? sectionTests
                : sectionTests.filter((t) => t.subjectTabId === effectiveSubjId);

            const hasSubs = Boolean(
              activeSubjObj &&
                activeSubjObj.hasSubSubjects &&
                Array.isArray(activeSubjObj.subSubjects) &&
                activeSubjObj.subSubjects.length > 0
            );
            const effectiveSubName =
              hasSubs && activeSubjObj && activeSubSubject !== "ALL" && activeSubjObj.subSubjects.includes(activeSubSubject)
                ? activeSubSubject
                : "ALL";

            const finalTests = (
              effectiveSubName === "ALL"
                ? subjTests
                : subjTests.filter((t) => t.subSubjectName === effectiveSubName)
            ).filter(matchesStatusFilter);

            const totalCols = customSubjectTabs.length + (unassignedCount > 0 ? 1 : 0);
            const gridCls =
              totalCols <= 2
                ? "grid grid-cols-2 gap-2.5"
                : "flex items-center gap-2 overflow-x-auto no-scrollbar";

            return (
              <div className="space-y-3">
                {/* Level 1: Custom Subject Tabs (Single-line horizontal scroll when 3+) */}
                <div className={`${gridCls} bg-slate-100/90 p-1.5 rounded-2xl border border-slate-200`}>
                  {unassignedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSubjectTabId("__all__");
                        setActiveSubSubject("ALL");
                      }}
                      className={`rounded-xl px-3.5 py-2.5 text-center text-xs sm:text-sm font-extrabold whitespace-nowrap shrink-0 transition ${
                        effectiveSubjId === "__all__"
                          ? "bg-[#14347A] text-white shadow-sm"
                          : "bg-transparent text-[#0B1B3D] hover:bg-white/80"
                      }`}
                    >
                      {isHi ? `सभी (${sectionTests.length})` : `All (${sectionTests.length})`}
                    </button>
                  )}
                  {customSubjectTabs.map((tab) => {
                    const cnt = countsByTab.get(tab.id) || 0;
                    const isAct = effectiveSubjId === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setActiveSubjectTabId(tab.id);
                          setActiveSubSubject("ALL");
                        }}
                        className={`rounded-xl px-3.5 py-2.5 text-center text-xs sm:text-sm font-extrabold whitespace-nowrap shrink-0 transition ${
                          isAct
                            ? "bg-[#14347A] text-white shadow-sm"
                            : "bg-transparent text-[#0B1B3D] hover:bg-white/80"
                        }`}
                      >
                        {tab.name} ({cnt})
                      </button>
                    );
                  })}
                </div>

                {/* Level 2: Sub-Subject Pills (Single-line horizontal scroll, never wraps) */}
                {hasSubs && activeSubjObj && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    <button
                      type="button"
                      onClick={() => setActiveSubSubject("ALL")}
                      className={`px-3 py-1.5 rounded-full text-xs font-extrabold border whitespace-nowrap shrink-0 transition ${
                        effectiveSubName === "ALL"
                          ? "bg-[#E60000] text-white border-[#E60000]"
                          : "bg-white text-slate-700 border-slate-200 hover:border-slate-400"
                      }`}
                    >
                      {isHi ? `सभी (${subjTests.length})` : `All (${subjTests.length})`}
                    </button>
                    {activeSubjObj.subSubjects.map((subName) => {
                      const subCnt = subjTests.filter((t) => t.subSubjectName === subName).length;
                      const isSubAct = effectiveSubName === subName;
                      return (
                        <button
                          key={subName}
                          type="button"
                          onClick={() => setActiveSubSubject(subName)}
                          className={`px-3 py-1.5 rounded-full text-xs font-extrabold border whitespace-nowrap shrink-0 transition ${
                            isSubAct
                              ? "bg-[#E60000] text-white border-[#E60000]"
                              : "bg-white text-slate-700 border-slate-200 hover:border-slate-400"
                          }`}
                        >
                          {subName} ({subCnt})
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Filtered Test Cards */}
                <div className="space-y-3">
                  {finalTests.length > 0 ? (
                    finalTests.map((t, idx) => renderTestCard(t, idx + 1))
                  ) : (
                    <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs font-bold text-slate-500">
                      {activeSubjObj
                        ? `${activeSubjObj.name}${effectiveSubName !== "ALL" ? ` — ${effectiveSubName}` : ""} ${isHi ? "के टेस्ट जल्द अपलोड होंगे।" : "tests will be uploaded soon."}`
                        : emptyFallback}
                    </div>
                  )}
                </div>
              </div>
            );
          };

          return (
            <div className="space-y-3.5">
              {/* Ultra-slim 1-line Continue Paused strip (appears ONLY when user has a paused test here) */}
              {firstPausedTest && firstPausedTest.linkedSmartQuizSlug && (
                <div className="flex items-center justify-between gap-2.5 bg-amber-50/90 border border-amber-200 rounded-xl px-3.5 py-2">
                  <div className="min-w-0 flex items-center gap-2 text-xs">
                    <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                    <span className="font-extrabold text-[#0B1B3D] truncate">
                      {isHi ? "अधूरा टेस्ट जारी रखें:" : "Continue Paused:"}{" "}
                      {isHi ? firstPausedTest.titleHi || firstPausedTest.titleEn : firstPausedTest.titleEn}
                    </span>
                  </div>
                  <Link
                    replace
                    href={`/test-series/live-cbt?smartQuiz=${encodeURIComponent(firstPausedTest.linkedSmartQuizSlug)}&series=${encodeURIComponent(activeProgram.slug || activeProgram.id)}&testId=${encodeURIComponent(firstPausedTest.id)}&lang=${lang}`}
                    onClick={() => {
                      try {
                        window.sessionStorage.setItem("eca_cbt_entry_from_series_v1", "1");
                        window.sessionStorage.setItem("eca_cbt_explicit_entry_v1", String(Date.now()));
                        window.sessionStorage.removeItem("eca_cbt_exited_v1");
                        window.sessionStorage.setItem(
                          "eca_return_test_v1",
                          JSON.stringify({
                            series: activeProgram.slug || activeProgram.id,
                            testId: firstPausedTest.id,
                            tab: activeSectionTab,
                            subTab: roAroSubTab,
                            filter: testStatusFilter,
                            scrollY: Math.round(window.scrollY || 0),
                            viewportTop: (() => {
                              const cardEl = document.getElementById(`shared-test-${firstPausedTest.id}`);
                              return cardEl ? Math.round(cardEl.getBoundingClientRect().top) : undefined;
                            })(),
                            slug: firstPausedTest.linkedSmartQuizSlug || "",
                          })
                        );
                      } catch {}
                    }}
                    onMouseEnter={() => prewarmSmartQuiz(firstPausedTest.linkedSmartQuizSlug || "")}
                    onFocus={() => prewarmSmartQuiz(firstPausedTest.linkedSmartQuizSlug || "")}
                    onPointerDown={() => prewarmSmartQuiz(firstPausedTest.linkedSmartQuizSlug || "")}
                    onTouchStart={() => prewarmSmartQuiz(firstPausedTest.linkedSmartQuizSlug || "")}
                    className="inline-flex items-center gap-1 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold px-3 py-1.5 rounded-lg shrink-0 transition"
                  >
                    <Play className="w-3 h-3" /> {isHi ? "जारी रखें" : "Resume"}
                  </Link>
                </div>
              )}

              {/* Two Side-by-Side Section Boxes: Left = SECTIONAL TESTS, Right = FULL LENGTH TESTS */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setActiveSectionTab("sectional")}
                  className={`rounded-2xl border-2 px-3 sm:px-4 py-3.5 text-center font-extrabold text-xs sm:text-sm uppercase tracking-wide transition shadow-xs ${
                    activeSectionTab === "sectional" && (sectionalTests.length > 0 || fullLengthTests.length === 0)
                      ? "bg-[#0B1B3D] text-white border-[#0B1B3D] shadow"
                      : "bg-white text-[#0B1B3D] border-slate-200 hover:border-[#0B1B3D]/40"
                  }`}
                >
                  SECTIONAL TESTS ({sectionalTests.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSectionTab("full")}
                  className={`rounded-2xl border-2 px-3 sm:px-4 py-3.5 text-center font-extrabold text-xs sm:text-sm uppercase tracking-wide transition shadow-xs ${
                    activeSectionTab === "full" || (sectionalTests.length === 0 && fullLengthTests.length > 0)
                      ? "bg-[#E60000] text-white border-[#E60000] shadow"
                      : "bg-white text-[#0B1B3D] border-slate-200 hover:border-[#E60000]/40"
                  }`}
                >
                  FULL LENGTH TESTS ({fullLengthTests.length})
                </button>
              </div>

              {tests.length >= 4 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {([
                    ["all", isHi ? "सभी" : "All"],
                    ["unattempted", isHi ? "बाकी" : "Unattempted"],
                    ["paused", isHi ? "पॉज़्ड" : "Paused"],
                    ["attempted", isHi ? "पूर्ण" : "Attempted"],
                  ] as Array<["all" | "unattempted" | "paused" | "attempted", string]>).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setTestStatusFilter(k)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap transition ${
                        testStatusFilter === k
                          ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                          : "bg-white text-slate-600 border-slate-200 hover:border-slate-400"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              )}

              {activeSectionTab === "sectional" && (sectionalTests.length > 0 || fullLengthTests.length === 0) ? (
                <div className="space-y-4">
                  {hasCustomSubjectTabs ? (
                    renderCustomSubjectSection(sectionalTests, "Sectional Tests will be uploaded soon.")
                  ) : (
                    <>
                      {/* Point 7: RO/ARO Nested Sub-Tabs under Sectional Tests: General Studies (GS) | Hindi */}
                      {isRoAroSeries && (
                        <div className="grid grid-cols-2 gap-2.5 bg-slate-100/90 p-1.5 rounded-2xl border border-slate-200">
                          <button
                            type="button"
                            onClick={() => setRoAroSubTab("gs")}
                            className={`rounded-xl px-3 py-2.5 text-center text-xs sm:text-sm font-extrabold transition ${
                              effectiveRoAroSubTab === "gs"
                                ? "bg-[#14347A] text-white shadow-sm"
                                : "bg-transparent text-[#0B1B3D] hover:bg-white/80"
                            }`}
                          >
                            {isHi ? `सामान्य अध्ययन (GS) (${roAroGsSectional.length})` : `General Studies (GS) (${roAroGsSectional.length})`}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRoAroSubTab("hindi")}
                            className={`rounded-xl px-3 py-2.5 text-center text-xs sm:text-sm font-extrabold transition ${
                              effectiveRoAroSubTab === "hindi"
                                ? "bg-[#14347A] text-white shadow-sm"
                                : "bg-transparent text-[#0B1B3D] hover:bg-white/80"
                            }`}
                          >
                            {isHi ? `सामान्य हिंदी (Hindi) (${roAroHindiSectional.length})` : `Hindi (${roAroHindiSectional.length})`}
                          </button>
                        </div>
                      )}

                      <div className="space-y-3">
                        {isRoAroSeries ? (
                          effectiveRoAroSubTab === "hindi" ? (
                            visibleRoAroHindi.length > 0 ? (
                              visibleRoAroHindi.map((t, idx) => renderTestCard(t, idx + 1))
                            ) : (
                              <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs font-bold text-slate-500">
                                {isHi ? "हिंदी सेक्शनल टेस्ट जल्द अपलोड होंगे।" : "Hindi Sectional Tests will be uploaded soon."}
                              </div>
                            )
                          ) : visibleRoAroGs.length > 0 ? (
                            visibleRoAroGs.map((t, idx) => renderTestCard(t, idx + 1))
                          ) : (
                            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs font-bold text-slate-500">
                              {isHi ? "सामान्य अध्ययन (GS) सेक्शनल टेस्ट जल्द अपलोड होंगे।" : "General Studies (GS) Sectional Tests will be uploaded soon."}
                            </div>
                          )
                        ) : visibleSectional.length > 0 ? (
                          visibleSectional.map((t, idx) => renderTestCard(t, idx + 1))
                        ) : (
                          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs font-bold text-slate-500">
                            Sectional Tests will be uploaded soon.
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  {/* Automatically show FULL LENGTH TESTS section below once Sectional Tests finish */}
                  {fullLengthTests.length > 0 && (
                    <div className="pt-3 space-y-3">
                      <div className="rounded-2xl bg-[#E60000] text-white px-4 py-3 flex items-center justify-between shadow-xs">
                        <span className="text-xs sm:text-sm font-extrabold uppercase tracking-wide">
                          FULL LENGTH TESTS ({fullLengthTests.length})
                        </span>
                        <span className="text-[11px] font-bold text-red-100">
                          Complete Paper Simulation
                        </span>
                      </div>
                      <div className="space-y-3">
                        {visibleFull.map((t, idx) => renderTestCard(t, idx + 1))}
                      </div>
                    </div>
                  )}
                </div>
              ) : hasCustomSubjectTabs && fullLengthTests.some((t) => t.subjectTabId && customTabIdSet.has(t.subjectTabId)) ? (
                renderCustomSubjectSection(fullLengthTests, "Full Length Tests will be uploaded soon.")
              ) : (
                <div className="space-y-3">
                  {visibleFull.length > 0 ? (
                    visibleFull.map((t, idx) => renderTestCard(t, idx + 1))
                  ) : (
                    <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs font-bold text-slate-500">
                      Full Length Tests will be uploaded soon.
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Final Overall Test Series Rank (Unlocks once all tests in this series are completed) */}
        <SeriesOverallLeaderboard
          seriesTitle={activeProgram.titleEn || activeProgram.titleHi}
          linkedSlugs={tests.map((t) => t.linkedSmartQuizSlug || "").filter(Boolean)}
          totalRequired={
            Number(activeProgram.totalPlannedTests) ||
            ((Number(activeProgram.sectionalTestsCount) || 0) + (Number(activeProgram.fullLengthTestsCount) || 0)) ||
            tests.length
          }
          lang={lang}
        />

        {lockedHint && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[10020] max-w-[92vw] pointer-events-none"
          >
            <div className="inline-flex items-center gap-2 bg-[#0B1B3D]/95 text-white border border-white/15 px-3.5 py-2 rounded-full shadow-lg text-xs font-semibold backdrop-blur-sm">
              <Lock className="w-3.5 h-3.5 text-[#FF9933] shrink-0" />
              <span>{lockedHint}</span>
            </div>
          </div>
        )}
      </div>
    );
  }

  // MAIN FRONT PAGE: TEST SERIES CARDS WITH EXAM FILTER PILLS + INTRO + SCHEDULE + VIEW TESTS
  const examFilterOptions = (() => {
    const base = ["ALL", "UPSC", "UPPSC", "RO/ARO", "BPSC", "MPPSC"];
    const dynamic = programs
      .map((pr) => {
        const hay = `${pr.examTag || ""} ${pr.titleEn || ""}`.toUpperCase();
        if (hay.includes("RO/ARO") || hay.includes("RO ARO")) return "RO/ARO";
        if (hay.includes("UPSC")) return "UPSC";
        if (hay.includes("UPPSC") || hay.includes("UPPCS")) return "UPPSC";
        if (hay.includes("BPSC")) return "BPSC";
        if (hay.includes("MPPSC")) return "MPPSC";
        return (pr.examTag || "").trim().toUpperCase();
      })
      .filter(Boolean);
    const merged = Array.from(new Set(["ALL", ...base.filter((b) => b === "ALL" || dynamic.includes(b)), ...dynamic]));
    return merged;
  })();

  const visiblePrograms = selectedExamFilter === "ALL"
    ? programs
    : programs.filter((pr) => {
        const hay = `${pr.examTag || ""} ${pr.titleEn || ""} ${pr.titleHi || ""} ${pr.slug || ""}`.toUpperCase();
        if (selectedExamFilter === "RO/ARO") return hay.includes("RO/ARO") || hay.includes("RO ARO") || hay.includes("RO-ARO");
        if (selectedExamFilter === "UPPSC") return hay.includes("UPPSC") || hay.includes("UPPCS");
        return hay.includes(selectedExamFilter);
      });

  return (
    <div className="space-y-5" data-tick={refreshTick}>
      {examFilterOptions.length > 2 && (
        <div className="flex items-center gap-2 overflow-x-auto eca-no-scrollbar pb-1">
          {examFilterOptions.map((tag) => {
            const active = selectedExamFilter === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedExamFilter(tag)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold whitespace-nowrap border transition shrink-0 ${
                  active
                    ? "bg-[#0B1B3D] text-white border-[#0B1B3D] shadow-xs"
                    : "bg-white text-slate-700 border-slate-300 hover:border-[#0B1B3D] hover:text-[#0B1B3D]"
                }`}
              >
                {tag === "ALL" ? (isHi ? "सभी परीक्षाएँ" : "All Exams") : tag}
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {visiblePrograms.map((prog, progIdx) => {
          const unlockState = getItemUnlockState(prog.id);
          const isUnlocked = unlockState.status === "approved" || prog.priceInr === 0;
          const liveTestCount = (prog.tests || []).length;
          const demoCount = (prog.tests || []).filter((t) => t.isDemoFree).length;
          const secCount = Number(prog.sectionalTestsCount) || 0;
          const fullCount = Number(prog.fullLengthTestsCount) || 0;
          const plannedTotal = Number(prog.totalPlannedTests) || (secCount + fullCount) || liveTestCount;

          return (
            <div
              key={prog.id}
              id={`series-card-${prog.id}`}
              className="bg-white rounded-2xl border border-slate-200 hover:border-[#0B1B3D]/40 shadow-sm overflow-hidden flex flex-col justify-between transition"
            >
              {prog.bannerUrl && (
                <div
                  onClick={() => openProgram(prog)}
                  className="relative w-full aspect-video bg-gradient-to-br from-slate-800 via-slate-900 to-slate-800 cursor-pointer overflow-hidden border-b border-slate-200"
                >
                  <img
                    src={resolveBannerDisplayUrl(prog.bannerUrl, prog.id)}
                    alt={prog.titleEn}
                    loading={progIdx < 2 ? "eager" : "lazy"}
                    decoding="async"
                    className="w-full h-full object-cover hover:scale-[1.02] transition duration-300"
                  />
                </div>
              )}
              <div className="p-6 flex flex-col justify-between gap-4 flex-1">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="bg-[#0B1B3D] text-white text-[11px] font-extrabold px-2.5 py-0.5 rounded-md">
                      {prog.examTag}
                    </span>
                    <span className="bg-slate-100 text-slate-800 text-[11px] font-extrabold px-2.5 py-0.5 rounded-md">
                      {plannedTotal} {isHi ? "कुल टेस्ट" : "Total Tests"}
                    </span>
                    {liveTestCount === 0 ? (
                      <span className="bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-extrabold px-2 py-0.5 rounded-md">
                        {isHi ? "जल्द आ रहा है" : "Coming Soon"}
                      </span>
                    ) : demoCount > 0 ? (
                      <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-extrabold px-2 py-0.5 rounded-md">
                        {demoCount} {isHi ? "फ्री डेमो" : "Free Demo"}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    {prog.originalPriceInr && prog.originalPriceInr > prog.priceInr && (
                      <span className="text-xs text-slate-400 line-through font-bold">₹{prog.originalPriceInr}</span>
                    )}
                    <span className="text-lg font-black text-[#E60000]">
                      {prog.priceInr === 0 ? "FREE" : `₹${prog.priceInr}`}
                    </span>
                  </div>
                </div>

                <h2
                  onClick={() => openProgram(prog)}
                  className="text-lg font-extrabold text-[#0B1B3D] hover:text-[#E60000] cursor-pointer leading-snug"
                >
                  {isHi ? prog.titleHi || prog.titleEn : prog.titleEn}
                </h2>

                {(prog.highlights.length > 0 || secCount > 0 || fullCount > 0) && (
                  <ul className="space-y-1.5 pt-1">
                    {prog.highlights.length > 0 ? (
                      prog.highlights.slice(0, 3).map((h, i) => (
                        <li
                          key={i}
                          className={`text-xs flex items-start gap-1.5 ${
                            i === 0 ? "text-[#0B1B3D] font-extrabold" : "text-slate-700 font-semibold"
                          }`}
                        >
                          <CheckCircle2
                            className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                              i === 0 ? "text-[#E60000]" : "text-emerald-600"
                            }`}
                          />
                          <span>{h}</span>
                        </li>
                      ))
                    ) : (
                      <li className="text-xs text-[#0B1B3D] font-extrabold flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#E60000] shrink-0 mt-0.5" />
                        <span>
                          {secCount > 0 && fullCount > 0
                            ? `${secCount} Sectional Tests + ${fullCount} Full Length Tests (Bilingual)`
                            : secCount > 0
                            ? `${secCount} Sectional Tests (Bilingual)`
                            : `${fullCount} Full Length Tests (Bilingual)`}
                        </span>
                      </li>
                    )}
                  </ul>
                )}
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openProgram(prog)}
                  className={`group flex-1 min-w-[178px] h-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-white text-[12.5px] font-bold tracking-[0.015em] px-5 rounded-xl border border-white/15 active:scale-[0.985] transition-all duration-150 ${
                    isUnlocked
                      ? "bg-[#122344] hover:bg-[#19305C] dark:bg-[#1C2E4E] dark:hover:bg-[#253D66] shadow-[0_2px_8px_rgba(18,35,68,0.18)]"
                      : "bg-[#C23B3B] hover:bg-[#AD3232] dark:bg-[#A83A3A] dark:hover:bg-[#B84444] shadow-[0_2px_8px_rgba(194,59,59,0.22)]"
                  }`}
                >
                  <span>
                    {isUnlocked
                      ? isHi
                        ? "टेस्ट सीरीज़ खोलें"
                        : "Open All Tests"
                      : isHi
                      ? "टेस्ट और डेमो देखें"
                      : "View Tests & Demo"}
                  </span>
                  <span aria-hidden="true" className="inline-block transition-transform duration-150 group-hover:translate-x-0.5">
                    →
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowScheduleModalId(prog.id)}
                  className="h-10 inline-flex items-center gap-1.5 whitespace-nowrap bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-extrabold px-3.5 rounded-xl transition"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  {isHi ? "शेड्यूल देखें" : "Schedule"}
                </button>
                <DeepShareButton
                  path={`/t/${encodeURIComponent(prog.slug || prog.id)}`}
                  title={isHi ? prog.titleHi || prog.titleEn : prog.titleEn}
                  subtitle={`${prog.examTag} Test Series`}
                  details={[
                    `${Math.max(prog.tests.length, prog.totalPlannedTests || 0)} Tests • Bilingual CBT`,
                    "Instant Scorecard, Solutions & PDFs",
                    Number(prog.priceInr) > 0 ? `Fee: ₹${prog.priceInr}` : "100% Free",
                  ]}
                  ctaLabel="Click here to visit"
                  className="h-10 px-2.5 rounded-xl"
                />
              </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Schedule Modal (Shows exact dates & syllabus before clicking into tests) */}
      {schedulePreviewProg && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <span className="text-[11px] font-extrabold text-[#E60000] uppercase">
                  {isHi ? "टेस्ट सीरीज़ शेड्यूल" : "Complete Test Schedule"}
                </span>
                <h3 className="text-base sm:text-lg font-extrabold text-[#0B1B3D]">
                  {isHi ? schedulePreviewProg.titleHi || schedulePreviewProg.titleEn : schedulePreviewProg.titleEn}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduleModalId(null)}
                className="text-xs font-extrabold text-slate-500 hover:text-slate-900 px-2 py-1 rounded-lg bg-slate-100"
              >
                ✕ Close
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#0B1B3D] text-white">
                    <th className="p-2.5 rounded-tl-lg">#</th>
                    <th className="p-2.5">{isHi ? "तिथि" : "Date"}</th>
                    <th className="p-2.5">TEST &amp; TEST TYPE</th>
                    <th className="p-2.5 rounded-tr-lg">{isHi ? "स्थिति" : "Access"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(schedulePreviewProg.tests || [])
                    .slice()
                    .sort((a, b) => a.testNumber - b.testNumber)
                    .map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50">
                        <td className="p-2.5 font-extrabold text-[#0B1B3D]">TEST {t.testNumber}</td>
                        <td className="p-2.5 font-bold whitespace-nowrap text-slate-700">
                          {formatIstDateOnly(t.scheduledAtIso)}
                        </td>
                        <td className="p-2.5">
                          <div className="font-extrabold text-[#0B1B3D]">
                            {isHi ? t.titleHi || t.titleEn : t.titleEn}
                          </div>
                          {t.syllabus && <div className="text-[11px] text-slate-500 mt-0.5 uppercase">{t.syllabus}</div>}
                        </td>
                        <td className="p-2.5 whitespace-nowrap">
                          {t.isDemoFree ? (
                            <span className="bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                              FREE DEMO
                            </span>
                          ) : (
                            <span className="bg-red-50 text-[#E60000] text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                              PAID
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {schedulePreviewProg.schedulePdfUrl ? (
                <button
                  type="button"
                  onClick={() => downloadTestPdf(schedulePreviewProg.id, "", "schedule")}
                  className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-extrabold px-3.5 py-2 rounded-xl"
                >
                  <Download className="w-3.5 h-3.5" /> {isHi ? "शेड्यूल PDF डाउनलोड करें" : "Download Schedule PDF"}
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => {
                  const progToOpen = schedulePreviewProg;
                  setShowScheduleModalId(null);
                  openProgram(progToOpen);
                }}
                className="bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-4 py-2 rounded-xl"
              >
                {isHi ? "टेस्ट सीरीज़ खोलें →" : "Open Test Series →"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
