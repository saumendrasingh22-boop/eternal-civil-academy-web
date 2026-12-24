import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { STATES_LIST } from "@/lib/siteData";
import { STUDENT_HUB_TOOLS } from "@/lib/studentHubCatalog";
import { getAllTrendingTopics } from "@/data/trendingTopics";

export const revalidate = 300;

function toSafeDate(val: unknown, fallback: Date): Date {
  if (!val) return fallback;
  const s = String(val).trim();
  if (!s) return fallback;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? fallback : d;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    "",
    "/batches",
    "/student-hub",
    "/current-affairs",
    "/daily-current-affairs-pdf",
    "/daily-practice-test",
    "/test-series",
    "/material",
    "/trending-topics",
    "/pyq",
    "/state-special",
    "/monthly-magazine",
    "/schemes",
    "/toppers-copy",
    "/answer-evaluation",
    "/syllabus",
    "/notifications",
    "/join-us",
    "/contact-us",
    "/legal/privacy-policy",
    "/legal/terms",
    "/legal/refund-policy",
  ].map((route) => ({
    url: `${siteUrl}${route}`,
    lastModified: now,
    changeFrequency: route === "" || route === "/current-affairs" || route === "/test-series" ? "hourly" : "daily",
    priority: ["", "/current-affairs", "/daily-current-affairs-pdf", "/daily-practice-test", "/test-series", "/state-special", "/material", "/trending-topics", "/syllabus"].includes(route) ? 1.0 : 0.7,
  }));

  const caMap = new Map<string, Date>();
  const batchSlugs = new Set<string>();
  const testSeriesSlugs = new Set<string>();
  const customPageSlugs = new Set<string>(["about-us"]);
  const dailyNcertMap = new Map<string, Date>();
  const dailyCaQuizMap = new Map<string, Date>();

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      );
      const [
        { data: caRows },
        { data: batchRows },
        { data: cmsRow },
        { data: batchCmsRow },
        { data: tsRow },
        { data: dailyNcertRow },
        { data: dailyCaQuizRow },
      ] = await Promise.all([
        supabase.from("current_affairs").select("slug, created_at").order("created_at", { ascending: false }).limit(1000),
        supabase.from("batches").select("slug").order("created_at", { ascending: false }).limit(50),
        supabase.from("site_cms_state").select("state_value").eq("state_key", "nocode_cms").single(),
        supabase.from("site_cms_state").select("state_value").eq("state_key", "batches").single(),
        supabase.from("site_cms_state").select("state_value").eq("state_key", "test_series_programs_v1").maybeSingle(),
        supabase.from("site_cms_state").select("state_value").eq("state_key", "daily_practice_tests").maybeSingle(),
        supabase.from("site_cms_state").select("state_value").eq("state_key", "daily_ca_quizzes").maybeSingle(),
      ]);
      if (Array.isArray(cmsRow?.state_value?.customPages)) {
        cmsRow.state_value.customPages.forEach((p: { slug?: string; active?: boolean }) => {
          if (p.slug && p.active !== false) customPageSlugs.add(p.slug);
        });
      }
      caRows?.forEach((r: { slug?: string; created_at?: string }) => {
        if (r.slug && !caMap.has(r.slug)) {
          caMap.set(r.slug, toSafeDate(r.created_at, now));
        }
      });
      batchRows?.forEach((r: { slug?: string }) => {
        if (r.slug) batchSlugs.add(r.slug);
      });
      if (Array.isArray(batchCmsRow?.state_value)) {
        batchCmsRow.state_value.forEach((b: { slug?: string }) => {
          if (b?.slug) batchSlugs.add(b.slug);
        });
      }
      if (Array.isArray(tsRow?.state_value)) {
        tsRow.state_value.forEach((p: { slug?: string; id?: string; isPublished?: boolean }) => {
          if (p && p.isPublished !== false) {
            const s = String(p.slug || p.id || "").trim();
            if (s) testSeriesSlugs.add(s);
          }
        });
      }
      if (Array.isArray(dailyNcertRow?.state_value)) {
        dailyNcertRow.state_value.forEach((d: { slug?: string; date?: string }) => {
          const key = String(d?.slug || d?.date || "").trim();
          if (/^[a-z0-9][a-z0-9-]{2,120}$/i.test(key) && !dailyNcertMap.has(key)) {
            dailyNcertMap.set(key, toSafeDate(d?.date, now));
          }
        });
      }
      if (Array.isArray(dailyCaQuizRow?.state_value)) {
        dailyCaQuizRow.state_value.forEach((d: { date?: string }) => {
          const dt = String(d?.date || "").trim();
          if (/^\d{4}-\d{2}-\d{2}$/.test(dt) && !dailyCaQuizMap.has(dt)) {
            dailyCaQuizMap.set(dt, toSafeDate(dt, now));
          }
        });
      }
    } catch {}
  }

  const caEntries: MetadataRoute.Sitemap = Array.from(caMap.entries()).map(([slug, mod]) => ({
    url: `${siteUrl}/current-affairs/${slug}`,
    lastModified: mod,
    changeFrequency: "daily",
    priority: 0.85,
  }));

  const caQuizEntries: MetadataRoute.Sitemap = Array.from(dailyCaQuizMap.entries()).map(([dt, mod]) => ({
    url: `${siteUrl}/current-affairs/quiz/${encodeURIComponent(dt)}`,
    lastModified: mod,
    changeFrequency: "weekly",
    priority: 0.85,
  }));

  const batchEntries: MetadataRoute.Sitemap = Array.from(batchSlugs).map((slug) => ({
    url: `${siteUrl}/batches/${slug}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.85,
  }));

  const trendingTopicEntries: MetadataRoute.Sitemap = getAllTrendingTopics().map((t) => ({
    url: `${siteUrl}/trending-topics/${t.subjectSlug}/${t.slug}`,
    lastModified: now,
    changeFrequency: "monthly",
    priority: 0.9,
  }));

  const toolEntries: MetadataRoute.Sitemap = STUDENT_HUB_TOOLS.map((t) => ({
    url: `${siteUrl}/student-hub/${t.slug}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.7,
  }));
  const stateEntries: MetadataRoute.Sitemap = STATES_LIST.map((st) => ({
    url: `${siteUrl}/state-special/${st.toLowerCase().replace(/\s+/g, "-")}`,
    lastModified: now,
    changeFrequency: "daily",
    priority: 0.9,
  }));
  const customPageEntries: MetadataRoute.Sitemap = Array.from(customPageSlugs).map((slug) => ({
    url: `${siteUrl}/p/${slug}`,
    lastModified: now,
    changeFrequency: "daily",
    priority: 0.85,
  }));
  const testSeriesEntries: MetadataRoute.Sitemap = Array.from(testSeriesSlugs).map((slug) => ({
    url: `${siteUrl}/test-series/${encodeURIComponent(slug)}`,
    lastModified: now,
    changeFrequency: "daily",
    priority: 0.95,
  }));
  const dailyNcertEntries: MetadataRoute.Sitemap = Array.from(dailyNcertMap.entries()).map(([key, mod]) => ({
    url: `${siteUrl}/test-series/free-ncert/${encodeURIComponent(key)}`,
    lastModified: mod,
    changeFrequency: "weekly",
    priority: 0.85,
  }));

  return [
    ...staticRoutes,
    ...testSeriesEntries,
    ...dailyNcertEntries,
    ...caQuizEntries,
    ...stateEntries,
    ...trendingTopicEntries,
    ...toolEntries,
    ...customPageEntries,
    ...caEntries,
    ...batchEntries,
  ];
}
