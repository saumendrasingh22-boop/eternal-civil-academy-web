"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Search,
  BookOpen,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Target,
  Calculator,
  ClipboardCheck,
} from "lucide-react";
import type { TrendingTopicArticle } from "@/data/trendingTopics/types";

interface TrendingTopicReaderProps {
  topic: TrendingTopicArticle;
  prevTopic?: { subjectSlug: string; slug: string; titleHi: string; titleEn: string } | null;
  nextTopic?: { subjectSlug: string; slug: string; titleHi: string; titleEn: string } | null;
}

export default function TrendingTopicReader({
  topic,
  prevTopic,
  nextTopic,
}: TrendingTopicReaderProps) {
  const [lang, setLang] = useState<"both" | "hi" | "en">("both");
  const [query, setQuery] = useState("");
  const [onlyImp, setOnlyImp] = useState(false);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return topic.entries.filter((entry) => {
      if (onlyImp && !entry.importance) return false;
      if (!q) return true;
      return (
        entry.codeEn.toLowerCase().includes(q) ||
        entry.codeHi.toLowerCase().includes(q) ||
        entry.textEn.toLowerCase().includes(q) ||
        entry.textHi.toLowerCase().includes(q) ||
        (entry.noteEn && entry.noteEn.toLowerCase().includes(q)) ||
        (entry.noteHi && entry.noteHi.toLowerCase().includes(q))
      );
    });
  }, [topic.entries, query, onlyImp]);

  const vImpCount = useMemo(
    () => topic.entries.filter((e) => e.importance === "V Imp").length,
    [topic.entries]
  );

  return (
    <div className="space-y-6">
      {/* Sticky Controls Bar: Language Toggle + In-Page Search + V Imp Filter */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl text-xs font-extrabold">
            <button
              type="button"
              onClick={() => setLang("both")}
              className={`px-3 py-1.5 rounded-lg transition ${
                lang === "both"
                  ? "bg-[#0B1B3D] text-white shadow-xs"
                  : "text-slate-700 hover:bg-white/70"
              }`}
            >
              Both (द्विभाषी)
            </button>
            <button
              type="button"
              onClick={() => setLang("hi")}
              className={`px-3 py-1.5 rounded-lg transition ${
                lang === "hi"
                  ? "bg-[#E60000] text-white shadow-xs"
                  : "text-slate-700 hover:bg-white/70"
              }`}
            >
              हिन्दी
            </button>
            <button
              type="button"
              onClick={() => setLang("en")}
              className={`px-3 py-1.5 rounded-lg transition ${
                lang === "en"
                  ? "bg-[#0B1B3D] text-white shadow-xs"
                  : "text-slate-700 hover:bg-white/70"
              }`}
            >
              English
            </button>
          </div>

          <button
            type="button"
            onClick={() => setOnlyImp((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition ${
              onlyImp
                ? "bg-red-50 border-[#E60000] text-[#E60000]"
                : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            {onlyImp
              ? "Showing Imp Only"
              : `High-Yield Filter (${vImpCount} V Imp)`}
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="अनुच्छेद संख्या या कीवर्ड खोजें... / Search Article number or keyword..."
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B1B3D]/20 focus:border-[#0B1B3D] text-slate-800"
          />
        </div>
      </div>

      {/* Topic Intro Card */}
      <div className="bg-gradient-to-br from-slate-50 to-white rounded-2xl border border-slate-200 p-5 space-y-2.5">
        {(lang === "both" || lang === "hi") && (
          <p className="text-slate-800 text-sm sm:text-base leading-relaxed font-medium">
            {topic.introHi}
          </p>
        )}
        {(lang === "both" || lang === "en") && (
          <p
            className={`text-slate-600 text-sm sm:text-[15px] leading-relaxed ${
              lang === "both" ? "pt-2 border-t border-slate-200/70" : ""
            }`}
          >
            {topic.introEn}
          </p>
        )}
      </div>

      {/* Articles List */}
      <section aria-label="Important Articles List" className="space-y-3.5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1B3D] flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#E60000]" />
            {lang === "en"
              ? `Key Articles (${filteredEntries.length})`
              : `प्रमुख अनुच्छेद (${filteredEntries.length})`}
          </h2>
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-xs font-bold text-[#E60000] hover:underline"
            >
              Clear filter
            </button>
          )}
        </div>

        {filteredEntries.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            कोई मिलता-जुलता अनुच्छेद नहीं मिला। / No matching article found.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredEntries.map((entry, idx) => (
              <article
                key={`${entry.codeEn}-${idx}`}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs hover:border-slate-300 transition"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#0B1B3D] text-white text-xs sm:text-sm font-extrabold tracking-tight">
                      {lang === "en"
                        ? entry.codeEn
                        : lang === "hi"
                        ? entry.codeHi
                        : `${entry.codeHi} • ${entry.codeEn}`}
                    </span>
                    {entry.importance === "V Imp" && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-red-50 border border-red-200 text-[#E60000] text-[11px] font-extrabold">
                        V Imp
                      </span>
                    )}
                    {entry.importance === "Imp" && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-extrabold">
                        Imp
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  {(lang === "both" || lang === "hi") && (
                    <p className="text-slate-900 text-[15px] sm:text-base leading-relaxed font-medium">
                      {entry.textHi}
                    </p>
                  )}
                  {(lang === "both" || lang === "en") && (
                    <p
                      className={`text-slate-700 text-sm sm:text-[15px] leading-relaxed ${
                        lang === "both" ? "pt-2 border-t border-slate-100" : ""
                      }`}
                    >
                      {entry.textEn}
                    </p>
                  )}
                </div>

                {(entry.noteHi || entry.noteEn) && (
                  <div className="mt-3 rounded-xl bg-amber-50/70 border border-amber-200/80 px-3.5 py-2.5 text-xs sm:text-sm text-amber-950 space-y-1">
                    {(lang === "both" || lang === "hi") && entry.noteHi && (
                      <p className="font-medium leading-relaxed">
                        <span className="font-extrabold">परीक्षा नोट: </span>
                        {entry.noteHi}
                      </p>
                    )}
                    {(lang === "both" || lang === "en") && entry.noteEn && (
                      <p className="leading-relaxed text-amber-900">
                        <span className="font-extrabold">Exam Note: </span>
                        {entry.noteEn}
                      </p>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Special Callout Boxes */}
      {topic.callouts && topic.callouts.length > 0 && (
        <section className="space-y-4">
          {topic.callouts.map((box, idx) => (
            <div
              key={idx}
              className="bg-gradient-to-br from-[#0B1B3D]/5 via-white to-red-50/40 rounded-2xl border border-[#0B1B3D]/15 p-5 space-y-3"
            >
              <h3 className="text-base sm:text-lg font-extrabold text-[#0B1B3D]">
                {lang === "en"
                  ? box.titleEn
                  : lang === "hi"
                  ? box.titleHi
                  : `${box.titleHi} / ${box.titleEn}`}
              </h3>
              {(lang === "both" || lang === "hi") && (
                <ul className="space-y-1.5 list-disc pl-5 text-sm sm:text-[15px] text-slate-800 leading-relaxed">
                  {box.bodyHi.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              )}
              {(lang === "both" || lang === "en") && (
                <ul
                  className={`space-y-1.5 list-disc pl-5 text-sm text-slate-700 leading-relaxed ${
                    lang === "both" ? "pt-2.5 border-t border-slate-200/80" : ""
                  }`}
                >
                  {box.bodyEn.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Bilingual Exam FAQs */}
      {topic.faqs.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <h2 className="text-lg font-extrabold text-[#0B1B3D] flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-[#E60000]" />
            {lang === "en"
              ? "Frequently Asked Exam Questions (FAQs)"
              : "परीक्षा में पूछे जाने वाले महत्वपूर्ण प्रश्न (FAQs)"}
          </h2>
          <div className="divide-y divide-slate-100">
            {topic.faqs.map((faq, idx) => (
              <div key={idx} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                {(lang === "both" || lang === "hi") && (
                  <>
                    <h3 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                      {faq.qHi}
                    </h3>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {faq.aHi}
                    </p>
                  </>
                )}
                {(lang === "both" || lang === "en") && (
                  <div className={lang === "both" ? "pt-1.5" : ""}>
                    <h3 className="text-sm font-bold text-slate-800">{faq.qEn}</h3>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {faq.aEn}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Prev / Next Topic Navigation */}
      <nav
        aria-label="Topic Navigation"
        className="grid grid-cols-1 sm:grid-cols-2 gap-3"
      >
        {prevTopic ? (
          <Link
            href={`/trending-topics/${prevTopic.subjectSlug}/${prevTopic.slug}`}
            className="group flex items-center gap-3 p-4 rounded-2xl bg-white border border-slate-200 hover:border-[#0B1B3D] transition"
          >
            <ChevronLeft className="w-5 h-5 text-slate-400 group-hover:text-[#0B1B3D] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                पिछला टॉपिक / Previous
              </div>
              <div className="text-sm font-extrabold text-[#0B1B3D] truncate">
                {lang === "en" ? prevTopic.titleEn : prevTopic.titleHi}
              </div>
            </div>
          </Link>
        ) : (
          <div />
        )}

        {nextTopic && (
          <Link
            href={`/trending-topics/${nextTopic.subjectSlug}/${nextTopic.slug}`}
            className="group flex items-center justify-end gap-3 p-4 rounded-2xl bg-white border border-slate-200 hover:border-[#E60000] transition text-right"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                अगला टॉपिक / Next
              </div>
              <div className="text-sm font-extrabold text-[#0B1B3D] truncate">
                {lang === "en" ? nextTopic.titleEn : nextTopic.titleHi}
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-[#E60000] shrink-0" />
          </Link>
        )}
      </nav>

      {/* Conversion / Practice Cross-Links */}
      <div className="bg-[#0B1B3D] text-white rounded-2xl p-5 sm:p-6">
        <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300 mb-1">
          Eternal Civil Academy • Practice & Tools
        </div>
        <h3 className="text-base sm:text-lg font-extrabold mb-3">
          इस टॉपिक को पढ़ने के बाद अब लाइव अभ्यास और कट-ऑफ विश्लेषण करें
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <Link
            href="/daily-practice-test"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 transition text-xs sm:text-sm font-bold"
          >
            <Target className="w-4 h-4 text-amber-300 shrink-0" />
            Daily NCERT Practice Test
          </Link>
          <Link
            href="/student-hub/cut-off-predictor"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 transition text-xs sm:text-sm font-bold"
          >
            <Calculator className="w-4 h-4 text-emerald-300 shrink-0" />
            AI Cut-Off Predictor
          </Link>
          <Link
            href="/test-series"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#E60000] hover:bg-red-700 transition text-xs sm:text-sm font-extrabold"
          >
            <ClipboardCheck className="w-4 h-4 shrink-0" />
            UPSC / UPPSC Test Series
          </Link>
        </div>
      </div>
    </div>
  );
}
