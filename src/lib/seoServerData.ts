import { createClient } from "@supabase/supabase-js";
import type { BilingualCurrentAffairItem } from "@/lib/bilingualCaMap";
import type { TestSeriesProgram } from "@/lib/testSeriesProgramsTypes";

export interface ServerDailyPdfItem {
  id: string;
  date: string;
  title: string;
  englishPdfUrl: string;
  hindiPdfUrl: string;
  source?: string;
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function formatStandardDailyTitle(iso: string): string {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return `Daily Current Affairs — ${iso}`;
  const monthName = MONTHS[Number(m[2]) - 1] || m[2];
  return `Daily Current Affairs — ${Number(m[3])} ${monthName} ${m[1]}`;
}

function getSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

function mapCaRow(data: any): BilingualCurrentAffairItem {
  return {
    id: String(data.id || data.slug || ""),
    slug: String(data.slug || ""),
    sectionType: data.section_type || "daily_ca",
    stateName: data.state_name || undefined,
    examRelevance: data.exam_relevance || "GS-2",
    title: String(data.title || ""),
    titleHi: data.title_hi || undefined,
    whyInNews: String(data.why_in_news || ""),
    whyInNewsHi: data.why_in_news_hi || undefined,
    keyHighlights: Array.isArray(data.key_highlights) ? data.key_highlights : [],
    keyHighlightsHi: Array.isArray(data.key_highlights_hi) ? data.key_highlights_hi : undefined,
    prelimsFacts: Array.isArray(data.prelims_facts) ? data.prelims_facts : [],
    prelimsFactsHi: Array.isArray(data.prelims_facts_hi) ? data.prelims_facts_hi : undefined,
    mainsPerspective: String(data.mains_perspective || ""),
    mainsPerspectiveHi: data.mains_perspective_hi || undefined,
    date: String(data.published_date || "").slice(0, 10) || new Date().toISOString().slice(0, 10),
    englishPdfUrl: data.english_pdf_url || "#download-english-ca",
    hindiPdfUrl: data.hindi_pdf_url || "#download-hindi-ca",
    uploadedBy: data.uploaded_by || "auto_sync",
    isLocked: Boolean(data.is_locked),
  };
}

export async function fetchInitialDailyCa(limit = 20): Promise<{
  articles: BilingualCurrentAffairItem[];
  hasMore: boolean;
}> {
  const sb = getSupabaseServerClient();
  if (!sb) return { articles: [], hasMore: false };
  try {
    const { data, error } = await sb
      .from("current_affairs")
      .select("*")
      .eq("section_type", "daily_ca")
      .order("published_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit + 1);
    if (error || !Array.isArray(data)) return { articles: [], hasMore: false };
    const hasMore = data.length > limit;
    const rows = hasMore ? data.slice(0, limit) : data;
    return { articles: rows.map(mapCaRow), hasMore };
  } catch {
    return { articles: [], hasMore: false };
  }
}

export async function fetchInitialDailyPdfs(limit = 60): Promise<ServerDailyPdfItem[]> {
  const sb = getSupabaseServerClient();
  if (!sb) return [];
  const byKey = new Map<string, ServerDailyPdfItem>();
  try {
    const { data } = await sb
      .from("site_cms_state")
      .select("state_key, state_value")
      .in("state_key", ["daily_pdfs", "custom_content"]);

    if (Array.isArray(data)) {
      const botRow = data.find((r: any) => r.state_key === "daily_pdfs");
      const customRow = data.find((r: any) => r.state_key === "custom_content");

      if (Array.isArray(customRow?.state_value)) {
        for (const c of customRow.state_value as any[]) {
          const sec = String(c?.section || "").toLowerCase();
          if (!sec.includes("daily") && !sec.includes("current affairs")) continue;
          const d = String(c?.createdAt || "").slice(0, 10) || new Date().toISOString().slice(0, 10);
          const title = formatStandardDailyTitle(d);
          const k = `${d}::${title}`;
          byKey.set(k, {
            id: String(c?.id || k),
            date: d,
            title,
            englishPdfUrl: String(c?.englishPdfUrl || ""),
            hindiPdfUrl: String(c?.hindiPdfUrl || ""),
            source: "admin",
          });
        }
      }

      if (Array.isArray(botRow?.state_value)) {
        for (const b of botRow.state_value as any[]) {
          const d = String(b?.date || "").slice(0, 10);
          if (!d) continue;
          const title = formatStandardDailyTitle(d);
          const k = `${d}::${title}`;
          byKey.set(k, {
            id: String(b?.id || `bot-${d}`),
            date: d,
            title,
            englishPdfUrl: String(b?.englishPdfUrl || ""),
            hindiPdfUrl: String(b?.hindiPdfUrl || ""),
            source: "bot",
          });
        }
      }
    }
  } catch {}

  return Array.from(byKey.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

export async function fetchInitialTestSeriesPrograms(): Promise<TestSeriesProgram[]> {
  const sb = getSupabaseServerClient();
  if (!sb) return [];
  try {
    const { data } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", "test_series_programs_v1")
      .maybeSingle();
    const list = Array.isArray(data?.state_value) ? data.state_value : [];
    return list.filter((p: any) => p && p.isPublished !== false);
  } catch {
    return [];
  }
}
