"use client";
import SmartQuizzesFeed from "@/components/SmartQuizzesFeed";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { BilingualCurrentAffairItem, getLocalizedCa } from "@/lib/bilingualCaMap";
import RichText from "@/components/RichText";
import DualPdfButton from "@/components/DualPdfButton";
import { Star, Languages, FileText, Loader2, RefreshCw } from "lucide-react";

const CA_LOCAL_CACHE_KEY = "eca_daily_ca_cache_v3";
const STATE_CA_LOCAL_CACHE_KEY = "eca_state_special_ca_cache_v1";
const CA_CACHE_MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 hours instant-display cache
const CA_PAGE_SIZE = 20;

interface PrefetchedBatch {
  offset: number;
  articles: BilingualCurrentAffairItem[];
  nextOffset: number;
  hasMore: boolean;
}

export default function CurrentAffairsPageClient({ initialArticles, initialHasMore }: { initialArticles?: BilingualCurrentAffairItem[]; initialHasMore?: boolean } = {}) {
  const [lang, setLang] = useState<"en" | "hi">("hi");
  const [gsFilter, setGsFilter] = useState("ALL");
  const [allArticles, setAllArticles] = useState<BilingualCurrentAffairItem[]>(Array.isArray(initialArticles) ? initialArticles : []);
  const [loading, setLoading] = useState(!(Array.isArray(initialArticles) && initialArticles.length > 0));
  const [hasMore, setHasMore] = useState(Boolean(initialHasMore));
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadedAll, setLoadedAll] = useState(false);

  // Dedicated State Special Current Affairs feed when "State Special" tab is clicked
  const [stateArticles, setStateArticles] = useState<BilingualCurrentAffairItem[]>([]);
  const [stateLoading, setStateLoading] = useState(false);
  const [stateError, setStateError] = useState(false);
  const stateLoadedRef = useRef(false);

  // Double-buffer predictive background prefetch refs (next 20 always pre-loading silently)
  const prefetchedRef = useRef<PrefetchedBatch | null>(null);
  const inflightPrefetchRef = useRef<{ offset: number; promise: Promise<PrefetchedBatch | null> } | null>(null);
  const nextOffsetRef = useRef<number>(CA_PAGE_SIZE);

  const startBackgroundPrefetch = useCallback((offsetToFetch: number) => {
    if (offsetToFetch <= 0) return;
    if (prefetchedRef.current && prefetchedRef.current.offset === offsetToFetch) return;
    if (inflightPrefetchRef.current && inflightPrefetchRef.current.offset === offsetToFetch) return;

    const promise: Promise<PrefetchedBatch | null> = fetch(
      `/api/current-affairs?section=daily_ca&offset=${offsetToFetch}&limit=${CA_PAGE_SIZE}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || !Array.isArray(d.articles)) return null;
        const batch: PrefetchedBatch = {
          offset: offsetToFetch,
          articles: d.articles,
          nextOffset: typeof d.nextOffset === "number" ? d.nextOffset : offsetToFetch + d.articles.length,
          hasMore: Boolean(d.hasMore) && d.articles.length > 0,
        };
        prefetchedRef.current = batch;
        return batch;
      })
      .catch(() => null)
      .finally(() => {
        if (inflightPrefetchRef.current?.offset === offsetToFetch) {
          inflightPrefetchRef.current = null;
        }
      });

    inflightPrefetchRef.current = { offset: offsetToFetch, promise };
  }, []);

  const loadStateSpecialArticles = useCallback(async (force = false) => {
    if (stateLoadedRef.current && !force) return;
    setStateError(false);

    let hadCached = false;
    try {
      const raw = window.localStorage.getItem(STATE_CA_LOCAL_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          Array.isArray(parsed?.articles) &&
          parsed.articles.length > 0 &&
          typeof parsed.ts === "number" &&
          Date.now() - parsed.ts < CA_CACHE_MAX_AGE_MS
        ) {
          setStateArticles(parsed.articles);
          hadCached = true;
        }
      }
    } catch {}

    if (!hadCached) setStateLoading(true);

    const fetchOnce = async () => {
      const res = await fetch("/api/current-affairs?section=state_ca&limit=30");
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      if (!Array.isArray(data?.articles)) throw new Error("Invalid payload");
      return data.articles as BilingualCurrentAffairItem[];
    };

    try {
      let arts: BilingualCurrentAffairItem[];
      try {
        arts = await fetchOnce();
      } catch {
        // One automatic retry for transient mobile/serverless hiccups
        arts = await fetchOnce();
      }
      stateLoadedRef.current = true;
      if (arts.length > 0 || !hadCached) {
        setStateArticles(arts);
        if (arts.length > 0) {
          try {
            window.localStorage.setItem(
              STATE_CA_LOCAL_CACHE_KEY,
              JSON.stringify({ ts: Date.now(), articles: arts })
            );
          } catch {}
        }
      }
    } catch {
      if (!hadCached) setStateError(true);
    } finally {
      setStateLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const sl =
        new URLSearchParams(window.location.search).get("lang") ||
        window.localStorage.getItem("eca_ca_lang");
      if (sl === "hi" || sl === "en") setLang(sl);
    } catch {}

    // 1. Instant local cache display (first 20 articles, zero spinner flash)
    let hadCached = false;
    try {
      const raw = window.localStorage.getItem(CA_LOCAL_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          Array.isArray(parsed?.articles) &&
          parsed.articles.length > 0 &&
          typeof parsed.ts === "number" &&
          Date.now() - parsed.ts < CA_CACHE_MAX_AGE_MS
        ) {
          setAllArticles(parsed.articles);
          setHasMore(Boolean(parsed.hasMore));
          nextOffsetRef.current = parsed.articles.length;
          setLoading(false);
          hadCached = true;
          if (parsed.hasMore) {
            startBackgroundPrefetch(parsed.articles.length);
          }
        }
      }
    } catch {}

    // 2. Fetch fresh first 20 articles, then immediately prefetch next 20 (21-40) silently in background
    fetch(`/api/current-affairs?section=daily_ca&offset=0&limit=${CA_PAGE_SIZE}`)
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.articles) && (d.articles.length > 0 || !hadCached)) {
          setAllArticles(d.articles);
          const more = Boolean(d.hasMore);
          setHasMore(more);
          const nOff = typeof d.nextOffset === "number" ? d.nextOffset : d.articles.length;
          nextOffsetRef.current = nOff;
          if (d.articles.length > 0) {
            try {
              window.localStorage.setItem(
                CA_LOCAL_CACHE_KEY,
                JSON.stringify({
                  ts: Date.now(),
                  articles: d.articles,
                  hasMore: more,
                })
              );
            } catch {}
            if (more) {
              startBackgroundPrefetch(nOff);
            }
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!hadCached) setLoading(false);
      });
  }, [startBackgroundPrefetch]);

  useEffect(() => {
    if (gsFilter === "State Special") {
      void loadStateSpecialArticles();
    }
  }, [gsFilter, loadStateSpecialArticles]);

  const handleLoadMore = async () => {
    if (loadingMore || loadedAll) return;

    const appendBatch = (batch: PrefetchedBatch | null) => {
      if (!batch || batch.articles.length === 0) {
        setHasMore(false);
        setLoadedAll(true);
        return;
      }
      setAllArticles((prev) => {
        const seen = new Set(prev.map((a) => a.id || a.slug));
        const fresh = batch.articles.filter((a) => !seen.has(a.id || a.slug));
        return fresh.length > 0 ? [...prev, ...fresh] : prev;
      });
      nextOffsetRef.current = batch.nextOffset;
      prefetchedRef.current = null;

      if (batch.hasMore) {
        setHasMore(true);
        // Immediately kick off silent background prefetch for the NEXT 20 articles
        startBackgroundPrefetch(batch.nextOffset);
      } else {
        setHasMore(false);
        setLoadedAll(true);
      }
    };

    // Instant 0ms path: next 20 articles are already preloaded & ready in RAM!
    if (prefetchedRef.current && prefetchedRef.current.offset === nextOffsetRef.current) {
      appendBatch(prefetchedRef.current);
      return;
    }

    // Fallback: user clicked See More very fast while background prefetch is still finishing
    setLoadingMore(true);
    try {
      let batch: PrefetchedBatch | null = null;
      if (inflightPrefetchRef.current && inflightPrefetchRef.current.offset === nextOffsetRef.current) {
        batch = await inflightPrefetchRef.current.promise;
      } else {
        startBackgroundPrefetch(nextOffsetRef.current);
        batch = inflightPrefetchRef.current ? await inflightPrefetchRef.current.promise : null;
      }
      appendBatch(batch);
    } catch {
    } finally {
      setLoadingMore(false);
    }
  };

  const isStateTab = gsFilter === "State Special";
  const articles = isStateTab
    ? stateArticles
    : allArticles.filter(
        (item) =>
          (!item.sectionType || (item.sectionType !== "state_ca" && item.sectionType !== "state_scheme")) &&
          (gsFilter === "ALL" ? true : item.examRelevance === gsFilter)
      );
  const activeLoading = isStateTab ? stateLoading : loading;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      {/* Row 1: Heading + Language Filter (English / Hindi) + Shortcuts */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1B3D]">
          Daily Current Affairs
        </h1>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Top Language Filter */}
          <div className="inline-flex items-center bg-white p-1 rounded-xl border border-slate-200 shadow-sm text-xs font-extrabold">
            <Languages className="w-3.5 h-3.5 text-[#0B1B3D] mx-1.5" />
            <button
              onClick={() => {
                setLang("en");
                try {
                  window.localStorage.setItem("eca_ca_lang", "en");
                } catch {}
              }}
              className={`px-3 py-1.5 rounded-lg transition ${
                lang === "en" ? "bg-[#0B1B3D] text-white" : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              English
            </button>
            <button
              onClick={() => {
                setLang("hi");
                try {
                  window.localStorage.setItem("eca_ca_lang", "hi");
                } catch {}
              }}
              className={`px-3 py-1.5 rounded-lg transition ${
                lang === "hi" ? "bg-[#E60000] text-white" : "text-slate-700 hover:bg-slate-50"
              }`}
            >
              हिन्दी
            </button>
          </div>

          <Link
            href="/daily-current-affairs-pdf"
            className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Daily CA Pdfs</span>
          </Link>
        </div>
      </div>

      {/* Row 2: GS-1, GS-2, GS-3, GS-4, State Special Filter */}
      <div className="flex flex-wrap gap-1.5 mb-6">
        {["ALL", "GS-1", "GS-2", "GS-3", "GS-4", "State Special"].map((tag) => (
          <button
            key={tag}
            onClick={() => setGsFilter(tag)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              gsFilter === tag
                ? "bg-[#E60000] text-white"
                : "bg-white border border-slate-200 text-slate-700 hover:border-slate-400"
            }`}
          >
            {tag}
          </button>
        ))}
      </div>

      {activeLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs font-bold text-slate-500">
          {isStateTab
            ? lang === "hi"
              ? "स्टेट स्पेशल करंट अफेयर्स लोड हो रहे हैं..."
              : "Loading State Special Current Affairs..."
            : lang === "hi"
            ? "करंट अफेयर्स लोड हो रहे हैं..."
            : "Loading Daily Current Affairs..."}
        </div>
      ) : isStateTab && stateError && articles.length === 0 ? (
        <div className="bg-slate-50 rounded-2xl border border-dashed border-slate-300 p-8 text-center">
          <p className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
            {lang === "hi"
              ? "नेटवर्क के कारण स्टेट स्पेशल करंट अफेयर्स लोड नहीं हो सके"
              : "Could not load State Special Current Affairs"}
          </p>
          <button
            type="button"
            onClick={() => void loadStateSpecialArticles(true)}
            className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs font-extrabold transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{lang === "hi" ? "पुनः प्रयास करें" : "Retry"}</span>
          </button>
        </div>
      ) : articles.length === 0 ? (
        <div className="bg-slate-50 rounded-2xl border border-dashed border-slate-300 p-8 text-center">
          <p className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
            {lang === "hi"
              ? "इस श्रेणी में अभी कोई करंट अफेयर्स आर्टिकल उपलब्ध नहीं है"
              : "No Current Affairs Articles Found in This Category"}
          </p>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {lang === "hi"
              ? "डेली करंट अफेयर्स PDFs डाउनलोड करने के लिए ऊपर Daily CA Pdfs बटन पर क्लिक करें।"
              : "Click Daily CA Pdfs above to download the latest daily compilations."}
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {articles.map((item) => {
            const loc = getLocalizedCa(item, lang);
            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="bg-red-50 text-[#E60000] font-extrabold px-2.5 py-0.5 rounded">
                      Exam Relevance: {item.examRelevance}
                    </span>
                    {item.stateName && (
                      <span className="bg-indigo-50 text-indigo-800 font-bold px-2 py-0.5 rounded">
                        {item.stateName}
                      </span>
                    )}
                    <span className="text-slate-400 font-semibold">{item.date}</span>
                  </div>
                  <DualPdfButton
                    article={item}
                    title={loc.title.replace(/\*\*/g, "")}
                    englishUrl={item.englishPdfUrl}
                    hindiUrl={item.hindiPdfUrl}
                    compact
                  />
                </div>

                <Link href={`/current-affairs/${item.slug}?lang=${lang}`}>
                  <h2 className="text-lg sm:text-xl font-bold text-[#0B1B3D] hover:text-[#E60000] transition">
                    <RichText text={loc.title} />
                  </h2>
                </Link>

                <div className="mt-3 bg-slate-50 border-l-4 border-[#0B1B3D] p-3.5 rounded-r-xl">
                  <div className="text-xs font-extrabold text-[#0B1B3D] uppercase">
                    {lang === "hi" ? "खबरों में क्यों है (Why in News)" : "Why in News"}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 mt-1">
                    <RichText
                      text={(loc.whyInNews || "").replace(/\*\*/g, "")}
                      boldClassName="font-bold text-[#0B1B3D]"
                    />
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between pt-2">
                  <span className="text-xs font-bold text-amber-700 flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                    {loc.prelimsFacts.length} Prelims Facts
                  </span>
                  <Link
                    href={`/current-affairs/${item.slug}?lang=${lang}`}
                    className="text-xs font-extrabold text-[#E60000] hover:underline"
                  >
                    {lang === "hi" ? "पूरी व्याख्या पढ़ें →" : "Full Structured Analysis →"}
                  </Link>
                </div>
              </div>
            );
          })}

          {isStateTab ? (
            <div className="pt-2 text-center">
              <Link
                href="/state-special"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs sm:text-sm font-extrabold shadow-sm transition"
              >
                {lang === "hi"
                  ? "सभी राज्यों के अलग-अलग करंट अफेयर्स देखें →"
                  : "Explore All State-wise Current Affairs →"}
              </Link>
            </div>
          ) : (
            hasMore && !loadedAll && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => void handleLoadMore()}
                  disabled={loadingMore}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-[#0B1B3D] text-xs sm:text-sm font-extrabold shadow-sm transition disabled:opacity-50"
                >
                  {loadingMore ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>
                    {loadingMore ? "Loading..." : "See More"}
                  </span>
                </button>
              </div>
            )
          )}
        </div>
      )}

      <SmartQuizzesFeed targetSection="current_affairs" lang={lang} />
    </div>
  );
}
