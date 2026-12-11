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
import { getAdminAccessToken } from "@/lib/adminTokenHelper";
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

function emptyTest(nextNum: number): ScheduledSeriesTest {
  return {
    id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    testNumber: nextNum,
    titleEn: `Test ${nextNum} — `,
    titleHi: `टेस्ट ${nextNum} — `,
    syllabus: "",
    scheduledAtIso: new Date().toISOString(),
    isDemoFree: nextNum === 1,
    manualOverride: "auto",
    storageMode: "github",
    durationMinutes: 120,
    totalQuestions: 100,
    linkedSmartQuizSlug: "",
  };
}

function isoToIstInput(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  // Shift to IST (+05:30) for datetime-local input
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
  const [buildingTestId, setBuildingTestId] = useState("");

  const handleBuildDittoFromTxt = async (t: ScheduledSeriesTest) => {
    const pair = txtFilesMap[t.id] || {};
    if (!pair.en && !pair.hi) {
      setStatusMsg("Please select both English .txt and Hindi .txt files first.");
      return;
    }
    const token = getAdminAccessToken();
    if (!token) {
      setStatusMsg("Admin session expired. Please sign in again.");
      return;
    }
    setBuildingTestId(t.id);
    setStatusMsg("Saving test & queuing 100% Ditto PDF + Live CBT build on GitHub Actions (Zero AI)...");
    try {
      // Ensure program & test are saved in DB first so worker can attach URLs cleanly
      const saveRes = await fetch("/api/test-series-programs", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: "save_program",
          program: {
            ...editing,
            highlights: highlightsText.split("\n").map((x) => x.trim()).filter(Boolean),
          },
        }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok || !saveData?.program) {
        setStatusMsg(`Save before build failed: ${saveData?.error || saveRes.status}`);
        return;
      }
      const savedProg: TestSeriesProgram = saveData.program;
      setEditing(savedProg);

      const englishTxt = pair.en ? await pair.en.text() : "";
      const hindiTxt = pair.hi ? await pair.hi.text() : "";
      const hrs = Math.max(1, Math.round(((t.durationMinutes || 120) / 60) * 10) / 10);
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
            code: (t.testCode || `ECA-T${String(t.testNumber).padStart(2, "0")}`).trim(),
            series_title: (savedProg.titleEn || "ETERNAL CIVIL ACADEMY TEST SERIES").trim(),
            subject: (t.titleEn || "General Studies").trim(),
            titleEn: t.titleEn,
            titleHi: t.titleHi || t.titleEn,
            series: (t.bookletSeries || "A").trim(),
            time: timeLabel,
            marks: String(t.maxMarks || t.totalQuestions || 150),
            durationMinutes: t.durationMinutes || 120,
            negativeMarks: t.negativeMarks !== undefined ? t.negativeMarks : 0.33,
            priceInr: savedProg.priceInr || 0,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(`Ditto PDF build queue failed: ${data?.error || res.status}`);
        return;
      }
      updateTest(t.id, {
        storageMode: "github",
        pdfBuildStatus: "queued",
        pdfBuildJobId: data.jobId,
        pdfBuildMessage: data.message || "Building 3 Ditto PDFs + Live CBT on GitHub Actions...",
      });
      setStatusMsg(data.message || "Queued! Refresh in ~60-90 seconds to see all 3 Ditto PDFs + Live CBT ready.");
      await loadAll();
    } catch (e: any) {
      setStatusMsg(`Build trigger error: ${e?.message || "network error"}`);
    } finally {
      setBuildingTestId("");
    }
  };

  const loadAll = async () => {
    const token = getAdminAccessToken();
    try {
      const r = await fetch("/api/test-series-programs?admin=1&_t=" + Date.now(), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: "no-store",
      });
      const d = await r.json();
      if (Array.isArray(d?.programs)) setPrograms(d.programs);
    } catch {}
    try {
      const qr = await fetch("/api/smart-quizzes?_t=" + Date.now(), { cache: "no-store" });
      const qd = await qr.json();
      if (Array.isArray(qd?.quizzes)) setSmartQuizzes(qd.quizzes);
    } catch {}
  };

  useEffect(() => {
    loadAll();
  }, []);

  const uploadPdfFile = async (
    file: File,
    storageMode: PdfStorageMode,
    keyLabel: string,
    onDone: (url: string) => void
  ) => {
    const token = getAdminAccessToken();
    if (!token) {
      setStatusMsg("Admin session expired. Please refresh and sign in again.");
      return;
    }
    setUploadingKey(keyLabel);
    setStatusMsg(`Uploading ${file.name} to ${storageMode === "private" ? "Private Protected Storage" : "GitHub Releases"}...`);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("storageMode", storageMode);
      fd.append("fileName", file.name);
      const r = await fetch("/api/test-series-upload", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const d = await r.json();
      if (!r.ok || !d?.url) {
        setStatusMsg(`Upload failed: ${d?.error || r.status}`);
        return;
      }
      onDone(d.url);
      setStatusMsg(`Uploaded to ${storageMode === "private" ? "Private Storage 🔒" : "GitHub Releases 🌐"} successfully!`);
    } catch (e: any) {
      setStatusMsg(`Upload error: ${e?.message || "network error"}`);
    } finally {
      setUploadingKey("");
    }
  };

  const handleSaveProgram = async () => {
    if (!editing.titleEn.trim()) {
      setStatusMsg("Please enter Test Series Title (English).");
      return;
    }
    const token = getAdminAccessToken();
    if (!token) {
      setStatusMsg("Admin session expired. Please sign in again.");
      return;
    }
    setBusy(true);
    setStatusMsg("Saving Test Series Program & Schedule...");
    try {
      const payload: TestSeriesProgram = {
        ...editing,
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
      await loadAll();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProgram = async (id: string) => {
    const token = getAdminAccessToken();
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
    setEditing((prev) => ({
      ...prev,
      tests: [...prev.tests, emptyTest(nextNum)],
    }));
  };

  const removeTestRow = (testId: string) => {
    setEditing((prev) => ({
      ...prev,
      tests: prev.tests.filter((t) => t.id !== testId),
    }));
  };

  const startNewProgram = () => {
    const fresh = emptyProgram();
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
                      setStatusMsg(`Editing: ${p.titleEn}`);
                    }}
                    className="inline-flex items-center gap-1 bg-white border border-slate-300 hover:border-[#0B1B3D] text-[#0B1B3D] text-[11px] font-extrabold px-2.5 py-1.5 rounded-lg"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Edit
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

      {/* Scheduled Tests List inside this Series */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
              Date-Wise Scheduled Tests ({editing.tests.length})
            </h3>
            <p className="text-[11px] text-slate-600">
              Set exact Date & Time (IST) for auto-opening. Toggle any test as <strong>Free Demo</strong> or <strong>Locked (Paid)</strong>, and choose <strong>Private 🔒</strong> or <strong>GitHub 🌐</strong> storage for each test&apos;s PDFs.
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
          {editing.tests.map((t) => (
            <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
              {/* Top Control Row: Test #, Free Demo / Paid Lock Toggle, Schedule Override, Storage Mode, Delete */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="bg-[#0B1B3D] text-white text-xs font-extrabold px-2.5 py-1 rounded-lg">
                    Test #{t.testNumber}
                  </span>

                  {/* Free Demo vs Paid Locked Toggle */}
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
                    {t.isDemoFree ? "FREE DEMO (Unlocked)" : "LOCKED (Paid Only)"}
                  </button>

                  {/* Manual Override */}
                  <select
                    value={t.manualOverride || "auto"}
                    onChange={(e) => updateTest(t.id, { manualOverride: e.target.value as TestManualOverride })}
                    className="rounded-lg border border-slate-300 text-[11px] font-bold px-2 py-1 bg-slate-50 text-slate-700"
                  >
                    <option value="auto">Schedule: Auto-Open on Date</option>
                    <option value="force_locked">Manual: Force Lock</option>
                    <option value="force_unlocked">Manual: Force Unlock Now</option>
                  </select>

                  {/* Storage Mode Selector: Private vs GitHub */}
                  <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden text-[11px] font-extrabold">
                    <button
                      type="button"
                      onClick={() => updateTest(t.id, { storageMode: "github" })}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 ${
                        t.storageMode === "private" ? "bg-[#0B1B3D] text-white" : "bg-white text-slate-600"
                      }`}
                    >
                      <ShieldCheck className="w-3 h-3" /> Private
                    </button>
                    <button
                      type="button"
                      onClick={() => updateTest(t.id, { storageMode: "github" })}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 ${
                        t.storageMode === "github" ? "bg-sky-700 text-white" : "bg-white text-slate-600"
                      }`}
                    >
                      <Globe className="w-3 h-3" /> GitHub
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => removeTestRow(t.id)}
                  className="text-red-600 hover:bg-red-50 p-1.5 rounded-lg"
                  title="Remove test"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Fields */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Test Title (English)</label>
                  <input
                    type="text"
                    value={t.titleEn}
                    onChange={(e) => updateTest(t.id, { titleEn: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Test Title (हिन्दी)</label>
                  <input
                    type="text"
                    value={t.titleHi}
                    onChange={(e) => updateTest(t.id, { titleHi: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Scheduled Open Date & Time (IST)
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

                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Syllabus / Topics Covered (Shown in Schedule)
                  </label>
                  <input
                    type="text"
                    value={t.syllabus}
                    onChange={(e) => updateTest(t.id, { syllabus: e.target.value })}
                    placeholder="e.g., Indian Polity (Laxmikanth Ch 1–20) + Jan–Mar 2026 Current Affairs"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Link Live CBT Quiz (Optional)
                  </label>
                  <select
                    value={t.linkedSmartQuizSlug || ""}
                    onChange={(e) => updateTest(t.id, { linkedSmartQuizSlug: e.target.value || undefined })}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  >
                    <option value="">-- PDF Only (No CBT Linked) --</option>
                    {smartQuizzes.map((sq) => (
                      <option key={sq.slug} value={sq.slug}>
                        {sq.titleEn} ({sq.questions.length} Qs)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 2-File .TXT -> 100% Ditto PDFs + Live CBT (Zero AI, GitHub Storage) */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] font-black text-indigo-950 uppercase tracking-wide">
                    2-File .TXT Auto Builder → 100% Ditto Question Paper + HI/EN Solutions + Live CBT (Zero AI • GitHub)
                  </div>
                  {t.pdfBuildStatus && t.pdfBuildStatus !== "idle" && (
                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                        t.pdfBuildStatus === "ready"
                          ? "bg-emerald-100 text-emerald-800"
                          : t.pdfBuildStatus === "error"
                          ? "bg-red-100 text-red-700"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {t.pdfBuildStatus === "ready"
                        ? "✓ 3 Ditto PDFs + Live CBT Ready"
                        : t.pdfBuildStatus === "error"
                        ? "Build Error"
                        : "Building on GitHub (~60-90s)..."}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-indigo-900 mb-0.5">Test Code (Cover)</label>
                    <input
                      type="text"
                      value={t.testCode || ""}
                      onChange={(e) => updateTest(t.id, { testCode: e.target.value })}
                      placeholder={`ECA-T${String(t.testNumber).padStart(2, "0")}`}
                      className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-indigo-900 mb-0.5">Booklet Series</label>
                    <input
                      type="text"
                      value={t.bookletSeries || "A"}
                      onChange={(e) => updateTest(t.id, { bookletSeries: e.target.value })}
                      placeholder="A"
                      className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-indigo-900 mb-0.5">Max Marks</label>
                    <input
                      type="number"
                      value={t.maxMarks ?? 150}
                      onChange={(e) => updateTest(t.id, { maxMarks: Number(e.target.value) || 150 })}
                      className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-indigo-900 mb-0.5">Negative Marks</label>
                    <input
                      type="number"
                      step="0.01"
                      value={t.negativeMarks ?? 0.33}
                      onChange={(e) => updateTest(t.id, { negativeMarks: Number(e.target.value) })}
                      className="w-full rounded-lg border border-indigo-200 bg-white px-2 py-1 text-xs font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 items-center">
                  <label className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-indigo-300 bg-white px-2.5 py-2 text-[11px] font-bold text-indigo-950 cursor-pointer hover:border-indigo-500">
                    <span className="truncate">
                      {txtFilesMap[t.id]?.en ? `✓ EN: ${txtFilesMap[t.id]?.en?.name}` : "1. Select English .txt"}
                    </span>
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

                  <label className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-indigo-300 bg-white px-2.5 py-2 text-[11px] font-bold text-indigo-950 cursor-pointer hover:border-indigo-500">
                    <span className="truncate">
                      {txtFilesMap[t.id]?.hi ? `✓ HI: ${txtFilesMap[t.id]?.hi?.name}` : "2. Select Hindi .txt"}
                    </span>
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
                    disabled={buildingTestId === t.id || (!txtFilesMap[t.id]?.en && !txtFilesMap[t.id]?.hi)}
                    onClick={() => handleBuildDittoFromTxt(t)}
                    className="rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-[11px] font-extrabold px-3 py-2 transition"
                  >
                    {buildingTestId === t.id ? "Queuing Build..." : "Generate 3 Ditto PDFs + Live CBT"}
                  </button>
                </div>

                {t.pdfBuildMessage && (
                  <div className="text-[10px] font-semibold text-indigo-900 flex items-center justify-between gap-2">
                    <span>{t.pdfBuildMessage}</span>
                    <button
                      type="button"
                      onClick={() => loadAll()}
                      className="underline font-extrabold text-indigo-700 shrink-0"
                    >
                      Refresh Status
                    </button>
                  </div>
                )}
              </div>

              {/* 4 PDF Upload Slots (Private or GitHub depending on toggle) */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-1">
                {(
                  [
                    ["questionPdfEnUrl", "Question PDF (EN)"],
                    ["questionPdfHiUrl", "प्रश्न-पत्र PDF (HI)"],
                    ["solutionPdfEnUrl", "Solution PDF (EN)"],
                    ["solutionPdfHiUrl", "व्याख्या PDF (HI)"],
                  ] as const
                ).map(([field, label]) => {
                  const curUrl = t[field];
                  const upKey = `${t.id}-${field}`;
                  return (
                    <label
                      key={field}
                      className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-extrabold cursor-pointer transition text-center ${
                        curUrl
                          ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                          : "bg-slate-50 border-dashed border-slate-300 text-slate-700 hover:border-[#0B1B3D]"
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {curUrl ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <FileText className="w-3.5 h-3.5" />}
                        {uploadingKey === upKey ? "Uploading..." : label}
                      </span>
                      <span className="text-[10px] font-semibold opacity-75">
                        {curUrl
                          ? curUrl.startsWith("private://")
                            ? "🔒 Private Stored"
                            : "🌐 GitHub Stored"
                          : `Upload (${t.storageMode === "private" ? "🔒 Private" : "🌐 GitHub"})`}
                      </span>
                      <input
                        type="file"
                        accept="application/pdf"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            uploadPdfFile(f, t.storageMode, upKey, (url) => updateTest(t.id, { [field]: url }));
                          }
                        }}
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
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
    </div>
  );
}
