"use client";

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

export default function DailyPdfArchiveSection() {
  const [items, setItems] = useState<DailyPdfItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState("");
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
      setLoading(true);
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
            const title = String(c?.title || `Daily Current Affairs PDF - ${d}`);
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
      setItems(merged);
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

          <div className="flex flex-wrap items-center gap-2">
            {/* Compact 12-Month Dropdown Filter (opens all 12 months on click) */}
            <div className="relative" ref={monthMenuRef}>
              <button
                type="button"
                onClick={() => setMonthMenuOpen((o) => !o)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold border transition ${
                  selectedMonth
                    ? "bg-[#E60000] text-white border-[#E60000]"
                    : "bg-slate-50 hover:bg-slate-100 text-[#0B1B3D] border-slate-300"
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>{selectedMonth ? formatMonthLabel(selectedMonth) : "Filter by Month"}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${monthMenuOpen ? "rotate-180" : ""}`} />
              </button>

              {monthMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 sm:w-72 bg-white rounded-2xl border border-slate-200 shadow-xl p-3 z-30">
                  <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-100">
                    <span className="text-[11px] font-extrabold text-[#0B1B3D] uppercase tracking-wide">
                      Select Month
                    </span>
                    {availableYears.length > 1 ? (
                      <select
                        value={selectedYear}
                        onChange={(e) => setSelectedYear(e.target.value)}
                        aria-label="Select Year"
                        className="text-[11px] font-extrabold text-[#0B1B3D] bg-slate-100 rounded-lg px-2 py-0.5 focus:outline-none"
                      >
                        {availableYears.map((y) => (
                          <option key={y} value={y}>
                            {y}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-[11px] font-extrabold text-slate-500">{selectedYear}</span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate("");
                      setSelectedMonth("");
                      setMonthMenuOpen(false);
                    }}
                    className={`w-full mb-2 px-3 py-1.5 rounded-lg text-xs font-extrabold text-left flex items-center justify-between transition ${
                      !selectedMonth
                        ? "bg-[#0B1B3D] text-white"
                        : "bg-slate-50 hover:bg-slate-100 text-slate-700"
                    }`}
                  >
                    <span>All Months</span>
                    <span className="text-[10px] opacity-80">{items.length}</span>
                  </button>

                  <div className="grid grid-cols-2 gap-1.5">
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
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold text-left flex items-center justify-between transition border ${
                            active
                              ? "bg-[#E60000] text-white border-[#E60000]"
                              : cnt > 0
                                ? "bg-white hover:bg-red-50 text-[#0B1B3D] border-slate-200"
                                : "bg-slate-50/70 hover:bg-slate-100 text-slate-500 border-slate-100"
                          }`}
                        >
                          <span className="truncate">{m.label}</span>
                          {cnt > 0 && (
                            <span
                              className={`text-[10px] font-extrabold px-1.5 rounded-full ${
                                active ? "bg-white/20 text-white" : "bg-red-50 text-[#E60000]"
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
              )}
            </div>

            <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5">
              <span className="text-[11px] font-bold text-slate-600">Select Date:</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  if (e.target.value) setSelectedMonth("");
                }}
                className="text-xs font-bold text-[#0B1B3D] bg-transparent focus:outline-none"
              />
            </div>

            {(selectedDate || selectedMonth) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedDate("");
                  setSelectedMonth("");
                }}
                className="bg-red-50 hover:bg-red-100 text-[#E60000] text-xs font-bold px-3 py-1.5 rounded-xl inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </button>
            )}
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
              <div>
                <span className="inline-block bg-red-50 text-[#E60000] text-[11px] font-extrabold px-2.5 py-0.5 rounded">
                  {formatReadableDate(item.date)}
                </span>
                <h3 className="text-sm font-extrabold text-[#0B1B3D] mt-1.5">
                  {item.title}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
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
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
