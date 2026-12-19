import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import TestSeriesPageClient from "@/components/TestSeriesPageClient";

export const revalidate = 300;

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");

async function loadPublishedPrograms(): Promise<any[]> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return [];
    const sb = createClient(url, key, { auth: { persistSession: false } });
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

async function loadSeriesBySlug(slug: string, preloaded?: any[]) {
  try {
    if (!slug) return null;
    const list = Array.isArray(preloaded) ? preloaded : await loadPublishedPrograms();
    const q = decodeURIComponent(slug).trim().toLowerCase();
    return (
      list.find(
        (p: any) =>
          p?.isPublished !== false &&
          ((p?.slug || "").toLowerCase() === q || (p?.id || "").toLowerCase() === q)
      ) || null
    );
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const rawSlug = (params?.slug || "").trim();
  const prog = await loadSeriesBySlug(rawSlug);

  if (!prog) {
    return {
      title: "UPSC & State PCS Test Series | Eternal Civil Academy",
      description:
        "Attempt Bilingual Live CBT Test Series with Instant Scorecard, All-India Rank, Detailed Solutions & Downloadable PDFs.",
      alternates: { canonical: `${SITE_URL}/test-series` },
    };
  }

  const cleanSlug = String(prog.slug || prog.id || rawSlug).trim();
  const seriesTitle = String(prog.titleEn || prog.titleHi || "Test Series").trim();
  const examTag = String(prog.examTag || "UPSC / PCS").trim();
  const priceTag = Number(prog.priceInr) > 0 ? `₹${prog.priceInr}` : "FREE";
  const testsList = Array.isArray(prog.tests) ? prog.tests : [];
  const totalTests = Math.max(testsList.length, Number(prog.totalPlannedTests || 0));

  const seriesIntro = String(prog.introEn || prog.introHi || "")
    .replace(/\s+/g, " ")
    .trim();
  const shortIntro =
    seriesIntro.slice(0, 155) ||
    `${seriesTitle} — ${totalTests > 0 ? `${totalTests} Bilingual CBT Mock Tests` : "Bilingual CBT Mock Tests"} with Instant Rank, Detailed Solutions & Downloadable PDFs.`;

  const seriesPills = [
    totalTests > 0 ? `${totalTests} Tests` : "Full-Length & Sectional",
    "Bilingual (EN + HI)",
    "Instant Scorecard & Solutions",
    "Downloadable PDFs",
  ];

  const ogSeriesImg = `${SITE_URL}/api/og-share?${new URLSearchParams({
    type: "series",
    badge: `${examTag} • TEST SERIES`,
    title: seriesTitle,
    sub: shortIntro,
    meta: seriesPills.join("|"),
    price: priceTag,
    cta: "Click Here to Visit →",
  }).toString()}`;

  const canonicalUrl = `${SITE_URL}/test-series/${encodeURIComponent(cleanSlug)}`;

  return {
    title: `${seriesTitle} (${examTag} Test Series) | Eternal Civil Academy`,
    description: shortIntro.slice(0, 220),
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${seriesTitle} (${priceTag})`,
      description: shortIntro.slice(0, 220),
      url: canonicalUrl,
      type: "website",
      images: [{ url: ogSeriesImg, width: 1200, height: 630, alt: seriesTitle }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${seriesTitle} (${priceTag})`,
      description: shortIntro.slice(0, 220),
      images: [ogSeriesImg],
    },
  };
}

export default async function SingleTestSeriesPage({
  params,
}: {
  params: { slug: string };
}) {
  const rawSlug = decodeURIComponent((params?.slug || "").trim());
  const allPrograms = await loadPublishedPrograms();
  const prog = await loadSeriesBySlug(rawSlug, allPrograms);

  const seriesTitle = prog ? String(prog.titleEn || prog.titleHi || "Test Series").trim() : "Test Series";
  const seriesDesc = prog
    ? String(prog.introEn || prog.introHi || "").replace(/\s+/g, " ").trim()
    : "Bilingual UPSC & State PCS CBT Test Series with Instant Solutions & PDFs.";
  const cleanSlug = prog ? String(prog.slug || prog.id || rawSlug).trim() : rawSlug;
  const testsList: any[] = prog && Array.isArray(prog.tests) ? prog.tests : [];

  const courseSchema = prog
    ? {
        "@context": "https://schema.org",
        "@type": "Course",
        name: seriesTitle,
        description: seriesDesc || `${seriesTitle} bilingual mock test series with instant solutions and PDFs.`,
        url: `${SITE_URL}/test-series/${encodeURIComponent(cleanSlug)}`,
        provider: {
          "@type": "EducationalOrganization",
          name: "Eternal Civil Academy",
          sameAs: SITE_URL,
        },
        inLanguage: ["en", "hi"],
        offers: {
          "@type": "Offer",
          priceCurrency: "INR",
          price: Number(prog.priceInr) > 0 ? Number(prog.priceInr) : 0,
          availability: "https://schema.org/InStock",
        },
      }
    : null;

  return (
    <>
      {courseSchema && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(courseSchema) }}
        />
      )}
      {prog && (
        <section className="sr-only" aria-label={seriesTitle}>
          <h1>{seriesTitle}</h1>
          {seriesDesc && <p>{seriesDesc}</p>}
          {testsList.length > 0 && (
            <ul>
              {testsList.map((t: any, idx: number) => (
                <li key={t?.id || idx}>{String(t?.titleEn || t?.titleHi || `Test ${idx + 1}`)}</li>
              ))}
            </ul>
          )}
        </section>
      )}
      <TestSeriesPageClient initialSeriesSlug={cleanSlug} initialPrograms={allPrograms} />
    </>
  );
}
