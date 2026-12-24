"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  BarChart3,
  Plus,
  Copy,
  Check,
  Trash2,
  Download,
  RefreshCw,
  Edit3,
  Save,
  X,
  Users,
  ExternalLink,
} from "lucide-react";
import { getFreshAdminAuthHeaders } from "@/lib/adminTokenHelper";
import type {
  CutoffExamConfig,
  CutoffSubmission,
  ExamPredictionResult,
  HistoricalYearCutoff,
} from "@/lib/cutoffPredictorEngine";

interface AdminExamItem extends CutoffExamConfig {
  submissionCount: number;
}

const EMPTY_HISTORY_ROW: HistoricalYearCutoff = {
  year: 2025,
  vacancies: 300,
  gen: 100,
  ews: 95,
  obc: 97,
  sc: 86,
  st: 78,
  female: 94,
};

function buildBlankExam(): CutoffExamConfig {
  return {
    slug: "",
    name: "",
    shortName: "",
    examYear: new Date().getFullYear(),
    conductingBody: "UPPSC",
    maxMarks: 200,
    totalQuestions: 150,
    marksPerQuestion: 1.3333,
    negativeMarksPerWrong: 0.4444,
    currentVacancies: 300,
    prevYearVacancies: 250,
    expertDifficulty: 3.2,
    active: true,
    isDefault: false,
    notes: "",
    historicalCutoffs: [{ ...EMPTY_HISTORY_ROW }],
  };
}

export default function AdminCutOffPredictorManager() {
  const [exams, setExams] = useState<AdminExamItem[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [prediction, setPrediction] = useState<ExamPredictionResult | null>(null);
  const [submissions, setSubmissions] = useState<CutoffSubmission[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [copiedSlug, setCopiedSlug] = useState<string>("");

  // Add / Edit Exam Modal Form State
  const [editingExam, setEditingExam] = useState<CutoffExamConfig | null>(null);
  const [savingExam, setSavingExam] = useState<boolean>(false);

  const loadAdminData = useCallback(async (slug?: string) => {
    setLoading(true);
    setStatusMsg("");
    try {
      const headers = await getFreshAdminAuthHeaders();
      const qs = slug
        ? `?admin=1&exam=${encodeURIComponent(slug)}`
        : "?admin=1";
      const res = await fetch(`/api/cutoff-predictor${qs}`, {
        headers,
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to load");
      setExams(Array.isArray(data.exams) ? data.exams : []);
      setPrediction(data.prediction || null);
      setSubmissions(Array.isArray(data.submissions) ? data.submissions : []);
      if (data.selectedExam?.slug) {
        setSelectedSlug(data.selectedExam.slug);
      }
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : "Could not load admin data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExam) return;
    setSavingExam(true);
    setStatusMsg("");
    try {
      const headers = await getFreshAdminAuthHeaders();
      const res = await fetch("/api/cutoff-predictor", {
        method: "PUT",
        headers,
        body: JSON.stringify(editingExam),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Save failed");
      setEditingExam(null);
      setStatusMsg(`Saved exam: ${data.exam?.name}`);
      await loadAdminData(data.exam?.slug);
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to save exam");
    } finally {
      setSavingExam(false);
    }
  };

  const handleDeleteSubmission = async (submissionId: string) => {
    if (!selectedSlug) return;
    try {
      const headers = await getFreshAdminAuthHeaders();
      const res = await fetch(
        `/api/cutoff-predictor?exam=${encodeURIComponent(selectedSlug)}&submissionId=${encodeURIComponent(submissionId)}`,
        { method: "DELETE", headers }
      );
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d?.error || "Delete failed");
      }
      await loadAdminData(selectedSlug);
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to delete entry");
    }
  };

  const handleDeleteCustomExam = async (slug: string) => {
    if (!window.confirm("Delete this custom exam from the Cut-Off Predictor?")) return;
    try {
      const headers = await getFreshAdminAuthHeaders();
      const res = await fetch(
        `/api/cutoff-predictor?exam=${encodeURIComponent(slug)}&deleteExam=1`,
        { method: "DELETE", headers }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Delete failed");
      setStatusMsg("Custom exam deleted.");
      await loadAdminData();
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to delete exam");
    }
  };

  const copyFormLink = async (exam: AdminExamItem, withPromoText = false) => {
    const url = `https://www.eternalcivilacademy.com/student-hub/cut-off-predictor?exam=${exam.slug}`;
    const payload = withPromoText
      ? `📊 ${exam.name} — Live AI Cut-Off Predictor\n\nअपना नाम, कैटेगरी और मार्क्स यहाँ भरें और तुरंत जानें अपनी कैटेगरी की सटीक संभावित कट-ऑफ़ और सेफ़ ज़ोन:\n👉 ${url}\n\n— ETERNAL CIVIL ACADEMY`
      : url;
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedSlug(withPromoText ? `${exam.slug}_promo` : exam.slug);
      setTimeout(() => setCopiedSlug(""), 2200);
    } catch {}
  };

  const exportCsv = () => {
    if (submissions.length === 0) return;
    const headers = ["Name", "Category", "SubCategory", "Marks", "Mobile", "Difficulty(1-5)", "SubmittedAt"];
    const rows = submissions.map((s) => [
      `"${(s.name || "").replace(/"/g, '""')}"`,
      s.category,
      s.subCategory,
      s.marks,
      s.phone || "",
      s.difficultyRating || "",
      s.submittedAt,
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `cutoff-submissions-${selectedSlug}.csv`;
    link.click();
  };

  const updateHistoryRow = (
    index: number,
    field: keyof HistoricalYearCutoff,
    rawVal: string
  ) => {
    if (!editingExam) return;
    const num = rawVal === "" ? undefined : Number(rawVal);
    const next = editingExam.historicalCutoffs.map((row, i) =>
      i === index ? { ...row, [field]: num } : row
    );
    setEditingExam({ ...editingExam, historicalCutoffs: next });
  };

  return (
    <section className="mt-8 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#E60000]" />
            <h2 className="text-lg font-extrabold text-[#0B1B3D]">
              AI Cut-Off Predictor Manager (Default + Custom Exams)
            </h2>
          </div>
          <p className="text-xs text-slate-600 mt-0.5">
            डिफ़ॉल्ट या नया एग्जाम जोड़ें, Telegram/WhatsApp पर फ़ॉर्म लिंक शेयर करें, और छात्रों के लाइव अंक व कट-ऑफ़ देखें।
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setEditingExam(buildBlankExam())}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E60000] hover:bg-[#c80000] text-white text-xs font-extrabold transition"
          >
            <Plus className="w-4 h-4" /> Add New Exam
          </button>
          <button
            type="button"
            onClick={() => loadAdminData(selectedSlug)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-bold transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="mt-3 rounded-xl bg-blue-50 border border-blue-200 px-3.5 py-2 text-xs font-bold text-blue-900">
          {statusMsg}
        </div>
      )}

      {/* Add / Edit Exam Inline Form */}
      {editingExam && (
        <form
          onSubmit={handleSaveExam}
          className="mt-5 rounded-2xl border-2 border-[#0B1B3D]/20 bg-slate-50 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[#0B1B3D]">
              {editingExam.slug ? `Edit Exam: ${editingExam.name || editingExam.slug}` : "Create New Exam Survey"}
            </h3>
            <button
              type="button"
              onClick={() => setEditingExam(null)}
              className="p-1 rounded-lg hover:bg-slate-200 text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
                Exam Full Name *
              </label>
              <input
                type="text"
                required
                value={editingExam.name}
                onChange={(e) => setEditingExam({ ...editingExam, name: e.target.value })}
                placeholder="e.g. UPPSC PCS Prelims 2026 (GS Paper-I)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
                Short Name
              </label>
              <input
                type="text"
                value={editingExam.shortName}
                onChange={(e) => setEditingExam({ ...editingExam, shortName: e.target.value })}
                placeholder="e.g. UPPSC PCS 2026"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
                Commission / Body
              </label>
              <input
                type="text"
                value={editingExam.conductingBody}
                onChange={(e) => setEditingExam({ ...editingExam, conductingBody: e.target.value })}
                placeholder="UPSC / UPPSC / BPSC"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
                Max Marks
              </label>
              <input
                type="number"
                required
                value={editingExam.maxMarks}
                onChange={(e) => setEditingExam({ ...editingExam, maxMarks: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
                Total Questions
              </label>
              <input
                type="number"
                value={editingExam.totalQuestions}
                onChange={(e) =>
                  setEditingExam({ ...editingExam, totalQuestions: Number(e.target.value) })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
                Marks / Correct Q
              </label>
              <input
                type="number"
                step="0.0001"
                value={editingExam.marksPerQuestion}
                onChange={(e) =>
                  setEditingExam({ ...editingExam, marksPerQuestion: Number(e.target.value) })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
                Negative / Wrong Q
              </label>
              <input
                type="number"
                step="0.0001"
                value={editingExam.negativeMarksPerWrong}
                onChange={(e) =>
                  setEditingExam({
                    ...editingExam,
                    negativeMarksPerWrong: Number(e.target.value),
                  })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
                Current Vacancies
              </label>
              <input
                type="number"
                value={editingExam.currentVacancies}
                onChange={(e) =>
                  setEditingExam({ ...editingExam, currentVacancies: Number(e.target.value) })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
                Prev Year Vacancies
              </label>
              <input
                type="number"
                value={editingExam.prevYearVacancies}
                onChange={(e) =>
                  setEditingExam({ ...editingExam, prevYearVacancies: Number(e.target.value) })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
                Expert Paper Difficulty (1–5)
              </label>
              <input
                type="number"
                step="0.1"
                min={1}
                max={5}
                value={editingExam.expertDifficulty}
                onChange={(e) =>
                  setEditingExam({ ...editingExam, expertDifficulty: Number(e.target.value) })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>
            <div className="flex items-end">
              <label className="inline-flex items-center gap-2 text-xs font-extrabold text-[#0B1B3D] pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingExam.active}
                  onChange={(e) => setEditingExam({ ...editingExam, active: e.target.checked })}
                  className="rounded"
                />
                Active (Live for Students)
              </label>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-extrabold text-[#0B1B3D] mb-1">
              Exam Note (Shown below dropdown)
            </label>
            <input
              type="text"
              value={editingExam.notes || ""}
              onChange={(e) => setEditingExam({ ...editingExam, notes: e.target.value })}
              placeholder="e.g. GS Paper-I 150 Qs / 200 Marks with 1/3rd negative marking."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
            />
          </div>

          {/* Historical Cut-Off Rows */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold text-[#0B1B3D]">
                Previous Years Official Cut-Offs (जितने ज़्यादा साल डालेंगे, प्रेडिक्शन उतना सटीक होगा)
              </label>
              <button
                type="button"
                onClick={() =>
                  setEditingExam({
                    ...editingExam,
                    historicalCutoffs: [
                      ...editingExam.historicalCutoffs,
                      { ...EMPTY_HISTORY_ROW, year: new Date().getFullYear() - 1 },
                    ],
                  })
                }
                className="text-[11px] font-extrabold text-[#E60000] hover:underline"
              >
                + Add Year Row
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="text-[10px] uppercase text-slate-600 text-left">
                    <th className="p-1">Year</th>
                    <th className="p-1">Seats</th>
                    <th className="p-1">GEN*</th>
                    <th className="p-1">EWS</th>
                    <th className="p-1">OBC</th>
                    <th className="p-1">SC</th>
                    <th className="p-1">ST</th>
                    <th className="p-1">Female</th>
                    <th className="p-1"></th>
                  </tr>
                </thead>
                <tbody>
                  {editingExam.historicalCutoffs.map((row, idx) => (
                    <tr key={idx}>
                      {(["year", "vacancies", "gen", "ews", "obc", "sc", "st", "female"] as const).map(
                        (field) => (
                          <td key={field} className="p-1">
                            <input
                              type="number"
                              step="0.01"
                              value={row[field] ?? ""}
                              onChange={(e) => updateHistoryRow(idx, field, e.target.value)}
                              className="w-16 rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
                            />
                          </td>
                        )
                      )}
                      <td className="p-1">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingExam({
                              ...editingExam,
                              historicalCutoffs: editingExam.historicalCutoffs.filter(
                                (_, i) => i !== idx
                              ),
                            })
                          }
                          className="text-rose-600 hover:text-rose-800 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingExam(null)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingExam}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold"
            >
              <Save className="w-3.5 h-3.5" />
              {savingExam ? "Saving..." : "Save Exam Config"}
            </button>
          </div>
        </form>
      )}

      {/* Exams Cards Grid */}
      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {exams.map((ex) => {
          const isSelected = ex.slug === selectedSlug;
          return (
            <div
              key={ex.slug}
              className={`rounded-xl border p-3.5 transition ${
                isSelected
                  ? "border-[#0B1B3D] bg-slate-50 shadow-sm"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => loadAdminData(ex.slug)}
                  className="text-left min-w-0 flex-1"
                >
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-slate-100 text-[#0B1B3D]">
                      {ex.conductingBody}
                    </span>
                    <span
                      className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded ${
                        ex.active
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {ex.active ? "Active" : "Paused"}
                    </span>
                    {ex.isDefault && (
                      <span className="text-[10px] font-bold text-slate-400">Default</span>
                    )}
                  </div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] mt-1.5 truncate">
                    {ex.name}
                  </h3>
                  <div className="text-[11px] text-slate-600 mt-1 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-bold text-[#E60000]">
                      <Users className="w-3 h-3" /> {ex.submissionCount} entries
                    </span>
                    <span>• Max {ex.maxMarks}</span>
                    <span>• {ex.currentVacancies} seats</span>
                  </div>
                </button>
              </div>

              <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => copyFormLink(ex, false)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-[#0B1B3D]"
                >
                  {copiedSlug === ex.slug ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  Link
                </button>
                <button
                  type="button"
                  onClick={() => copyFormLink(ex, true)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#229ED9]/10 hover:bg-[#229ED9]/20 text-[11px] font-bold text-[#0e6b99]"
                >
                  {copiedSlug === `${ex.slug}_promo` ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  Telegram Post
                </button>
                <a
                  href={`/student-hub/cut-off-predictor?exam=${ex.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700"
                >
                  <ExternalLink className="w-3 h-3" /> Open
                </a>
                <button
                  type="button"
                  onClick={() => setEditingExam({ ...ex })}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-[11px] font-bold text-amber-800"
                >
                  <Edit3 className="w-3 h-3" /> Edit
                </button>
                {!ex.isDefault && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomExam(ex.slug)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-[11px] font-bold text-rose-700"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Exam Live Prediction Summary + Student Submissions Table */}
      {prediction && (
        <div className="mt-6 rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 bg-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-extrabold text-[#0B1B3D]">
                Student Submissions ({submissions.length}) — {selectedSlug}
              </h3>
              <p className="text-[11px] text-slate-600">
                Predicted GEN:{" "}
                <strong>
                  {prediction.categories[0]?.low}–{prediction.categories[0]?.high}
                </strong>{" "}
                • Confidence: <strong>{prediction.confidenceLevel}</strong> • Spam Filtered:{" "}
                <strong>{prediction.outliersFiltered}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={exportCsv}
              disabled={submissions.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1B3D] disabled:opacity-40 text-white text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>

          {submissions.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              अभी इस एग्जाम के लिए कोई स्टूडेंट एंट्री नहीं आई है। ऊपर से <strong>Telegram Post</strong> कॉपी करके अपने चैनल/ग्रुप में शेयर करें।
            </div>
          ) : (
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 sticky top-0">
                  <tr className="text-[11px] text-slate-600 uppercase">
                    <th className="py-2 px-3 font-extrabold">Name</th>
                    <th className="py-2 px-3 font-extrabold">Category</th>
                    <th className="py-2 px-3 font-extrabold">Marks</th>
                    <th className="py-2 px-3 font-extrabold">Mobile</th>
                    <th className="py-2 px-3 font-extrabold">Difficulty</th>
                    <th className="py-2 px-3 font-extrabold">Time</th>
                    <th className="py-2 px-3 font-extrabold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {submissions.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-bold text-[#0B1B3D]">{s.name}</td>
                      <td className="py-2 px-3">
                        <span className="font-bold">{s.category}</span>
                        {s.subCategory !== "NONE" && (
                          <span className="ml-1 text-[10px] text-slate-500">({s.subCategory})</span>
                        )}
                      </td>
                      <td className="py-2 px-3 font-extrabold text-[#E60000]">{s.marks}</td>
                      <td className="py-2 px-3 text-slate-600">{s.phone || "—"}</td>
                      <td className="py-2 px-3 text-slate-600">
                        {s.difficultyRating ? `${s.difficultyRating}/5` : "—"}
                      </td>
                      <td className="py-2 px-3 text-slate-500">
                        {new Date(s.submittedAt).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteSubmission(s.id)}
                          className="text-rose-600 hover:text-rose-800 p-1"
                          title="Delete Fake/Spam Entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
