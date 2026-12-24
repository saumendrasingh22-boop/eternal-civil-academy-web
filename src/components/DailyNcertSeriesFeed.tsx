"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, Calendar, Download, PlayCircle } from "lucide-react";
import { NCERT_SUB_FILTERS, formatNcertTopicTitle } from "@/lib/ncertDisplay";

interface DailyTestMeta {
  id: string;
  slug?: string;
  date: string;
  title: string;
  subject?: string;
  subSubject?: string;
  phase?: string;
  totalQuestions: number;
  jsonUrl: string;
  englishPdfUrl: string;
  hindiPdfUrl: string;
}

const STORAGE_PREFIX = "eca_daily_25mcq_attempt_v1_";

function getTestKey(t: DailyTestMeta): string {
  const s = String(t.slug || "").trim();
  return s || t.date;
}

function fmtDate(iso: string): string {
  try {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return iso;
  }
}

export default function DailyNcertSeriesFeed() {
  const [tests, setTests] = useState<DailyTestMeta[]>([]);
  const [scores, setScores] = useState<Record<string, { score: number; total: number }>>({});
  const [subjectFilter, setSubjectFilter] = useState<string>("All");
  const [subSubjectFilter, setSubSubjectFilter] = useState<string>("All");
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    fetch("/api/cms-state?key=daily_practice_tests")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active) return;
        const arr: DailyTestMeta[] = Array.isArray(d?.value) ? d.value : [];
        const sorted = [...arr].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
        setTests(sorted);
        const sc: Record<string, { score: number; total: number }> = {};
        sorted.forEach((t) => {
          const key = getTestKey(t);
          try {
            const raw = localStorage.getItem(STORAGE_PREFIX + key);
            if (raw) {
              const p = JSON.parse(raw);
              if (p.submitted) sc[key] = { score: p.score, total: p.total };
            }
          } catch {}
        });
        setScores(sc);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const subjectCounts = useMemo(() => {
    const map = new Map<string, number>();
    tests.forEach((t) => {
      const sub = String(t.subject || "").trim();
      if (sub) map.set(sub, (map.get(sub) || 0) + 1);
    });
    return Array.from(map.entries());
  }, [tests]);

  const activeSubOptions = useMemo(() => {
    return NCERT_SUB_FILTERS[subjectFilter] || [];
  }, [subjectFilter]);

  const subSubjectCounts = useMemo(() => {
    const map = new Map<string, number>();
    tests.forEach((t) => {
      if (String(t.subject || "").trim() === subjectFilter) {
        const ss = String(t.subSubject || "").trim();
        if (ss) map.set(ss, (map.get(ss) || 0) + 1);
      }
    });
    return map;
  }, [tests, subjectFilter]);

  const visibleTests = useMemo(() => {
    return tests.filter((t) => {
      if (subjectFilter !== "All" && String(t.subject || "").trim() !== subjectFilter) {
        return false;
      }
      if (subSubjectFilter !== "All" && String(t.subSubject || "").trim() !== subSubjectFilter) {
        return false;
      }
      return true;
    });
  }, [tests, subjectFilter, subSubjectFilter]);

  if (loading) {
    return (
      <div className="mb-8 space-y-4 min-h-[420px]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="h-6 w-56 bg-slate-200 rounded-lg animate-pulse" />
          <div className="h-4 w-28 bg-slate-200 rounded-lg animate-pulse" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="bg-white rounded-2xl border border-slate-200 p-5 h-52 animate-pulse flex flex-col justify-between">
              <div className="space-y-3">
                <div className="h-5 w-24 bg-slate-200 rounded-lg" />
                <div className="h-5 w-full bg-slate-200 rounded-lg" />
                <div className="h-4 w-3/4 bg-slate-100 rounded-lg" />
              </div>
              <div className="h-9 w-full bg-slate-200 rounded-xl" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (tests.length === 0) {
    return (
      <div className="mb-8 min-h-[320px] flex items-center justify-center bg-white rounded-2xl border border-slate-200 p-8 text-center">
        <p className="text-sm font-bold text-slate-600">
          Daily Live NCERT Quizzes will appear here shortly.
        </p>
      </div>
    );
  }

  return (
    <div className="mb-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1B3D]">
            Daily Live NCERT Quiz Series ({tests.length})
          </h2>
        </div>
        <Link
          href="/daily-practice-test"
          className="text-xs font-extrabold text-[#E60000] hover:underline"
        >
          Open Full Archive &rarr;
        </Link>
      </div>

      {/* Level 1: Main Subject Filters */}
      {subjectCounts.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSubjectFilter("All");
                setSubSubjectFilter("All");
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                subjectFilter === "All"
                  ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              All ({tests.length})
            </button>
            {subjectCounts.map(([sub, cnt]) => (
              <button
                key={sub}
                type="button"
                onClick={() => {
                  setSubjectFilter(sub);
                  setSubSubjectFilter("All");
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                  subjectFilter === sub
                    ? "bg-[#E60000] text-white border-[#E60000]"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {sub} ({cnt})
              </button>
            ))}
          </div>

          {/* Level 2: Sub-Subject Filters (History -> Ancient/Medieval/Modern, Geography -> World/Indian, General Science -> Physics/Chemistry/Biology) */}
          {activeSubOptions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pl-1 pt-0.5">
              <button
                type="button"
                onClick={() => setSubSubjectFilter("All")}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition ${
                  subSubjectFilter === "All"
                    ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                All {subjectFilter}
              </button>
              {activeSubOptions.map((ss) => {
                const cnt = subSubjectCounts.get(ss) || 0;
                return (
                  <button
                    key={ss}
                    type="button"
                    onClick={() => setSubSubjectFilter(ss)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition ${
                      subSubjectFilter === ss
                        ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {ss}{cnt > 0 ? ` (${cnt})` : ""}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {visibleTests.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs sm:text-sm font-bold text-slate-500">
          इस सेक्शन के नए टेस्ट जल्द ही लाइव होंगे (No quizzes in {subSubjectFilter !== "All" ? subSubjectFilter : subjectFilter} yet).
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleTests.map((t) => {
            const testKey = getTestKey(t);
            const sc = scores[testKey];
            const displayTitle = formatNcertTopicTitle(t);
            return (
              <div
                key={testKey}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 bg-blue-50 text-[#0B1B3D] text-[11px] font-extrabold px-2.5 py-1 rounded-lg">
                      <Calendar className="w-3 h-3 text-[#E60000]" /> {fmtDate(t.date)}
                    </span>
                    {sc ? (
                      <span className="bg-green-100 text-green-800 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                        Score: {sc.score}/{sc.total}
                      </span>
                    ) : (
                      <span className="bg-red-50 text-[#E60000] text-[10px] font-extrabold px-2.5 py-0.5 rounded-full">
                        {t.totalQuestions || 20} MCQs
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-base font-extrabold text-[#0B1B3D] mt-3 leading-snug">
                    {displayTitle}
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    English &amp; हिन्दी &bull; +1 / -1/3 Negative &bull; Detailed Analysis
                  </p>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <Link
                    href={`/daily-practice-test?test=${encodeURIComponent(testKey)}`}
                    className="w-full inline-flex items-center justify-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold py-2.5 px-4 rounded-xl transition"
                  >
                    <PlayCircle className="w-4 h-4" /> {sc ? "Review / Re-Attempt" : "Start Live Test"}
                  </Link>
                  <div className="flex items-center gap-2">
                    {t.englishPdfUrl && (
                      <a
                        href={`/api/download-pdf?url=${encodeURIComponent(t.englishPdfUrl)}`}
                        download
                        rel="noopener noreferrer"
                        className="flex-1 inline-flex items-center justify-center gap-1 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-[11px] font-extrabold py-1.5 px-2 rounded-lg transition"
                      >
                        <Download className="w-3 h-3" /> English PDF
                      </a>
                    )}
                    {t.hindiPdfUrl && (
                      <a
                        href={`/api/download-pdf?url=${encodeURIComponent(t.hindiPdfUrl)}`}
                        download
                        rel="noopener noreferrer"
                        className="flex-1 inline-flex items-center justify-center gap-1 bg-red-50 hover:bg-red-100 text-[#E60000] text-[11px] font-extrabold py-1.5 px-2 rounded-lg transition"
                      >
                        <Download className="w-3 h-3" /> Hindi PDF
                      </a>
                    )}
                  </div>
                  <Link
                    href={`/test-series/free-ncert/${encodeURIComponent(testKey)}`}
                    className="w-full inline-flex items-center justify-center gap-1.5 bg-blue-50/70 hover:bg-blue-100/80 text-[#0B1B3D] border border-blue-200/70 text-[11px] font-extrabold py-1.5 px-3 rounded-lg transition"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[#E60000]" /> Read Questions &amp; Explanations
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
