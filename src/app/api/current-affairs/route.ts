export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { BilingualCurrentAffairItem } from "@/lib/bilingualCaMap";

const CACHE_TTL_MS = 10 * 60 * 1000; // 10-minute warm server cache
const CA_RETENTION_MS = 365 * 24 * 60 * 60 * 1000; // Rolling 12-month (365-day) retention
const CA_PRUNE_INTERVAL_MS = 12 * 60 * 60 * 1000;  // Background prune at most once every 12 hours
let _lastCaPruneAt = 0;

interface PoolCacheEntry {
  expiresAt: number;
  articles: BilingualCurrentAffairItem[];
  dbFetchedRows: number;
  exhaustedDb: boolean;
}

const _caPoolCache = new Map<string, PoolCacheEntry>();

const _STOP_WORDS = new Set([
  "the", "and", "for", "with", "from", "into", "that", "this", "india", "indias",
  "scheme", "yojana", "news", "update", "state", "pradesh", "madhya", "uttar",
  "bihar", "rajasthan", "haryana", "jharkhand", "uttarakhand", "first", "new",
  "govt", "government", "union", "national", "central", "2024", "2025", "2026", "2027",
]);

function _kwSet(t: string): Set<string> {
  return new Set(
    String(t || "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !_STOP_WORDS.has(w))
  );
}

function dedupeByTopic(list: BilingualCurrentAffairItem[]): BilingualCurrentAffairItem[] {
  const out: BilingualCurrentAffairItem[] = [];
  const seenKws: Set<string>[] = [];
  for (const art of list) {
    const k = _kwSet(art.title || art.slug);
    let isDup = false;
    if (k.size >= 2) {
      for (const ex of seenKws) {
        let inter = 0;
        k.forEach((w) => {
          if (ex.has(w)) inter++;
        });
        const denom = Math.min(k.size, ex.size);
        if (denom >= 2 && (inter / denom >= 0.6 || inter >= 3)) {
          isDup = true;
          break;
        }
      }
    }
    if (!isDup) {
      out.push(art);
      if (k.size >= 2) seenKws.push(k);
    }
  }
  return out;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const state = searchParams.get("state") || "";
  const section = searchParams.get("section") || "";
  const rawLimit = Number(searchParams.get("limit") || 0);
  const queryLimit = rawLimit >= 1 && rawLimit <= 200 ? Math.floor(rawLimit) : 20;
  const rawOffset = Number(searchParams.get("offset") || 0);
  const queryOffset = rawOffset >= 0 && rawOffset <= 2000 ? Math.floor(rawOffset) : 0;
  const bypassCache = Boolean(searchParams.get("_t"));

  const neededCleanCount = queryOffset + queryLimit + 1;
  const poolKey = `${section}|${state}`;

  // 1. Check warm server pool cache first (makes background prefetch offset=20, 40, 60 respond in ~2ms!)
  if (!bypassCache) {
    const hit = _caPoolCache.get(poolKey);
    if (hit && hit.expiresAt > Date.now() && (hit.articles.length >= neededCleanCount || hit.exhaustedDb)) {
      const pageSlice = hit.articles.slice(queryOffset, queryOffset + queryLimit);
      const hasMore = hit.articles.length > queryOffset + queryLimit || !hit.exhaustedDb;
      return NextResponse.json(
        {
          source: "supabase_live",
          articles: pageSlice,
          offset: queryOffset,
          nextOffset: queryOffset + pageSlice.length,
          hasMore,
        },
        {
          headers: {
            "Cache-Control": "public, max-age=60, s-maxage=1800, stale-while-revalidate=86400",
            "CDN-Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400",
            "Vercel-CDN-Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400",
          },
        }
      );
    }
  }

  let liveArticles: BilingualCurrentAffairItem[] = [];
  let rawFetchedCount = 0;
  // Fetch enough buffer rows (at least 80, scaling smoothly with offset) so bilingual + dedupe never starves a page
  const dbFetchLimit = Math.min(400, Math.max(30, neededCleanCount + 12));

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        { global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) } }
      );
      const cutoffIso = new Date(Date.now() - CA_RETENTION_MS).toISOString();

      // Background rolling 12-month cleanup (non-blocking, throttled once per 12h)
      if (process.env.SUPABASE_SERVICE_ROLE_KEY && Date.now() - _lastCaPruneAt > CA_PRUNE_INTERVAL_MS) {
        _lastCaPruneAt = Date.now();
        try {
          const adminSb = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY
          );
          void adminSb
            .from("current_affairs")
            .delete()
            .lt("created_at", cutoffIso)
            .then(() => {}, () => {});
        } catch {}
      }

      let query = supabase
        .from("current_affairs")
        .select("*")
        .gte("created_at", cutoffIso)
        .order("published_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(dbFetchLimit);

      if (state) query = query.eq("state_name", state);
      if (section === "daily_ca") {
        query = query.or("section_type.eq.daily_ca,section_type.is.null,section_type.eq.");
      } else if (section) {
        query = query.eq("section_type", section);
      }

      let { data } = await query;
      if ((!data || data.length === 0) && section === "daily_ca" && !state) {
        const fb = await supabase
          .from("current_affairs")
          .select("*")
          .gte("created_at", cutoffIso)
          .order("published_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(dbFetchLimit);
        if (fb.data && fb.data.length > 0) {
          data = fb.data.filter(
            (r: any) => !r.section_type || (r.section_type !== "state_ca" && r.section_type !== "state_scheme")
          );
        }
      }

      if (data && data.length > 0) {
        rawFetchedCount = data.length;
        const hasHi = (v: unknown) => /[\u0900-\u097F]/.test(String(v || ""));
        const isCleanBilingual = (r: any) =>
          !hasHi(r.title) &&
          !hasHi(r.why_in_news) &&
          hasHi(r.title_hi) &&
          hasHi(r.why_in_news_hi) &&
          hasHi(r.mains_perspective_hi) &&
          Array.isArray(r.key_highlights_hi) &&
          r.key_highlights_hi.length > 0 &&
          hasHi(r.key_highlights_hi[0]) &&
          Array.isArray(r.prelims_facts_hi) &&
          r.prelims_facts_hi.length > 0 &&
          hasHi(r.prelims_facts_hi[0]);

        liveArticles = data
          .filter(isCleanBilingual)
          .map((row: any) => ({
            id: row.id,
            slug: row.slug,
            sectionType: row.section_type,
            stateName: row.state_name || undefined,
            examRelevance: row.exam_relevance || "GS-2",
            title: row.title,
            titleHi: row.title_hi || undefined,
            whyInNews: row.why_in_news,
            whyInNewsHi: row.why_in_news_hi || undefined,
            keyHighlights: Array.isArray(row.key_highlights) ? row.key_highlights : [],
            keyHighlightsHi: Array.isArray(row.key_highlights_hi) ? row.key_highlights_hi : undefined,
            prelimsFacts: Array.isArray(row.prelims_facts) ? row.prelims_facts : [],
            prelimsFactsHi: Array.isArray(row.prelims_facts_hi) ? row.prelims_facts_hi : undefined,
            mainsPerspective: row.mains_perspective || "",
            mainsPerspectiveHi: row.mains_perspective_hi || undefined,
            date: String(row.published_date || "").slice(0, 10) || String(row.created_at || "").slice(0, 10) || new Date().toISOString().slice(0, 10),
            englishPdfUrl: row.english_pdf_url || "#download-english-ca",
            hindiPdfUrl: row.hindi_pdf_url || "#download-hindi-ca",
            uploadedBy: row.uploaded_by || "auto_sync",
            isLocked: Boolean(row.is_locked),
          }))
          .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
      }
    } catch {}
  }

  const allDeduped = dedupeByTopic(liveArticles);
  const exhaustedDb = rawFetchedCount < dbFetchLimit || dbFetchLimit >= 800;

  if (allDeduped.length > 0) {
    _caPoolCache.set(poolKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      articles: allDeduped,
      dbFetchedRows: rawFetchedCount,
      exhaustedDb,
    });
  }

  const pageSlice = allDeduped.slice(queryOffset, queryOffset + queryLimit);
  const hasMore = allDeduped.length > queryOffset + queryLimit || !exhaustedDb;

  return NextResponse.json(
    {
      source: "supabase_live",
      articles: pageSlice,
      offset: queryOffset,
      nextOffset: queryOffset + pageSlice.length,
      hasMore,
    },
    {
      headers:
        bypassCache || pageSlice.length === 0
          ? { "Cache-Control": "no-store" }
          : { "Cache-Control": "public, max-age=60, s-maxage=1800, stale-while-revalidate=86400", "CDN-Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400", "Vercel-CDN-Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400" },
    }
  );
}
