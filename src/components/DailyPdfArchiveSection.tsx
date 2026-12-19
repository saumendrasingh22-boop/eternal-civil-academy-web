"use client";

import DeepShareButton from "@/components/DeepShareButton";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronDown, Download, FileText, Filter, RotateCcw } from "lucide-react";

interface DailyPdfItem {
  id: string;
  date: string;
  title: string;
  englishPdfUrl: string;
  hindiPdfUrl: string;
  source?: string;
}

const ALL_12_MONTHS = [
  { num: "01", label: "January" },
  { num: "02", label: "February" },
  { num: "03", label: "March" },
  { num: "04", label: "April" },
  { num: "05", label: "May" },
  { num: "06", label: "June" },
  { num: "07", label: "July" },
  { num: "08", label: "August" },
  { num: "09", label: "September" },
  { num: "10", label: "October" },
  { num: "11", label: "November" },
  { num: "12", label: "December" },
];

function formatStandardDailyTitle(iso: string): string {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return `Daily Current Affairs — ${iso}`;
  const found = ALL_12_MONTHS.find((x) => x.num === m[2]);
  return `Daily Current Affairs — ${Number(m[3])} ${found ? found.label : m[2]} ${m[1]}`;
}

function formatReadableDate(iso: string): string {
  try {
    const d = new Date(iso + "T00:00:00");
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  } catch {
    return iso;
  }
}

function formatMonthLabel(ym: string): string {
  if (!ym || ym.length < 7) return "All Months";
  const [y, m] = ym.split("-");
  const found = ALL_12_MONTHS.find((x) => x.num === m);
  return found ? `${found.label} ${y}` : ym;
}

export default function DailyPdfArchiveSection({ initialItems }: { initialItems?: DailyPdfItem[] } = {}) {
  const [items, setItems] = useState<DailyPdfItem[]>(Array.isArray(initialItems) ? initialItems : []);
  const [loading, setLoading] = useState(!(Array.isArray(initialItems) && initialItems.length > 0));
  const [selectedDate, setSelectedDate] = useState("");
  useEffect(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      const qDate = (sp.get("date") || "").trim();
      if (qDate) setSelectedDate(qDate);
    } catch {}
    const onTabReset = (ev: Event) => {
      if ((ev as CustomEvent)?.detail?.href === "/material") {
        setSelectedDate("");
      }
    };
    window.addEventListener("eca-tab-reset", onTabReset);
    return () => window.removeEventListener("eca-tab-reset", onTabReset);
  }, []);
  const [selectedMonth, setSelectedMonth] = useState("");
  const [selectedYear, setSelectedYear] = useState<string>(() => String(new Date().getFullYear()));
  const [monthMenuOpen, setMonthMenuOpen] = useState(false);
  const monthMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (monthMenuRef.current && !monthMenuRef.current.contains(e.target as Node)) {
        setMonthMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    const loadAll = async () => {
      if (!Array.isArray(initialItems) || initialItems.length === 0) {
        setLoading(true);
      }
      const merged: DailyPdfItem[] = [];
      const seen = new Set<string>();

      try {
        const res = await fetch("/api/daily-pdf-sync?_t=" + Date.now(), { cache: "no-store" });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json?.items)) {
            for (const x of json.items) {
              const k = `${x.date}::${x.title}`;
              if (!seen.has(k)) {
                seen.add(k);
                merged.push(x);
              }
            }
          }
        }
      } catch {}

      try {
        const raw = window.localStorage.getItem("eca_custom_content_v1");
        const local = raw ? JSON.parse(raw) : [];
        if (Array.isArray(local)) {
          for (const c of local) {
            const sec = String(c?.section || "").toLowerCase();
            if (!sec.includes("daily") && !sec.includes("current affairs")) continue;
            const d = String(c?.createdAt || "").slice(0, 10) || new Date().toISOString().slice(0, 10);
            const title = formatStandardDailyTitle(d);
            const k = `${d}::${title}`;
            if (!seen.has(k)) {
              seen.add(k);
              merged.push({
                id: String(c?.id || k),
                date: d,
                title,
                englishPdfUrl: String(c?.englishPdfUrl || ""),
                hindiPdfUrl: String(c?.hindiPdfUrl || ""),
                source: "admin",
              });
            }
          }
        }
      } catch {}

      merged.sort((a, b) => b.date.localeCompare(a.date));
      if (merged.length > 0 || !Array.isArray(initialItems) || initialItems.length === 0) {
        setItems(merged);
      }
      if (merged.length > 0 && merged[0].date?.length >= 4) {
        setSelectedYear(merged[0].date.slice(0, 4));
      }
      setLoading(false);
    };

    loadAll();
    window.addEventListener("eca-custom-content-updated", loadAll);
    return () => window.removeEventListener("eca-custom-content-updated", loadAll);
  }, []);

  const availableYears = useMemo(() => {
    const set = new Set<string>([selectedYear]);
    for (const it of items) {
      if (it.date && it.date.length >= 4) set.add(it.date.slice(0, 4));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [items, selectedYear]);

  const monthCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const it of items) {
      if (it.date && it.date.length >= 7) {
        const ym = it.date.slice(0, 7);
        counts[ym] = (counts[ym] || 0) + 1;
      }
    }
    return counts;
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((it) => {
      if (selectedDate && it.date !== selectedDate) return false;
      if (!selectedDate && selectedMonth && !it.date.startsWith(selectedMonth)) return false;
      return true;
    });
  }, [items, selectedDate, selectedMonth]);

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[#0B1B3D] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#E60000]" /> Daily CA Pdfs
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Filter by exact date or choose any month to browse English &amp; Hindi daily PDFs.
            </p>
          </div>

          {/* Single-Line Compact Filter Row: [Compact Date] [Month] [Reset] */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap w-full sm:w-auto">
            {/* 1. Compact Date Filter */}
            <div className="flex items-center gap-1 bg-slate-50 border border-slate-300 rounded-xl px-2 py-1.5 shrink-0">
              <Calendar className="w-3.5 h-3.5 text-[#E60000] shrink-0 hidden sm:block" />
              <input
                type="date"
                aria-label="Filter by Date"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  if (e.target.value) setSelectedMonth("");
                }}
                className="w-[112px] sm:w-[132px] text-[11px] sm:text-xs font-extrabold text-[#0B1B3D] bg-transparent focus:outline-none"
              />
            </div>

            {/* 2. Month Dropdown Right Next to Date */}
            <div className="relative flex-1 sm:flex-none" ref={monthMenuRef}>
              <button
                type="button"
                onClick={() => setMonthMenuOpen((o) => !o)}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-1 rounded-xl px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-extrabold border transition whitespace-nowrap ${
                  selectedMonth
                    ? "bg-[#E60000] text-white border-[#E60000]"
                    : "bg-slate-50 hover:bg-slate-100 text-[#0B1B3D] border-slate-300"
                }`}
              >
                <Filter className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="truncate">{selectedMonth ? formatMonthLabel(selectedMonth) : "Month"}</span>
                <ChevronDown className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 transition-transform ${monthMenuOpen ? "rotate-180" : ""}`} />
              </button>

              {monthMenuOpen && (
                <>
                  {/* Mobile dim backdrop so full 12-month list is 100% centered and readable */}
                  <div
                    className="fixed inset-0 bg-black/40 z-40 sm:hidden"
                    onClick={() => setMonthMenuOpen(false)}
                  />
                  <div className="fixed left-3 right-3 top-1/2 -translate-y-1/2 sm:translate-y-0 sm:left-auto sm:top-full sm:absolute sm:right-0 sm:mt-2 sm:w-72 bg-white rounded-2xl border border-slate-200 shadow-2xl p-3.5 z-50">
                    <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-200">
                      <span className="text-xs font-black text-[#0B1B3D] uppercase tracking-wide">
                        Select Month
                      </span>
                      <div className="flex items-center gap-2">
                        {availableYears.length > 1 ? (
                          <select
                            value={selectedYear}
                            onChange={(e) => setSelectedYear(e.target.value)}
                            aria-label="Select Year"
                            className="text-xs font-extrabold text-[#0B1B3D] bg-slate-100 border border-slate-300 rounded-lg px-2 py-0.5 focus:outline-none"
                          >
                            {availableYears.map((y) => (
                              <option key={y} value={y}>
                                {y}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="text-xs font-extrabold text-[#0B1B3D]">{selectedYear}</span>
                        )}
                        <button
                          type="button"
                          onClick={() => setMonthMenuOpen(false)}
                          className="sm:hidden text-xs font-extrabold text-[#E60000] px-1.5 py-0.5 rounded bg-red-50"
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDate("");
                        setSelectedMonth("");
                        setMonthMenuOpen(false);
                      }}
                      className={`w-full mb-2.5 px-3 py-2 rounded-xl text-xs font-extrabold text-left flex items-center justify-between transition border ${
                        !selectedMonth
                          ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                          : "bg-slate-50 hover:bg-slate-100 text-[#0B1B3D] border-slate-200"
                      }`}
                    >
                      <span>All Months</span>
                      <span className="text-[11px] font-black opacity-90">{items.length}</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      {ALL_12_MONTHS.map((m) => {
                        const ym = `${selectedYear}-${m.num}`;
                        const cnt = monthCounts[ym] || 0;
                        const active = selectedMonth === ym;
                        return (
                          <button
                            key={m.num}
                            type="button"
                            onClick={() => {
                              setSelectedDate("");
                              setSelectedMonth(ym);
                              setMonthMenuOpen(false);
                            }}
                            className={`px-3 py-2 rounded-xl text-xs font-extrabold text-left flex items-center justify-between transition border ${
                              active
                                ? "bg-[#E60000] text-white border-[#E60000] shadow-sm"
                                : "bg-white hover:bg-red-50 text-[#0B1B3D] border-slate-200"
                            }`}
                          >
                            <span className="truncate">{m.label}</span>
                            {cnt > 0 && (
                              <span
                                className={`text-[10px] font-black px-1.5 py-0.5 rounded-full shrink-0 ${
                                  active ? "bg-white/25 text-white" : "bg-red-50 text-[#E60000]"
                                }`}
                              >
                                {cnt}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* 3. Reset Button Right After Month on the Same Single Line */}
            <button
              type="button"
              onClick={() => {
                setSelectedDate("");
                setSelectedMonth("");
                setMonthMenuOpen(false);
              }}
              className={`text-[11px] sm:text-xs font-extrabold px-2.5 sm:px-3 py-1.5 rounded-xl inline-flex items-center gap-1 border transition shrink-0 whitespace-nowrap ${
                selectedDate || selectedMonth
                  ? "bg-[#E60000] hover:bg-red-700 text-white border-[#E60000]"
                  : "bg-red-50 hover:bg-red-100 text-[#E60000] border-red-200"
              }`}
            >
              <RotateCcw className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs font-bold text-slate-500">
          Loading Daily PDFs...
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-1">
          <FileText className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="text-sm font-extrabold text-[#0B1B3D]">
            {selectedDate
              ? `No Daily PDF found for ${formatReadableDate(selectedDate)}`
              : selectedMonth
                ? `No Daily PDF found for ${formatMonthLabel(selectedMonth)}`
                : "No Daily PDFs uploaded yet"}
          </p>
          <p className="text-xs text-slate-500">
            Daily Current Affairs PDFs uploaded via Admin or Telegram Bot appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex-1 min-w-[200px]">
                <span className="inline-block bg-red-50 text-[#E60000] text-[11px] font-extrabold px-2.5 py-0.5 rounded">
                  {formatReadableDate(item.date)}
                </span>
                <h3 className="text-sm font-extrabold text-[#0B1B3D] mt-1.5">
                  {formatStandardDailyTitle(item.date)}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {item.englishPdfUrl && (
                  <a
                    href={`/api/download-pdf?url=${encodeURIComponent(item.englishPdfUrl)}`}
                    download
                    rel="noopener noreferrer"
                    className="bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-bold px-3 py-2 rounded-xl inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> English PDF
                  </a>
                )}
                {item.hindiPdfUrl && (
                  <a
                    href={`/api/download-pdf?url=${encodeURIComponent(item.hindiPdfUrl)}`}
                    download
                    rel="noopener noreferrer"
                    className="bg-[#E60000] hover:bg-red-700 text-white text-xs font-bold px-3 py-2 rounded-xl inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Hindi PDF
                  </a>
                )}
                <DeepShareButton
                  path={`/material?tab=daily-pdf&date=${encodeURIComponent(item.date)}`}
                  title={formatStandardDailyTitle(item.date)}
                  subtitle="Free Daily Current Affairs PDF"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
