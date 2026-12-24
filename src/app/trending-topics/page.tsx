import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Flame, ArrowRight, CheckCircle2 } from "lucide-react";
import { TRENDING_SUBJECTS, getTopicsBySubject } from "@/data/trendingTopics";

const SITE_URL = "https://www.eternalcivilacademy.com";

export const metadata: Metadata = {
  title: "Trending Topics — UPSC & State PCS Bilingual GS Notes",
  description:
    "UPSC CSE, UPPSC PCS, BPSC, MPPSC एवं RO/ARO के लिए भारतीय संविधान के प्रमुख अनुच्छेद (1–395) तथा हाई-यील्ड Trending Topics द्विभाषी (हिन्दी + English) नोट्स।",
  keywords: [
    "Trending Topics UPSC",
    "Indian Polity Important Articles 1 to 395 in Hindi",
    "भारतीय संविधान प्रमुख अनुच्छेद",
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
      "भारतीय संविधान के प्रमुख अनुच्छेद (1–395) 21 सटीक द्विभाषी टॉपिक्स में — UPSC, UPPSC, BPSC व RO/ARO के लिए।",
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
      "भारतीय संविधान के प्रमुख अनुच्छेद (1–395) 21 सटीक द्विभाषी टॉपिक्स में — UPSC, UPPSC, BPSC व RO/ARO के लिए।",
    images: ["/logo.jpg"],
  },
};

export default function TrendingTopicsHubPage() {
  const polityTopics = getTopicsBySubject("indian-polity");

  const collectionJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Trending Topics — Eternal Civil Academy",
    url: `${SITE_URL}/trending-topics`,
    description:
      "Topic-wise bilingual GS revision hub for UPSC CSE, UPPSC PCS, BPSC, MPPSC, and RO/ARO.",
    hasPart: polityTopics.map((t) => ({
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
          परीक्षा-केंद्रित और द्विभाषी (हिन्दी + English) नोट्स — सीधे टॉपिक चुनें और तुरंत रिवीजन करें।
        </p>
        <div className="flex flex-wrap gap-3 mt-5 text-xs font-bold text-slate-200">
          <span className="inline-flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-xl">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
            100% Free Web Reading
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

      {/* Subject Sections */}
      {TRENDING_SUBJECTS.map((subject) => {
        const topics = getTopicsBySubject(subject.slug);
        return (
          <section key={subject.slug} className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-[#E60000] mb-1">
                  {subject.badge}
                </span>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#0B1B3D]">
                  {subject.titleHi}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  {subject.titleEn}
                </p>
              </div>
              <Link
                href="/material"
                className="text-xs font-extrabold text-[#0B1B3D] hover:text-[#E60000] transition"
              >
                ← Back to Material
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {topics.map((topic, index) => (
                <Link
                  key={topic.slug}
                  href={`/trending-topics/${topic.subjectSlug}/${topic.slug}`}
                  className="group bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:border-[#0B1B3D] hover:shadow-md transition flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-[#0B1B3D] text-[11px] font-extrabold">
                        {topic.partBadgeHi}
                      </span>
                      <span className="text-[11px] font-bold text-slate-400">
                        #{String(index + 1).padStart(2, "0")}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-[#0B1B3D] group-hover:text-[#E60000] transition leading-snug">
                      {topic.titleHi}
                    </h3>
                    <p className="text-xs font-semibold text-slate-500 mt-1 leading-snug">
                      {topic.titleEn}
                    </p>
                    <p className="text-xs text-slate-600 mt-2.5 line-clamp-2 leading-relaxed">
                      {topic.introHi}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-extrabold">
                    <span className="inline-flex items-center gap-1.5 text-slate-500">
                      <BookOpen className="w-3.5 h-3.5 text-[#E60000]" />
                      {topic.entries.length} Articles
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#0B1B3D] group-hover:text-[#E60000] transition">
                      पढ़ें / Read
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
