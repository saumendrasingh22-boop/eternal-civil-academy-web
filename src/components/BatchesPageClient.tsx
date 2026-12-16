"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  GraduationCap,
  Calendar,
  Clock,
  Globe,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Send,
  Sparkles,
  FileText,
  Video,
  Lock,
  Unlock,
  Download,
} from "lucide-react";
import {
  loadBatches,
  fetchBatchesLive,
  DEFAULT_BATCHES,
  type BatchItem,
} from "@/lib/batchesStore";
import { getItemUnlockState } from "@/lib/paymentOrdersStore";
import { silentDownloadPdf } from "@/lib/silentPdfDownload";
import UpiUnlockModal from "@/components/UpiUnlockModal";
import DeepShareButton from "@/components/DeepShareButton";

export default function BatchesPageClient() {
  const [batches, setBatches] = useState<BatchItem[]>(DEFAULT_BATCHES);
  const [loading, setLoading] = useState(true);
  const [examFilter, setExamFilter] = useState<string>("ALL");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"classes" | "overview">("classes");
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const cached = loadBatches();
    if (cached.length > 0) {
      setBatches(cached);
      setLoading(false);
    }
    fetchBatchesLive().then((live) => {
      setBatches(live);
      setLoading(false);
    });

    const syncUrl = () => {
      try {
        const sp = new URLSearchParams(window.location.search);
        const qBatch = (sp.get("batch") || "").trim();
        setSelectedSlug(qBatch || null);
      } catch {}
    };
    syncUrl();

    const onBatchesUpdate = () => setBatches(loadBatches());
    const onUpiUpdate = () => setRefreshTick((t) => t + 1);
    window.addEventListener("eca-batches-updated", onBatchesUpdate);
    window.addEventListener("eca-upi-orders-updated", onUpiUpdate);
    const onAppRefresh = () => {
      fetchBatchesLive().then((live) => {
        setBatches(live);
        setRefreshTick((t) => t + 1);
      });
    };
    window.addEventListener("eca-app-refresh-data", onAppRefresh);
    window.addEventListener("popstate", syncUrl);
    return () => {
      window.removeEventListener("eca-batches-updated", onBatchesUpdate);
      window.removeEventListener("eca-upi-orders-updated", onUpiUpdate);
      window.removeEventListener("eca-app-refresh-data", onAppRefresh);
      window.removeEventListener("popstate", syncUrl);
    };
  }, []);

  const openBatchDetail = (slug: string) => {
    setSelectedSlug(slug);
    setDetailTab("classes");
    try {
      const url = `/batches?batch=${encodeURIComponent(slug)}`;
      window.history.pushState({ ecaBatchSlug: slug }, "", url);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {}
  };

  const closeBatchDetail = () => {
    setSelectedSlug(null);
    try {
      if (window.history.state?.ecaBatchSlug) {
        window.history.back();
      } else {
        window.history.replaceState({}, "", "/batches");
      }
    } catch {}
  };

  const handleSilentPdf = async (key: string, url: string, fallbackName: string) => {
    if (!url || url === "#batch-syllabus" || downloadingKey === key) return;
    setDownloadingKey(key);
    try {
      await silentDownloadPdf(url, fallbackName);
    } finally {
      setDownloadingKey(null);
    }
  };

  const activeBatch = selectedSlug
    ? batches.find(
        (b) =>
          (b.slug || "").toLowerCase() === selectedSlug.toLowerCase() ||
          (b.id || "").toLowerCase() === selectedSlug.toLowerCase()
      ) || null
    : null;

  // TEST-SERIES-STYLE DETAIL VIEW WHEN A BATCH IS SELECTED
  if (activeBatch) {
    const unlockState = getItemUnlockState(activeBatch.id);
    const isUnlocked = !activeBatch.isPaid || unlockState.status === "approved";
    const modules = activeBatch.modules || [];

    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6" data-tick={refreshTick}>
        {/* Hero Banner (Matching Test Series Detail Header) */}
        <div className="bg-gradient-to-r from-[#08132B] via-[#0B1B3D] to-[#162F66] text-white rounded-2xl overflow-hidden border-b-4 border-[#E60000] shadow-md">
          <div className="p-5 sm:p-7 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            <div className="md:col-span-8 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <span className="bg-[#E60000] text-white text-[11px] font-extrabold px-3 py-1 rounded-full">
                    {activeBatch.examTag}
                  </span>
                  <span className="bg-white/15 text-white text-[11px] font-bold px-3 py-1 rounded-full">
                    {activeBatch.batchType}
                  </span>
                  <span className="bg-amber-400 text-[#0B1B3D] text-[11px] font-extrabold px-3 py-1 rounded-full">
                    {activeBatch.status}
                  </span>
                </div>
                <DeepShareButton
                  path={`/batches?batch=${encodeURIComponent(activeBatch.slug || activeBatch.id)}`}
                  title={activeBatch.title}
                  subtitle={`${activeBatch.examTag} • ${activeBatch.batchType}`}
                  details={[
                    `${activeBatch.medium} • ${activeBatch.mode}`,
                    `${activeBatch.duration} • Starts ${activeBatch.startDate}`,
                    activeBatch.isPaid ? `Fee: ₹${activeBatch.priceInr}` : "100% Free Batch",
                  ]}
                  ctaLabel="Click here to visit"
                  tone="dark"
                />
              </div>

              <h1 className="text-xl sm:text-3xl font-extrabold leading-snug">
                {activeBatch.title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                {activeBatch.description}
              </p>

              <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-xl">
                  <Calendar className="w-3.5 h-3.5 text-[#FF9933]" /> {activeBatch.startDate}
                </span>
                <span className="inline-flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-xl">
                  <Clock className="w-3.5 h-3.5 text-[#FF9933]" /> {activeBatch.duration}
                </span>
                <span className="inline-flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-xl">
                  <Globe className="w-3.5 h-3.5 text-emerald-300" /> {activeBatch.medium} • {activeBatch.mode}
                </span>
                <span className="inline-flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-xl text-yellow-300">
                  <GraduationCap className="w-3.5 h-3.5" /> {activeBatch.faculty}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                {activeBatch.isPaid ? (
                  <div className="flex items-baseline gap-2 bg-white/10 px-3.5 py-2 rounded-xl">
                    <span className="text-xl font-black text-white">₹{activeBatch.priceInr}</span>
                    {activeBatch.mrpInr > activeBatch.priceInr && (
                      <span className="text-xs text-slate-300 line-through font-semibold">
                        ₹{activeBatch.mrpInr}
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="bg-emerald-500 text-white text-xs font-black px-3.5 py-2 rounded-xl">
                    100% FREE BATCH
                  </span>
                )}

                {activeBatch.syllabusPdfUrl && activeBatch.syllabusPdfUrl !== "#batch-syllabus" && (
                  <button
                    type="button"
                    disabled={downloadingKey === "syllabus"}
                    onClick={() =>
                      handleSilentPdf(
                        "syllabus",
                        activeBatch.syllabusPdfUrl,
                        `${activeBatch.slug || "ECA_Batch"}_Syllabus.pdf`
                      )
                    }
                    className="inline-flex items-center gap-1.5 bg-white text-[#0B1B3D] hover:bg-slate-100 text-xs font-extrabold px-4 py-2.5 rounded-xl shadow transition disabled:opacity-60"
                  >
                    <Download className="w-4 h-4 text-[#E60000]" />
                    <span>{downloadingKey === "syllabus" ? "Downloading..." : "Syllabus & Schedule PDF"}</span>
                  </button>
                )}

                {!activeBatch.isPaid ? (
                  <a
                    href={activeBatch.telegramGroupUrl || "https://t.me/EternalCivilAcademy"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl shadow transition"
                  >
                    <Send className="w-3.5 h-3.5" /> Join Free Batch
                  </a>
                ) : unlockState.status === "approved" ? (
                  <span className="inline-flex items-center gap-1.5 bg-emerald-600 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl">
                    <CheckCircle2 className="w-4 h-4" /> Enrolled &amp; Active
                  </span>
                ) : activeBatch.customPaymentUrl ? (
                  <a
                    href={activeBatch.customPaymentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-5 py-2.5 rounded-xl shadow transition"
                  >
                    Enroll Now →
                  </a>
                ) : (
                  <UpiUnlockModal
                    itemId={activeBatch.id}
                    itemType="batch"
                    itemTitle={activeBatch.title}
                    priceInr={activeBatch.priceInr}
                    unlockStatus={unlockState.status}
                    pendingUtr={unlockState.utr}
                    buttonLabel="Enroll via UPI"
                    onOrderSubmitted={() => setRefreshTick((t) => t + 1)}
                  />
                )}
              </div>
            </div>

            {activeBatch.coverImage && (
              <div className="md:col-span-4 flex justify-center">
                <div className="w-full max-w-[360px] rounded-2xl overflow-hidden border-2 border-white/25 shadow-2xl bg-[#08132B] flex items-center justify-center">
                  <img
                    src={activeBatch.coverImage}
                    alt={activeBatch.title}
                    className="w-full h-auto max-h-64 object-contain"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Section Tabs (Matching Test Series Tab Bar) */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setDetailTab("classes")}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition ${
              detailTab === "classes"
                ? "bg-[#0B1B3D] text-white shadow-xs"
                : "bg-white text-slate-700 border border-slate-200 hover:border-slate-400"
            }`}
          >
            Classes &amp; Study Material ({modules.length})
          </button>
          <button
            type="button"
            onClick={() => setDetailTab("overview")}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition ${
              detailTab === "overview"
                ? "bg-[#0B1B3D] text-white shadow-xs"
                : "bg-white text-slate-700 border border-slate-200 hover:border-slate-400"
            }`}
          >
            Batch Overview &amp; Highlights
          </button>
        </div>

        {detailTab === "classes" ? (
          modules.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
              <GraduationCap className="w-9 h-9 text-slate-400 mx-auto" />
              <p className="text-sm font-extrabold text-[#0B1B3D]">
                Classes &amp; Notes Schedule Updating Soon
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Enrolled aspirants receive all live class links, recorded lectures, and bilingual PDFs right here and in the batch Telegram group.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {modules.map((m) => {
                const canOpen = isUnlocked || Boolean(m.isDemoFree);
                const hasRealVideo = Boolean(m.videoUrl && m.videoUrl !== "__LOCKED__");
                const hasRealPdf = Boolean(m.pdfUrl && m.pdfUrl !== "__LOCKED__");
                return (
                  <div
                    key={m.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className="bg-[#0B1B3D] text-white font-extrabold px-2 py-0.5 rounded-md">
                          #{m.order}
                        </span>
                        <span className="bg-indigo-50 text-indigo-800 font-bold px-2 py-0.5 rounded-md">
                          {m.moduleType}
                        </span>
                        {m.isDemoFree && (
                          <span className="inline-flex items-center gap-0.5 bg-emerald-100 text-emerald-800 font-extrabold px-2 py-0.5 rounded-md">
                            <Unlock className="w-3 h-3" /> FREE DEMO
                          </span>
                        )}
                        {m.scheduledDate && (
                          <span className="text-slate-500 font-semibold">{m.scheduledDate}</span>
                        )}
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">{m.titleEn}</h3>
                      {m.description && <p className="text-xs text-slate-600">{m.description}</p>}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {canOpen ? (
                        <>
                          {hasRealVideo && (
                            <a
                              href={m.videoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition"
                            >
                              <Video className="w-3.5 h-3.5" /> Watch Class
                            </a>
                          )}
                          {hasRealPdf && (
                            <button
                              type="button"
                              disabled={downloadingKey === m.id}
                              onClick={() =>
                                handleSilentPdf(m.id, m.pdfUrl!, `${m.titleEn.slice(0, 40)}.pdf`)
                              }
                              className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-[#14347A] text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition disabled:opacity-60"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              {downloadingKey === m.id ? "Downloading..." : "Notes PDF"}
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 bg-slate-100 text-slate-600 border border-slate-200 text-xs font-extrabold px-3.5 py-2 rounded-xl">
                          <Lock className="w-3.5 h-3.5" /> Enroll to Unlock
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-extrabold text-[#0B1B3D] mb-2">About This Batch</h2>
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {activeBatch.description}
              </p>
            </div>
            {activeBatch.highlights?.length > 0 && (
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1B3D] mb-2.5">Key Highlights</h3>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeBatch.highlights.map((hl, i) => (
                    <li
                      key={i}
                      className="text-xs sm:text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-start gap-2"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{hl}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // TEST-SERIES-STYLE CARDS GRID VIEW
  const examFilters = ["ALL", "UPSC", "UPPSC", "BPSC", "RPSC", "MPPSC", "HPSC", "JPSC"];
  const filteredBatches =
    examFilter === "ALL"
      ? batches
      : batches.filter((b) =>
          (b.examTag || "").toUpperCase().includes(examFilter.toUpperCase())
        );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8" data-tick={refreshTick}>
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#08132B] via-[#0B1B3D] to-[#162F66] text-white rounded-2xl p-6 sm:p-8 mb-6 border-b-4 border-[#E60000] shadow">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 bg-[#E60000] text-white text-[11px] font-extrabold px-3 py-1 rounded-full uppercase">
              <Sparkles className="w-3.5 h-3.5" /> New Batches &amp; Courses
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold mt-2">
              ETERNAL CIVIL ACADEMY — Batches
            </h1>
            <p className="text-xs sm:text-sm italic text-yellow-300 mt-0.5">
              Your Success, Our Commitment
            </p>
          </div>
          <Link
            href="/test-series"
            className="bg-white text-[#0B1B3D] hover:bg-slate-100 text-xs font-extrabold px-4 py-2.5 rounded-xl transition shadow"
          >
            Explore Test Series →
          </Link>
        </div>
      </div>

      {/* Exam Filter Pills */}
      <div className="flex flex-wrap gap-2 mb-6">
        {examFilters.map((exam) => (
          <button
            key={exam}
            onClick={() => setExamFilter(exam)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              examFilter === exam
                ? "bg-[#E60000] text-white border-[#E60000]"
                : "bg-white text-slate-700 border-slate-200 hover:border-slate-400"
            }`}
          >
            {exam === "ALL" ? "All Batches" : exam}
          </button>
        ))}
      </div>

      {/* Batches Grid */}
      {loading && batches.length === 0 ? (
        <div className={
          filteredBatches.length === 1
            ? "grid grid-cols-1 md:max-w-xl gap-6"
            : filteredBatches.length === 2
            ? "grid grid-cols-1 md:grid-cols-2 lg:max-w-4xl gap-6"
            : "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
        }>
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-80 rounded-2xl bg-slate-100 animate-pulse border border-slate-200" />
          ))}
        </div>
      ) : filteredBatches.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
          <GraduationCap className="w-10 h-10 text-slate-400 mx-auto mb-2" />
          <p className="text-sm font-bold text-[#0B1B3D]">
            No batches currently listed under {examFilter}.
          </p>
          {examFilter !== "ALL" && (
            <button
              onClick={() => setExamFilter("ALL")}
              className="mt-3 text-xs font-extrabold text-[#E60000] hover:underline"
            >
              View All Batches →
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredBatches.map((batch) => {
            const unlockState = getItemUnlockState(batch.id);
            return (
              <div
                key={batch.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition flex flex-col justify-between"
              >
                <div>
                  {/* Flexible Cover Header (16:9 default & auto-adjusts to any aspect ratio cleanly) */}
                  <button
                    type="button"
                    onClick={() => openBatchDetail(batch.slug || batch.id)}
                    className="w-full text-left block relative bg-[#08132B] overflow-hidden group"
                  >
                    {batch.coverImage ? (
                      <div className="w-full bg-[#08132B] flex items-center justify-center">
                        <img
                          src={batch.coverImage}
                          alt={batch.title}
                          className="w-full h-auto max-h-60 object-contain group-hover:scale-[1.02] transition duration-300"
                        />
                      </div>
                    ) : (
                      <div className="w-full aspect-video bg-gradient-to-br from-[#08132B] via-[#0B1B3D] to-[#162F66] flex items-center justify-center p-5">
                        <GraduationCap className="w-12 h-12 text-white/25" />
                      </div>
                    )}
                  </button>

                  {/* Body */}
                  <div className="p-5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        <span className="bg-[#E60000] text-white text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                          {batch.examTag}
                        </span>
                        <span className="bg-slate-100 text-[#0B1B3D] border border-slate-200 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                          {batch.batchType}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${
                          batch.status === "Live Now"
                            ? "bg-emerald-600 text-white"
                            : batch.status === "Admissions Open"
                            ? "bg-amber-400 text-[#0B1B3D]"
                            : "bg-slate-800 text-white"
                        }`}
                      >
                        {batch.status}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openBatchDetail(batch.slug || batch.id)}
                      className="text-left"
                    >
                      <h2 className="text-base font-extrabold text-[#0B1B3D] hover:text-[#E60000] transition leading-snug">
                        {batch.title}
                      </h2>
                    </button>

                    <div className="grid grid-cols-2 gap-2 mt-3 text-[11px] text-slate-600 font-semibold">
                      <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg">
                        <Calendar className="w-3.5 h-3.5 text-[#E60000] shrink-0" />
                        <span className="truncate">{batch.startDate}</span>
                      </div>
                      <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg">
                        <Clock className="w-3.5 h-3.5 text-[#0B1B3D] shrink-0" />
                        <span className="truncate">{batch.duration}</span>
                      </div>
                      <div className="col-span-2 flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg">
                        <Globe className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span className="leading-snug line-clamp-2">
                          {batch.medium} • {batch.mode}
                        </span>
                      </div>
                    </div>

                    <ul className="mt-3.5 space-y-1.5">
                      {(batch.highlights || []).slice(0, 3).map((hl, i) => (
                        <li key={i} className="text-xs text-slate-700 flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span className="line-clamp-1">{hl}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Footer Price & CTA */}
                <div className="px-5 pb-5 pt-3 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      {batch.isPaid ? (
                        <div className="flex items-baseline gap-2">
                          <span className="text-xl font-extrabold text-[#0B1B3D]">
                            ₹{batch.priceInr}
                          </span>
                          {batch.mrpInr > batch.priceInr && (
                            <span className="text-xs text-slate-400 line-through font-semibold">
                              ₹{batch.mrpInr}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-base font-extrabold text-emerald-700">
                          100% FREE
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <DeepShareButton
                        path={`/batches?batch=${encodeURIComponent(batch.slug || batch.id)}`}
                        title={batch.title}
                        subtitle={`${batch.examTag} • ${batch.batchType}`}
                        details={[
                          `${batch.medium} • ${batch.mode}`,
                          `${batch.duration} • Starts ${batch.startDate}`,
                          batch.isPaid ? `Fee: ₹${batch.priceInr}` : "100% Free Batch",
                        ]}
                        ctaLabel="Click here to visit"
                      />
                      <button
                        type="button"
                        onClick={() => openBatchDetail(batch.slug || batch.id)}
                        className="inline-flex items-center gap-1 text-xs font-extrabold text-[#0B1B3D] hover:text-[#E60000]"
                      >
                        <span>Open Batch</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    {!batch.isPaid ? (
                      <button
                        type="button"
                        onClick={() => openBatchDetail(batch.slug || batch.id)}
                        className="w-full inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-2.5 px-4 rounded-xl transition"
                      >
                        <Send className="w-3.5 h-3.5" /> Open Free Batch
                      </button>
                    ) : unlockState.status === "approved" ? (
                      <button
                        type="button"
                        onClick={() => openBatchDetail(batch.slug || batch.id)}
                        className="w-full flex items-center justify-between bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 rounded-xl"
                      >
                        <span className="text-xs font-extrabold text-emerald-800 flex items-center gap-1">
                          <CheckCircle2 className="w-4 h-4" /> Enrolled
                        </span>
                        <span className="text-xs font-extrabold text-[#0B1B3D]">
                          Open Batch →
                        </span>
                      </button>
                    ) : (
                      <div className="w-full">
                        <UpiUnlockModal
                          itemId={batch.id}
                          itemType="batch"
                          itemTitle={batch.title}
                          priceInr={batch.priceInr}
                          unlockStatus={unlockState.status}
                          pendingUtr={unlockState.utr}
                          buttonLabel="Enroll via UPI"
                          onOrderSubmitted={() => setRefreshTick((t) => t + 1)}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
