export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { BilingualCurrentAffairItem } from "@/lib/bilingualCaMap";

const CACHE_TTL_MS = 3 * 60 * 1000; // 3-minute warm server cache
const CA_RETENTION_MS = 365 * 24 * 60 * 60 * 1000; // Rolling 12-month (365-day) retention
const CA_PRUNE_INTERVAL_MS = 12 * 60 * 60 * 1000;  // Background prune at most once every 12 hours
let _lastCaPruneAt = 0;
const _caCache = new Map<
  string,
  { expiresAt: number; articles: BilingualCurrentAffairItem[]; hasMore: boolean }
>();

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const state = searchParams.get("state") || "";
  const section = searchParams.get("section") || "";
  const rawLimit = Number(searchParams.get("limit") || 0);
  const queryLimit = rawLimit >= 1 && rawLimit <= 200 ? Math.floor(rawLimit) : 24;
  const bypassCache = Boolean(searchParams.get("_t"));

  const cacheKey = `${section}|${state}|${queryLimit}`;
  if (!bypassCache) {
    const hit = _caCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return NextResponse.json(
        {
          source: "supabase_live",
          articles: hit.articles,
          hasMore: hit.hasMore,
        },
        {
          headers: {
            "Cache-Control": "public, s-maxage=180, stale-while-revalidate=600",
          },
        }
      );
    }
  }

  let liveArticles: BilingualCurrentAffairItem[] = [];
  let rawFetchedCount = 0;
  const dbFetchLimit = Math.min(350, Math.max(60, queryLimit * 2));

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

      // Fetch extra buffer rows within the rolling 12-month window before bilingual + topic deduplication
      let query = supabase
        .from("current_affairs")
        .select("*")
        .gte("created_at", cutoffIso)
        .order("created_at", { ascending: false })
        .limit(dbFetchLimit);

      if (state) query = query.eq("state_name", state);
      if (section === "daily_ca") {
        query = query.or("section_type.eq.daily_ca,section_type.is.null,section_type.eq.");
      } else if (section) {
        query = query.eq("section_type", section);
      }

      let { data } = await query;
      // Fallback: if daily_ca filter returned 0 rows (e.g. different section_type naming in DB), fetch latest non-state rows
      if ((!data || data.length === 0) && section === "daily_ca" && !state) {
        const fb = await supabase
          .from("current_affairs")
          .select("*")
          .gte("created_at", cutoffIso)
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

        liveArticles = data.filter(isCleanBilingual).map((row: any) => ({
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
          date: row.published_date || new Date().toISOString().slice(0, 10),
          englishPdfUrl: row.english_pdf_url || "#download-english-ca",
          hindiPdfUrl: row.hindi_pdf_url || "#download-hindi-ca",
          uploadedBy: row.uploaded_by || "auto_sync",
          isLocked: Boolean(row.is_locked),
        }));
      }
    } catch {}
  }

  const _STOP_WORDS = new Set([
    "the", "and", "for", "with", "from", "into", "that", "this", "india", "indias",
    "scheme", "yojana", "news", "update", "state", "pradesh", "madhya", "uttar",
    "bihar", "rajasthan", "haryana", "jharkhand", "uttarakhand", "first", "new",
    "govt", "government", "union", "national", "central", "2024", "2025", "2026", "2027",
  ]);
  const _kwSet = (t: string) =>
    new Set(
      String(t || "")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 3 && !_STOP_WORDS.has(w))
    );
  const dedupeByTopic = (list: typeof liveArticles) => {
    const out: typeof liveArticles = [];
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
  };
  const allDeduped = dedupeByTopic(liveArticles);
  const dedupedLive = allDeduped.slice(0, queryLimit);
  const hasMore = (allDeduped.length > queryLimit || rawFetchedCount >= dbFetchLimit) && queryLimit < 200;

  if (dedupedLive.length > 0) {
    _caCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      articles: dedupedLive,
      hasMore,
    });
  }

  return NextResponse.json(
    {
      source: "supabase_live",
      articles: dedupedLive,
      hasMore,
    },
    {
      headers:
        bypassCache || dedupedLive.length === 0
          ? { "Cache-Control": "no-store" }
          : { "Cache-Control": "public, s-maxage=180, stale-while-revalidate=600" },
    }
  );
}
