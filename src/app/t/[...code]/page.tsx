import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import ShortLinkRedirect from "@/components/ShortLinkRedirect";

export const dynamic = "force-dynamic";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");

const SOCIAL_PREVIEW_BOT_RE =
  /telegrambot|whatsapp|facebookexternalhit|facebot|twitterbot|linkedinbot|discordbot|slackbot|pinterest|googlebot|bingbot|duckduckbot|applebot|skypeuripreview|viber|line\/|kakaotalk|embedly|quora link preview|redditbot|snapchat/i;

function isSocialPreviewBot(userAgent: string): boolean {
  return SOCIAL_PREVIEW_BOT_RE.test(userAgent);
}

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

async function resolveTestShortCode(codeParts: string[]) {
  const seg0 = decodeURIComponent(String(codeParts?.[0] || "")).trim();
  const seg1 = decodeURIComponent(String(codeParts?.[1] || "")).trim();
  const programs = await loadPublishedPrograms();

  const q0 = seg0.toLowerCase();
  const prog =
    programs.find(
      (p: any) =>
        String(p?.slug || "").toLowerCase() === q0 ||
        String(p?.id || "").toLowerCase() === q0
    ) || null;

  if (!prog) {
    return { prog: null, test: null, seg0, seg1 };
  }

  let test: any = null;
  if (seg1 && Array.isArray(prog.tests)) {
    const q1 = seg1.toLowerCase();
    const asNum = Number(seg1);
    test =
      prog.tests.find(
        (t: any) =>
          String(t?.id || "").toLowerCase() === q1 ||
          String(t?.linkedSmartQuizSlug || "").toLowerCase() === q1 ||
          (!Number.isNaN(asNum) && asNum > 0 && Number(t?.testNumber) === asNum)
      ) || null;
  }

  return { prog, test, seg0, seg1 };
}

export async function generateMetadata({
  params,
}: {
  params: { code: string[] };
}): Promise<Metadata> {
  const { prog, test } = await resolveTestShortCode(params?.code || []);

  if (!prog) {
    return {
      title: "UPSC & State PCS Test Series | Eternal Civil Academy",
      description:
        "Attempt Bilingual Live CBT Test Series with Instant Scorecard, All-India Rank, Detailed Solutions & Downloadable PDFs.",
    };
  }

  const cleanSlug = String(prog.slug || prog.id).trim();
  const seriesTitle = String(prog.titleEn || prog.titleHi || "Test Series").trim();
  const examTag = String(prog.examTag || "UPSC / PCS").trim();
  const priceTag = Number(prog.priceInr) > 0 ? `₹${prog.priceInr}` : "FREE";

  if (test) {
    const testTitle = String(test.titleEn || test.titleHi || `Test ${test.testNumber || ""}`).trim();
    const totalQ = Number(test.totalQuestions || 100);
    const durMin = Number(test.durationMinutes || 120);
    const isFree = Boolean(test.isDemoFree || Number(prog.priceInr) <= 0);
    const badgePrice = isFree ? "FREE DEMO" : priceTag;
    const subLine = test.syllabus
      ? `${seriesTitle} • ${test.syllabus}`
      : `${seriesTitle} • Bilingual CBT & Instant Solutions`;
    const pills = [
      `${totalQ} MCQs`,
      `${durMin} Mins`,
      "Bilingual (EN + HI)",
      "Instant Rank & PDFs",
    ];
    const ogImg = `${SITE_URL}/api/og-share?${new URLSearchParams({
      type: "test",
      badge: `${examTag} • TEST ${test.testNumber || ""}`.trim(),
      title: testTitle,
      sub: subLine.slice(0, 145),
      meta: pills.join("|"),
      price: badgePrice,
      cta: "Attempt Test Now →",
    }).toString()}`;
    const shortUrl = `${SITE_URL}/t/${encodeURIComponent(cleanSlug)}/${encodeURIComponent(
      String(test.testNumber || test.id)
    )}`;
    const desc = `${testTitle} (${totalQ} MCQs, ${durMin} Mins) — ${seriesTitle} on Eternal Civil Academy.`;

    return {
      title: `${testTitle} | ${seriesTitle}`,
      description: desc.slice(0, 220),
      openGraph: {
        title: `${testTitle} (${badgePrice})`,
        description: desc.slice(0, 220),
        url: shortUrl,
        type: "website",
        images: [{ url: ogImg, width: 1200, height: 630, alt: testTitle }],
      },
      twitter: {
        card: "summary_large_image",
        title: `${testTitle} (${badgePrice})`,
        description: desc.slice(0, 220),
        images: [ogImg],
      },
    };
  }

  const testsList = Array.isArray(prog.tests) ? prog.tests : [];
  const totalTests = Math.max(testsList.length, Number(prog.totalPlannedTests || 0));
  const shortIntro =
    String(prog.introEn || prog.introHi || "").replace(/\s+/g, " ").trim().slice(0, 155) ||
    `${seriesTitle} — ${totalTests > 0 ? `${totalTests} Bilingual CBT Mock Tests` : "Bilingual CBT Mock Tests"} with Instant Rank, Detailed Solutions & Downloadable PDFs.`;
  const pills = [
    totalTests > 0 ? `${totalTests} Tests` : "Sectional & Full-Length",
    "Bilingual (EN + HI)",
    "Instant Scorecard & Rank",
    "Downloadable PDFs",
  ];
  const ogImg = `${SITE_URL}/api/og-share?${new URLSearchParams({
    type: "series",
    badge: `${examTag} • TEST SERIES`,
    title: seriesTitle,
    sub: shortIntro,
    meta: pills.join("|"),
    price: priceTag,
    cta: "View Tests & Free Demo →",
  }).toString()}`;
  const shortUrl = `${SITE_URL}/t/${encodeURIComponent(cleanSlug)}`;

  return {
    title: `${seriesTitle} (${examTag} Test Series) | Eternal Civil Academy`,
    description: shortIntro.slice(0, 220),
    openGraph: {
      title: `${seriesTitle} (${priceTag})`,
      description: shortIntro.slice(0, 220),
      url: shortUrl,
      type: "website",
      images: [{ url: ogImg, width: 1200, height: 630, alt: seriesTitle }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${seriesTitle} (${priceTag})`,
      description: shortIntro.slice(0, 220),
      images: [ogImg],
    },
  };
}

export default async function ShortTestSeriesLinkPage({
  params,
}: {
  params: { code: string[] };
}) {
  const { prog, test } = await resolveTestShortCode(params?.code || []);
  const ua = headers().get("user-agent") || "";

  if (!prog) {
    if (!isSocialPreviewBot(ua)) {
      redirect("/test-series");
    }
    return <ShortLinkRedirect to="/test-series" title="Test Series" />;
  }

  const cleanSlug = String(prog.slug || prog.id).trim();
  const destUrl = test
    ? `/test-series?series=${encodeURIComponent(cleanSlug)}&test=${encodeURIComponent(String(test.id))}`
    : `/test-series/${encodeURIComponent(cleanSlug)}`;
  const label = test
    ? String(test.titleEn || test.titleHi || "Test").trim()
    : String(prog.titleEn || prog.titleHi || "Test Series").trim();

  if (!isSocialPreviewBot(ua)) {
    redirect(destUrl);
  }

  return <ShortLinkRedirect to={destUrl} title={label} />;
}
