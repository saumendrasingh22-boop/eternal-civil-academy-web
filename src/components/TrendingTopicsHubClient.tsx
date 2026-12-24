"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, ArrowRight, Layers, Search, X } from "lucide-react";

export interface TrendingTopicCardItem {
  slug: string;
  subjectSlug: string;
  partBadgeHi: string;
  titleHi: string;
  titleEn: string;
  introHi: string;
  entryCount: number;
  indexInSubject: number;
}

export interface TrendingSubjectGroup {
  slug: string;
  titleHi: string;
  titleEn: string;
  shortHi: string;
  shortEn: string;
  badge: string;
  topics: TrendingTopicCardItem[];
}

export default function TrendingTopicsHubClient({
  groups,
}: {
  groups: TrendingSubjectGroup[];
}) {
  const [selectedSubject, setSelectedSubject] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    const syncFromUrl = () => {
      if (typeof window === "undefined") return;
      const sub = new URLSearchParams(window.location.search).get("subject");
      if (sub && groups.some((g) => g.slug === sub)) {
        setSelectedSubject(sub);
      } else {
        setSelectedSubject("all");
      }
    };
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, [groups]);

  const handleSelectSubject = (slug: string) => {
    setSelectedSubject(slug);
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        if (slug === "all") url.searchParams.delete("subject");
        else url.searchParams.set("subject", slug);
        window.history.pushState({ ecaTrendingSubject: slug }, "", url.toString());
      } catch {}
    }
  };

  const totalTopics = useMemo(
    () => groups.reduce((acc, g) => acc + g.topics.length, 0),
    [groups]
  );

  const visibleGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups
      .filter((g) => selectedSubject === "all" || g.slug === selectedSubject)
      .map((g) => ({
        ...g,
        topics: q
          ? g.topics.filter((t) =>
              `${t.titleHi} ${t.titleEn} ${t.partBadgeHi} ${t.introHi}`
                .toLowerCase()
                .includes(q)
            )
          : g.topics,
      }))
      .filter((g) => g.topics.length > 0);
  }, [groups, selectedSubject, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Subject-Wise Filter + Quick Topic Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#0B1B3D]">
            <Layers className="w-4 h-4 text-[#E60000]" />
            <span>विषय चुनें / Filter by Subject</span>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="टॉपिक या अनुच्छेद खोजें (जैसे: मौलिक अधिकार)"
              className="w-full pl-8 pr-8 py-1.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-[#0B1B3D] focus:outline-none text-xs font-semibold text-slate-800 placeholder:text-slate-400 transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSelectSubject("all")}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition ${
              selectedSubject === "all"
                ? "bg-[#0B1B3D] text-white shadow-sm"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            <span>सभी विषय (All)</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                selectedSubject === "all"
                  ? "bg-white/20 text-white"
                  : "bg-white text-slate-700"
              }`}
            >
              {totalTopics}
            </span>
          </button>

          {groups.map((g) => {
            const active = selectedSubject === g.slug;
            return (
              <button
                key={g.slug}
                type="button"
                onClick={() => handleSelectSubject(g.slug)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition ${
                  active
                    ? "bg-[#E60000] text-white shadow-sm"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <span>{g.shortHi}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                    active ? "bg-white/20 text-white" : "bg-white text-slate-700"
                  }`}
                >
                  {g.topics.length}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filtered Subject Sections */}
      {visibleGroups.length > 0 ? (
        <div className="space-y-8">
          {visibleGroups.map((subject) => (
            <section key={subject.slug} className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-[#E60000] mb-1">
                    {subject.badge}
                  </span>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-[#0B1B3D]">
                    {subject.titleHi}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                    {subject.titleEn}
                  </p>
                </div>
                <Link
                  href="/material"
                  className="text-xs font-extrabold text-[#0B1B3D] hover:text-[#E60000] transition"
                >
                  ← Back to Material
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {subject.topics.map((topic) => (
                  <Link
                    key={topic.slug}
                    href={`/trending-topics/${topic.subjectSlug}/${topic.slug}`}
                    className="group bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-[#0B1B3D] hover:shadow-md transition flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-[#0B1B3D] text-[11px] font-extrabold">
                          {topic.partBadgeHi}
                        </span>
                        <span className="text-[11px] font-bold text-slate-400">
                          #{String(topic.indexInSubject + 1).padStart(2, "0")}
                        </span>
                      </div>
                      <h3 className="text-base font-extrabold text-[#0B1B3D] group-hover:text-[#E60000] transition leading-snug">
                        {topic.titleHi}
                      </h3>
                      <p className="text-xs font-semibold text-slate-500 mt-1 leading-snug">
                        {topic.titleEn}
                      </p>
                      <p className="text-xs text-slate-600 mt-2.5 line-clamp-2 leading-relaxed">
                        {topic.introHi}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-extrabold">
                      <span className="inline-flex items-center gap-1.5 text-slate-500">
                        <BookOpen className="w-3.5 h-3.5 text-[#E60000]" />
                        {topic.entryCount} Articles
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#0B1B3D] group-hover:text-[#E60000] transition">
                        पढ़ें / Read
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="bg-slate-50 rounded-2xl border border-dashed border-slate-300 p-8 text-center">
          <p className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
            इस खोज से मेल खाने वाला कोई टॉपिक नहीं मिला
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              handleSelectSubject("all");
            }}
            className="mt-3 px-4 py-2 rounded-xl bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs font-extrabold transition"
          >
            सभी टॉपिक्स देखें
          </button>
        </div>
      )}
    </div>
  );
}
