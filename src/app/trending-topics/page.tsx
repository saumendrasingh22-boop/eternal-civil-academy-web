import type { Metadata } from "next";
import Link from "next/link";
import { Flame, CheckCircle2 } from "lucide-react";
import {
  TRENDING_SUBJECTS,
  getAllTrendingTopics,
  getTopicsBySubject,
} from "@/data/trendingTopics";
import TrendingTopicsHubClient, {
  TrendingSubjectGroup,
} from "@/components/TrendingTopicsHubClient";

const SITE_URL = "https://www.eternalcivilacademy.com";

export const metadata: Metadata = {
  title: "Trending Topics — UPSC & State PCS Bilingual GS Notes",
  description:
    "UPSC CSE, UPPSC PCS, BPSC, MPPSC एवं RO/ARO के लिए भारतीय संविधान के प्रमुख अनुच्छेद और भाग (1–395) तथा हाई-यील्ड Trending Topics द्विभाषी (हिन्दी + English) नोट्स।",
  keywords: [
    "Trending Topics UPSC",
    "Indian Polity Important Articles 1 to 395 in Hindi",
    "भारतीय संविधान के प्रमुख अनुच्छेद और भाग",
    "UPPSC PCS GS Notes Hindi English",
    "Eternal Civil Academy Trending Topics",
  ],
  alternates: {
    canonical: `${SITE_URL}/trending-topics`,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    title: "Trending Topics — Bilingual UPSC & State PCS GS Notes | Eternal Civil Academy",
    description:
      "भारतीय संविधान के प्रमुख अनुच्छेद और भाग (1–395) 21 सटीक द्विभाषी टॉपिक्स में — UPSC, UPPSC, BPSC व RO/ARO के लिए।",
    url: `${SITE_URL}/trending-topics`,
    siteName: "Eternal Civil Academy",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "Trending Topics — Eternal Civil Academy" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Trending Topics — Bilingual UPSC & State PCS GS Notes",
    description:
      "भारतीय संविधान के प्रमुख अनुच्छेद और भाग (1–395) 21 सटीक द्विभाषी टॉपिक्स में — UPSC, UPPSC, BPSC व RO/ARO के लिए।",
    images: ["/logo.jpg"],
  },
};

export default function TrendingTopicsHubPage() {
  const allTopics = getAllTrendingTopics();

  const subjectGroups: TrendingSubjectGroup[] = TRENDING_SUBJECTS.map((subject) => {
    const topics = getTopicsBySubject(subject.slug);
    return {
      slug: subject.slug,
      titleHi: subject.titleHi,
      titleEn: subject.titleEn,
      shortHi: subject.shortHi,
      shortEn: subject.shortEn,
      badge: subject.badge,
      topics: topics.map((t, index) => ({
        slug: t.slug,
        subjectSlug: t.subjectSlug,
        partBadgeHi: t.partBadgeHi,
        titleHi: t.titleHi,
        titleEn: t.titleEn,
        introHi: t.introHi,
        entryCount: t.entries.length,
        indexInSubject: index,
      })),
    };
  });

  const collectionJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Trending Topics — Eternal Civil Academy",
    url: `${SITE_URL}/trending-topics`,
    description:
      "Topic-wise bilingual GS revision hub for UPSC CSE, UPPSC PCS, BPSC, MPPSC, and RO/ARO.",
    hasPart: allTopics.map((t) => ({
      "@type": "Article",
      headline: t.titleHi,
      url: `${SITE_URL}/trending-topics/${t.subjectSlug}/${t.slug}`,
    })),
  };

  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      {
        "@type": "ListItem",
        position: 2,
        name: "Trending Topics",
        item: `${SITE_URL}/trending-topics`,
      },
    ],
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
        <Link href="/" className="hover:text-[#0B1B3D]">
          Home
        </Link>
        <span>/</span>
        <span className="text-[#0B1B3D]">Trending Topics</span>
      </nav>

      {/* Hero Header */}
      <header className="bg-gradient-to-br from-[#0B1B3D] via-[#13295B] to-[#0B1B3D] text-white rounded-3xl p-6 sm:p-8 shadow-sm">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-amber-300 text-xs font-extrabold mb-3">
          <Flame className="w-3.5 h-3.5" />
          Bilingual Exam Knowledge Hub • हिन्दी + English
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">
          Trending Topics
        </h1>
        <p className="text-slate-200 text-sm sm:text-base mt-2.5 max-w-3xl leading-relaxed">
          UPSC CSE, UPPSC PCS, BPSC, MPPSC और RO/ARO के सबसे अधिक पूछे जाने वाले विषयों के सटीक,
          परीक्षा-केंद्रित और द्विभाषी (हिन्दी + English) नोट्स — सीधे विषय चुनें और तुरंत रिवीजन करें।
        </p>
        <div className="flex flex-wrap gap-3 mt-5 text-xs font-bold text-slate-200">
          <span className="inline-flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-xl">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
            Subject-Wise Revision
          </span>
          <span className="inline-flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-xl">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
            V Imp / Imp Exam Marking
          </span>
          <span className="inline-flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-xl">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
            Instant Hindi / English Toggle
          </span>
        </div>
      </header>

      {/* Subject-Wise Filter + Cards */}
      <TrendingTopicsHubClient groups={subjectGroups} />
    </div>
  );
}
