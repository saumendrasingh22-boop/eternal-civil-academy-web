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
  ShieldCheck,
  Globe,
  CheckCircle2,
  Edit3,
  FileText,
} from "lucide-react";
import {
  formatIstDateTime,
  type PdfStorageMode,
  type ScheduledSeriesTest,
  type TestManualOverride,
  type TestSeriesProgram,
} from "@/lib/testSeriesProgramsTypes";
import { getFreshAdminAccessToken } from "@/lib/adminTokenHelper";
import CloudStorageUploadModal from "./CloudStorageUploadModal";
import type { SmartQuizItem } from "@/lib/smartQuizzesTypes";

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
  return {
    id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    testNumber: nextNum,
    titleEn: `Test ${nextNum}`,
    titleHi: `Test ${nextNum}`,
    syllabus: "General Studies-I",
    scheduledAtIso: new Date().toISOString(),
    isDemoFree: nextNum === 1,
    manualOverride: "auto",
    storageMode: "github",
    durationMinutes: 120,
    totalQuestions: 150,
    maxMarks: 150,
    negativeMarks: 0.33,
    negativeFraction: "1/3",
    testCode: autoCode,
    bookletSeries: "A",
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

export default function AdminTestSeriesManager() {
  const [programs, setPrograms] = useState<TestSeriesProgram[]>([]);
  const [smartQuizzes, setSmartQuizzes] = useState<SmartQuizItem[]>([]);
  const [editing, setEditing] = useState<TestSeriesProgram>(emptyProgram());
  const [highlightsText, setHighlightsText] = useState(emptyProgram().highlights.join("\n"));
  const [statusMsg, setStatusMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploadingKey, setUploadingKey] = useState("");
  const [txtFilesMap, setTxtFilesMap] = useState<Record<string, { en?: File; hi?: File }>>({});
  const [cardMsgMap, setCardMsgMap] = useState<Record<string, { type: "info" | "error" | "ok"; text: string }>>({});
  const [buildingTestId, setBuildingTestId] = useState("");
  const [expandedTestId, setExpandedTestId] = useState<string>("");
  const [showSeriesForm, setShowSeriesForm] = useState<boolean>(true);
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
                if (remoteT.pdfBuildStatus === "ready" || remoteT.pdfBuildStatus === "error") {
                  return {
                    ...localT,
                    questionPdfEnUrl: remoteT.questionPdfEnUrl,
                    solutionPdfEnUrl: remoteT.solutionPdfEnUrl,
                    solutionPdfHiUrl: remoteT.solutionPdfHiUrl,
                    linkedSmartQuizSlug: remoteT.linkedSmartQuizSlug,
                    totalQuestions: remoteT.totalQuestions,
                    pdfBuildStatus: remoteT.pdfBuildStatus,
                    pdfBuildMessage: remoteT.pdfBuildMessage,
                  };
                }
                return localT;
              }),
            }));
          }
        }
      }
    } catch {}
    try {
      const qr = await fetch("/api/smart-quizzes?_t=" + Date.now(), { cache: "no-store" });
      const qd = await qr.json();
      if (Array.isArray(qd?.quizzes)) setSmartQuizzes(qd.quizzes);
    } catch {}
  };

  useEffect(() => {
    loadAll();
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

  const handleBuildDittoFromTxt = async (t: ScheduledSeriesTest) => {
    if (!editing.titleEn.trim()) {
      setCardMsg(
        t.id,
        "error",
        "Please fill 'Test Series Name (English)' at the top of the page first (e.g. BPSC Prelims 2026 Test Series), then click Generate."
      );
      setStatusMsg("Please enter Test Series Name (English) at the top first.");
      return;
    }
    const pair = txtFilesMap[t.id] || {};
    if (!pair.en && !pair.hi) {
      setCardMsg(t.id, "error", "Please select both English .txt and Hindi .txt files first.");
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
      const normalizedTests = editing.tests.map((item) => ({
        ...item,
        titleHi: item.titleEn,
        storageMode: "github" as const,
      }));
      const saveRes = await fetch("/api/test-series-programs", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: "save_program",
          program: {
            ...editing,
            titleHi: editing.titleHi?.trim() || editing.titleEn.trim(),
            tests: normalizedTests,
            highlights: highlightsText
              .split("\n")
              .map((x) => x.trim())
              .filter(Boolean),
          },
        }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok || !saveData?.program) {
        setCardMsg(t.id, "error", `Could not save program: ${saveData?.error || saveRes.status}`);
        return;
      }
      const savedProg: TestSeriesProgram = saveData.program;
      setEditing(savedProg);

      const englishTxt = pair.en ? await pair.en.text() : "";
      const hindiTxt = pair.hi ? await pair.hi.text() : "";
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
          meta: {
            code: (t.testCode || `ECA-B26${String(t.testNumber).padStart(2, "0")}`).trim(),
            series_title: (savedProg.titleEn || "ETERNAL CIVIL ACADEMY TEST SERIES").trim(),
            subject: (t.syllabus || t.titleEn || "General Studies-I").trim(),
            titleEn: t.titleEn.trim() || `Test ${t.testNumber}`,
            titleHi: t.titleEn.trim() || `Test ${t.testNumber}`,
            series: (t.bookletSeries || "A").trim(),
            time: timeLabel,
            marks: String(t.maxMarks || 150),
            durationMinutes: t.durationMinutes || 120,
            negativeFraction: t.negativeFraction || "1/3",
            negativeMarks: t.negativeMarks !== undefined ? t.negativeMarks : 0.33,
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

  const handleSaveAndRebuildPdfs = async (t: ScheduledSeriesTest) => {
    if (!editing.titleEn.trim()) {
      setCardMsg(t.id, "error", "Please enter Test Series Name (English) at the top first.");
      return;
    }
    const token = await getFreshAdminAccessToken();
    if (!token) {
      setCardMsg(t.id, "error", "Admin session expired. Please log out and sign in once.");
      return;
    }
    setBuildingTestId(t.id);
    setCardMsg(t.id, "info", "Saving changes & queuing 3 Ditto PDFs rebuild with updated Title / Subject / Code / Marks...");
    try {
      const normalizedTests = editing.tests.map((item) => ({
        ...item,
        titleHi: item.titleEn,
        storageMode: "github" as const,
      }));
      const saveRes = await fetch("/api/test-series-programs", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: "save_program",
          program: {
            ...editing,
            titleHi: editing.titleHi?.trim() || editing.titleEn.trim(),
            tests: normalizedTests,
            highlights: highlightsText.split("\n").map((x) => x.trim()).filter(Boolean),
          },
        }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok || !saveData?.program) {
        setCardMsg(t.id, "error", `Save failed: ${saveData?.error || saveRes.status}`);
        return;
      }
      const savedProg: TestSeriesProgram = saveData.program;
      setEditing(savedProg);

      if (!t.linkedSmartQuizSlug) {
        setCardMsg(t.id, "ok", "Saved! Upload English + Hindi .txt above when ready to generate PDFs.");
        await loadAll(savedProg.id);
        return;
      }

      const hrs = Math.max(0.5, Math.round(((t.durationMinutes || 120) / 60) * 10) / 10);
      const timeLabel = hrs === 1 ? "1 Hour" : `${hrs} Hours`;
      const res = await fetch("/api/test-series-txt-build", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: "rebuild_from_cbt",
          programId: savedProg.id,
          testId: t.id,
          linkedSmartQuizSlug: t.linkedSmartQuizSlug,
          isDemoFree: t.isDemoFree,
          meta: {
            code: (t.testCode || `ECA-B26${String(t.testNumber).padStart(2, "0")}`).trim(),
            series_title: (savedProg.titleEn || "ETERNAL CIVIL ACADEMY TEST SERIES").trim(),
            subject: (t.syllabus || t.titleEn || "General Studies-I").trim(),
            titleEn: t.titleEn.trim() || `Test ${t.testNumber}`,
            series: (t.bookletSeries || "A").trim(),
            time: timeLabel,
            marks: String(t.maxMarks || 150),
            durationMinutes: t.durationMinutes || 120,
            negativeFraction: t.negativeFraction || "1/3",
            negativeMarks: t.negativeMarks !== undefined ? t.negativeMarks : 0.33,
            priceInr: savedProg.priceInr || 0,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCardMsg(t.id, "error", `PDF rebuild queue failed: ${data?.error || res.status}`);
        return;
      }
      const msg = data.message || "Saved! Rebuilding 3 Ditto PDFs with your updated details (~60-90s)...";
      updateTest(t.id, { pdfBuildStatus: "queued", pdfBuildJobId: data.jobId, pdfBuildMessage: msg });
      setCardMsg(t.id, "ok", msg);
      await loadAll(savedProg.id);
    } catch (e: any) {
      setCardMsg(t.id, "error", `Network error: ${e?.message || "request failed"}`);
    } finally {
      setBuildingTestId("");
    }
  };

  const handleSaveProgram = async () => {
    if (!editing.titleEn.trim()) {
      setStatusMsg("Please enter Test Series Title (English).");
      return;
    }
    const token = await getFreshAdminAccessToken();
    if (!token) {
      setStatusMsg("Admin session expired. Please sign in again.");
      return;
    }
    setBusy(true);
    setStatusMsg("Saving Test Series Program & Schedule...");
    try {
      const payload: TestSeriesProgram = {
        ...editing,
        titleHi: editing.titleHi?.trim() || editing.titleEn.trim(),
        tests: editing.tests.map((t) => ({ ...t, titleHi: t.titleEn, storageMode: "github" as const })),
        highlights: highlightsText
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean),
      };
      const r = await fetch("/api/test-series-programs", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "save_program", program: payload }),
      });
      const d = await r.json();
      if (!r.ok || !d?.ok) {
        setStatusMsg(`Save failed: ${d?.error || r.status}`);
        return;
      }
      setStatusMsg(`Saved "${d.program.titleEn}" (${d.program.tests.length} scheduled tests) live on /test-series!`);
      setEditing(d.program);
      await loadAll(d.program.id);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProgram = async (id: string) => {
    const token = await getFreshAdminAccessToken();
    if (!token) return;
    if (!window.confirm("Delete this entire Test Series Program?")) return;
    await fetch("/api/test-series-programs", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: "delete_program", id }),
    });
    if (editing.id === id) {
      const fresh = emptyProgram();
      setEditing(fresh);
      setHighlightsText(fresh.highlights.join("\n"));
    }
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
    setExpandedTestId(created.id);
  };

  const removeTestRow = (testId: string) => {
    setEditing((prev) => ({
      ...prev,
      tests: prev.tests.filter((t) => t.id !== testId),
    }));
  };

  const startNewProgram = () => {
    const fresh = emptyProgram();
    setShowSeriesForm(true);
    setExpandedTestId("");
    setEditing(fresh);
    setHighlightsText(fresh.highlights.join("\n"));
    setStatusMsg("");
  };

  return (
    <div className="bg-white rounded-2xl border-2 border-[#0B1B3D]/15 shadow-sm p-5 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <span className="inline-block bg-red-50 text-[#E60000] text-[11px] font-extrabold px-2.5 py-0.5 rounded-full uppercase">
            Pro Test Series Builder (Schedule + Lock/Unlock + Private/GitHub PDF)
          </span>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1B3D] mt-1">
            Paid & Scheduled Test Series Manager
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Create institute-style Test Series with Intro, Date-Wise Auto-Unlock Schedule, Free Demo vs Locked Paid toggle, Direct UPI/Custom Payment, and Private or GitHub PDF storage.
          </p>
        </div>
        <button
          type="button"
          onClick={startNewProgram}
          className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition"
        >
          <Plus className="w-4 h-4" /> Create New Test Series
        </button>
      </div>

      {statusMsg && (
        <div className="bg-blue-50 border border-blue-200 text-[#0B1B3D] text-xs font-bold px-4 py-2.5 rounded-xl">
          {statusMsg}
        </div>
      )}

      {/* Existing Test Series Selector */}
      {programs.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-extrabold text-slate-700 uppercase">
            Published Test Series ({programs.length}) — Click Edit to Manage Tests & Lock/Unlock
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {programs.map((p) => (
              <div
                key={p.id}
                className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${
                  editing.id === p.id ? "border-[#E60000] bg-red-50/30" : "border-slate-200 bg-slate-50/60"
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#0B1B3D] truncate">{p.titleEn}</div>
                  <div className="text-[11px] text-slate-600 font-semibold mt-0.5">
                    {p.examTag} • ₹{p.priceInr} • {p.tests.length} Tests ({p.tests.filter((t) => t.isDemoFree).length} Free Demo)
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(p);
                      setHighlightsText((p.highlights || []).join("\n"));
                      setShowSeriesForm(false);
                      setExpandedTestId("");
                      setStatusMsg(`Opened "${p.titleEn}" — manage or edit any test below, or click "+ Add Scheduled Test" for Test #${(p.tests?.length || 0) + 1}.`);
                    }}
                    className="inline-flex items-center gap-1 bg-[#0B1B3D] hover:bg-slate-800 text-white text-[11px] font-extrabold px-3 py-1.5 rounded-lg shadow-xs"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Open &amp; Edit Tests
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteProgram(p.id)}
                    className="inline-flex items-center gap-1 bg-red-50 border border-red-200 hover:bg-red-100 text-[#E60000] text-[11px] font-extrabold px-2 py-1.5 rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Series Header & Collapsible Details Toggle */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wide text-slate-500">
              {editing.id ? "Currently Editing Test Series" : "Creating New Test Series"}
            </div>
            <div className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
              {editing.titleEn || "Untitled Test Series (Enter Name Below)"}
              {editing.id && (
                <span className="ml-2 text-xs font-bold text-slate-600">
                  • ₹{editing.priceInr} • {editing.tests.length} Test(s)
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowSeriesForm((v) => !v)}
            className="inline-flex items-center gap-1.5 bg-white border border-slate-300 hover:border-[#0B1B3D] text-[#0B1B3D] text-xs font-extrabold px-3 py-1.5 rounded-xl"
          >
            <Edit3 className="w-3.5 h-3.5" />
            {showSeriesForm ? "Hide Series Info / Banner" : "Edit Series Info / Banner / Price"}
          </button>
        </div>

        {showSeriesForm && (
          <div className="space-y-4 pt-2 border-t border-slate-200">
      {/* Series Basic Details Form */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-2xl p-4">
        <div>
          <label className="block text-xs font-extrabold text-slate-700 mb-1">Test Series Name (English)</label>
          <input
            type="text"
            value={editing.titleEn}
            onChange={(e) => setEditing({ ...editing, titleEn: e.target.value })}
            placeholder="e.g., UPPSC PCS Prelims 2026 — Comprehensive Test Series (25 Tests)"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-[#0B1B3D]"
          />
        </div>
        <div>
          <label className="block text-xs font-extrabold text-slate-700 mb-1">Test Series Name (हिन्दी)</label>
          <input
            type="text"
            value={editing.titleHi}
            onChange={(e) => setEditing({ ...editing, titleHi: e.target.value })}
            placeholder="उदा., UPPSC PCS प्रीलिम्स 2026 — संपूर्ण टेस्ट सीरीज़ (25 टेस्ट)"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-xs font-extrabold text-slate-700 mb-1">Exam Tag</label>
            <input
              type="text"
              value={editing.examTag}
              onChange={(e) => setEditing({ ...editing, examTag: e.target.value })}
              placeholder="UPPSC / UPSC"
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold text-slate-700 mb-1">Price (₹)</label>
            <input
              type="number"
              min={0}
              value={editing.priceInr}
              onChange={(e) => setEditing({ ...editing, priceInr: Number(e.target.value) })}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-[#E60000]"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold text-slate-700 mb-1">MRP Strike (₹)</label>
            <input
              type="number"
              min={0}
              value={editing.originalPriceInr || 0}
              onChange={(e) => setEditing({ ...editing, originalPriceInr: Number(e.target.value) || undefined })}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-extrabold text-slate-700 mb-1">
            Direct Payment Link (Optional — leave blank to use built-in Instant UPI QR + UTR Unlock)
          </label>
          <input
            type="url"
            value={editing.customPaymentUrl || ""}
            onChange={(e) => setEditing({ ...editing, customPaymentUrl: e.target.value })}
            placeholder="Leave blank for built-in UPI Instant Unlock, or paste Razorpay/Cosmofeed URL"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs font-extrabold text-slate-700 mb-1">Front Page Intro / Overview (English)</label>
          <textarea
            rows={3}
            value={editing.introEn}
            onChange={(e) => setEditing({ ...editing, introEn: e.target.value })}
            placeholder="Write a crisp institute-style overview shown on the main Test Series card and inside the series page..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-xs font-extrabold text-slate-700 mb-1">Front Page Intro / Overview (हिन्दी)</label>
          <textarea
            rows={3}
            value={editing.introHi}
            onChange={(e) => setEditing({ ...editing, introHi: e.target.value })}
            placeholder="टेस्ट सीरीज़ का परिचय लिखें जो फ्रंट कार्ड और अंदर दोनों जगह दिखेगा..."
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

        {/* 16:9 Cover Banner Upload + Preview */}
        <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-extrabold text-[#0B1B3D]">
              Test Series Cover Banner (16:9 Recommended — e.g. 1280×720 JPG/PNG/WebP)
            </label>
            <label className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {uploadingKey === "banner" ? "Uploading Banner..." : "Upload 16:9 Banner Image"}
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
                }}
              />
            </label>
          </div>
          <input
            type="url"
            value={editing.bannerUrl || ""}
            onChange={(e) => setEditing({ ...editing, bannerUrl: e.target.value })}
            placeholder="Or paste any 16:9 banner image URL directly..."
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
          />
          {editing.bannerUrl && (
            <div className="relative w-full max-w-md aspect-video rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
              <img src={editing.bannerUrl} alt="Banner Preview" className="w-full h-full object-cover" />
            </div>
          )}
        </div>

        {/* Schedule PDF Upload with Private vs GitHub Choice */}
        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-xs font-extrabold text-[#0B1B3D] flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#E60000]" /> Complete Schedule PDF (Optional)
            </label>
            <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-[10px] font-extrabold">
              <button
                type="button"
                onClick={() => setEditing({ ...editing, scheduleStorage: "github" })}
                className={`px-2 py-1 ${
                  (editing.scheduleStorage || "github") === "github" ? "bg-[#0B1B3D] text-white" : "bg-slate-50 text-slate-600"
                }`}
              >
                🌐 GitHub
              </button>
              <button
                type="button"
                onClick={() => setEditing({ ...editing, scheduleStorage: "private" })}
                className={`px-2 py-1 ${
                  editing.scheduleStorage === "private" ? "bg-[#E60000] text-white" : "bg-slate-50 text-slate-600"
                }`}
              >
                🔒 Private
              </button>
            </div>
          </div>
          <label className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-bold px-3 py-1.5 rounded-lg cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            {uploadingKey === "schedule" ? "Uploading..." : "Upload Schedule PDF"}
            <input
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  uploadPdfFile(f, editing.scheduleStorage || "github", "schedule", (url) =>
                    setEditing((prev) => ({ ...prev, schedulePdfUrl: url }))
                  );
                }
              }}
            />
          </label>
          {editing.schedulePdfUrl && (
            <div className="text-[11px] text-emerald-700 font-bold truncate">
              ✓ Attached ({editing.schedulePdfUrl.startsWith("private://") ? "Private 🔒" : "GitHub 🌐"})
            </div>
          )}
        </div>
      </div>

          </div>
        )}
      </div>

      {/* Scheduled Tests List inside this Series */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
              Date-Wise Scheduled Tests ({editing.tests.length})
            </h3>
            <p className="text-[11px] text-slate-600">
              Upload English .txt + Hindi .txt to auto-generate 100% Ditto Question Paper, Hindi Solution, English Solution (GitHub) & Live CBT — Zero AI.
            </p>
          </div>
          <button
            type="button"
            onClick={addTestRow}
            className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition"
          >
            <Plus className="w-4 h-4" /> Add Scheduled Test
          </button>
        </div>

        {editing.tests.length === 0 && (
          <div className="text-center py-8 bg-slate-50 border border-dashed border-slate-300 rounded-2xl text-xs font-bold text-slate-500">
            No tests added yet. Click &quot;Add Scheduled Test&quot; to build your date-wise Test Series calendar (you can add all tests in advance or upload as dates approach).
          </div>
        )}

        <div className="space-y-4">
          {editing.tests.map((t) => {
            const cMsg = cardMsgMap[t.id];
            const isReady = t.pdfBuildStatus === "ready" || Boolean(t.questionPdfEnUrl && t.solutionPdfHiUrl && t.solutionPdfEnUrl);
            const isQueued = t.pdfBuildStatus === "queued" || t.pdfBuildStatus === "building";
            const isExpanded = expandedTestId === t.id;
            return (
              <div key={t.id} className={`rounded-2xl border bg-white p-4 shadow-xs space-y-3 transition ${isExpanded ? "border-[#0B1B3D]/40 ring-1 ring-[#0B1B3D]/10" : "border-slate-200"}`}>
                {/* Clear 1-Line Test Summary Row (Test #1, Title, Subject, Unlock Date, Status, Edit/Save/Delete) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="bg-[#0B1B3D] text-white text-xs font-extrabold px-2.5 py-1 rounded-lg shrink-0">
                      Test #{t.testNumber}
                    </span>
                    <span className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate max-w-[220px] sm:max-w-xs">
                      {t.titleEn || `Test ${t.testNumber}`}
                    </span>
                    {t.syllabus && (
                      <span className="text-[11px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md truncate max-w-[180px]">
                        {t.syllabus}
                      </span>
                    )}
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
                      {t.isDemoFree ? "FREE DEMO" : "LOCKED (Paid)"}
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
                      className="inline-flex items-center gap-1 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-[11px] font-extrabold px-2.5 py-1 rounded-lg transition"
                    >
                      <Edit3 className="w-3 h-3" /> {isExpanded ? "Close" : "Edit Test"}
                    </button>
                    <button
                      type="button"
                      disabled={busy || buildingTestId === t.id}
                      onClick={() => (t.linkedSmartQuizSlug ? handleSaveAndRebuildPdfs(t) : handleSaveProgram())}
                      className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-extrabold px-2.5 py-1 rounded-lg transition"
                    >
                      <Save className="w-3 h-3" /> {t.linkedSmartQuizSlug ? "Save & Update PDFs" : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTestRow(t.id)}
                      className="text-red-600 hover:bg-red-50 p-1.5 rounded-lg"
                      title="Remove test"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="space-y-3 pt-1">
                {/* Clean Bot-Style Primary Row: Title (English Only) + Subject + Schedule Date */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Test Title (English)
                    </label>
                    <input
                      type="text"
                      value={t.titleEn}
                      onChange={(e) => updateTest(t.id, { titleEn: e.target.value, titleHi: e.target.value })}
                      placeholder="e.g., Full Length Test 1 — Indian Geography"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Subject (PDF Cover)
                    </label>
                    <input
                      type="text"
                      value={t.syllabus}
                      onChange={(e) => updateTest(t.id, { syllabus: e.target.value })}
                      placeholder="e.g., General Studies-I / Indian Polity"
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Scheduled Open Date &amp; Time (IST)
                    </label>
                    <input
                      type="datetime-local"
                      value={isoToIstInput(t.scheduledAtIso)}
                      onChange={(e) => updateTest(t.id, { scheduledAtIso: istInputToIso(e.target.value) })}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-[#0B1B3D]"
                    />
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      Auto-opens: {formatIstDateTime(t.scheduledAtIso)}
                    </div>
                  </div>
                </div>

                {/* Clean Bot-Style Meta + 2-File .TXT Upload Box */}
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-3">
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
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
                      <label className="block text-[10px] font-bold text-indigo-950 mb-0.5">
                        Series
                      </label>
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
                        Max Marks (पूर्णांक)
                      </label>
                      <input
                        type="number"
                        value={t.maxMarks ?? 150}
                        onChange={(e) => updateTest(t.id, { maxMarks: Number(e.target.value) || 150 })}
                        className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                      />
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
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-indigo-950 mb-0.5">
                        Negative Marking
                      </label>
                      <select
                        value={t.negativeFraction || (t.negativeMarks === 0 ? "none" : t.negativeMarks === 0.25 ? "1/4" : "1/3")}
                        onChange={(e) => {
                          const frac = e.target.value as "1/3" | "1/4" | "none";
                          const qCnt = Math.max(1, Number(t.totalQuestions) || 150);
                          const pos = (Number(t.maxMarks) || qCnt) / qCnt;
                          const neg = frac === "none" ? 0 : frac === "1/4" ? Number((pos / 4).toFixed(4)) : Number((pos / 3).toFixed(4));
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
                          const frac = t.negativeFraction || (t.negativeMarks === 0 ? "none" : t.negativeMarks === 0.25 ? "1/4" : "1/3");
                          const neg = frac === "none" ? 0 : frac === "1/4" ? pos / 4 : pos / 3;
                          return `+${pos.toFixed(2)} / -${neg.toFixed(2)} per Q (${qCnt} Qs)`;
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* Upload 2 .txt files + Generate Button */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 items-center">
                    <label className="flex items-center justify-between gap-2 rounded-lg border-2 border-dashed border-indigo-300 bg-white px-3 py-2 text-xs font-extrabold text-indigo-950 cursor-pointer hover:border-indigo-600 transition">
                      <span className="truncate">
                        {txtFilesMap[t.id]?.en ? `✓ EN: ${txtFilesMap[t.id]?.en?.name}` : "1. Upload English .txt"}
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

                    <label className="flex items-center justify-between gap-2 rounded-lg border-2 border-dashed border-indigo-300 bg-white px-3 py-2 text-xs font-extrabold text-indigo-950 cursor-pointer hover:border-indigo-600 transition">
                      <span className="truncate">
                        {txtFilesMap[t.id]?.hi ? `✓ HI: ${txtFilesMap[t.id]?.hi?.name}` : "2. Upload Hindi .txt"}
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

                    <button
                      type="button"
                      disabled={buildingTestId === t.id}
                      onClick={() => handleBuildDittoFromTxt(t)}
                      className="rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-extrabold px-4 py-2.5 shadow-sm transition"
                    >
                      {buildingTestId === t.id ? "Starting Build..." : "Generate 3 Ditto PDFs + Live CBT"}
                    </button>
                  </div>

                  {/* Inline Status / Error Feedback (Right inside the test card!) */}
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

                  {/* Ready Outputs Strip */}
                  {(t.questionPdfEnUrl || t.solutionPdfHiUrl || t.solutionPdfEnUrl || t.linkedSmartQuizSlug) && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-extrabold">
                      {t.questionPdfEnUrl && (
                        <a
                          href={t.questionPdfEnUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg hover:bg-emerald-100"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Question Paper PDF
                        </a>
                      )}
                      {t.solutionPdfHiUrl && (
                        <a
                          href={t.solutionPdfHiUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-lg hover:bg-emerald-100"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Hindi Solution PDF
                        </a>
                      )}
                      {t.solutionPdfEnUrl && (
                        <a
                          href={t.solutionPdfEnUrl}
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

                {/* Hidden Advanced Manual PDF Override (collapsed by default so zero clutter) */}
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
                          <span className="truncate">
                            {uploadingKey === upKey ? "Uploading..." : curUrl ? `✓ ${label}` : label}
                          </span>
                          <input
                            type="file"
                            accept="application/pdf"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) {
                                uploadPdfFile(f, "github", upKey, (url) => updateTest(t.id, { [field]: url }));
                              }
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
        </div>
      </div>

      {/* Save Button */}
      <div className="flex justify-end pt-3 border-t border-slate-200">
        <button
          type="button"
          disabled={busy}
          onClick={handleSaveProgram}
          className="inline-flex items-center gap-2 bg-[#0B1B3D] hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-extrabold px-6 py-3 rounded-xl shadow transition"
        >
          <Save className="w-4 h-4" />
          {busy ? "Saving..." : "Save & Publish Test Series Live"}
        </button>
      </div>
    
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
    </div>
  );
}
