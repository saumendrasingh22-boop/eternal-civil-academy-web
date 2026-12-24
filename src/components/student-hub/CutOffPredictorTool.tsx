"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  BarChart3,
  CheckCircle2,
  Copy,
  Check,
  Send,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  TrendingDown,
  Users,
  Calculator,
  AlertTriangle,
  RefreshCw,
  Share2,
} from "lucide-react";
import type {
  CutoffExamConfig,
  ExamPredictionResult,
  CandidateVerdict,
  CutoffCategory,
  CutoffSubCategory,
} from "@/lib/cutoffPredictorEngine";

interface ExamSummary extends CutoffExamConfig {
  submissionCount: number;
}

const CATEGORIES: Array<{ value: CutoffCategory; label: string }> = [
  { value: "GEN", label: "General (UR)" },
  { value: "EWS", label: "EWS" },
  { value: "OBC", label: "OBC" },
  { value: "SC", label: "SC" },
  { value: "ST", label: "ST" },
];

const SUB_CATEGORIES: Array<{ value: CutoffSubCategory; label: string }> = [
  { value: "NONE", label: "None / General" },
  { value: "FEMALE", label: "Female (महिला)" },
  { value: "PWBD", label: "PwBD / Divyang" },
  { value: "EX_SERVICEMAN", label: "Ex-Serviceman" },
];

const DIFFICULTY_OPTIONS = [
  { value: 1, label: "1 • Easy" },
  { value: 2, label: "2 • Easy-Mod" },
  { value: 3, label: "3 • Moderate" },
  { value: 4, label: "4 • Mod-Tough" },
  { value: 5, label: "5 • Very Tough" },
];

export default function CutOffPredictorTool() {
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [selectedExam, setSelectedExam] = useState<CutoffExamConfig | null>(null);
  const [prediction, setPrediction] = useState<ExamPredictionResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string>("");

  // Student form fields
  const [name, setName] = useState<string>("");
  const [category, setCategory] = useState<CutoffCategory>("GEN");
  const [subCategory, setSubCategory] = useState<CutoffSubCategory>("NONE");
  const [marksInput, setMarksInput] = useState<string>("");
  const [phone, setPhone] = useState<string>("");
  const [difficultyRating, setDifficultyRating] = useState<number>(3);

  // Optional Right/Wrong helper
  const [useRwHelper, setUseRwHelper] = useState<boolean>(false);
  const [rightCount, setRightCount] = useState<string>("");
  const [wrongCount, setWrongCount] = useState<string>("");

  // Submission state
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>("");
  const [verdict, setVerdict] = useState<CandidateVerdict | null>(null);
  const [updatedExisting, setUpdatedExisting] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  const fetchExamData = useCallback(async (slug?: string) => {
    setLoading(true);
    setLoadError("");
    try {
      const qs = slug ? `?exam=${encodeURIComponent(slug)}` : "";
      const res = await fetch(`/api/cutoff-predictor${qs}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to load data");
      setExams(Array.isArray(data.exams) ? data.exams : []);
      setSelectedExam(data.selectedExam || null);
      setPrediction(data.prediction || null);
      if (data.selectedExam?.slug) {
        setSelectedSlug(data.selectedExam.slug);
      }
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : "Could not load Cut-Off Predictor");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const urlExam = params?.get("exam") || "";
    fetchExamData(urlExam || undefined);
  }, [fetchExamData]);

  // Auto-compute marks when Right/Wrong helper is active
  useEffect(() => {
    if (!useRwHelper || !selectedExam) return;
    const r = Number(rightCount);
    const w = Number(wrongCount);
    if (!Number.isFinite(r) && !Number.isFinite(w)) return;
    const safeR = Math.max(0, Number.isFinite(r) ? r : 0);
    const safeW = Math.max(0, Number.isFinite(w) ? w : 0);
    const net = Math.max(
      0,
      Math.min(
        selectedExam.maxMarks,
        safeR * selectedExam.marksPerQuestion - safeW * selectedExam.negativeMarksPerWrong
      )
    );
    setMarksInput(net.toFixed(2));
  }, [useRwHelper, rightCount, wrongCount, selectedExam]);

  const handleExamChange = (newSlug: string) => {
    setSelectedSlug(newSlug);
    setVerdict(null);
    setSubmitError("");
    setMarksInput("");
    setRightCount("");
    setWrongCount("");
    if (typeof window !== "undefined") {
      const u = new URL(window.location.href);
      u.searchParams.set("exam", newSlug);
      window.history.replaceState({}, "", u.toString());
    }
    fetchExamData(newSlug);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExam) return;
    setSubmitError("");

    const numMarks = Number(marksInput);
    if (name.trim().length < 2) {
      setSubmitError("कृपया अपना पूरा नाम लिखें (कम से कम 2 अक्षर)।");
      return;
    }
    if (!Number.isFinite(numMarks) || numMarks < 0 || numMarks > selectedExam.maxMarks) {
      setSubmitError(`कृपया 0 से ${selectedExam.maxMarks} के बीच सही मार्क्स दर्ज करें।`);
      return;
    }
    const cleanPhone = phone.replace(/\D/g, "");
    if (cleanPhone.length > 0 && cleanPhone.length !== 10) {
      setSubmitError("मोबाइल नंबर वैकल्पिक है, लेकिन यदि डाल रहे हैं तो 10 अंकों का सही नंबर लिखें।");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/cutoff-predictor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          examSlug: selectedExam.slug,
          name: name.trim(),
          category,
          subCategory,
          marks: numMarks,
          phone: cleanPhone || undefined,
          difficultyRating,
          rightCount: useRwHelper && rightCount !== "" ? Number(rightCount) : undefined,
          wrongCount: useRwHelper && wrongCount !== "" ? Number(wrongCount) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Submission failed");

      setPrediction(data.prediction);
      setVerdict(data.verdict);
      setUpdatedExisting(Boolean(data.updatedExisting));

      // Update local count badge
      setExams((prev) =>
        prev.map((ex) =>
          ex.slug === selectedExam.slug
            ? { ...ex, submissionCount: data.prediction?.totalSubmissions ?? ex.submissionCount }
            : ex
        )
      );
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "सबमिट करने में समस्या आई।");
    } finally {
      setSubmitting(false);
    }
  };

  const shareUrl =
    typeof window !== "undefined" && selectedExam
      ? `${window.location.origin}/student-hub/cut-off-predictor?exam=${selectedExam.slug}`
      : selectedExam
        ? `https://www.eternalcivilacademy.com/student-hub/cut-off-predictor?exam=${selectedExam.slug}`
        : "";

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {}
  };

  const shareText = selectedExam
    ? `${selectedExam.name} — Live AI & Crowd-Sourced Cut-Off Predictor (Eternal Civil Academy)\nअपना स्कोर और कैटेगरी डालें और तुरंत सटीक कट-ऑफ़ विश्लेषण देखें:\n${shareUrl}`
    : "";

  const confidenceBadgeClass =
    prediction?.confidenceLevel === "Very High" || prediction?.confidenceLevel === "High"
      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
      : prediction?.confidenceLevel === "Moderate"
        ? "bg-blue-50 text-blue-800 border-blue-200"
        : "bg-amber-50 text-amber-800 border-amber-200";

  const verdictStyle =
    verdict?.zone === "SAFE"
      ? "bg-emerald-50 border-emerald-300 text-emerald-950"
      : verdict?.zone === "HIGH_CHANCE"
        ? "bg-blue-50 border-blue-300 text-blue-950"
        : verdict?.zone === "BORDERLINE"
          ? "bg-amber-50 border-amber-300 text-amber-950"
          : "bg-rose-50 border-rose-300 text-rose-950";

  return (
    <div className="space-y-6">
      {/* Top Exam Selector & Live Telemetry Bar */}
      <div className="rounded-2xl bg-[#0B1B3D] text-white p-4 sm:p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-300 mb-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI + Historical Multi-Factor Cut-Off Engine</span>
            </div>
            <label htmlFor="cutoff-exam-select" className="sr-only">
              Select Exam
            </label>
            <select
              id="cutoff-exam-select"
              value={selectedSlug}
              onChange={(e) => handleExamChange(e.target.value)}
              disabled={loading || exams.length === 0}
              className="w-full sm:w-auto min-w-[260px] max-w-full rounded-xl bg-white text-[#0B1B3D] font-extrabold text-sm px-3.5 py-2.5 border-0 focus:ring-2 focus:ring-[#E60000]"
            >
              {exams.map((ex) => (
                <option key={ex.slug} value={ex.slug}>
                  {ex.name} ({ex.submissionCount} entries)
                </option>
              ))}
            </select>
            {selectedExam?.notes && (
              <p className="text-[11px] sm:text-xs text-slate-300 mt-2 leading-relaxed">
                {selectedExam.notes}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white border border-white/15 transition"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? "Link Copied!" : "Copy Survey Link"}
            </button>
            <a
              href={`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#229ED9] hover:bg-[#1b8cc2] text-xs font-bold text-white transition"
            >
              <Share2 className="w-3.5 h-3.5" /> Telegram
            </a>
            <button
              type="button"
              onClick={() => fetchExamData(selectedSlug)}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white border border-white/15 transition"
              title="Refresh Live Prediction"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Live Metrics Strip */}
        {prediction && selectedExam && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-white/10">
            <div className="rounded-xl bg-white/10 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-300 font-bold">
                Verified Entries
              </div>
              <div className="text-base sm:text-lg font-extrabold flex items-center gap-1.5">
                <Users className="w-4 h-4 text-amber-300" />
                {prediction.validSubmissions}
                {prediction.outliersFiltered > 0 && (
                  <span className="text-[10px] font-semibold text-slate-300">
                    ({prediction.outliersFiltered} spam filtered)
                  </span>
                )}
              </div>
            </div>
            <div className="rounded-xl bg-white/10 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-300 font-bold">
                Model Confidence
              </div>
              <div className="text-base sm:text-lg font-extrabold">
                {prediction.confidenceLevel} ({prediction.confidencePct}%)
              </div>
            </div>
            <div className="rounded-xl bg-white/10 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-300 font-bold">
                Vacancies Impact
              </div>
              <div className="text-base sm:text-lg font-extrabold">
                {selectedExam.currentVacancies} seats{" "}
                <span className="text-xs font-bold text-amber-300">
                  ({prediction.vacancyShiftMarks >= 0 ? "+" : ""}
                  {prediction.vacancyShiftMarks}m)
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-white/10 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-300 font-bold">
                Margin of Error
              </div>
              <div className="text-base sm:text-lg font-extrabold">
                ± {prediction.marginOfError} marks
              </div>
            </div>
          </div>
        )}
      </div>

      {loadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs sm:text-sm text-rose-800 font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Main 2-Column Workspace: Left Form + Right Live AI Prediction Board */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: Student Marks Submission Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-4"
        >
          <div>
            <h2 className="text-base font-extrabold text-[#0B1B3D]">
              अपना स्कोर दर्ज करें (Submit Your Score)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              सही अंक और कैटेगरी भरें — तुरंत आपका पर्सनल कट-ऑफ़ रिज़ल्ट और लाइव प्रेडिक्शन दिखेगा।
            </p>
          </div>

          <div>
            <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">
              Candidate Name (आपका नाम) <span className="text-[#E60000]">*</span>
            </label>
            <input
              type="text"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rahul Verma"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0B1B3D] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">
                Category (कैटेगरी) <span className="text-[#E60000]">*</span>
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CutoffCategory)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-[#0B1B3D] focus:border-[#0B1B3D] focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">
                Sub-Category (उप-वर्ग)
              </label>
              <select
                value={subCategory}
                onChange={(e) => setSubCategory(e.target.value as CutoffSubCategory)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 focus:border-[#0B1B3D] focus:outline-none"
              >
                {SUB_CATEGORIES.map((sc) => (
                  <option key={sc.value} value={sc.value}>
                    {sc.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Marks Input + Optional Right/Wrong Calculator Toggle */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-[#0B1B3D]">
                Net Marks (कुल अंक / {selectedExam?.maxMarks || 200}){" "}
                <span className="text-[#E60000]">*</span>
              </label>
              <button
                type="button"
                onClick={() => setUseRwHelper((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#E60000] hover:underline"
              >
                <Calculator className="w-3.5 h-3.5" />
                {useRwHelper ? "Direct Marks डालें" : "Right/Wrong से निकालें"}
              </button>
            </div>

            {useRwHelper && selectedExam && (
              <div className="grid grid-cols-2 gap-2.5 pb-1">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Right Qs (+{selectedExam.marksPerQuestion.toFixed(2)})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={selectedExam.totalQuestions}
                    value={rightCount}
                    onChange={(e) => setRightCount(e.target.value)}
                    placeholder="e.g. 62"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Wrong Qs (-{selectedExam.negativeMarksPerWrong.toFixed(2)})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={selectedExam.totalQuestions}
                    value={wrongCount}
                    onChange={(e) => setWrongCount(e.target.value)}
                    placeholder="e.g. 18"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              </div>
            )}

            <input
              type="number"
              step="0.01"
              required
              min={0}
              max={selectedExam?.maxMarks || 200}
              value={marksInput}
              onChange={(e) => {
                setUseRwHelper(false);
                setMarksInput(e.target.value);
              }}
              placeholder={`0 to ${selectedExam?.maxMarks || 200}`}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-base font-extrabold text-[#0B1B3D] focus:bg-white focus:border-[#0B1B3D] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">
              Mobile Number (मोबाइल नंबर — Optional / वैकल्पिक)
            </label>
            <input
              type="tel"
              maxLength={10}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              placeholder="10-digit mobile (optional, kept private)"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0B1B3D] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1.5">
              Paper Difficulty Level (आपको पेपर कैसा लगा?)
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {DIFFICULTY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setDifficultyRating(opt.value)}
                  className={`py-2 px-1 rounded-lg text-[10px] sm:text-[11px] font-bold border transition text-center ${
                    difficultyRating === opt.value
                      ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                      : "bg-white text-slate-700 border-slate-200 hover:border-slate-400"
                  }`}
                >
                  {opt.label.split(" • ")[0]}
                  <span className="block text-[9px] font-semibold opacity-90 truncate">
                    {opt.label.split(" • ")[1]}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {submitError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700">
              {submitError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || loading || !selectedExam}
            className="w-full rounded-xl bg-[#E60000] hover:bg-[#c80000] disabled:opacity-60 text-white font-extrabold text-sm py-3 px-4 transition flex items-center justify-center gap-2 shadow-sm"
          >
            <Send className="w-4 h-4" />
            {submitting
              ? "Analyzing & Updating Cut-Off..."
              : "Submit Marks & Predict Cut-Off"}
          </button>

          <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>
              Your phone number is strictly private. Automated Tukey IQR filter blocks fake scores.
            </span>
          </p>
        </form>

        {/* RIGHT: Personal Verdict + Live Category-Wise AI Cut-Off Table */}
        <div className="lg:col-span-7 space-y-5">
          {/* Personal Verdict Card (Shown Immediately After Submit) */}
          {verdict && (
            <div className={`rounded-2xl border-2 p-5 shadow-sm ${verdictStyle}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider">
                  <CheckCircle2 className="w-4 h-4" />
                  {updatedExisting ? "Score Updated • Personal AI Verdict" : "Score Recorded • Personal AI Verdict"}
                </span>
                <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-white/80 border border-current/20">
                  {verdict.effectiveCutoffKey} Cut-Off: {verdict.cutoffLow}–{verdict.cutoffHigh}
                </span>
              </div>

              <h3 className="text-lg sm:text-xl font-extrabold">{verdict.zoneLabelHi}</h3>
              <p className="text-xs font-bold opacity-85 mt-0.5">{verdict.zoneLabelEn}</p>

              <div className="grid grid-cols-3 gap-2.5 mt-4">
                <div className="rounded-xl bg-white/80 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Your Score</div>
                  <div className="text-lg font-extrabold text-[#0B1B3D]">{verdict.marks}</div>
                </div>
                <div className="rounded-xl bg-white/80 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-500">vs Cut-Off</div>
                  <div
                    className={`text-lg font-extrabold ${
                      verdict.marginFromCutoff >= 0 ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {verdict.marginFromCutoff >= 0 ? "+" : ""}
                    {verdict.marginFromCutoff}
                  </div>
                </div>
                <div className="rounded-xl bg-white/80 p-3 text-center">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Category Percentile
                  </div>
                  <div className="text-lg font-extrabold text-[#0B1B3D]">
                    {verdict.crowdPercentile !== null ? `${verdict.crowdPercentile}%` : "—"}
                  </div>
                </div>
              </div>

              <p className="text-xs sm:text-sm mt-3.5 leading-relaxed font-medium">
                {verdict.adviceHi}
              </p>
              <p className="text-xs opacity-80 mt-1 leading-relaxed">{verdict.adviceEn}</p>
            </div>
          )}

          {/* Category-Wise Predicted Cut-Off Table */}
          {prediction && (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/60">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#E60000]" />
                  <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                    Category-Wise Predicted Cut-Off (सभी वर्गों की संभावित कट-ऑफ़)
                  </h2>
                </div>
                <span
                  className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${confidenceBadgeClass}`}
                >
                  {prediction.confidenceLevel} • Crowd {prediction.crowdWeightPct}% / History{" "}
                  {prediction.historicalWeightPct}%
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-100/80 text-[#0B1B3D] text-[11px] uppercase tracking-wider">
                      <th className="py-2.5 px-4 font-extrabold">Category</th>
                      <th className="py-2.5 px-3 font-extrabold">Predicted Range</th>
                      <th className="py-2.5 px-3 font-extrabold">Point Est.</th>
                      <th className="py-2.5 px-3 font-extrabold">Last Year</th>
                      <th className="py-2.5 px-3 font-extrabold">Trend</th>
                      <th className="py-2.5 px-3 font-extrabold text-right">Entries</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {prediction.categories.map((cat) => (
                      <tr
                        key={cat.key}
                        className={
                          verdict?.effectiveCutoffKey === cat.key
                            ? "bg-amber-50/70 font-bold"
                            : "hover:bg-slate-50/70"
                        }
                      >
                        <td className="py-3 px-4">
                          <div className="font-extrabold text-[#0B1B3D]">{cat.label}</div>
                          <div className="text-[11px] text-slate-500">{cat.labelHi}</div>
                        </td>
                        <td className="py-3 px-3">
                          <span className="inline-block rounded-lg bg-[#0B1B3D] text-white font-extrabold px-2.5 py-1 text-xs">
                            {cat.low} – {cat.high}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-extrabold text-[#0B1B3D]">{cat.predicted}</td>
                        <td className="py-3 px-3 text-slate-600 font-semibold">
                          {cat.prevYear !== null ? cat.prevYear : "—"}
                        </td>
                        <td className="py-3 px-3">
                          {cat.deltaFromPrev !== null ? (
                            <span
                              className={`inline-flex items-center gap-0.5 text-xs font-extrabold ${
                                cat.deltaFromPrev > 0
                                  ? "text-rose-600"
                                  : cat.deltaFromPrev < 0
                                    ? "text-emerald-700"
                                    : "text-slate-500"
                              }`}
                            >
                              {cat.deltaFromPrev > 0 ? (
                                <TrendingUp className="w-3.5 h-3.5" />
                              ) : cat.deltaFromPrev < 0 ? (
                                <TrendingDown className="w-3.5 h-3.5" />
                              ) : null}
                              {cat.deltaFromPrev > 0 ? "+" : ""}
                              {cat.deltaFromPrev}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-600 font-bold">
                          {cat.sampleCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* AI Analytical Summary */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 space-y-1.5">
                <p className="text-xs sm:text-sm font-semibold text-[#0B1B3D] leading-relaxed">
                  {prediction.aiSummaryHi}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">{prediction.aiSummaryEn}</p>
              </div>
            </div>
          )}

          {/* Score Distribution Histogram (When Live Crowd Data Exists) */}
          {prediction && prediction.validSubmissions > 0 && prediction.histogram.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] uppercase tracking-wider">
                  Live Candidate Score Distribution (अंकों का वितरण)
                </h3>
                <div className="text-[11px] font-bold text-slate-600">
                  Median: <span className="text-[#0B1B3D]">{prediction.overallMedian}</span> • Mean:{" "}
                  <span className="text-[#0B1B3D]">{prediction.overallTrimmedMean}</span> • Top 25%:{" "}
                  <span className="text-[#0B1B3D]">{prediction.overallP75}+</span>
                </div>
              </div>
              <div className="space-y-2">
                {prediction.histogram.map((b) => (
                  <div key={b.rangeLabel} className="flex items-center gap-3 text-xs">
                    <div className="w-16 font-bold text-slate-600 shrink-0">{b.rangeLabel}</div>
                    <div className="flex-1 h-4 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#0B1B3D]"
                        style={{ width: `${Math.max(b.pct, b.count > 0 ? 4 : 0)}%` }}
                      />
                    </div>
                    <div className="w-20 text-right font-bold text-slate-700 shrink-0">
                      {b.count} ({b.pct}%)
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Multi-Year Official Historical Cut-Off Reference Table */}
      {selectedExam && selectedExam.historicalCutoffs.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
            <h3 className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] uppercase tracking-wider">
              Previous Years Official Cut-Off Baseline ({selectedExam.conductingBody} — पिछले वर्षों का डेटा)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-[#0B1B3D]">
                  <th className="py-2.5 px-4 font-extrabold">Year</th>
                  <th className="py-2.5 px-3 font-extrabold">Vacancies</th>
                  <th className="py-2.5 px-3 font-extrabold">General</th>
                  <th className="py-2.5 px-3 font-extrabold">EWS</th>
                  <th className="py-2.5 px-3 font-extrabold">OBC</th>
                  <th className="py-2.5 px-3 font-extrabold">SC</th>
                  <th className="py-2.5 px-3 font-extrabold">ST</th>
                  <th className="py-2.5 px-3 font-extrabold">Female</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {[...selectedExam.historicalCutoffs]
                  .sort((a, b) => b.year - a.year)
                  .map((h) => (
                    <tr key={h.year} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-extrabold text-[#0B1B3D]">{h.year}</td>
                      <td className="py-2.5 px-3 text-slate-600">{h.vacancies ?? "—"}</td>
                      <td className="py-2.5 px-3 font-bold text-[#0B1B3D]">{h.gen}</td>
                      <td className="py-2.5 px-3 text-slate-700">{h.ews ?? "—"}</td>
                      <td className="py-2.5 px-3 text-slate-700">{h.obc ?? "—"}</td>
                      <td className="py-2.5 px-3 text-slate-700">{h.sc ?? "—"}</td>
                      <td className="py-2.5 px-3 text-slate-700">{h.st ?? "—"}</td>
                      <td className="py-2.5 px-3 text-slate-700">{h.female ?? "—"}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
