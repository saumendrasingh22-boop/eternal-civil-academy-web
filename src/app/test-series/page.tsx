import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import TestSeriesPageClient from "@/components/TestSeriesPageClient";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");

async function findSeriesForMeta(seriesSlug: string) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key || !seriesSlug) return null;
    const sb = createClient(url, key, { auth: { persistSession: false } });
    const { data } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", "test_series_programs_v1")
      .maybeSingle();
    const list = Array.isArray(data?.state_value) ? data.state_value : [];
    const q = seriesSlug.toLowerCase();
    return (
      list.find(
        (p: any) =>
          (p?.slug || "").toLowerCase() === q || (p?.id || "").toLowerCase() === q
      ) || null
    );
  } catch {
    return null;
  }
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: { series?: string; test?: string };
}): Promise<Metadata> {
  const seriesParam = (searchParams?.series || "").trim();
  if (!seriesParam) {
    return {
      title: "Test Series (UPSC & State PCS)",
      description:
        "Attempt Bilingual Live CBT Test Series with Instant Scorecard, Rank, Solutions & Downloadable PDFs on Eternal Civil Academy.",
    };
  }

  const prog = await findSeriesForMeta(seriesParam);
  if (!prog) {
    return {
      title: "Test Series | ETERNAL CIVIL ACADEMY",
      description: "UPSC, UPPSC, BPSC & State PCS Bilingual CBT Test Series.",
    };
  }

  const title = prog.titleEn || prog.titleHi || "Test Series";
  const priceTag = Number(prog.priceInr) > 0 ? `₹${prog.priceInr}` : "Free";
  const totalTests = Array.isArray(prog.tests) ? prog.tests.length : 0;
  const desc =
    prog.introEn ||
    `${title} (${priceTag}) — ${totalTests} Bilingual CBT Tests with Solutions & PDFs on Eternal Civil Academy.`;

  let ogImg = `${SITE_URL}/logo.jpg`;
  const rawBanner = String(prog.bannerUrl || "").trim();
  if (/^https?:\/\//i.test(rawBanner)) {
    ogImg = rawBanner;
  } else if (rawBanner.startsWith("/")) {
    ogImg = `${SITE_URL}${rawBanner}`;
  }

  return {
    title,
    description: desc.slice(0, 220),
    openGraph: {
      title: `${title} (${priceTag}) | ETERNAL CIVIL ACADEMY`,
      description: desc.slice(0, 220),
      url: `${SITE_URL}/test-series?series=${encodeURIComponent(prog.slug || prog.id)}`,
      images: [{ url: ogImg, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} (${priceTag}) | ETERNAL CIVIL ACADEMY`,
      description: desc.slice(0, 220),
      images: [ogImg],
    },
  };
}

export default function TestSeriesPage() {
  return <TestSeriesPageClient />;
}
