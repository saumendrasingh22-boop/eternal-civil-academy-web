"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  ListChecks,
  Calendar,
  CheckCircle2,
  FileText,
} from "lucide-react";
import SmartQuizzesFeed from "@/components/SmartQuizzesFeed";
import DualPdfButton from "@/components/DualPdfButton";
import UpiUnlockModal from "@/components/UpiUnlockModal";
import { getItemUnlockState } from "@/lib/paymentOrdersStore";

interface MonthlyCustomItem {
  id: string;
  section?: string;
  title?: string;
  subtitle?: string;
  priceInr?: number;
  englishPdfUrl?: string;
  hindiPdfUrl?: string;
  createdAt?: string;
}

const BUILTIN_MONTHLY_EDITIONS: MonthlyCustomItem[] = [
  {
    id: "builtin-monthly-mag-2026-11",
    section: "Monthly Magazine",
    title: "November 2026 — Monthly Current Affairs Magazine",
    subtitle: "Complete Monthly Compilation • Bilingual (Hindi + English)",
    priceInr: 0,
    englishPdfUrl: "/pdfs/monthly-magazine/ECA_Monthly_Magazine_English_November_2026.pdf",
    hindiPdfUrl: "/pdfs/monthly-magazine/ECA_Monthly_Magazine_Hindi_November_2026.pdf",
    createdAt: "2026-11-30",
  },
  {
    id: "builtin-monthly-mcq-2026-11",
    section: "Monthly Magazine MCQ",
    title: "November 2026 — Monthly Current Affairs 150-MCQ Bank",
    subtitle: "Solved Objective Practice Bank • Bilingual (Hindi + English)",
    priceInr: 0,
    englishPdfUrl: "/pdfs/monthly-magazine/ECA_Monthly_150_MCQs_English_November_2026.pdf",
    hindiPdfUrl: "/pdfs/monthly-magazine/ECA_Monthly_150_MCQs_Hindi_November_2026.pdf",
    createdAt: "2026-11-30",
  },
];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const MONTH_PATTERNS: Array<{ idx: number; re: RegExp }> = [
  { idx: 0, re: /\b(?:january|jan)\b|जनवरी/i },
  { idx: 1, re: /\b(?:february|feb)\b|फरवरी/i },
  { idx: 2, re: /\b(?:march|mar)\b|मार्च/i },
  { idx: 3, re: /\b(?:april|apr)\b|अप्रैल/i },
  { idx: 4, re: /\bmay\b|मई/i },
  { idx: 5, re: /\b(?:june|jun)\b|जून/i },
  { idx: 6, re: /\b(?:july|jul)\b|जुलाई/i },
  { idx: 7, re: /\b(?:august|aug)\b|अगस्त/i },
  { idx: 8, re: /\b(?:september|sept|sep)\b|सितंबर|सितम्बर/i },
  { idx: 9, re: /\b(?:october|oct)\b|अक्टूबर|अक्तूबर/i },
  { idx: 10, re: /\b(?:november|nov)\b|नवंबर|नवम्बर/i },
  { idx: 11, re: /\b(?:december|dec)\b|दिसंबर|दिसम्बर/i },
];

function isMonthlyRelated(item: MonthlyCustomItem): boolean {
  const sec = String(item?.section || "").toLowerCase();
  return sec.includes("monthly magazine") || sec.includes("monthly mcq") || sec.includes("monthly current");
}

function isMcqItem(item: MonthlyCustomItem): boolean {
  const sec = String(item?.section || "").toLowerCase();
  const title = String(item?.title || "").toLowerCase();
  if (sec.includes("mcq") || sec.includes("quiz") || sec.includes("question bank")) {
    return true;
  }
  return /\b(mcq|mcqs|question bank|objective|quiz|practice set)\b|प्रश्नावली|बहुविकल्पीय/i.test(
    title
  );
}

function extractMonthKey(item: MonthlyCustomItem): { key: string; label: string; sortVal: number } {
  const title = String(item?.title || "");
  const yearMatch = title.match(/\b(20\d{2})\b/);
  let monthIdx = -1;
  for (const m of MONTH_PATTERNS) {
    if (m.re.test(title)) {
      monthIdx = m.idx;
      break;
    }
  }
  if (monthIdx >= 0) {
    const yr = yearMatch
      ? Number(yearMatch[1])
      : item?.createdAt && /^\d{4}/.test(item.createdAt)
      ? Number(item.createdAt.slice(0, 4))
      : new Date().getFullYear();
    const mm = String(monthIdx + 1).padStart(2, "0");
    return {
      key: `${yr}-${mm}`,
      label: `${MONTH_NAMES[monthIdx]} ${yr}`,
      sortVal: yr * 100 + (monthIdx + 1),
    };
  }

  const created = String(item?.createdAt || "");
  const dateMatch = created.match(/^(\d{4})-(\d{2})/);
  if (dateMatch) {
    const yr = Number(dateMatch[1]);
    const mo = Math.max(1, Math.min(12, Number(dateMatch[2])));
    return {
      key: `${yr}-${String(mo).padStart(2, "0")}`,
      label: `${MONTH_NAMES[mo - 1]} ${yr}`,
      sortVal: yr * 100 + mo,
    };
  }

  return { key: "other", label: "Latest Editions", sortVal: 0 };
}

function mergeWithBuiltinEditions(remoteItems: MonthlyCustomItem[]): MonthlyCustomItem[] {
  const filteredRemote = remoteItems.filter(isMonthlyRelated);
  const existingIds = new Set(filteredRemote.map((it) => it.id));
  const existingMonthSlots = new Set(
    filteredRemote.map((it) => `${extractMonthKey(it).key}::${isMcqItem(it) ? "mcq" : "mag"}`)
  );

  const fallbackBuiltins = BUILTIN_MONTHLY_EDITIONS.filter((b) => {
    const slotKey = `${extractMonthKey(b).key}::${isMcqItem(b) ? "mcq" : "mag"}`;
    return !existingIds.has(b.id) && !existingMonthSlots.has(slotKey);
  });

  return [...filteredRemote, ...fallbackBuiltins];
}

export default function MonthlyMagazinePage() {
  const [subTab, setSubTab] = useState<"magazine" | "mcq">("magazine");
  const [selectedMonth, setSelectedMonth] = useState<string>("all");
  const [items, setItems] = useState<MonthlyCustomItem[]>(BUILTIN_MONTHLY_EDITIONS);
  const [loaded, setLoaded] = useState(false);
  const [tick, setTick] = useState(0);

  const selectSubTab = (next: "magazine" | "mcq") => {
    setSubTab(next);
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", next);
        window.history.pushState({ ecaMonthlyTab: next }, "", url.toString());
      } catch {}
    }
  };

  useEffect(() => {
    const syncTabFromUrl = () => {
      if (typeof window === "undefined") return;
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "mcq") setSubTab("mcq");
      else if (tab === "magazine") setSubTab("magazine");
    };
    syncTabFromUrl();
    window.addEventListener("popstate", syncTabFromUrl);

    const apply = (arr: MonthlyCustomItem[]) => {
      setItems(mergeWithBuiltinEditions(arr));
    };

    const loadLocal = () => {
      try {
        const parsed = JSON.parse(window.localStorage.getItem("eca_custom_content_v1") || "[]");
        if (Array.isArray(parsed)) apply(parsed);
      } catch {}
    };

    loadLocal();
    fetch("/api/cms-state?key=custom_content&_t=" + Date.now(), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.synced && Array.isArray(d.value)) {
          apply(d.value);
          try {
            window.localStorage.setItem("eca_custom_content_v1", JSON.stringify(d.value));
          } catch {}
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true));

    const onUpi = () => setTick((t) => t + 1);
    window.addEventListener("eca-custom-content-updated", loadLocal);
    window.addEventListener("eca-upi-orders-updated", onUpi);
    return () => {
      window.removeEventListener("popstate", syncTabFromUrl);
      window.removeEventListener("eca-custom-content-updated", loadLocal);
      window.removeEventListener("eca-upi-orders-updated", onUpi);
    };
  }, []);

  const enrichedItems = useMemo(
    () =>
      items.map((it) => ({
        item: it,
        isMcq: isMcqItem(it),
        month: extractMonthKey(it),
      })),
    [items]
  );

  const availableMonths = useMemo(() => {
    const map = new Map<string, { key: string; label: string; sortVal: number }>();
    for (const e of enrichedItems) {
      if (!map.has(e.month.key)) map.set(e.month.key, e.month);
    }
    return Array.from(map.values()).sort((a, b) => b.sortVal - a.sortVal);
  }, [enrichedItems]);

  const magazineItems = useMemo(
    () =>
      enrichedItems.filter(
        (e) => !e.isMcq && (selectedMonth === "all" || e.month.key === selectedMonth)
      ),
    [enrichedItems, selectedMonth]
  );

  const mcqItems = useMemo(
    () =>
      enrichedItems.filter(
        (e) => e.isMcq && (selectedMonth === "all" || e.month.key === selectedMonth)
      ),
    [enrichedItems, selectedMonth]
  );

  const totalMagCount = useMemo(
    () => enrichedItems.filter((e) => !e.isMcq).length,
    [enrichedItems]
  );
  const totalMcqCount = useMemo(
    () => enrichedItems.filter((e) => e.isMcq).length,
    [enrichedItems]
  );

  const activeList = subTab === "magazine" ? magazineItems : mcqItems;

  return (
    <div
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6"
      data-tick={tick}
    >
      {/* Header Banner */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm">
        <span className="inline-block bg-red-50 text-[#E60000] text-xs font-extrabold px-3 py-1 rounded-full uppercase tracking-wider">
          Bilingual Monthly Compilation
        </span>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1B3D] mt-3">
          Monthly Current Affairs Magazine &amp; MCQ Bank
        </h1>
        <p className="text-sm sm:text-base text-slate-600 mt-2 max-w-3xl leading-relaxed">
          हर महीने की द्विभाषी (हिन्दी + English) करंट अफेयर्स मैगज़ीन और उसी महीने के
          ऑब्जेक्टिव करंट अफेयर्स MCQ बैंक — UPSC, UPPSC, BPSC, MPPSC और RO/ARO के लिए।
        </p>
      </div>

      {/* Sub-Tabs + Month Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-2 sm:p-3 shadow-sm space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => selectSubTab("magazine")}
            className={`flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-colors ${
              subTab === "magazine"
                ? "bg-[#E60000] text-white shadow-sm"
                : "bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Monthly Magazine</span>
            {totalMagCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                  subTab === "magazine"
                    ? "bg-white/20 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {totalMagCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => selectSubTab("mcq")}
            className={`flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition-colors ${
              subTab === "mcq"
                ? "bg-[#0B1B3D] text-white shadow-sm"
                : "bg-slate-50 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <ListChecks className="w-4 h-4 shrink-0" />
            <span>Monthly Current Affairs MCQ</span>
            {totalMcqCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                  subTab === "mcq"
                    ? "bg-white/20 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {totalMcqCount}
              </span>
            )}
          </button>
        </div>

        {/* Same-Month Filter Row */}
        {availableMonths.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-500 px-1">
              <Calendar className="w-3.5 h-3.5 text-[#E60000]" />
              माह चुनें / Month:
            </span>
            <button
              type="button"
              onClick={() => setSelectedMonth("all")}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                selectedMonth === "all"
                  ? "bg-[#0B1B3D] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              All Months
            </button>
            {availableMonths.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setSelectedMonth(m.key)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                  selectedMonth === m.key
                    ? "bg-[#E60000] text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Active Sub-Tab PDF Cards */}
      {activeList.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {activeList.map(({ item: it, month }) => {
            const price = Number(it.priceInr || 0);
            const isPaid = price > 0;
            const u = isPaid ? getItemUnlockState(it.id) : { status: "approved" as const };
            return (
              <div
                key={it.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-extrabold">
                    <span className="bg-slate-100 text-[#0B1B3D] px-2 py-0.5 rounded">
                      {month.label}
                    </span>
                    <span className="bg-red-50 text-[#E60000] px-2 py-0.5 rounded">
                      {subTab === "magazine" ? "Monthly Magazine" : "Monthly CA MCQ"}
                    </span>
                    <span
                      className={
                        isPaid
                          ? "bg-amber-50 text-amber-800 px-2 py-0.5 rounded"
                          : "bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded"
                      }
                    >
                      {isPaid ? `Rs ${price}` : "FREE"}
                    </span>
                  </div>
                  <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D] mt-1.5 leading-snug">
                    {it.title}
                  </h2>
                  {it.subtitle && (
                    <p className="text-xs text-slate-500 mt-1">{it.subtitle}</p>
                  )}
                </div>

                {u.status === "approved" ? (
                  <div className="flex items-center gap-2 shrink-0">
                    {isPaid && (
                      <span className="text-xs font-bold text-emerald-700 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Unlocked
                      </span>
                    )}
                    <DualPdfButton
                      title={it.title || "Monthly PDF"}
                      englishUrl={it.englishPdfUrl}
                      hindiUrl={it.hindiPdfUrl}
                      compact
                    />
                  </div>
                ) : (
                  <UpiUnlockModal
                    itemId={it.id}
                    itemType="premium_notes"
                    itemTitle={it.title || "Monthly PDF"}
                    priceInr={price}
                    unlockStatus={u.status}
                    pendingUtr={u.utr}
                    onOrderSubmitted={() => setTick((t) => t + 1)}
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : loaded ? (
        <div className="bg-slate-50 rounded-2xl border border-dashed border-slate-300 p-8 text-center">
          <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <p className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
            {subTab === "magazine"
              ? "इस माह की Monthly Magazine जल्द उपलब्ध होगी"
              : "इस माह के Current Affairs MCQ PDF जल्द उपलब्ध होंगे"}
          </p>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            {subTab === "magazine"
              ? "Monthly Current Affairs Magazine PDFs (English & Hindi) will appear here automatically once uploaded."
              : "Monthly Current Affairs 150-MCQ Bank PDFs (English & Hindi) will appear here automatically once uploaded."}
          </p>
        </div>
      ) : null}

      {/* Interactive Online Monthly MCQ Quizzes inside the MCQ Sub-Tab */}
      {subTab === "mcq" && <SmartQuizzesFeed targetSection="monthly_magazine" />}
    </div>
  );
}
