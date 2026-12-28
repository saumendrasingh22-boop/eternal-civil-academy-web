import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import TestSeriesPageClient from "@/components/TestSeriesPageClient";

export const revalidate = 1800;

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
  const testParam = (searchParams?.test || "").trim();

  if (!seriesParam) {
    const ogDefault = `${SITE_URL}/api/og-share?${new URLSearchParams({
      type: "series",
      badge: "UPSC & STATE PCS TEST SERIES",
      title: "Live Bilingual CBT Test Series",
      sub: "Instant Scorecard, All-India Rank, Detailed Solutions & Downloadable PDFs.",
      meta: "Bilingual (EN + HI)|Instant Solutions|Scorecard & Rank|Downloadable PDFs",
      cta: "Click Here to Visit →",
    }).toString()}`;

    return {
      title: "UPSC, UPPSC, BPSC & RO/ARO Test Series (Bilingual CBT + Free Demo)",
      alternates: { canonical: `${SITE_URL}/test-series` },
      description:
        "Attempt UPSC CSE, UPPSC PCS, UPPSC RO/ARO, 72nd BPSC & State PCS Bilingual (Hindi & English) Live CBT Test Series with Free Demo, All-India Rank, Detailed Solutions & PDFs.",
      openGraph: {
        title: "Live Bilingual CBT Test Series",
        description:
          "Attempt UPSC CSE, UPPSC PCS, UPPSC RO/ARO, 72nd BPSC & State PCS Bilingual (Hindi & English) Live CBT Test Series with Free Demo, All-India Rank, Detailed Solutions & PDFs.",
        url: `${SITE_URL}/test-series`,
        images: [{ url: ogDefault, width: 1200, height: 630, alt: "Test Series" }],
      },
      twitter: {
        card: "summary_large_image",
        title: "Live Bilingual CBT Test Series",
        description:
          "Attempt UPSC CSE, UPPSC PCS, UPPSC RO/ARO, 72nd BPSC & State PCS Bilingual (Hindi & English) Live CBT Test Series with Free Demo, All-India Rank, Detailed Solutions & PDFs.",
        images: [ogDefault],
      },
    };
  }

  const prog = await findSeriesForMeta(seriesParam);
  if (!prog) {
    const ogFallback = `${SITE_URL}/api/og-share?${new URLSearchParams({
      type: "series",
      badge: "TEST SERIES",
      title: "UPSC & State PCS Test Series",
      sub: "Bilingual Live CBT with Instant Scorecard, Solutions & PDFs.",
      cta: "Click Here to Visit →",
    }).toString()}`;
    return {
      title: "Test Series",
      description: "UPSC, UPPSC, BPSC & State PCS Bilingual CBT Test Series.",
      openGraph: {
        title: "Test Series",
        description: "UPSC, UPPSC, BPSC & State PCS Bilingual CBT Test Series.",
        images: [{ url: ogFallback, width: 1200, height: 630 }],
      },
    };
  }

  const seriesTitle = String(prog.titleEn || prog.titleHi || "Test Series").trim();
  const examTag = String(prog.examTag || "UPSC / PCS").trim();
  const priceTag = Number(prog.priceInr) > 0 ? `₹${prog.priceInr}` : "FREE";
  const testsList = Array.isArray(prog.tests) ? prog.tests : [];
  const totalTests = Math.max(testsList.length, Number(prog.totalPlannedTests || 0));

  // Case 1: Specific Individual Test Shared (?series=...&test=...)
  if (testParam) {
    const tq = testParam.toLowerCase();
    const matchedTest = testsList.find(
      (t: any) =>
        String(t?.id || "").toLowerCase() === tq ||
        String(t?.linkedSmartQuizSlug || "").toLowerCase() === tq
    );
    if (matchedTest) {
      const testTitle = String(matchedTest.titleEn || matchedTest.titleHi || "Mock Test").trim();
      const qCount = Number(matchedTest.totalQuestions || 0);
      const mins = Number(matchedTest.durationMinutes || 0);
      const testType = String(matchedTest.syllabus || "").trim();
      const testPrice = (matchedTest.isFree || matchedTest.isFreeDemo) || Number(prog.priceInr) <= 0 ? "FREE DEMO" : priceTag;

      const metaPills = [
        qCount > 0 ? `${qCount} MCQs` : "Bilingual MCQs",
        mins > 0 ? `${mins} Mins` : "Timed CBT",
        testType ? testType.slice(0, 28) : "Bilingual (EN + HI)",
        "Instant Solutions & PDFs",
      ];

      const testDesc = `${seriesTitle} • ${metaPills.slice(0, 3).join(" • ")}. Click here to attempt live test.`;
      const ogTestImg = `${SITE_URL}/api/og-share?${new URLSearchParams({
        type: "test",
        badge: `${examTag} • MOCK TEST`,
        title: testTitle,
        sub: seriesTitle,
        meta: metaPills.join("|"),
        price: testPrice,
        cta: "Click Here to Visit →",
      }).toString()}`;

      const canonicalUrl = `${SITE_URL}/test-series?series=${encodeURIComponent(
        prog.slug || prog.id
      )}&test=${encodeURIComponent(matchedTest.id)}`;

      return {
        title: `${testTitle} — ${seriesTitle}`,
        description: testDesc.slice(0, 220),
        openGraph: {
          title: testTitle,
          description: testDesc.slice(0, 220),
          url: canonicalUrl,
          images: [{ url: ogTestImg, width: 1200, height: 630, alt: testTitle }],
        },
        twitter: {
          card: "summary_large_image",
          title: testTitle,
          description: testDesc.slice(0, 220),
          images: [ogTestImg],
        },
      };
    }
  }

  // Case 2: Whole Test Series Shared (?series=...)
  const seriesIntro = String(prog.introEn || prog.introHi || "")
    .replace(/\s+/g, " ")
    .trim();
  const shortIntro =
    seriesIntro.slice(0, 140) ||
    `${totalTests > 0 ? `${totalTests} Bilingual CBT Tests` : "Bilingual CBT Tests"} with Instant Rank, Solutions & PDFs.`;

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

  const canonicalUrl = `${SITE_URL}/test-series/${encodeURIComponent(prog.slug || prog.id)}`;

  return {
    title: seriesTitle,
    alternates: { canonical: canonicalUrl },
    description: shortIntro.slice(0, 220),
    openGraph: {
      title: `${seriesTitle} (${priceTag})`,
      description: shortIntro.slice(0, 220),
      url: canonicalUrl,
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

async function loadPublishedSeriesForLinks() {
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
    return list.filter((p: any) => p && p.isPublished !== false && (p.slug || p.id));
  } catch {
    return [];
  }
}

export default async function TestSeriesPage() {
  const seriesLinks = await loadPublishedSeriesForLinks();
  return (
    <>
      {seriesLinks.length > 0 && (
        <nav aria-label="All UPSC & State PCS Test Series" className="sr-only">
          <ul>
            {seriesLinks.map((p: any) => {
              const s = String(p.slug || p.id).trim();
              const title = String(p.titleEn || p.titleHi || s).trim();
              return (
                <li key={s}>
                  <a href={`/test-series/${encodeURIComponent(s)}`}>{title}</a>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      <TestSeriesPageClient initialPrograms={seriesLinks} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: [
              {
                "@type": "Question",
                name: "क्या Eternal Civil Academy की Test Series हिन्दी और English दोनों भाषाओं में है?",
                acceptedAnswer: {
                  "@type": "Answer",
                  text: "हाँ, UPSC, UPPSC PCS, UPPSC RO/ARO, 72nd BPSC, MPPSC और RAS की सभी प्रमुख टेस्ट सीरीज़ Bilingual (Hindi & English) लाइव CBT मोड और अलग-अलग Solution PDFs के साथ उपलब्ध हैं।",
                },
              },
              {
                "@type": "Question",
                name: "क्या Test Series खरीदने से पहले Free Demo Test दे सकते हैं?",
                acceptedAnswer: {
                  "@type": "Answer",
                  text: "हाँ, हर प्रमुख टेस्ट सीरीज़ में Free Demo Test शामिल है, जिसे आप बिना भुगतान किए लाइव CBT इंटरफ़ेस में देकर रैंक, स्कोरकार्ड और सॉल्यूशन देख सकते हैं।",
                },
              },
            ],
          }),
        }}
      />
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-3">
          <h2 className="text-base sm:text-lg font-black text-[#0B1B3D]">
            UPSC, UPPSC PCS, RO/ARO &amp; BPSC Bilingual CBT Test Series — मुख्य विशेषताएँ
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Eternal Civil Academy की Live CBT Test Series नवीनतम आयोग पैटर्न पर आधारित है — जिसमें Sectional Tests, Full-Length Mock Tests, Instant All-India Rank, Detailed Bilingual Explanations (Hindi &amp; English), और Downloadable Question &amp; Solution PDFs शामिल हैं।
          </p>
        </div>
      </section>
    </>
  );
}
