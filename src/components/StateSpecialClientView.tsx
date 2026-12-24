"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { BilingualCurrentAffairItem, getLocalizedCa } from "@/lib/bilingualCaMap";
import RichText from "@/components/RichText";
import DualPdfButton from "@/components/DualPdfButton";
import LiveAdminSectionFeed from "@/components/LiveAdminSectionFeed";
import { Star, Languages, RefreshCw } from "lucide-react";

const STATE_CACHE_PREFIX = "eca_state_ca_cache_v1_";
const STATE_CACHE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export default function StateSpecialClientView({ stateName }: { stateName: string }) {
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [sectionTab, setSectionTab] = useState<"state_ca" | "state_gs">("state_ca");
  const [allArticles, setAllArticles] = useState<BilingualCurrentAffairItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const loadStateFeed = useCallback((targetState: string, signal: AbortSignal) => {
    const cacheKey = STATE_CACHE_PREFIX + targetState.toLowerCase().replace(/\s+/g, "_");
    let hadCached = false;
    setFetchError(false);

    try {
      const raw = window.localStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          Array.isArray(parsed?.articles) &&
          parsed.articles.length > 0 &&
          typeof parsed.ts === "number" &&
          Date.now() - parsed.ts < STATE_CACHE_MAX_AGE_MS
        ) {
          setAllArticles(parsed.articles);
          setLoading(false);
          hadCached = true;
        }
      }
    } catch {}

    if (!hadCached) {
      setAllArticles([]);
      setLoading(true);
    }

    const fetchOnce = async () => {
      const res = await fetch(
        `/api/current-affairs?state=${encodeURIComponent(targetState)}&limit=30`,
        { signal }
      );
      if (!res.ok) throw new Error("HTTP " + res.status);
      const d = await res.json();
      if (!Array.isArray(d?.articles)) throw new Error("Invalid payload");
      return d.articles as BilingualCurrentAffairItem[];
    };

    (async () => {
      try {
        let arts: BilingualCurrentAffairItem[];
        try {
          arts = await fetchOnce();
        } catch {
          if (signal.aborted) return;
          arts = await fetchOnce();
        }
        if (signal.aborted) return;
        if (arts.length > 0 || !hadCached) {
          setAllArticles(arts);
          if (arts.length > 0) {
            try {
              window.localStorage.setItem(
                cacheKey,
                JSON.stringify({ ts: Date.now(), articles: arts })
              );
            } catch {}
          }
        }
      } catch {
        if (signal.aborted) return;
        if (!hadCached) setFetchError(true);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadStateFeed(stateName, controller.signal);
    return () => controller.abort();
  }, [stateName, retryNonce, loadStateFeed]);

  const normalizedState = stateName.trim().toLowerCase();
  const stateNews = allArticles.filter(
    (item) => (item.stateName || "").trim().toLowerCase() === normalizedState
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div className="flex gap-2">
          <button
            onClick={() => setSectionTab("state_ca")}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition ${
              sectionTab === "state_ca"
                ? "bg-[#E60000] text-white"
                : "bg-white border border-slate-200 text-slate-700"
            }`}
          >
            {stateName} Current Affairs
          </button>
          <button
            onClick={() => setSectionTab("state_gs")}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold transition ${
              sectionTab === "state_gs"
                ? "bg-[#E60000] text-white"
                : "bg-white border border-slate-200 text-slate-700"
            }`}
          >
            {stateName} State GS
          </button>
        </div>

        <div className="inline-flex items-center bg-white p-1 rounded-xl border border-slate-200 shadow-sm text-xs font-extrabold">
          <Languages className="w-3.5 h-3.5 text-[#0B1B3D] mx-1.5" />
          <button
            onClick={() => setLang("en")}
            className={`px-3 py-1.5 rounded-lg transition ${
              lang === "en" ? "bg-[#0B1B3D] text-white" : "text-slate-700"
            }`}
          >
            English
          </button>
          <button
            onClick={() => setLang("hi")}
            className={`px-3 py-1.5 rounded-lg transition ${
              lang === "hi" ? "bg-[#E60000] text-white" : "text-slate-700"
            }`}
          >
            हिन्दी
          </button>
        </div>
      </div>

      {sectionTab === "state_ca" ? (
        <div className="space-y-4">
          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs font-bold text-slate-500">
              {lang === "hi" ? `${stateName} करंट अफेयर्स लोड हो रहे हैं...` : `Loading ${stateName} Current Affairs...`}
            </div>
          ) : fetchError && stateNews.length === 0 ? (
            <div className="bg-slate-50 rounded-2xl border border-dashed border-slate-300 p-8 text-center">
              <p className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                {lang === "hi"
                  ? `${stateName} करंट अफेयर्स लोड होने में समस्या आई`
                  : `Could not load ${stateName} Current Affairs`}
              </p>
              <button
                type="button"
                onClick={() => setRetryNonce((n) => n + 1)}
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs font-extrabold transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{lang === "hi" ? "पुनः प्रयास करें" : "Retry"}</span>
              </button>
            </div>
          ) : stateNews.length > 0 ? (
            stateNews.map((news) => {
              const loc = getLocalizedCa(news, lang);
              return (
                <div
                  key={news.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <span className="bg-red-50 text-[#E60000] text-xs font-extrabold px-2.5 py-0.5 rounded">
                      {stateName} • {news.date}
                    </span>
                    <DualPdfButton
                      article={news}
                      title={loc.title.replace(/\*\*/g, "")}
                      englishUrl={news.englishPdfUrl}
                      hindiUrl={news.hindiPdfUrl}
                      compact
                    />
                  </div>
                  <Link href={`/current-affairs/${news.slug}?lang=${lang}`}>
                    <h2 className="text-lg font-extrabold text-[#0B1B3D] hover:text-[#E60000]">
                      <RichText text={loc.title} />
                    </h2>
                  </Link>
                  <div className="mt-2.5 bg-slate-50 border-l-4 border-[#0B1B3D] p-3 rounded-r-xl">
                    <div className="text-[11px] font-extrabold text-[#0B1B3D] uppercase">
                      {lang === "hi" ? "खबरों में क्यों है (Why in News)" : "Why in News"}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700 mt-1">
                      <RichText text={loc.whyInNews} boldClassName="font-bold text-[#0B1B3D]" />
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-700 flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                      {loc.prelimsFacts.length} Prelims Facts
                    </span>
                    <Link
                      href={`/current-affairs/${news.slug}?lang=${lang}`}
                      className="text-xs font-extrabold text-[#E60000] hover:underline"
                    >
                      {lang === "hi" ? "पूरी व्याख्या पढ़ें →" : "Full Structured Analysis →"}
                    </Link>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="bg-slate-50 rounded-2xl border border-dashed border-slate-300 p-8 text-center">
              <p className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                {lang === "hi"
                  ? `${stateName} के नए करंट अफेयर्स जल्द अपडेट होंगे`
                  : `${stateName} Current Affairs Coming Soon`}
              </p>
            </div>
          )}
        </div>
      ) : (
        <LiveAdminSectionFeed
          sectionMatch={`${stateName} GS`}
          hideHeader
          emptyTitle={
            lang === "hi"
              ? `${stateName} State GS नोट्स जल्द अपलोड होंगे`
              : `${stateName} State GS Notes Coming Soon`
          }
          emptyDescription={
            lang === "hi"
              ? "एडमिन पैनल से अपलोड किए गए State GS PDFs यहाँ दिखेंगे।"
              : "Uploaded State GS study material PDFs will appear here automatically."
          }
        />
      )}
    </div>
  );
}
