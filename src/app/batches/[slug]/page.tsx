"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  Clock,
  Globe,
  CheckCircle2,
  GraduationCap,
  Send,
  FileText,
  Video,
  Lock,
  Unlock,
  Download,
} from "lucide-react";
import { loadBatches, fetchBatchesLive, type BatchItem } from "@/lib/batchesStore";
import { getItemUnlockState } from "@/lib/paymentOrdersStore";
import { silentDownloadPdf } from "@/lib/silentPdfDownload";
import UpiUnlockModal from "@/components/UpiUnlockModal";
import BatchTelegramJoinButton from "@/components/BatchTelegramJoinButton";

export default function BatchDetailPage({ params }: { params: { slug: string } }) {
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [loading, setLoading] = useState(true);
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

    const onBatchesUpdate = () => setBatches(loadBatches());
    const onUpiUpdate = () => setRefreshTick((t) => t + 1);
    window.addEventListener("eca-batches-updated", onBatchesUpdate);
    window.addEventListener("eca-upi-orders-updated", onUpiUpdate);
    return () => {
      window.removeEventListener("eca-batches-updated", onBatchesUpdate);
      window.removeEventListener("eca-upi-orders-updated", onUpiUpdate);
    };
  }, []);

  const slugLower = (params.slug || "").toLowerCase();
  const batch =
    batches.find(
      (b) =>
        (b.slug || "").toLowerCase() === slugLower ||
        (b.id || "").toLowerCase() === slugLower
    ) || null;

  const handleSilentPdf = async (key: string, url: string, fallbackName: string) => {
    if (!url || url === "#batch-syllabus" || downloadingKey === key) return;
    setDownloadingKey(key);
    try {
      await silentDownloadPdf(url, fallbackName);
    } finally {
      setDownloadingKey(null);
    }
  };

  if (loading && !batch) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
        <div className="h-64 rounded-2xl bg-slate-100 animate-pulse border border-slate-200" />
      </div>
    );
  }

  if (!batch) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 text-center space-y-3">
        <GraduationCap className="w-10 h-10 text-slate-400 mx-auto" />
        <h1 className="text-lg font-extrabold text-[#0B1B3D]">Batch Not Found</h1>
        <Link
          href="/batches"
          className="inline-flex items-center gap-1.5 bg-[#0B1B3D] text-white text-xs font-extrabold px-4 py-2.5 rounded-xl"
        >
          <ArrowLeft className="w-4 h-4" /> Back to All Batches
        </Link>
      </div>
    );
  }

  const unlockState = getItemUnlockState(batch.id);
  const isUnlocked = !batch.isPaid || unlockState.status === "approved";
  const modules = batch.modules || [];

  const courseSchema = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: batch.title,
    description: batch.description,
    provider: { "@type": "Organization", name: "ETERNAL CIVIL ACADEMY" },
    offers: { "@type": "Offer", price: batch.isPaid ? batch.priceInr : 0, priceCurrency: "INR" },
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8" data-tick={refreshTick}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(courseSchema) }} />
      <Link
        href="/batches"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1B3D] hover:text-[#E60000] mb-5"
      >
        <ArrowLeft className="w-4 h-4" /> Back to All Batches
      </Link>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        {/* Top Hero */}
        <div className="bg-gradient-to-r from-[#08132B] via-[#0B1B3D] to-[#162F66] text-white p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-8 space-y-3">
            <div className="flex flex-wrap gap-2">
              <span className="bg-[#E60000] text-white text-[11px] font-extrabold px-3 py-1 rounded-full">
                {batch.examTag}
              </span>
              <span className="bg-white/15 text-white text-[11px] font-bold px-3 py-1 rounded-full">
                {batch.batchType}
              </span>
              <span className="bg-amber-400 text-[#0B1B3D] text-[11px] font-extrabold px-3 py-1 rounded-full">
                {batch.status}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold leading-snug">{batch.title}</h1>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{batch.description}</p>
            <div className="text-xs font-bold text-yellow-300 flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4" /> Faculty: {batch.faculty}
            </div>
          </div>

          {batch.coverImage && (
            <div className="md:col-span-4 flex justify-center">
              <div className="w-full max-w-[340px] rounded-xl overflow-hidden border-2 border-white/30 shadow-2xl bg-[#08132B] flex items-center justify-center">
                <img
                  src={batch.coverImage}
                  alt={batch.title}
                  className="w-full h-auto max-h-64 object-contain"
                />
              </div>
            </div>
          )}
        </div>

        {/* Details Body */}
        <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-[#E60000]" /> Start Date
                </div>
                <div className="text-sm font-extrabold text-[#0B1B3D] mt-1">{batch.startDate}</div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-[#0B1B3D]" /> Duration
                </div>
                <div className="text-sm font-extrabold text-[#0B1B3D] mt-1">{batch.duration}</div>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-emerald-700" /> Medium
                </div>
                <div className="text-sm font-extrabold text-[#0B1B3D] mt-1">{batch.medium}</div>
              </div>
            </div>

            {batch.highlights?.length > 0 && (
              <div>
                <h2 className="text-base font-extrabold text-[#0B1B3D] mb-3">Key Highlights</h2>
                <ul className="space-y-2">
                  {batch.highlights.map((hl, i) => (
                    <li key={i} className="text-xs sm:text-sm text-slate-700 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{hl}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {modules.length > 0 && (
              <div className="space-y-2.5">
                <h2 className="text-base font-extrabold text-[#0B1B3D]">
                  Classes &amp; Study Material ({modules.length})
                </h2>
                {modules.map((m) => {
                  const canOpen = isUnlocked || Boolean(m.isDemoFree);
                  const hasRealVideo = Boolean(m.videoUrl && m.videoUrl !== "__LOCKED__");
                  const hasRealPdf = Boolean(m.pdfUrl && m.pdfUrl !== "__LOCKED__");
                  return (
                    <div
                      key={m.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className="bg-[#0B1B3D] text-white font-extrabold px-2 py-0.5 rounded">
                            #{m.order}
                          </span>
                          <span className="bg-indigo-50 text-indigo-800 font-bold px-2 py-0.5 rounded">
                            {m.moduleType}
                          </span>
                          {m.isDemoFree && (
                            <span className="inline-flex items-center gap-0.5 bg-emerald-100 text-emerald-800 font-extrabold px-2 py-0.5 rounded">
                              <Unlock className="w-2.5 h-2.5" /> FREE DEMO
                            </span>
                          )}
                        </div>
                        <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] mt-1">{m.titleEn}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {canOpen ? (
                          <>
                            {hasRealVideo && (
                              <a
                                href={m.videoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 bg-[#E60000] text-white text-xs font-extrabold px-3 py-1.5 rounded-lg"
                              >
                                <Video className="w-3.5 h-3.5" /> Watch
                              </a>
                            )}
                            {hasRealPdf && (
                              <button
                                type="button"
                                disabled={downloadingKey === m.id}
                                onClick={() =>
                                  handleSilentPdf(m.id, m.pdfUrl!, `${m.titleEn.slice(0, 40)}.pdf`)
                                }
                                className="inline-flex items-center gap-1 bg-[#0B1B3D] text-white text-xs font-extrabold px-3 py-1.5 rounded-lg"
                              >
                                <FileText className="w-3.5 h-3.5" /> PDF
                              </button>
                            )}
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500">
                            <Lock className="w-3.5 h-3.5" /> Locked
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Enrollment Sidebar */}
          <div className="lg:col-span-4">
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4 sticky top-20">
              <div>
                <div className="text-[11px] font-bold text-slate-500 uppercase">Course Fee</div>
                {batch.isPaid ? (
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-2xl font-black text-[#0B1B3D]">₹{batch.priceInr}</span>
                    {batch.mrpInr > batch.priceInr && (
                      <span className="text-sm text-slate-400 line-through font-semibold">
                        ₹{batch.mrpInr}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="text-xl font-black text-emerald-700 mt-1">100% FREE</div>
                )}
              </div>

              {batch.syllabusPdfUrl && batch.syllabusPdfUrl !== "#batch-syllabus" && (
                <button
                  type="button"
                  disabled={downloadingKey === "syllabus"}
                  onClick={() =>
                    handleSilentPdf("syllabus", batch.syllabusPdfUrl, `${batch.slug}_Syllabus.pdf`)
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-[#0B1B3D] text-xs font-extrabold py-2.5 px-4 rounded-xl transition"
                >
                  <Download className="w-4 h-4 text-[#E60000]" />
                  {downloadingKey === "syllabus" ? "Downloading..." : "Download Syllabus PDF"}
                </button>
              )}

              {!batch.isPaid ? (
                <a
                  href={batch.telegramGroupUrl || "https://t.me/EternalCivilAcademy"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold py-3 px-4 rounded-xl transition"
                >
                  <Send className="w-4 h-4" /> Join Free Batch on Telegram
                </a>
              ) : unlockState.status === "approved" ? (
                <div className="space-y-2">
                  <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-3 text-xs font-extrabold flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> You are Enrolled in this Batch
                  </div>
                  {batch.hasPrivateTelegram && (
                    <BatchTelegramJoinButton batchId={batch.id} utr={unlockState.utr} channelCount={batch.privateTelegramCount || 1} fullWidth />
                  )}
                </div>
              ) : batch.customPaymentUrl ? (
                <a
                  href={batch.customPaymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold py-3 px-4 rounded-xl transition"
                >
                  Enroll Now →
                </a>
              ) : (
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
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
