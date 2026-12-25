"use client";

import React, { useEffect, useState } from "react";
import {
  Plus,
  Trash2,
  Lock,
  Unlock,
  Upload,
  Calendar,
  Save,
  CheckCircle2,
  Edit3,
  ArrowLeft,
  FolderOpen,
  FileSearch,
  X,
  RefreshCw,
  Tag,
} from "lucide-react";
import {
  formatIstDateTime,
  isScheduleSoon,
  SCHEDULE_SOON_VALUE,
  type PdfStorageMode,
  type ScheduledSeriesTest,
  type TestManualOverride,
  type TestSeriesProgram,
  type TestSeriesSubjectTab,
} from "@/lib/testSeriesProgramsTypes";
import { getFreshAdminAccessToken } from "@/lib/adminTokenHelper";
import CloudStorageUploadModal from "./CloudStorageUploadModal";
import AdminCouponManager from "./AdminCouponManager";
import AdminPdfAuditModal from "@/components/AdminPdfAuditModal";
import AdminListToggleBar from "@/components/AdminListToggleBar";

type ViewMode = "list" | "series_form" | "tests" | "coupons";

const SUBJECT_PRESETS: string[] = [
  "सामान्य अध्ययन पेपर-1 (General Studies Paper-1)",
  "सामान्य अध्ययन पेपर-2 / सीसैट (General Studies Paper-2 / CSAT)",
  "प्राचीन भारत का इतिहास (Ancient Indian History)",
  "मध्यकालीन भारत का इतिहास (Medieval Indian History)",
  "आधुनिक भारत का इतिहास एवं भारतीय राष्ट्रीय आंदोलन (Modern Indian History & Indian National Movement)",
  "भारतीय कला एवं संस्कृति (Indian Art & Culture)",
  "भारतीय इतिहास (Indian History)",
  "भारत का भूगोल (Indian Geography)",
  "विश्व का भूगोल (World Geography)",
  "भूगोल (Geography)",
  "भारतीय राजव्यवस्था एवं शासन (Indian Polity & Governance)",
  "भारतीय अर्थव्यवस्था (Indian Economy)",
  "भौतिक विज्ञान (Physics)",
  "रसायन विज्ञान (Chemistry)",
  "जीव विज्ञान (Biology)",
  "सामान्य विज्ञान (General Science)",
  "विज्ञान एवं प्रौद्योगिकी (Science & Technology)",
  "पर्यावरण एवं पारिस्थितिकी (Environment & Ecology)",
  "समसामयिकी (Current Affairs)",
  "सामान्य ज्ञान एवं विविध (General Knowledge & Miscellaneous)",
  "उत्तर प्रदेश विशेष (UP Special)",
  "बिहार विशेष (Bihar Special)",
  "मध्य प्रदेश विशेष (MP Special)",
  "झारखंड विशेष (Jharkhand Special)",
  "छत्तीसगढ़ विशेष (Chhattisgarh Special)",
  "उत्तराखंड विशेष (Uttarakhand Special)",
  "राजस्थान विशेष (Rajasthan Special)",
];

function inferTestTypeFromTitle(title: string): string {
  const s = (title || "").toLowerCase();
  if (
    s.includes("csat") ||
    s.includes("सीसैट") ||
    s.includes("सामान्य अध्ययन पेपर-1") ||
    s.includes("सामान्य अध्ययन पेपर-2") ||
    s.includes("general studies paper-1") ||
    s.includes("general studies paper-2")
  ) {
    return "FULL LENGTH TEST";
  }
  return "SECTIONAL TEST";
}

function makeSubjectTabId(name: string, idx: number): string {
  const slug = String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  return slug || `subject-${idx + 1}`;
}

function emptyProgram(): TestSeriesProgram {
  return {
    id: "",
    slug: "",
    titleEn: "",
    titleHi: "",
    examTag: "UPPSC PCS 2026",
    introEn: "",
    introHi: "",
    highlights: [
      "Complete Date-Wise Schedule with Auto-Unlock",
      "Bilingual Question Paper & Detailed Solution PDFs (EN + हिन्दी)",
      "Test #1 Free Demo for All Aspirants",
    ],
    priceInr: 399,
    originalPriceInr: 999,
    customPaymentUrl: "",
    schedulePdfUrl: "",
    scheduleStorage: "github",
    subjectTabs: [],
    isPublished: true,
    tests: [],
    createdAt: "",
    updatedAt: "",
  };
}

function nextAutoTestCode(prevTests: ScheduledSeriesTest[], fallbackNum: number): string {
  for (let i = prevTests.length - 1; i >= 0; i--) {
    const c = (prevTests[i]?.testCode || "").trim();
    if (c) {
      const m = c.match(/^(.*?)(\d+)$/);
      if (m) {
        const prefix = m[1];
        const numStr = m[2];
        const nextVal = String(parseInt(numStr, 10) + 1).padStart(numStr.length, "0");
        return `${prefix}${nextVal}`;
      }
    }
  }
  return `ECA-B26${String(fallbackNum).padStart(2, "0")}`;
}

function emptyTest(nextNum: number, prevTests: ScheduledSeriesTest[] = []): ScheduledSeriesTest {
  const autoCode = nextAutoTestCode(prevTests, nextNum);
  const lastTest = prevTests.length > 0 ? prevTests[prevTests.length - 1] : undefined;

  // Carry forward the exact bookletSeries from the previous test (never auto-increment)
  let inheritedSeries = "A";
  for (let i = prevTests.length - 1; i >= 0; i--) {
    const ser = (prevTests[i]?.bookletSeries || "").trim();
    if (ser) {
      inheritedSeries = ser;
      break;
    }
  }

  // Advance scheduled date by exact +7 days (same weekday & IST time next week) from previous test
  let nextScheduledIso = new Date().toISOString();
  if (lastTest?.scheduledAtIso) {
    if (isScheduleSoon(lastTest.scheduledAtIso)) {
      nextScheduledIso = SCHEDULE_SOON_VALUE;
    } else {
      const prevMs = Date.parse(lastTest.scheduledAtIso);
      if (!Number.isNaN(prevMs)) {
        nextScheduledIso = new Date(prevMs + 7 * 24 * 60 * 60 * 1000).toISOString();
      }
    }
  }

  return {
    id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    testNumber: nextNum,
    titleEn: SUBJECT_PRESETS[0],
    titleHi: SUBJECT_PRESETS[0],
    syllabus: "FULL LENGTH TEST",
    scheduledAtIso: nextScheduledIso,
    isDemoFree: nextNum === 1,
    manualOverride: "auto",
    storageMode: "github",
    durationMinutes: 120,
    totalQuestions: 150,
    maxMarks: 150,
    negativeMarks: 0.33,
    negativeFraction: "1/3",
    testCode: autoCode,
    bookletSeries: inheritedSeries,
    linkedSmartQuizSlug: "",
    pdfBuildStatus: "idle",
  };
}

function isoToIstInput(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const istMs = d.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 16);
}

function istInputToIso(val: string): string {
  if (!val) return new Date().toISOString();
  const d = new Date(val + ":00+05:30");
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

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

export default function AdminTestSeriesManager() {
  const [programs, setPrograms] = useState<TestSeriesProgram[]>([]);
  const [initialLoading, setInitialLoading] = useState<boolean>(true);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthReport, setHealthReport] = useState<null | { checkedAt: string; totalTests: number; issues: { programId: string; testId: string; series: string; test: string; problems: string[] }[] }>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [editing, setEditing] = useState<TestSeriesProgram>(emptyProgram());
  const [highlightsText, setHighlightsText] = useState(emptyProgram().highlights.join("\n"));
  const [statusMsg, setStatusMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [txtFilesMap, setTxtFilesMap] = useState<Record<string, { en?: File; hi?: File }>>({});
  const [cardMsgMap, setCardMsgMap] = useState<Record<string, { type: "info" | "error" | "ok"; text: string }>>({});
  const [buildingTestId, setBuildingTestId] = useState("");
  const [rebuildingTestId, setRebuildingTestId] = useState("");
  const [showBulkBox, setShowBulkBox] = useState(false);
  const [bulkMarks, setBulkMarks] = useState<number>(150);
  const [bulkQuestions, setBulkQuestions] = useState<number>(150);
  const [bulkNegFrac, setBulkNegFrac] = useState<"1/3" | "1/4" | "none">("1/3");
  const [bulkOnlyMismatched, setBulkOnlyMismatched] = useState(true);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [expandedTestId, setExpandedTestId] = useState<string>("");
  const [openTestTypeId, setOpenTestTypeId] = useState<string>("");
  const [subSubjectDrafts, setSubSubjectDrafts] = useState<Record<string, string>>({});
  const [showAllSeries, setShowAllSeries] = useState(false);
  const [showAllTests, setShowAllTests] = useState(false);
  const [pdfAuditTarget, setPdfAuditTarget] = useState<{ program: TestSeriesProgram; tests: ScheduledSeriesTest[] } | null>(null);
  const [pendingUpload, setPendingUpload] = useState<{
    file: File;
    label: string;
    onDone: (url: string) => void;
  } | null>(null);

  const loadAll = async (syncEditingId?: string) => {
    const token = await getFreshAdminAccessToken();
    try {
      const r = await fetch("/api/test-series-programs?admin=1&_t=" + Date.now(), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: "no-store",
      });
      const d = await r.json();
      if (Array.isArray(d?.programs)) {
        setPrograms(d.programs);
        const targetId = syncEditingId || editing.id;
        if (targetId) {
          const fresh = d.programs.find((p: TestSeriesProgram) => p.id === targetId);
          if (fresh) {
            setEditing((prev) => ({
              ...prev,
              tests: prev.tests.map((localT) => {
                const remoteT = (fresh.tests || []).find((rt: ScheduledSeriesTest) => rt.id === localT.id);
                if (!remoteT) return localT;
                return {
                  ...localT,
                  questionPdfEnUrl: remoteT.questionPdfEnUrl ?? localT.questionPdfEnUrl,
                  solutionPdfEnUrl: remoteT.solutionPdfEnUrl ?? localT.solutionPdfEnUrl,
                  solutionPdfHiUrl: remoteT.solutionPdfHiUrl ?? localT.solutionPdfHiUrl,
                  rawTxtArchiveUrl: remoteT.rawTxtArchiveUrl ?? localT.rawTxtArchiveUrl,
                  linkedSmartQuizSlug: remoteT.linkedSmartQuizSlug ?? localT.linkedSmartQuizSlug,
                  totalQuestions: remoteT.totalQuestions ?? localT.totalQuestions,
                  maxMarks: remoteT.maxMarks ?? localT.maxMarks,
                  cutoffMarks: remoteT.cutoffMarks !== undefined ? remoteT.cutoffMarks : localT.cutoffMarks,
                  negativeFraction: remoteT.negativeFraction ?? localT.negativeFraction,
                  negativeMarks: remoteT.negativeMarks ?? localT.negativeMarks,
                  pdfBuildStatus: remoteT.pdfBuildStatus ?? localT.pdfBuildStatus,
                  pdfBuildJobId: remoteT.pdfBuildJobId ?? localT.pdfBuildJobId,
                  pdfBuildMessage: remoteT.pdfBuildMessage ?? localT.pdfBuildMessage,
                };
              }),
            }));
          }
        }
      }
    } catch {
    } finally {
      setInitialLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const onPop = () => {
      const st = window.history.state;
      if (st && (st.ecaAdminTsView === "tests" || st.ecaAdminTsView === "series_form")) {
        setViewMode(st.ecaAdminTsView);
      } else {
        setViewMode("list");
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-poll every 8 seconds while any test is queued/building on GitHub Actions
  useEffect(() => {
    const hasPending = editing.tests.some(
      (t) => t.pdfBuildStatus === "queued" || t.pdfBuildStatus === "building"
    );
    if (!hasPending || !editing.id) return;
    const timer = setInterval(() => {
      loadAll(editing.id);
    }, 8000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing.id, editing.tests]);

  const setCardMsg = (testId: string, type: "info" | "error" | "ok", text: string) => {
    setCardMsgMap((prev) => ({ ...prev, [testId]: { type, text } }));
  };

  const buildPayload = (prog: TestSeriesProgram): TestSeriesProgram => {
    const title = (prog.titleEn || prog.titleHi || "").trim();
    const intro = (prog.introEn || prog.introHi || "").trim();
    const usedIds = new Set<string>();
    const cleanedSubjectTabs: TestSeriesSubjectTab[] = (Array.isArray(prog.subjectTabs) ? prog.subjectTabs : [])
      .map((raw, idx) => {
        const name = String(raw?.name || "").trim();
        if (!name) return null;
        let id = String(raw?.id || "").trim() || makeSubjectTabId(name, idx);
        while (usedIds.has(id)) {
          id = `${id}-${idx + 1}`;
        }
        usedIds.add(id);
        const hasSubSubjects = Boolean(raw?.hasSubSubjects);
        const pendingDraftSubs = String(subSubjectDrafts[raw?.id || ""] || "")
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
        const subSubjects = hasSubSubjects
          ? Array.from(
              new Set(
                [...(Array.isArray(raw?.subSubjects) ? raw.subSubjects : []), ...pendingDraftSubs]
                  .map((x) => String(x || "").trim())
                  .filter(Boolean)
              )
            )
          : [];
        return { id, name, hasSubSubjects, subSubjects };
      })
      .filter((x): x is TestSeriesSubjectTab => Boolean(x));

    const tabById = new Map(cleanedSubjectTabs.map((t) => [t.id, t]));

    return {
      ...prog,
      titleEn: title,
      titleHi: title,
      introEn: intro,
      introHi: intro,
      bannerUrl: (prog.bannerUrl || "").trim() || "",
      subjectTabs: cleanedSubjectTabs.length > 0 ? cleanedSubjectTabs : undefined,
      tests: prog.tests.map((item, idx) => {
        const tTitle = (item.titleEn || item.titleHi || `Test ${idx + 1}`).trim();
        const validTab = item.subjectTabId ? tabById.get(item.subjectTabId) : undefined;
        const validSub =
          validTab && validTab.hasSubSubjects && item.subSubjectName && validTab.subSubjects.includes(item.subSubjectName)
            ? item.subSubjectName
            : undefined;
        return {
          ...item,
          testNumber: idx + 1,
          titleEn: tTitle,
          titleHi: tTitle,
          subjectTabId: validTab ? validTab.id : undefined,
          subSubjectName: validSub,
          storageMode: "github" as const,
        };
      }),
      highlights: highlightsText
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean),
    };
  };

  const handleBuildDittoFromTxt = async (t: ScheduledSeriesTest) => {
    if (!editing.titleEn.trim()) {
      setCardMsg(t.id, "error", "Please enter Test Series Title first.");
      return;
    }
    const langMode = t.languageMode || "bilingual";
    const pair = txtFilesMap[t.id] || {};
    if (langMode === "hi_only" && !pair.hi) {
      setCardMsg(t.id, "error", "Please select Hindi .txt file first (Hindi Only mode).");
      return;
    }
    if (langMode === "en_only" && !pair.en) {
      setCardMsg(t.id, "error", "Please select English .txt file first (English Only mode).");
      return;
    }
    if (langMode === "bilingual" && !pair.en && !pair.hi) {
      setCardMsg(t.id, "error", "Please select English .txt and Hindi .txt files first.");
      return;
    }
    const token = await getFreshAdminAccessToken();
    if (!token) {
      setCardMsg(t.id, "error", "Admin session expired. Please refresh and sign in again.");
      return;
    }

    setBuildingTestId(t.id);
    setCardMsg(t.id, "info", "Saving test & sending English + Hindi .txt to GitHub Actions (Zero AI)...");
    try {
      const saveRes = await fetch("/api/test-series-programs", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "save_program", program: buildPayload(editing) }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok || !saveData?.program) {
        setCardMsg(t.id, "error", `Could not save program: ${saveData?.error || saveRes.status}`);
        return;
      }
      const savedProg: TestSeriesProgram = saveData.program;
      setEditing(savedProg);

      const englishTxt = langMode === "hi_only" ? "" : (pair.en ? await pair.en.text() : "");
      const hindiTxt = langMode === "en_only" ? "" : (pair.hi ? await pair.hi.text() : "");
      const hrs = Math.max(0.5, Math.round(((t.durationMinutes || 120) / 60) * 10) / 10);
      const timeLabel = hrs === 1 ? "1 Hour" : `${hrs} Hours`;

      const res = await fetch("/api/test-series-txt-build", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: "queue_build",
          programId: savedProg.id,
          testId: t.id,
          isDemoFree: t.isDemoFree,
          englishTxt,
          hindiTxt,
          hasFiveOptions: /\bbpsc\b/i.test(savedProg.examTag || ""),
          meta: {
            code: (t.testCode || `ECA-B26${String(t.testNumber).padStart(2, "0")}`).trim(),
            examTag: (savedProg.examTag || "").trim(),
            series_title: (savedProg.titleEn || "ETERNAL CIVIL ACADEMY TEST SERIES").trim(),
            subject: (t.titleEn || t.syllabus || "General Studies-I").trim(),
            titleEn: t.titleEn.trim() || `Test ${t.testNumber}`,
            titleHi: t.titleEn.trim() || `Test ${t.testNumber}`,
            series: (t.bookletSeries || "A").trim(),
            time: timeLabel,
            marks: String(t.maxMarks || 150),
            durationMinutes: t.durationMinutes || 120,
            negativeFraction: t.negativeFraction || "1/3",
            negativeMarks: t.negativeMarks !== undefined ? t.negativeMarks : 0.33,
            languageMode: langMode,
            priceInr: savedProg.priceInr || 0,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCardMsg(t.id, "error", `Build queue failed: ${data?.error || res.status}`);
        return;
      }
      const msg = data.message || "Queued on GitHub Actions! Auto-checking every 8s (~60-90s total)...";
      updateTest(t.id, {
        storageMode: "github",
        pdfBuildStatus: "queued",
        pdfBuildJobId: data.jobId,
        pdfBuildMessage: msg,
      });
      setTxtFilesMap((prev) => {
        const next = { ...prev };
        delete next[t.id];
        return next;
      });
      setCardMsg(t.id, "ok", msg);
      await loadAll(savedProg.id);
    } catch (e: any) {
      setCardMsg(t.id, "error", `Network error: ${e?.message || "request failed"}`);
    } finally {
      setBuildingTestId("");
    }
  };

  const uploadPdfFile = async (
    file: File,
    _storageMode: PdfStorageMode,
    keyLabel: string,
    onDone: (url: string) => void
  ) => {
    setPendingUpload({ file, label: keyLabel, onDone });
  };

  const handleSaveTestOnly = async (t: ScheduledSeriesTest) => {
    if (!editing.titleEn.trim()) {
      setCardMsg(t.id, "error", "Please enter Test Series Title first.");
      return;
    }
    const token = await getFreshAdminAccessToken();
    if (!token) {
      setCardMsg(t.id, "error", "Admin session expired. Please refresh and sign in again.");
      return;
    }
    setBusy(true);
    setCardMsg(t.id, "info", "Saving test details (existing PDFs remain unchanged)...");
    try {
      const saveRes = await fetch("/api/test-series-programs", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "save_program", program: buildPayload(editing) }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok || !saveData?.program) {
        setCardMsg(t.id, "error", `Save failed: ${saveData?.error || saveRes.status}`);
        return;
      }
      const savedProg: TestSeriesProgram = saveData.program;
      setEditing(savedProg);
      const hasPdfs = Boolean(t.questionPdfEnUrl || t.solutionPdfHiUrl || t.solutionPdfEnUrl);
      setCardMsg(
        t.id,
        "ok",
        hasPdfs
          ? "Saved! Existing 3 PDFs & Live CBT are untouched (only new .txt upload updates PDFs)."
          : "Saved! Upload English + Hindi .txt below whenever you are ready to generate PDFs."
      );
      await loadAll(savedProg.id);
    } catch (e: any) {
      setCardMsg(t.id, "error", `Network error: ${e?.message || "request failed"}`);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProgram = async (redirectToTestsAfterSave = false) => {
    if (!editing.titleEn.trim()) {
      setStatusMsg("Please enter Test Series Title.");
      return;
    }
    const token = await getFreshAdminAccessToken();
    if (!token) {
      setStatusMsg("Admin session expired. Please sign in again.");
      return;
    }
    setBusy(true);
    setStatusMsg("Saving Test Series...");
    try {
      const r = await fetch("/api/test-series-programs", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "save_program", program: buildPayload(editing) }),
      });
      const d = await r.json();
      if (!r.ok || !d?.ok) {
        setStatusMsg(`Save failed: ${d?.error || r.status}`);
        return;
      }
      setEditing(d.program);
      setHighlightsText((d.program.highlights || []).join("\n"));
      setStatusMsg(`Saved "${d.program.titleEn}" live on /test-series!`);
      await loadAll(d.program.id);
      if (redirectToTestsAfterSave) {
        setViewMode("tests");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRebuildSingleTestPdfs = async (t: ScheduledSeriesTest) => {
    if (!t.linkedSmartQuizSlug) {
      setCardMsg(t.id, "error", "No saved questions found yet. Upload English + Hindi .txt once first.");
      return;
    }
    const token = await getFreshAdminAccessToken();
    if (!token) {
      setCardMsg(t.id, "error", "Admin session expired. Please refresh and sign in again.");
      return;
    }
    if (!editing.id) {
      setCardMsg(t.id, "error", "Please save the Test Series first.");
      return;
    }
    setRebuildingTestId(t.id);
    setCardMsg(t.id, "info", "Updating this test & queuing 3 Ditto PDFs rebuild (no .txt needed)...");
    try {
      const dur = Number(t.durationMinutes) || 120;
      const timeLabel = dur === 120 ? "2 Hours" : dur === 90 ? "1.5 Hours" : `${dur} Mins`;
      const negFrac =
        t.negativeFraction ||
        (t.negativeMarks === 0 ? "none" : t.negativeMarks === 0.25 ? "1/4" : "1/3");

      const rebRes = await fetch("/api/test-series-txt-build", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: "rebuild_from_cbt",
          programId: editing.id,
          testId: t.id,
          linkedSmartQuizSlug: t.linkedSmartQuizSlug,
          isDemoFree: t.isDemoFree,
          hasFiveOptions: /\bbpsc\b/i.test(editing.examTag || ""),
          meta: {
            code: (t.testCode || `${editing.examTag.replace(/\s+/g, "-")}-T${t.testNumber}`).trim(),
            examTag: (editing.examTag || "").trim(),
            series_title: (editing.titleEn || editing.titleHi || "ETERNAL CIVIL ACADEMY TEST SERIES").trim(),
            subject: (t.titleEn || t.syllabus || "General Studies-I").trim(),
            syllabus: t.syllabus || "",
            titleEn: (t.titleEn || `Test ${t.testNumber}`).trim(),
            titleHi: (t.titleEn || `Test ${t.testNumber}`).trim(),
            series: (t.bookletSeries || "A").trim(),
            time: timeLabel,
            marks: String(t.maxMarks || 150),
            durationMinutes: dur,
            negativeFraction: negFrac,
            negativeMarks: t.negativeMarks !== undefined ? t.negativeMarks : 0.33,
            priceInr: editing.priceInr || 0,
            scheduledAtIso: t.scheduledAtIso,
            languageMode: t.languageMode || "bilingual",
            manualOverride: t.manualOverride || "auto",
          },
        }),
      });
      const rebData = await rebRes.json();
      if (!rebRes.ok || !rebData?.ok) {
        setCardMsg(t.id, "error", `Rebuild failed: ${rebData?.error || rebRes.status}`);
        return;
      }
      setCardMsg(
        t.id,
        "ok",
        `Live CBT updated immediately! 3 PDFs rebuilding with ${t.maxMarks || 150} Marks (~60-90s).`
      );
      await loadAll(editing.id);
    } catch (e: any) {
      setCardMsg(t.id, "error", `Network error: ${e?.message || "request failed"}`);
    } finally {
      setRebuildingTestId("");
    }
  };

  const handleBulkMarksAndRebuild = async (forceRebuildAll = false) => {
    if (!editing.id) {
      setStatusMsg("Please save the Test Series first.");
      return;
    }
    const targetMarks = Math.max(1, Number(bulkMarks) || 150);
    const targetQuestions = Math.max(1, Number(bulkQuestions) || 150);
    const effectiveOnlyMismatched = forceRebuildAll ? false : bulkOnlyMismatched;
    const matchingTests = editing.tests.filter((t) => {
      if (!effectiveOnlyMismatched) return true;
      const curMarks = Number(t.maxMarks) || 150;
      const curQs = Number(t.totalQuestions) || 150;
      const curFrac =
        t.negativeFraction ||
        (t.negativeMarks === 0 ? "none" : t.negativeMarks === 0.25 ? "1/4" : "1/3");
      return curMarks !== targetMarks || curQs !== targetQuestions || curFrac !== bulkNegFrac;
    });
    if (matchingTests.length === 0) {
      setStatusMsg(`All ${editing.tests.length} tests already have ${targetQuestions} Qs / ${targetMarks} Marks (${bulkNegFrac}). Nothing to update!`);
      return;
    }
    const confirmed = window.confirm(
      `Update ${matchingTests.length} test(s) to ${targetQuestions} Questions, Max Marks ${targetMarks} (${bulkNegFrac === "none" ? "No Negative" : bulkNegFrac + " Negative"}) and rebuild their 3 PDFs sequentially in 1 GitHub run?\n\nLive CBT scoring updates immediately; old superseded PDFs are cleaned up automatically.`
    );
    if (!confirmed) return;

    const token = await getFreshAdminAccessToken();
    if (!token) {
      setStatusMsg("Admin session expired. Please refresh and sign in again.");
      return;
    }
    setBulkBusy(true);
    setStatusMsg(`Updating ${matchingTests.length} test(s) to ${targetMarks} Marks & queuing sequential PDF rebuild...`);
    try {
      const res = await fetch("/api/test-series-txt-build", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: "bulk_update_marks_and_rebuild",
          programId: editing.id,
          targetMaxMarks: targetMarks,
          targetTotalQuestions: targetQuestions,
          negativeFraction: bulkNegFrac,
          onlyMismatched: effectiveOnlyMismatched,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setStatusMsg(`Bulk update failed: ${data?.error || res.status}`);
        return;
      }
      setStatusMsg(data.message || "Bulk update & sequential PDF rebuild started!");
      setShowBulkBox(false);
      await loadAll(editing.id);
    } catch (e: any) {
      setStatusMsg(`Network error: ${e?.message || "request failed"}`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDeleteProgram = async (id: string) => {
    const token = await getFreshAdminAccessToken();
    if (!token) return;
    if (!window.confirm("Delete this entire Test Series?")) return;
    await fetch("/api/test-series-programs", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "delete_program", id }),
    });
    if (editing.id === id) {
      const fresh = emptyProgram();
      setEditing(fresh);
      setHighlightsText(fresh.highlights.join("\n"));
      setViewMode("list");
    }
    setStatusMsg("Test Series deleted.");
    await loadAll();
  };

  const updateTest = (testId: string, patch: Partial<ScheduledSeriesTest>) => {
    setEditing((prev) => ({
      ...prev,
      tests: prev.tests.map((t) => (t.id === testId ? { ...t, ...patch } : t)),
    }));
  };

  const addTestRow = () => {
    const nextNum = editing.tests.length + 1;
    const created = emptyTest(nextNum, editing.tests);
    setEditing((prev) => ({
      ...prev,
      tests: [...prev.tests, created],
    }));
    setShowAllTests(true);
    setExpandedTestId(created.id);
  };

  const removeTestRow = (testId: string) => {
    if (!window.confirm("Remove this test from the list? Click Save Changes after removing.")) return;
    setEditing((prev) => ({
      ...prev,
      tests: prev.tests.filter((t) => t.id !== testId).map((t, i) => ({ ...t, testNumber: i + 1 })),
    }));
  };

  const pushAdminView = (nextView: ViewMode) => {
    try {
      if (typeof window !== "undefined") {
        window.history.pushState({ ecaAdminTsView: nextView }, "", window.location.href);
      }
    } catch {}
    setViewMode(nextView);
  };

  const goBackToAdminList = () => {
    setStatusMsg("");
    if (typeof window !== "undefined" && window.history.state?.ecaAdminTsView) {
      window.history.back();
      return;
    }
    setViewMode("list");
  };

  const runHealthCheck = async () => {
    setHealthLoading(true);
    setStatusMsg("");
    try {
      const quizSlugs = new Set<string>();
      let bulkOk = false;

      // 1. Try bulk list with 1 automatic retry (prevents false "all missing" on cold-start/timeout)
      for (let attempt = 0; attempt < 2 && !bulkOk; attempt++) {
        try {
          const res = await fetch("/api/smart-quizzes?_t=" + Date.now(), { cache: "no-store" });
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data?.quizzes)) {
              for (const q of data.quizzes) {
                if (q?.slug && Number(q?.questionCount || q?.questions?.length || 0) > 0) {
                  quizSlugs.add(String(q.slug).toLowerCase());
                }
              }
              bulkOk = true;
            }
          }
        } catch {}
      }

      // 2. Collect all slugs not yet confirmed and double-verify them individually via fast sharded lookup
      const unverifiedSlugs = new Set<string>();
      for (const prog of programs) {
        const tests = Array.isArray(prog.tests) ? prog.tests : [];
        for (const t of tests) {
          const slug = String(t.linkedSmartQuizSlug || "").trim();
          if (slug && !quizSlugs.has(slug.toLowerCase())) {
            unverifiedSlugs.add(slug);
          }
        }
      }

      const slugList = Array.from(unverifiedSlugs);
      let directNetworkFailures = 0;
      const BATCH_SIZE = 6;
      for (let i = 0; i < slugList.length; i += BATCH_SIZE) {
        const batch = slugList.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (slug) => {
            try {
              const r = await fetch(
                `/api/smart-quizzes?slug=${encodeURIComponent(slug)}&limit=1&_t=${Date.now()}`,
                { cache: "no-store" }
              );
              if (!r.ok) {
                directNetworkFailures += 1;
                return;
              }
              const d = await r.json();
              const q = d?.quiz;
              const qCount = Number(q?.totalQuestions || q?.questionCount || q?.questions?.length || 0);
              if (q && qCount > 0) {
                quizSlugs.add(slug.toLowerCase());
              }
            } catch {
              directNetworkFailures += 1;
            }
          })
        );
      }

      // If bulk failed AND direct checks also failed due to network/server error, abort cleanly instead of false alarms
      if (!bulkOk && slugList.length > 0 && directNetworkFailures === slugList.length) {
        setStatusMsg("Health check could not reach the quiz database (timeout/network). Please try again.");
        return;
      }

      let totalTests = 0;
      const issues: { programId: string; testId: string; series: string; test: string; problems: string[] }[] = [];
      for (const prog of programs) {
        const tests = Array.isArray(prog.tests) ? prog.tests : [];
        for (const t of tests) {
          totalTests += 1;
          const probs: string[] = [];
          const slug = String(t.linkedSmartQuizSlug || "").trim();
          const hasQ = Boolean(t.hasQuestionPdfEn || t.questionPdfEnUrl || t.hasQuestionPdfHi || t.questionPdfHiUrl);
          const hasS = Boolean(t.hasSolutionPdfEn || t.solutionPdfEnUrl || t.hasSolutionPdfHi || t.solutionPdfHiUrl);

          if (!slug && !hasQ && !hasS && (!t.pdfBuildStatus || t.pdfBuildStatus === "idle")) {
            probs.push("Not Built Yet (Idle)");
          } else {
            if (!slug) {
              probs.push("Missing CBT Quiz Slug");
            } else if (!quizSlugs.has(slug.toLowerCase())) {
              probs.push(`CBT JSON Missing (${slug})`);
            }
            if (!hasQ) probs.push("Question PDF Missing");
            if (!hasS) probs.push("Solution PDF Missing");
          }

          if (probs.length > 0) {
            issues.push({
              programId: prog.id,
              testId: t.id,
              series: prog.titleEn || prog.id,
              test: `#${t.testNumber || "?"} ${t.titleEn || t.id}`,
              problems: probs,
            });
          }
        }
      }
      setHealthReport({
        checkedAt: new Date().toLocaleTimeString(),
        totalTests,
        issues,
      });
    } catch {
      setStatusMsg("Health check failed due to a network error. Please try again.");
    } finally {
      setHealthLoading(false);
    }
  };

  const openAndFixIssue = (programId: string, testId: string) => {
    const prog = programs.find((p) => p.id === programId);
    if (!prog) return;
    openSeriesTests(prog);
    setShowAllTests(true);
    setExpandedTestId(testId);
    window.setTimeout(() => {
      document.getElementById(`admin-test-card-${testId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 180);
  };

  const openNewSeriesForm = () => {
    const fresh = emptyProgram();
    setEditing(fresh);
    setHighlightsText(fresh.highlights.join("\n"));
    setExpandedTestId("");
    setStatusMsg("");
    pushAdminView("series_form");
  };

  const openSeriesTests = (p: TestSeriesProgram) => {
    setEditing(p);
    setHighlightsText((p.highlights || []).join("\n"));
    setExpandedTestId("");
    setStatusMsg("");
    pushAdminView("tests");
  };

  const openEditSeriesForm = (p: TestSeriesProgram) => {
    setEditing(p);
    setHighlightsText((p.highlights || []).join("\n"));
    setExpandedTestId("");
    setStatusMsg("");
    pushAdminView("series_form");
  };

  return (
    <div className="bg-white rounded-2xl border-2 border-[#0B1B3D]/15 shadow-sm p-5 sm:p-6 space-y-5">
      {/* ==================== VIEW 1: ALL TEST SERIES HOME ==================== */}
      {viewMode === "list" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1B3D]">
                Paid Test Series {!initialLoading && `(${programs.length})`}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Open any Test Series to add or edit tests, or create a new Test Series.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={runHealthCheck}
                disabled={healthLoading}
                className="inline-flex items-center gap-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs sm:text-sm font-extrabold px-3.5 py-2.5 rounded-xl transition disabled:opacity-60"
              >
                {healthLoading ? "Checking..." : "🩺 Health Check"}
              </button>
              <button
                type="button"
                onClick={() => setViewMode("coupons")}
                className="inline-flex items-center gap-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs sm:text-sm font-extrabold px-3.5 py-2.5 rounded-xl transition"
              >
                <Tag className="w-4 h-4 text-indigo-700" /> Manage Coupons
              </button>
              <button
                type="button"
                onClick={openNewSeriesForm}
                className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs sm:text-sm font-extrabold px-4 py-2.5 rounded-xl shadow-xs transition"
              >
                <Plus className="w-4 h-4" /> Add New Test Series
              </button>
            </div>
          </div>

          {statusMsg && (
            <div className="bg-blue-50 border border-blue-200 text-[#0B1B3D] text-xs font-bold px-4 py-2.5 rounded-xl">
              {statusMsg}
            </div>
          )}

          {healthReport && (
            <div className={`rounded-xl border p-4 space-y-2.5 text-xs ${healthReport.issues.length === 0 ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-amber-50 border-amber-300 text-slate-800"}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="font-extrabold">
                  {healthReport.issues.length === 0
                    ? `All ${healthReport.totalTests} tests are 100% healthy (JSON + PDFs present)!`
                    : `Health Check (${healthReport.checkedAt}): ${healthReport.totalTests - healthReport.issues.length}/${healthReport.totalTests} healthy • ${healthReport.issues.length} need attention`}
                </div>
                <button
                  type="button"
                  onClick={() => setHealthReport(null)}
                  className="text-[11px] font-extrabold underline text-slate-600 hover:text-slate-900"
                >
                  Close
                </button>
              </div>
              {healthReport.issues.length > 0 && (
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {healthReport.issues.map((it, i) => (
                    <div key={i} className="bg-white/90 border border-amber-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-extrabold text-[#0B1B3D]">{it.series}</span>
                        <span className="text-slate-500"> • </span>
                        <span className="font-bold text-slate-700">{it.test}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {it.problems.map((pr, j) => (
                          <span key={j} className="bg-red-100 text-[#E60000] font-extrabold px-2 py-0.5 rounded text-[10px]">
                            {pr}
                          </span>
                        ))}
                        <button
                          type="button"
                          onClick={() => openAndFixIssue(it.programId, it.testId)}
                          className="bg-[#0B1B3D] hover:bg-slate-800 text-white font-extrabold px-2.5 py-1 rounded-lg text-[10px] transition shrink-0"
                        >
                          Open &amp; Fix →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {initialLoading ? (
            <div className="text-center py-10 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
              <div className="w-7 h-7 mx-auto rounded-full border-4 border-[#0B1B3D]/20 border-t-[#E60000] animate-spin" />
              <div className="text-xs font-extrabold text-[#0B1B3D]">Loading your Paid Test Series...</div>
            </div>
          ) : programs.length === 0 ? (
            <div className="text-center py-10 bg-slate-50 border border-dashed border-slate-300 rounded-2xl space-y-3">
              <div className="text-sm font-extrabold text-[#0B1B3D]">No Paid Test Series Yet</div>
              <p className="text-xs text-slate-500">
                Click &quot;+ Add New Test Series&quot; to publish your first Test Series.
              </p>
              <button
                type="button"
                onClick={openNewSeriesForm}
                className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-4 py-2 rounded-xl"
              >
                <Plus className="w-4 h-4" /> Add New Test Series
              </button>
            </div>
          ) : (
            <div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(showAllSeries ? programs : programs.slice(0, 4)).map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/60 hover:border-[#0B1B3D]/40 transition overflow-hidden flex flex-col justify-between"
                >
                  <div className="p-4 flex items-start gap-3">
                    {p.bannerUrl && (
                      <img
                        src={resolveBannerDisplayUrl(p.bannerUrl, p.id)}
                        alt={p.titleEn}
                        className="w-24 aspect-video object-cover rounded-lg border border-slate-200 shrink-0 bg-white"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-extrabold text-[#0B1B3D] leading-snug">
                        {p.titleEn || p.titleHi}
                      </div>
                      <div className="text-xs text-slate-600 font-semibold mt-1">
                        {p.examTag} • ₹{p.priceInr} • {p.totalPlannedTests || ((p.sectionalTestsCount || 0) + (p.fullLengthTestsCount || 0)) || p.tests.length} Total Tests ({p.tests.length} Uploaded)
                      </div>
                    </div>
                  </div>
                  <div className="px-4 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => openSeriesTests(p)}
                      className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition"
                    >
                      <FolderOpen className="w-3.5 h-3.5" /> Open / Manage Tests ({p.tests.length})
                    </button>
                    <div className="flex items-center gap-1.5">
                      {p.tests.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setPdfAuditTarget({ program: p, tests: p.tests })}
                          className="inline-flex items-center gap-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-extrabold px-3 py-2 rounded-xl transition"
                          title="Deep Audit all PDFs + Live CBT Questions in this Test Series"
                        >
                          <FileSearch className="w-3.5 h-3.5" /> PDF Audit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditSeriesForm(p)}
                        className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-extrabold px-3 py-2 rounded-xl transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit Series
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProgram(p.id)}
                        className="inline-flex items-center bg-red-50 hover:bg-red-100 text-[#E60000] p-2 rounded-xl border border-red-200 transition"
                        title="Delete Test Series"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <AdminListToggleBar totalCount={programs.length} initialCount={4} expanded={showAllSeries} onToggle={() => setShowAllSeries((v) => !v)} label="test series" />
            </div>
          )}
        </>
      )}

      {/* ==================== VIEW 4: COUPON CODES MANAGER ==================== */}
      {viewMode === "coupons" && (
        <AdminCouponManager programs={programs} onBack={() => setViewMode("list")} />
      )}

      {/* ==================== VIEW 2: ADD / EDIT TEST SERIES FORM ==================== */}
      {viewMode === "series_form" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={goBackToAdminList}
                className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-extrabold px-3 py-2 rounded-xl transition"
              >
                <ArrowLeft className="w-4 h-4" /> Back to All Test Series
              </button>
              <h2 className="text-base sm:text-lg font-extrabold text-[#0B1B3D]">
                {editing.id ? "Edit Test Series Info" : "Add New Test Series"}
              </h2>
            </div>
            {editing.id && (
              <button
                type="button"
                onClick={() => setViewMode("tests")}
                className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition"
              >
                <FolderOpen className="w-3.5 h-3.5" /> Manage Tests ({editing.tests.length})
              </button>
            )}
          </div>

          {statusMsg && (
            <div className="bg-blue-50 border border-blue-200 text-[#0B1B3D] text-xs font-bold px-4 py-2.5 rounded-xl">
              {statusMsg}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-2xl p-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-extrabold text-slate-700 mb-1">
                Test Series Title (Hindi या English — जैसा लिखेंगे वैसा ही दिखेगा)
              </label>
              <input
                type="text"
                value={editing.titleEn}
                onChange={(e) => setEditing({ ...editing, titleEn: e.target.value, titleHi: e.target.value })}
                placeholder="e.g., 72nd BPSC Prelims Test Series 2026 (या हिन्दी में नाम)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-[#0B1B3D]"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">Exam Tag</label>
              <input
                type="text"
                value={editing.examTag}
                onChange={(e) => setEditing({ ...editing, examTag: e.target.value })}
                placeholder="BPSC / UPPSC / UPSC"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">Price (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={editing.priceInr}
                  onChange={(e) => setEditing({ ...editing, priceInr: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#E60000]"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">MRP Strike (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={editing.originalPriceInr || 0}
                  onChange={(e) => setEditing({ ...editing, originalPriceInr: Number(e.target.value) || undefined })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
            </div>

            {/* Planned Test Counts (Total / Sectional / Full Length) */}
            <div className="md:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white border border-slate-200 rounded-xl p-3">
              <div>
                <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">
                  Total Tests (फ्रंट कार्ड पर दिखेगा)
                </label>
                <input
                  type="number"
                  min={0}
                  value={editing.totalPlannedTests ?? ""}
                  onChange={(e) => {
                    const v = e.target.value === "" ? undefined : Math.max(0, Number(e.target.value) || 0);
                    setEditing({ ...editing, totalPlannedTests: v });
                  }}
                  placeholder="e.g., 25"
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-extrabold text-[#0B1B3D]"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">
                  Sectional Tests
                </label>
                <input
                  type="number"
                  min={0}
                  value={editing.sectionalTestsCount ?? ""}
                  onChange={(e) => {
                    const sec = e.target.value === "" ? undefined : Math.max(0, Number(e.target.value) || 0);
                    const full = editing.fullLengthTestsCount || 0;
                    const autoTotal = (sec || 0) + full;
                    setEditing({
                      ...editing,
                      sectionalTestsCount: sec,
                      totalPlannedTests: autoTotal > 0 ? autoTotal : editing.totalPlannedTests,
                    });
                  }}
                  placeholder="e.g., 15"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">
                  Full Length Tests
                </label>
                <input
                  type="number"
                  min={0}
                  value={editing.fullLengthTestsCount ?? ""}
                  onChange={(e) => {
                    const full = e.target.value === "" ? undefined : Math.max(0, Number(e.target.value) || 0);
                    const sec = editing.sectionalTestsCount || 0;
                    const autoTotal = sec + (full || 0);
                    setEditing({
                      ...editing,
                      fullLengthTestsCount: full,
                      totalPlannedTests: autoTotal > 0 ? autoTotal : editing.totalPlannedTests,
                    });
                  }}
                  placeholder="e.g., 10"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">Overview / Intro</label>
              <textarea
                rows={3}
                value={editing.introEn}
                onChange={(e) => setEditing({ ...editing, introEn: e.target.value, introHi: e.target.value })}
                placeholder="Short overview shown on the Test Series card..."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">Key Highlights (1 per line)</label>
              <textarea
                rows={3}
                value={highlightsText}
                onChange={(e) => setHighlightsText(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>

            {/* 16:9 Cover Banner */}
            <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-[#0B1B3D]">
                  Cover Banner (16:9 Recommended — JPG/PNG/WebP)
                </label>
                <label className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> Upload 16:9 Banner
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        uploadPdfFile(f, "github", "banner", (url) =>
                          setEditing((prev) => ({ ...prev, bannerUrl: url }))
                        );
                      }
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
              </div>
              <input
                type="url"
                value={editing.bannerUrl || ""}
                onChange={(e) => setEditing({ ...editing, bannerUrl: e.target.value })}
                placeholder="Or paste banner image URL directly..."
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              {editing.bannerUrl && (
                <div className="relative w-full max-w-sm aspect-video rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                  <img loading="lazy" decoding="async" src={resolveBannerDisplayUrl(editing.bannerUrl, editing.id)} alt="Banner Preview" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setEditing((prev) => ({ ...prev, bannerUrl: "" }))}
                    title="Remove Banner"
                    className="absolute top-2 right-2 bg-[#E60000] hover:bg-red-700 text-white rounded-full p-1.5 shadow-md transition"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Subjects & Sub-Subjects Configuration (Custom Tabs inside Test Series) */}
            <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="text-xs font-extrabold text-[#0B1B3D] flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-[#E60000]" />
                    Test Series Subjects &amp; Sub-Subjects (Tabs)
                  </label>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    इस टेस्ट सीरीज़ के अंदर कौन-कौन से विषय (जैसे GS, Hindi, CSAT) के अलग टैब बनेंगे और किस विषय के अंदर सब-विषय (Sub-Subjects) होंगे या नहीं, यहाँ तय करें।
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(!editing.subjectTabs || editing.subjectTabs.length === 0) && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditing((prev) => ({
                          ...prev,
                          subjectTabs: [
                            { id: "gs", name: "General Studies (GS)", hasSubSubjects: false, subSubjects: [] },
                            { id: "hindi", name: "Hindi", hasSubSubjects: false, subSubjects: [] },
                          ],
                        }))
                      }
                      className="inline-flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-extrabold px-2.5 py-1.5 rounded-lg transition"
                    >
                      + GS &amp; Hindi Preset
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setEditing((prev) => {
                        const list = Array.isArray(prev.subjectTabs) ? [...prev.subjectTabs] : [];
                        const newId = `subj-${Date.now().toString(36)}-${list.length + 1}`;
                        list.push({ id: newId, name: "", hasSubSubjects: false, subSubjects: [] });
                        return { ...prev, subjectTabs: list };
                      })
                    }
                    className="inline-flex items-center gap-1 bg-[#0B1B3D] hover:bg-slate-800 text-white text-[11px] font-extrabold px-3 py-1.5 rounded-lg transition"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Subject
                  </button>
                </div>
              </div>

              {Array.isArray(editing.subjectTabs) && editing.subjectTabs.length > 0 ? (
                <div className="space-y-2.5">
                  {editing.subjectTabs.map((subj, sIdx) => {
                    const draftVal = subSubjectDrafts[subj.id] || "";
                    const addSubSubjectsFromDraft = () => {
                      const parts = draftVal
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean);
                      if (parts.length === 0) return;
                      setEditing((prev) => {
                        const list = (prev.subjectTabs || []).map((item) => {
                          if (item.id !== subj.id) return item;
                          const merged = Array.from(new Set([...(item.subSubjects || []), ...parts]));
                          return { ...item, hasSubSubjects: true, subSubjects: merged };
                        });
                        return { ...prev, subjectTabs: list };
                      });
                      setSubSubjectDrafts((prev) => ({ ...prev, [subj.id]: "" }));
                    };

                    return (
                      <div
                        key={subj.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-[#0B1B3D] text-white text-[11px] font-extrabold shrink-0">
                            {sIdx + 1}
                          </span>
                          <input
                            type="text"
                            value={subj.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditing((prev) => ({
                                ...prev,
                                subjectTabs: (prev.subjectTabs || []).map((item) =>
                                  item.id === subj.id ? { ...item, name: val } : item
                                ),
                              }));
                            }}
                            placeholder="Subject Name (e.g. General Studies (GS), Hindi, History, CSAT)"
                            className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0B1B3D]"
                          />

                          <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                            <span className="text-[11px] font-extrabold text-slate-600">Sub-Subjects?</span>
                            <button
                              type="button"
                              onClick={() =>
                                setEditing((prev) => ({
                                  ...prev,
                                  subjectTabs: (prev.subjectTabs || []).map((item) =>
                                    item.id === subj.id ? { ...item, hasSubSubjects: false } : item
                                  ),
                                }))
                              }
                              className={`px-2 py-0.5 rounded text-[11px] font-extrabold transition ${
                                !subj.hasSubSubjects
                                  ? "bg-[#0B1B3D] text-white"
                                  : "text-slate-600 hover:bg-slate-100"
                              }`}
                            >
                              No
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEditing((prev) => ({
                                  ...prev,
                                  subjectTabs: (prev.subjectTabs || []).map((item) =>
                                    item.id === subj.id ? { ...item, hasSubSubjects: true } : item
                                  ),
                                }))
                              }
                              className={`px-2 py-0.5 rounded text-[11px] font-extrabold transition ${
                                subj.hasSubSubjects
                                  ? "bg-[#E60000] text-white"
                                  : "text-slate-600 hover:bg-slate-100"
                              }`}
                            >
                              Yes
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setEditing((prev) => ({
                                ...prev,
                                subjectTabs: (prev.subjectTabs || []).filter((item) => item.id !== subj.id),
                              }))
                            }
                            title="Remove Subject"
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        {subj.hasSubSubjects && (
                          <div className="pl-0 sm:pl-8 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={draftVal}
                                onChange={(e) =>
                                  setSubSubjectDrafts((prev) => ({ ...prev, [subj.id]: e.target.value }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    addSubSubjectsFromDraft();
                                  }
                                }}
                                placeholder="Sub-subject जोड़ें (e.g. Ancient History, Polity — comma या Enter दबाएं)"
                                className="flex-1 min-w-[200px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0B1B3D]"
                              />
                              <button
                                type="button"
                                onClick={addSubSubjectsFromDraft}
                                className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold px-3 py-1.5 rounded-lg transition"
                              >
                                <Plus className="w-3 h-3" /> Add Sub-Subject
                              </button>
                            </div>

                            {Array.isArray(subj.subSubjects) && subj.subSubjects.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {subj.subSubjects.map((subName) => (
                                  <span
                                    key={subName}
                                    className="inline-flex items-center gap-1 bg-indigo-50 border border-indigo-200 text-indigo-900 text-[11px] font-bold px-2.5 py-1 rounded-full"
                                  >
                                    {subName}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditing((prev) => ({
                                          ...prev,
                                          subjectTabs: (prev.subjectTabs || []).map((item) =>
                                            item.id === subj.id
                                              ? {
                                                  ...item,
                                                  subSubjects: (item.subSubjects || []).filter((x) => x !== subName),
                                                }
                                              : item
                                          ),
                                        }))
                                      }
                                      className="text-indigo-600 hover:text-red-600"
                                      title="Remove Sub-Subject"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <p className="text-[11px] text-amber-700 font-semibold">
                                अभी कोई सब-विषय नहीं जोड़ा गया है — ऊपर नाम लिखकर &quot;Add Sub-Subject&quot; दबाएं।
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[11px] text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg px-3 py-2">
                  अभी कोई कस्टम विषय टैब नहीं चुना गया है (डिफ़ॉल्ट Sectional / Full Length लेआउट रहेगा)। अलग-अलग विषय टैब बनाने के लिए <strong>+ Add Subject</strong> पर क्लिक करें।
                </div>
              )}
            </div>

            {/* Optional Extra Settings collapsed by default */}
            <details className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-3">
              <summary className="cursor-pointer text-xs font-extrabold text-slate-600 hover:text-[#0B1B3D] select-none">
                Optional Settings: Schedule PDF &amp; Custom Payment Link
              </summary>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3">
                <div className="space-y-2">
                  <label className="text-xs font-extrabold text-[#0B1B3D] flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#E60000]" /> Complete Schedule PDF (Optional)
                  </label>
                  <label className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Upload Schedule PDF
                    <input
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          uploadPdfFile(f, "github", "schedule", (url) =>
                            setEditing((prev) => ({ ...prev, schedulePdfUrl: url }))
                          );
                        }
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                  {editing.schedulePdfUrl && (
                    <div className="text-[11px] text-emerald-700 font-bold truncate">✓ Schedule PDF Attached</div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    Custom Payment Link (Optional — leave blank for built-in UPI QR)
                  </label>
                  <input
                    type="url"
                    value={editing.customPaymentUrl || ""}
                    onChange={(e) => setEditing({ ...editing, customPaymentUrl: e.target.value })}
                    placeholder="Optional Razorpay / Cosmofeed URL"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-extrabold text-slate-700">
                      🔒 Purchase Lock — Admissions Open Date &amp; Time (Optional, IST)
                    </label>
                    {editing.purchaseOpenAtIso && (
                      <button
                        type="button"
                        onClick={() => setEditing({ ...editing, purchaseOpenAtIso: undefined })}
                        className="text-[11px] font-extrabold text-[#E60000] hover:underline"
                      >
                        Clear (Open Now)
                      </button>
                    )}
                  </div>
                  <input
                    type="datetime-local"
                    value={editing.purchaseOpenAtIso ? isoToIstInput(editing.purchaseOpenAtIso) : ""}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        purchaseOpenAtIso: e.target.value ? istInputToIso(e.target.value) : undefined,
                      })
                    }
                    className="w-full sm:w-72 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-[#0B1B3D]"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">
                    Leave blank to allow immediate purchase. If set, candidates cannot buy this Test Series until this exact date &amp; time.
                  </p>
                </div>
              </div>
            </details>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold px-4 py-2.5 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSaveProgram(true)}
              className="inline-flex items-center gap-2 bg-[#0B1B3D] hover:bg-slate-800 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold px-5 py-2.5 rounded-xl shadow transition"
            >
              <Save className="w-4 h-4" />
              {busy ? "Saving..." : "Save Test Series & Manage Tests"}
            </button>
          </div>
        </>
      )}

      {/* ==================== VIEW 3: INSIDE A TEST SERIES (MANAGE TESTS) ==================== */}
      {viewMode === "tests" && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div className="space-y-1">
              <button
                type="button"
                onClick={goBackToAdminList}
                className="inline-flex items-center gap-1 text-xs font-extrabold text-slate-600 hover:text-[#0B1B3D]"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to All Test Series
              </button>
              <h2 className="text-base sm:text-xl font-extrabold text-[#0B1B3D]">
                {editing.titleEn || editing.titleHi}
              </h2>
              <div className="text-xs font-semibold text-slate-600">
                {editing.examTag} • ₹{editing.priceInr} • {editing.tests.length} Test{editing.tests.length === 1 ? "" : "s"}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {editing.tests.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPdfAuditTarget({ program: editing, tests: editing.tests })}
                  className="inline-flex items-center gap-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-extrabold px-3.5 py-2.5 rounded-xl transition"
                  title="Deep Audit all PDFs + Live CBT Questions in this Test Series"
                >
                  <FileSearch className="w-3.5 h-3.5" /> PDF Audit
                </button>
              )}
              {editing.tests.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowBulkBox((v) => !v)}
                  className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3.5 py-2.5 rounded-xl border transition ${
                    showBulkBox
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border-indigo-200"
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Bulk Marks &amp; Rebuild
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewMode("series_form")}
                className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-extrabold px-3.5 py-2.5 rounded-xl transition"
              >
                <Edit3 className="w-3.5 h-3.5" /> Edit Series Info
              </button>
              <button
                type="button"
                onClick={addTestRow}
                className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs sm:text-sm font-extrabold px-4 py-2.5 rounded-xl shadow-xs transition"
              >
                <Plus className="w-4 h-4" /> Add New Test
              </button>
            </div>
          </div>

          {showBulkBox && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs sm:text-sm font-extrabold text-indigo-950">
                    Bulk Update Max Marks &amp; Rebuild PDFs (No .txt Re-upload Needed)
                  </div>
                  <p className="text-[11px] font-medium text-indigo-800">
                    Fixes Live CBT marks immediately and rebuilds only changed tests sequentially in 1 safe GitHub Actions run.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBulkBox(false)}
                  className="text-indigo-700 hover:bg-indigo-100 p-1 rounded-lg"
                  title="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="block text-[10px] font-extrabold text-indigo-950 mb-1">
                    Total Questions (कुल प्रश्न)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={bulkQuestions}
                    onChange={(e) => setBulkQuestions(Math.max(1, Number(e.target.value) || 150))}
                    className="w-28 rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-extrabold text-[#0B1B3D]"
                  />
                  <div className="flex items-center gap-1 mt-1">
                    {[60, 100, 140, 150].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setBulkQuestions(preset)}
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold border transition ${
                          bulkQuestions === preset
                            ? "bg-indigo-700 text-white border-indigo-700"
                            : "bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-100"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-extrabold text-indigo-950 mb-1">
                    Max Marks (पूर्णांक)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={bulkMarks}
                    onChange={(e) => setBulkMarks(Number(e.target.value) || 150)}
                    className="w-28 rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-extrabold text-[#0B1B3D]"
                  />
                  <div className="flex items-center gap-1 mt-1">
                    {[60, 100, 150, 200, 300].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setBulkMarks(preset)}
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold border transition ${
                          bulkMarks === preset
                            ? "bg-indigo-700 text-white border-indigo-700"
                            : "bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-100"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-extrabold text-indigo-950 mb-1">
                    Negative Marking
                  </label>
                  <select
                    value={bulkNegFrac}
                    onChange={(e) => setBulkNegFrac(e.target.value as "1/3" | "1/4" | "none")}
                    className="rounded-xl border border-indigo-300 bg-white px-3 py-2 text-xs font-extrabold text-[#0B1B3D]"
                  >
                    <option value="1/3">1/3 Negative</option>
                    <option value="1/4">1/4 Negative</option>
                    <option value="none">No Negative</option>
                  </select>
                  <div className="text-[10px] font-bold text-indigo-800 mt-1">
                    {(() => {
                      const qCnt = Math.max(1, Number(bulkQuestions) || 150);
                      const pos = (Number(bulkMarks) || qCnt) / qCnt;
                      const neg = bulkNegFrac === "none" ? 0 : bulkNegFrac === "1/4" ? pos / 4 : pos / 3;
                      return `+${pos.toFixed(2)} / -${neg.toFixed(2)} per Q (${qCnt} Qs)`;
                    })()}
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-indigo-950 pb-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkOnlyMismatched}
                    onChange={(e) => setBulkOnlyMismatched(e.target.checked)}
                    className="rounded border-indigo-300"
                  />
                  Only fix mismatched tests (skip already correct)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => handleBulkMarksAndRebuild(false)}
                    className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-extrabold px-4 py-2 rounded-xl shadow-xs transition"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${bulkBusy ? "animate-spin" : ""}`} />
                    {bulkBusy ? "Applying..." : "Apply Marks & Rebuild PDFs"}
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy || !editing.tests.length}
                    onClick={() => handleBulkMarksAndRebuild(true)}
                    title="Force rebuild 100% of all tests in this series sequentially"
                    className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 disabled:opacity-50 text-white text-xs font-extrabold px-4 py-2 rounded-xl shadow-xs transition"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${bulkBusy ? "animate-spin" : ""}`} />
                    {bulkBusy ? "Queuing All..." : `Force Rebuild ALL PDFs (${editing.tests.length})`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {statusMsg && (
            <div className="bg-blue-50 border border-blue-200 text-[#0B1B3D] text-xs font-bold px-4 py-2.5 rounded-xl">
              {statusMsg}
            </div>
          )}

          {editing.tests.length === 0 ? (
            <div className="text-center py-10 bg-slate-50 border border-dashed border-slate-300 rounded-2xl space-y-3">
              <div className="text-sm font-extrabold text-[#0B1B3D]">No Tests Added Yet</div>
              <p className="text-xs text-slate-500">
                Click &quot;+ Add New Test&quot; to upload English + Hindi .txt files and auto-generate 3 Ditto PDFs + Live CBT.
              </p>
              <button
                type="button"
                onClick={addTestRow}
                className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-4 py-2 rounded-xl"
              >
                <Plus className="w-4 h-4" /> Add New Test
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {(showAllTests ? editing.tests : editing.tests.slice(0, 4)).map((t) => {
                const cMsg = cardMsgMap[t.id];
                const isQueued = t.pdfBuildStatus === "queued" || t.pdfBuildStatus === "building";
                const isReady =
                  !isQueued &&
                  (t.pdfBuildStatus === "ready" ||
                    Boolean(t.questionPdfEnUrl && t.solutionPdfHiUrl && t.solutionPdfEnUrl));
                const isExpanded = expandedTestId === t.id;
                return (
                  <div
                    key={t.id}
                    id={`admin-test-card-${t.id}`}
                    className={`rounded-2xl border bg-white p-4 shadow-xs space-y-3 transition ${
                      isExpanded ? "border-[#0B1B3D]/50 ring-1 ring-[#0B1B3D]/10" : "border-slate-200"
                    }`}
                  >
                    {/* 1-Line Clean Test Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="bg-[#0B1B3D] text-white text-xs font-extrabold px-2.5 py-1 rounded-lg shrink-0">
                          TEST {t.testNumber}
                        </span>
                        <span className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate max-w-[220px] sm:max-w-xs">
                          {t.titleEn || `Test ${t.testNumber}`}
                        </span>
                        {t.syllabus && (
                          <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md truncate max-w-[180px] uppercase">
                            {t.syllabus}
                          </span>
                        )}
                        {(() => {
                          const assignedSubjectTab = (editing.subjectTabs || []).find((s) => s.id === t.subjectTabId);
                          if (!assignedSubjectTab) return null;
                          return (
                            <span className="text-[11px] font-extrabold text-sky-900 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-md">
                              {assignedSubjectTab.name}
                              {t.subSubjectName ? ` • ${t.subSubjectName}` : ""}
                            </span>
                          );
                        })()}
                        <span className="text-[11px] font-extrabold text-indigo-900 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md">
                          {t.totalQuestions || 150} Qs • {t.maxMarks ?? 150} Marks
                        </span>
                        <span className="text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                          Unlocks: {formatIstDateTime(t.scheduledAtIso)}
                        </span>

                        <button
                          type="button"
                          onClick={() => updateTest(t.id, { isDemoFree: !t.isDemoFree })}
                          className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-1 rounded-lg border transition ${
                            t.isDemoFree
                              ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                              : "bg-red-50 text-[#E60000] border-red-200"
                          }`}
                        >
                          {t.isDemoFree ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                          {t.isDemoFree ? "FREE DEMO" : "PAID"}
                        </button>

                        <select
                          value={t.manualOverride || "auto"}
                          onChange={(e) => updateTest(t.id, { manualOverride: e.target.value as TestManualOverride })}
                          className="rounded-lg border border-slate-300 text-[11px] font-bold px-2 py-1 bg-slate-50 text-slate-700"
                        >
                          <option value="auto">Auto-Open on Date</option>
                          <option value="force_locked">Force Lock</option>
                          <option value="force_unlocked">Force Unlock Now</option>
                        </select>

                        {isReady && (
                          <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 text-[10px] font-extrabold px-2.5 py-1 rounded-full">
                            <CheckCircle2 className="w-3.5 h-3.5" /> 3 PDFs + Live CBT Ready
                          </span>
                        )}
                        {isQueued && (
                          <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-800 text-[10px] font-extrabold px-2.5 py-1 rounded-full animate-pulse">
                            Building (~60-90s)...
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setExpandedTestId(isExpanded ? "" : t.id)}
                          className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-[11px] font-extrabold px-3 py-1.5 rounded-lg transition"
                        >
                          <Edit3 className="w-3 h-3" /> {isExpanded ? "Close" : "Edit Test"}
                        </button>
                        <button
                          type="button"
                          disabled={busy || buildingTestId === t.id || rebuildingTestId === t.id}
                          onClick={() => handleSaveTestOnly(t)}
                          className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-extrabold px-3 py-1.5 rounded-lg transition"
                        >
                          <Save className="w-3 h-3" /> Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setPdfAuditTarget({ program: editing, tests: [t] })}
                          title="Deep Audit this Test's 3 PDFs + Live CBT Questions"
                          className="inline-flex items-center gap-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-extrabold px-2.5 py-1.5 rounded-lg transition"
                        >
                          <FileSearch className="w-3 h-3" /> PDF Audit
                        </button>
                        {t.linkedSmartQuizSlug && (
                          <button
                            type="button"
                            disabled={busy || buildingTestId === t.id || rebuildingTestId === t.id || isQueued}
                            onClick={() => handleRebuildSingleTestPdfs(t)}
                            title="Rebuild 3 Ditto PDFs with updated Title / Marks / Time without re-uploading .txt"
                            className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-extrabold px-2.5 py-1.5 rounded-lg transition"
                          >
                            <RefreshCw className={`w-3 h-3 ${rebuildingTestId === t.id ? "animate-spin" : ""}`} />
                            {rebuildingTestId === t.id ? "Rebuilding..." : "Rebuild PDFs"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeTestRow(t.id)}
                          className="text-red-600 hover:bg-red-50 p-1.5 rounded-lg"
                          title="Delete Test"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Expanded Clean Test Editor */}
                    {isExpanded && (
                      <div className="space-y-3 pt-3 border-t border-slate-100">
                        {Array.isArray(editing.subjectTabs) && editing.subjectTabs.length > 0 && (() => {
                          const selectedTab = editing.subjectTabs.find((s) => s.id === t.subjectTabId) || null;
                          const hasSubsForSelected = Boolean(
                            selectedTab && selectedTab.hasSubSubjects && Array.isArray(selectedTab.subSubjects) && selectedTab.subSubjects.length > 0
                          );
                          const anyTabHasSubs = editing.subjectTabs.some(
                            (s) => s.hasSubSubjects && Array.isArray(s.subSubjects) && s.subSubjects.length > 0
                          );
                          return (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-sky-50/80 border border-sky-200 rounded-xl p-3">
                              <div>
                                <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
                                  1. Subject Tab (विषय टैब चुनें)
                                </label>
                                <select
                                  value={t.subjectTabId || ""}
                                  onChange={(e) =>
                                    updateTest(t.id, {
                                      subjectTabId: e.target.value || undefined,
                                      subSubjectName: undefined,
                                    })
                                  }
                                  className="w-full rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0B1B3D]"
                                >
                                  <option value="">-- Select Subject Tab --</option>
                                  {editing.subjectTabs.map((subj) => (
                                    <option key={subj.id} value={subj.id}>
                                      {subj.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              {anyTabHasSubs && (
                                <div>
                                  <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
                                    2. Sub-Subject (सब-विषय{selectedTab ? ` — ${selectedTab.name}` : ""})
                                  </label>
                                  <select
                                    disabled={!hasSubsForSelected}
                                    value={hasSubsForSelected ? (t.subSubjectName || "") : ""}
                                    onChange={(e) =>
                                      updateTest(t.id, {
                                        subSubjectName: e.target.value || undefined,
                                      })
                                    }
                                    className="w-full rounded-lg border border-sky-300 bg-white disabled:bg-slate-100 disabled:text-slate-500 px-2.5 py-1.5 text-xs font-bold text-[#0B1B3D]"
                                  >
                                    {!selectedTab ? (
                                      <option value="">-- पहले बाईं ओर Subject Tab चुनें --</option>
                                    ) : !hasSubsForSelected ? (
                                      <option value="">-- इस विषय में सब-विषय नहीं हैं --</option>
                                    ) : (
                                      <>
                                        <option value="">-- Select Sub-Subject --</option>
                                        {selectedTab.subSubjects.map((subName) => (
                                          <option key={subName} value={subName}>
                                            {subName}
                                          </option>
                                        ))}
                                      </>
                                    )}
                                  </select>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">
                              Test Title / Subject (Select Default or Type Custom)
                            </label>
                            <div className="space-y-1.5">
                              <select
                                value={SUBJECT_PRESETS.includes(t.titleEn) ? t.titleEn : ""}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (!val) return;
                                  updateTest(t.id, {
                                    titleEn: val,
                                    titleHi: val,
                                    syllabus: inferTestTypeFromTitle(val),
                                  });
                                }}
                                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-[#0B1B3D]"
                              >
                                <option value="">-- Choose Subject (27 Defaults) --</option>
                                {SUBJECT_PRESETS.map((subj) => (
                                  <option key={subj} value={subj}>
                                    {subj}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="text"
                                value={t.titleEn}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const patch: Partial<ScheduledSeriesTest> = { titleEn: val, titleHi: val };
                                  if (SUBJECT_PRESETS.includes(val)) {
                                    patch.syllabus = inferTestTypeFromTitle(val);
                                  }
                                  updateTest(t.id, patch);
                                }}
                                placeholder="Or type any custom Test Title..."
                                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] font-extrabold text-slate-700 mb-1 uppercase">
                              TEST TYPE
                            </label>
                            <div className="relative">
                              <input
                                type="text"
                                value={t.syllabus}
                                onFocus={() => setOpenTestTypeId(t.id)}
                                onClick={() => setOpenTestTypeId(t.id)}
                                onBlur={() => setOpenTestTypeId((prev) => (prev === t.id ? "" : prev))}
                                onChange={(e) => updateTest(t.id, { syllabus: e.target.value })}
                                placeholder="FULL LENGTH TEST / SECTIONAL TEST"
                                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 pr-7 text-xs font-bold text-[#0B1B3D]"
                              />
                              <button
                                type="button"
                                tabIndex={-1}
                                aria-label="Toggle test type options"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  setOpenTestTypeId((prev) => (prev === t.id ? "" : t.id));
                                }}
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 px-1 text-[10px] font-black text-slate-500 hover:text-[#0B1B3D]"
                              >
                                ▼
                              </button>
                              {openTestTypeId === t.id && (
                                <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-lg border border-slate-300 bg-white shadow-lg overflow-hidden">
                                  {(["FULL LENGTH TEST", "SECTIONAL TEST"] as const).map((opt) => {
                                    const active = (t.syllabus || "").trim().toUpperCase() === opt;
                                    return (
                                      <button
                                        key={opt}
                                        type="button"
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          updateTest(t.id, { syllabus: opt });
                                          setOpenTestTypeId("");
                                        }}
                                        className={`w-full text-left px-3 py-2 text-xs font-extrabold transition flex items-center justify-between ${
                                          active
                                            ? "bg-[#0B1B3D] text-white"
                                            : "text-[#0B1B3D] hover:bg-amber-50"
                                        }`}
                                      >
                                        <span>{opt}</span>
                                        {active && <span className="text-[10px] font-bold opacity-85">✓</span>}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-1">
                              Click box to pick Full Length / Sectional Test immediately — or type custom anytime.
                            </div>
                          </div>
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <label className="block text-[11px] font-bold text-slate-700">
                                Scheduled Open Date &amp; Time (IST)
                              </label>
                              <div className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-[10px] font-extrabold">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isScheduleSoon(t.scheduledAtIso)) {
                                      updateTest(t.id, { scheduledAtIso: new Date().toISOString() });
                                    }
                                  }}
                                  className={`px-2 py-0.5 rounded-md transition ${
                                    !isScheduleSoon(t.scheduledAtIso)
                                      ? "bg-[#0B1B3D] text-white shadow-sm"
                                      : "text-slate-600 hover:text-[#0B1B3D]"
                                  }`}
                                >
                                  Specific Date
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateTest(t.id, { scheduledAtIso: SCHEDULE_SOON_VALUE })}
                                  className={`px-2 py-0.5 rounded-md transition ${
                                    isScheduleSoon(t.scheduledAtIso)
                                      ? "bg-amber-500 text-white shadow-sm"
                                      : "text-slate-600 hover:text-amber-700"
                                  }`}
                                >
                                  Coming Soon (TBA)
                                </button>
                              </div>
                            </div>
                            {isScheduleSoon(t.scheduledAtIso) ? (
                              <div className="w-full rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-extrabold text-amber-900">
                                ⏳ Coming Soon (Date Not Declared Yet — Test Scheduled Soon)
                              </div>
                            ) : (
                              <input
                                type="datetime-local"
                                value={isoToIstInput(t.scheduledAtIso)}
                                onChange={(e) => updateTest(t.id, { scheduledAtIso: istInputToIso(e.target.value) })}
                                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-[#0B1B3D]"
                              />
                            )}
                          </div>
                        </div>

                        {/* Marking + 2-File .TXT Upload Box */}
                        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-3">
                          <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
                            <div>
                              <label className="block text-[10px] font-bold text-indigo-950 mb-0.5">
                                Test Code (Auto +1)
                              </label>
                              <input
                                type="text"
                                value={t.testCode || ""}
                                onChange={(e) => updateTest(t.id, { testCode: e.target.value })}
                                placeholder="ECA-B2601"
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-extrabold text-[#0B1B3D]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-indigo-950 mb-0.5">Series</label>
                              <input
                                type="text"
                                value={t.bookletSeries || "A"}
                                onChange={(e) => updateTest(t.id, { bookletSeries: e.target.value })}
                                placeholder="A"
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-indigo-950 mb-0.5">
                                Questions (कुल प्रश्न)
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={500}
                                value={t.totalQuestions ?? 150}
                                onChange={(e) => {
                                  const qCnt = Math.max(1, Number(e.target.value) || 150);
                                  const maxM = Math.max(1, Number(t.maxMarks) || qCnt);
                                  const frac =
                                    t.negativeFraction ||
                                    (t.negativeMarks === 0 ? "none" : t.negativeMarks === 0.25 ? "1/4" : "1/3");
                                  const pos = maxM / qCnt;
                                  const neg =
                                    frac === "none"
                                      ? 0
                                      : frac === "1/4"
                                      ? Number((pos / 4).toFixed(4))
                                      : Number((pos / 3).toFixed(4));
                                  updateTest(t.id, { totalQuestions: qCnt, negativeFraction: frac, negativeMarks: neg });
                                }}
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0B1B3D]"
                              />
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                {[60, 100, 140, 150].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => {
                                      const maxM = Math.max(1, Number(t.maxMarks) || preset);
                                      const frac =
                                        t.negativeFraction ||
                                        (t.negativeMarks === 0 ? "none" : t.negativeMarks === 0.25 ? "1/4" : "1/3");
                                      const pos = maxM / preset;
                                      const neg =
                                        frac === "none"
                                          ? 0
                                          : frac === "1/4"
                                          ? Number((pos / 4).toFixed(4))
                                          : Number((pos / 3).toFixed(4));
                                      updateTest(t.id, { totalQuestions: preset, negativeFraction: frac, negativeMarks: neg });
                                    }}
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border transition ${
                                      (t.totalQuestions ?? 150) === preset
                                        ? "bg-indigo-700 text-white border-indigo-700"
                                        : "bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-100"
                                    }`}
                                  >
                                    {preset}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-indigo-950 mb-0.5">
                                Max Marks (पूर्णांक)
                              </label>
                              <input
                                type="number"
                                min={1}
                                value={t.maxMarks ?? 150}
                                onChange={(e) => {
                                  const maxM = Math.max(1, Number(e.target.value) || 150);
                                  const qCnt = Math.max(1, Number(t.totalQuestions) || 150);
                                  const frac =
                                    t.negativeFraction ||
                                    (t.negativeMarks === 0 ? "none" : t.negativeMarks === 0.25 ? "1/4" : "1/3");
                                  const pos = maxM / qCnt;
                                  const neg =
                                    frac === "none"
                                      ? 0
                                      : frac === "1/4"
                                      ? Number((pos / 4).toFixed(4))
                                      : Number((pos / 3).toFixed(4));
                                  updateTest(t.id, { maxMarks: maxM, negativeFraction: frac, negativeMarks: neg });
                                }}
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0B1B3D]"
                              />
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                {[60, 100, 150, 200, 300].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => {
                                      const qCnt = Math.max(1, Number(t.totalQuestions) || 150);
                                      const frac =
                                        t.negativeFraction ||
                                        (t.negativeMarks === 0 ? "none" : t.negativeMarks === 0.25 ? "1/4" : "1/3");
                                      const pos = preset / qCnt;
                                      const neg =
                                        frac === "none"
                                          ? 0
                                          : frac === "1/4"
                                          ? Number((pos / 4).toFixed(4))
                                          : Number((pos / 3).toFixed(4));
                                      updateTest(t.id, { maxMarks: preset, negativeFraction: frac, negativeMarks: neg });
                                    }}
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border transition ${
                                      (t.maxMarks ?? 150) === preset
                                        ? "bg-indigo-700 text-white border-indigo-700"
                                        : "bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-100"
                                    }`}
                                  >
                                    {preset}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-indigo-950 mb-0.5">
                                General Cut-Off (Optional)
                              </label>
                              <input
                                type="number"
                                step="0.5"
                                min={0}
                                max={t.maxMarks ?? 300}
                                placeholder="Auto (खाली छोड़ें)"
                                value={typeof t.cutoffMarks === "number" && t.cutoffMarks > 0 ? t.cutoffMarks : ""}
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  if (!raw) {
                                    updateTest(t.id, { cutoffMarks: undefined });
                                    return;
                                  }
                                  const num = Number(raw);
                                  if (Number.isFinite(num) && num > 0) {
                                    updateTest(t.id, { cutoffMarks: Math.min(Number(t.maxMarks) || 300, num) });
                                  } else {
                                    updateTest(t.id, { cutoffMarks: undefined });
                                  }
                                }}
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-bold text-[#0B1B3D]"
                              />
                              <div className="flex items-center justify-between gap-1 mt-1">
                                {typeof t.cutoffMarks === "number" && t.cutoffMarks > 0 ? (
                                  <>
                                    <span className="text-[9px] font-extrabold text-emerald-700">
                                      Fixed Manual (Auto-replace बंद)
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => updateTest(t.id, { cutoffMarks: undefined })}
                                      className="text-[9px] font-extrabold text-red-600 hover:underline"
                                    >
                                      Reset Auto
                                    </button>
                                  </>
                                ) : (
                                  <span className="text-[9px] font-bold text-slate-500">
                                    Auto Mode (खाली छोड़ने पर अपने आप)
                                  </span>
                                )}
                              </div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-indigo-950 mb-0.5">
                                Time (Minutes)
                              </label>
                              <input
                                type="number"
                                value={t.durationMinutes ?? 120}
                                onChange={(e) => updateTest(t.id, { durationMinutes: Number(e.target.value) || 120 })}
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                              />
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                {[60, 90, 120].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => updateTest(t.id, { durationMinutes: preset })}
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border transition ${
                                      (t.durationMinutes ?? 120) === preset
                                        ? "bg-indigo-700 text-white border-indigo-700"
                                        : "bg-white text-indigo-900 border-indigo-200 hover:bg-indigo-100"
                                    }`}
                                  >
                                    {preset}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-indigo-950 mb-0.5">
                                Negative Marking
                              </label>
                              <select
                                value={
                                  t.negativeFraction ||
                                  (t.negativeMarks === 0 ? "none" : t.negativeMarks === 0.25 ? "1/4" : "1/3")
                                }
                                onChange={(e) => {
                                  const frac = e.target.value as "1/3" | "1/4" | "none";
                                  const qCnt = Math.max(1, Number(t.totalQuestions) || 150);
                                  const pos = (Number(t.maxMarks) || qCnt) / qCnt;
                                  const neg =
                                    frac === "none"
                                      ? 0
                                      : frac === "1/4"
                                      ? Number((pos / 4).toFixed(4))
                                      : Number((pos / 3).toFixed(4));
                                  updateTest(t.id, { negativeFraction: frac, negativeMarks: neg });
                                }}
                                className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1.5 text-xs font-bold text-[#0B1B3D]"
                              >
                                <option value="1/3">1/3 Negative</option>
                                <option value="1/4">1/4 Negative</option>
                                <option value="none">No Negative</option>
                              </select>
                              <div className="text-[10px] font-bold text-indigo-800 mt-0.5">
                                {(() => {
                                  const qCnt = Math.max(1, Number(t.totalQuestions) || 150);
                                  const pos = (Number(t.maxMarks) || qCnt) / qCnt;
                                  const frac =
                                    t.negativeFraction ||
                                    (t.negativeMarks === 0 ? "none" : t.negativeMarks === 0.25 ? "1/4" : "1/3");
                                  const neg = frac === "none" ? 0 : frac === "1/4" ? pos / 4 : pos / 3;
                                  return `+${pos.toFixed(2)} / -${neg.toFixed(2)} per Q (${qCnt} Qs)`;
                                })()}
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2.5 pt-1.5 border-t border-indigo-200/70">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-[11px] font-bold text-indigo-950">
                                {(() => {
                                  const lm = t.languageMode || "bilingual";
                                  if (isReady) {
                                    return "Update PDFs (Optional): Existing PDFs stay unchanged on Save. Upload new .txt ONLY to replace PDFs.";
                                  }
                                  if (lm === "hi_only") return "Hindi Only Mode (सामान्य हिंदी): केवल 1 Hindi .txt अपलोड करें (2-Column Hindi QP + Hindi Solution + Live CBT):";
                                  if (lm === "en_only") return "English Only Mode (CSAT / EN): Upload 1 English .txt only (2-Column English QP + English Solution + Live CBT):";
                                  return "Upload English .txt + Hindi .txt to generate 3 Ditto PDFs + Live CBT:";
                                })()}
                              </div>
                              <div className="inline-flex rounded-lg border border-indigo-300 bg-white p-0.5 text-[10px] font-extrabold">
                                {([
                                  { id: "bilingual", label: "Bilingual (EN+HI)" },
                                  { id: "hi_only", label: "Hindi Only (हिंदी)" },
                                  { id: "en_only", label: "English Only" },
                                ] as const).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => updateTest(t.id, { languageMode: opt.id })}
                                    className={`px-2 py-0.5 rounded-md transition ${
                                      (t.languageMode || "bilingual") === opt.id
                                        ? "bg-indigo-700 text-white shadow-sm"
                                        : "text-indigo-900 hover:bg-indigo-50"
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {(() => {
                              const lm = t.languageMode || "bilingual";
                              const canRun =
                                lm === "hi_only"
                                  ? Boolean(txtFilesMap[t.id]?.hi)
                                  : lm === "en_only"
                                  ? Boolean(txtFilesMap[t.id]?.en)
                                  : Boolean(txtFilesMap[t.id]?.en || txtFilesMap[t.id]?.hi);
                              return (
                                <div className={`grid grid-cols-1 ${lm === "bilingual" ? "md:grid-cols-3" : "md:grid-cols-2"} gap-2.5 items-center`}>
                                  {lm !== "hi_only" && (
                                    <label className="flex items-center justify-between gap-2 rounded-lg border-2 border-dashed border-indigo-300 bg-white px-3 py-2 text-xs font-extrabold text-indigo-950 cursor-pointer hover:border-indigo-600 transition">
                                      <span className="truncate">
                                        {txtFilesMap[t.id]?.en
                                          ? `✓ EN: ${txtFilesMap[t.id]?.en?.name}`
                                          : isReady
                                          ? "New English .txt (Optional)"
                                          : lm === "en_only"
                                          ? "Upload English .txt (Required)"
                                          : "1. Upload English .txt"}
                                      </span>
                                      <Upload className="w-3.5 h-3.5 shrink-0 text-indigo-600" />
                                      <input
                                        type="file"
                                        accept=".txt,text/plain"
                                        className="hidden"
                                        onChange={(e) => {
                                          const f = e.target.files?.[0];
                                          if (f) {
                                            setTxtFilesMap((prev) => ({ ...prev, [t.id]: { ...(prev[t.id] || {}), en: f } }));
                                          }
                                          e.currentTarget.value = "";
                                        }}
                                      />
                                    </label>
                                  )}

                                  {lm !== "en_only" && (
                                    <label className="flex items-center justify-between gap-2 rounded-lg border-2 border-dashed border-indigo-300 bg-white px-3 py-2 text-xs font-extrabold text-indigo-950 cursor-pointer hover:border-indigo-600 transition">
                                      <span className="truncate">
                                        {txtFilesMap[t.id]?.hi
                                          ? `✓ HI: ${txtFilesMap[t.id]?.hi?.name}`
                                          : isReady
                                          ? "New Hindi .txt (Optional)"
                                          : lm === "hi_only"
                                          ? "Upload Hindi .txt (सामान्य हिंदी)"
                                          : "2. Upload Hindi .txt"}
                                      </span>
                                      <Upload className="w-3.5 h-3.5 shrink-0 text-indigo-600" />
                                      <input
                                        type="file"
                                        accept=".txt,text/plain"
                                        className="hidden"
                                        onChange={(e) => {
                                          const f = e.target.files?.[0];
                                          if (f) {
                                            setTxtFilesMap((prev) => ({ ...prev, [t.id]: { ...(prev[t.id] || {}), hi: f } }));
                                          }
                                          e.currentTarget.value = "";
                                        }}
                                      />
                                    </label>
                                  )}

                                  <button
                                    type="button"
                                    disabled={buildingTestId === t.id || !canRun}
                                    onClick={() => handleBuildDittoFromTxt(t)}
                                    className="rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-extrabold px-4 py-2.5 shadow-sm transition"
                                  >
                                    {buildingTestId === t.id
                                      ? "Starting Build..."
                                      : lm === "hi_only"
                                      ? isReady
                                        ? "Update Hindi PDFs + Live CBT"
                                        : "Generate Hindi QP + Solution + CBT"
                                      : lm === "en_only"
                                      ? isReady
                                        ? "Update English PDFs + Live CBT"
                                        : "Generate English QP + Solution + CBT"
                                      : isReady
                                      ? "Update 3 PDFs + Live CBT"
                                      : "Generate 3 Ditto PDFs + Live CBT"}
                                  </button>
                                </div>
                              );
                            })()}
                          </div>

                          {(cMsg || t.pdfBuildMessage) && (
                            <div
                              className={`rounded-lg px-3 py-2 text-[11px] font-bold flex items-center justify-between gap-2 ${
                                cMsg?.type === "error" || t.pdfBuildStatus === "error"
                                  ? "bg-red-100 text-red-800 border border-red-200"
                                  : isReady
                                  ? "bg-emerald-100 text-emerald-900 border border-emerald-200"
                                  : "bg-white text-indigo-950 border border-indigo-200"
                              }`}
                            >
                              <span>{cMsg?.text || t.pdfBuildMessage}</span>
                              <button
                                type="button"
                                onClick={() => loadAll(editing.id)}
                                className="underline font-extrabold shrink-0"
                              >
                                Refresh
                              </button>
                            </div>
                          )}

                          {(t.questionPdfEnUrl || t.solutionPdfHiUrl || t.solutionPdfEnUrl || t.linkedSmartQuizSlug) && (
                            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-extrabold">
                              {t.questionPdfEnUrl && (
                                <a
                                  href={t.pdfBuildJobId ? `${t.questionPdfEnUrl}?_v=${encodeURIComponent(t.pdfBuildJobId)}` : t.questionPdfEnUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg hover:bg-emerald-100"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Question Paper PDF
                                </a>
                              )}
                              {t.solutionPdfHiUrl && (
                                <a
                                  href={t.pdfBuildJobId ? `${t.solutionPdfHiUrl}?_v=${encodeURIComponent(t.pdfBuildJobId)}` : t.solutionPdfHiUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg hover:bg-emerald-100"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Hindi Solution PDF
                                </a>
                              )}
                              {t.solutionPdfEnUrl && (
                                <a
                                  href={t.pdfBuildJobId ? `${t.solutionPdfEnUrl}?_v=${encodeURIComponent(t.pdfBuildJobId)}` : t.solutionPdfEnUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg hover:bg-emerald-100"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" /> English Solution PDF
                                </a>
                              )}
                              {t.linkedSmartQuizSlug && (
                                <span className="inline-flex items-center gap-1 bg-indigo-100 text-indigo-900 px-2.5 py-1 rounded-lg">
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Live CBT Active ({t.totalQuestions} Qs)
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <details className="text-[11px] text-slate-500">
                          <summary className="cursor-pointer font-bold hover:text-slate-700 select-none">
                            Advanced: Manual PDF Upload Override (Optional)
                          </summary>
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-2">
                            {(
                              [
                                ["questionPdfEnUrl", "Question Paper PDF (Bilingual)"],
                                ["solutionPdfHiUrl", "Hindi Solution PDF"],
                                ["solutionPdfEnUrl", "English Solution PDF"],
                              ] as const
                            ).map(([field, label]) => {
                              const curUrl = t[field];
                              const upKey = `${t.id}-${field}`;
                              return (
                                <label
                                  key={field}
                                  className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 cursor-pointer hover:border-[#0B1B3D]"
                                >
                                  <span className="truncate">{curUrl ? `✓ ${label}` : label}</span>
                                  <input
                                    type="file"
                                    accept="application/pdf"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) {
                                        uploadPdfFile(f, "github", upKey, (url) => updateTest(t.id, { [field]: url }));
                                      }
                                      e.currentTarget.value = "";
                                    }}
                                  />
                                </label>
                              );
                            })}
                          </div>
                        </details>
                      </div>
                    )}
                  </div>
                );
              })}
              <AdminListToggleBar totalCount={editing.tests.length} initialCount={4} expanded={showAllTests} onToggle={() => setShowAllTests((v) => !v)} label="tests" />
            </div>
          )}

          <div className="flex justify-end pt-3 border-t border-slate-200">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSaveProgram(false)}
              className="inline-flex items-center gap-2 bg-[#0B1B3D] hover:bg-slate-800 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold px-5 py-2.5 rounded-xl shadow transition"
            >
              <Save className="w-4 h-4" />
              {busy ? "Saving..." : "Save All Changes"}
            </button>
          </div>
        </>
      )}

      <datalist id="eca-test-type-presets">
        <option value="FULL LENGTH TEST" />
        <option value="SECTIONAL TEST" />
      </datalist>

      <CloudStorageUploadModal
        file={pendingUpload?.file || null}
        label={pendingUpload?.label}
        onClose={() => setPendingUpload(null)}
        onUploaded={({ url, storageMode }) => {
          pendingUpload?.onDone(url);
          setStatusMsg(
            `Uploaded via ${storageMode === "github" ? "GitHub Releases" : "Supabase Storage"} & attached automatically!`
          );
        }}
      />
      {pdfAuditTarget && (
        <AdminPdfAuditModal
          program={pdfAuditTarget.program}
          tests={pdfAuditTarget.tests}
          getAdminToken={getFreshAdminAccessToken}
          onClose={() => setPdfAuditTarget(null)}
        />
      )}
    </div>
  );
}
