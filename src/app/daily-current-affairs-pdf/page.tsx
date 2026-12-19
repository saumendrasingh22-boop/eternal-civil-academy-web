import type { Metadata } from "next";
import Link from "next/link";
import DailyPdfArchiveSection from "@/components/DailyPdfArchiveSection";
import { fetchInitialDailyPdfs } from "@/lib/seoServerData";
import { ArrowRight, BookOpen, FileText, Newspaper } from "lucide-react";

export const revalidate = 300;

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");

const OG_IMAGE = `${SITE_URL}/api/og-share?${new URLSearchParams({
  type: "series",
  badge: "FREE DAILY CURRENT AFFAIRS PDF",
  title: "Daily Current Affairs PDF (Hindi & English)",
  sub: "UPSC CSE, UPPSC PCS, UPPSC RO/ARO, 72nd BPSC, MPPSC & RAS — Updated Daily with Prelims Facts & Mains Notes.",
  meta: "Hindi & English PDF|Daily Updated|Prelims & Mains|100% Free Download",
  cta: "Download Today's PDF →",
}).toString()}`;

export const metadata: Metadata = {
  title: "Daily Current Affairs PDF Download (Hindi & English) — UPSC, UPPSC & BPSC",
  description:
    "Download Free Daily Current Affairs PDF in Hindi & English for UPSC CSE, UPPSC PCS, UPPSC RO/ARO, BPSC, MPPSC & RAS. Date-wise bilingual PDFs with Prelims Facts & Mains Perspective.",
  keywords: [
    "Daily Current Affairs PDF",
    "Daily Current Affairs PDF in Hindi",
    "UPSC Daily Current Affairs PDF",
    "UPPSC Current Affairs PDF",
    "BPSC Current Affairs PDF",
    "Today Current Affairs PDF Download",
    "Eternal Civil Academy Current Affairs PDF",
  ],
  alternates: {
    canonical: `${SITE_URL}/daily-current-affairs-pdf`,
  },
  openGraph: {
    title: "Daily Current Affairs PDF Download (Hindi & English) | ETERNAL CIVIL ACADEMY",
    description:
      "Free date-wise Daily Current Affairs PDF in Hindi & English for UPSC, UPPSC, BPSC & State PCS.",
    url: `${SITE_URL}/daily-current-affairs-pdf`,
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: "Daily Current Affairs PDF Download" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Daily Current Affairs PDF Download (Hindi & English) | ETERNAL CIVIL ACADEMY",
    description:
      "Free date-wise Daily Current Affairs PDF in Hindi & English for UPSC, UPPSC, BPSC & State PCS.",
    images: [OG_IMAGE],
  },
};

export default async function DailyCurrentAffairsPdfPage() {
  const initialItems = await fetchInitialDailyPdfs(60);

  const collectionSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Daily Current Affairs PDF Download (Hindi & English)",
    url: `${SITE_URL}/daily-current-affairs-pdf`,
    description:
      "Date-wise free Daily Current Affairs PDF compilations in Hindi and English for UPSC CSE, UPPSC PCS, RO/ARO, BPSC, MPPSC, and RAS.",
    publisher: {
      "@type": "EducationalOrganization",
      name: "ETERNAL CIVIL ACADEMY",
      url: SITE_URL,
    },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: initialItems.length,
      itemListElement: initialItems.slice(0, 20).map((it, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: it.title,
        url: `${SITE_URL}/daily-current-affairs-pdf?date=${encodeURIComponent(it.date)}`,
      })),
    },
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "क्या Eternal Civil Academy की Daily Current Affairs PDF हिन्दी और English दोनों में फ्री है?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "हाँ, Eternal Civil Academy पर रोज़ाना UPSC, UPPSC PCS, UPPSC RO/ARO, BPSC, MPPSC और RAS के लिए हिन्दी और English दोनों माध्यमों में Daily Current Affairs PDF बिल्कुल फ्री डाउनलोड के लिए उपलब्ध है।",
        },
      },
      {
        "@type": "Question",
        name: "Daily Current Affairs PDF किस समय अपडेट होती है?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "रोज़ाना की नई Bilingual Current Affairs PDF तारीख के अनुसार हर दिन ऑटोमैटिक अपलोड होती है, जिसे आप तारीख या महीने के फ़िल्टर से कभी भी डाउनलोड कर सकते हैं।",
        },
      },
      {
        "@type": "Question",
        name: "क्या इन PDFs में Prelims Facts और Mains Perspective दोनों शामिल होते हैं?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "हाँ, हर Daily Current Affairs PDF में GS-1, GS-2, GS-3, GS-4 और State Special के अनुसार Prelims One-Liners, Why in News, Key Highlights और Mains Perspective शामिल रहता है।",
        },
      },
    ],
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />

      {/* Top SEO Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 shadow-xs mb-6">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#E60000] bg-red-50 border border-red-100 px-3 py-1 rounded-full mb-3">
          <FileText className="w-3.5 h-3.5" /> Free Bilingual Daily Compilation
        </div>
        <h1 className="text-2xl sm:text-3xl font-black text-[#0B1B3D] tracking-tight leading-tight">
          Daily Current Affairs PDF Download (Hindi &amp; English)
        </h1>
        <p className="text-sm sm:text-base text-slate-600 mt-2 max-w-3xl leading-relaxed">
          UPSC CSE, UPPSC PCS, UPPSC RO/ARO, 72nd BPSC, MPPSC और RAS के लिए रोज़ाना अपडेट होने वाली{" "}
          <strong className="text-[#0B1B3D]">Free Daily Current Affairs PDF</strong> (हिन्दी व English) नीचे तारीख या महीने के हिसाब से डाउनलोड करें।
        </p>

        <div className="flex flex-wrap gap-2.5 mt-4">
          <Link
            href="/current-affairs"
            className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-[#13295A] text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition"
          >
            <Newspaper className="w-3.5 h-3.5" /> Read Daily CA Articles
          </Link>
          <Link
            href="/monthly-magazine"
            className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-extrabold px-3.5 py-2 rounded-xl transition"
          >
            <BookOpen className="w-3.5 h-3.5" /> Monthly CA Magazine PDF
          </Link>
          <Link
            href="/test-series"
            className="inline-flex items-center gap-1.5 bg-red-50 hover:bg-red-100 text-[#E60000] border border-red-200 text-xs font-extrabold px-3.5 py-2 rounded-xl transition"
          >
            Live CBT Test Series <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Main SSR-Hydrated Daily PDF Archive */}
      <DailyPdfArchiveSection initialItems={initialItems} />

      {/* SEO & FAQ Section */}
      <section className="mt-8 bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 space-y-4">
        <h2 className="text-lg sm:text-xl font-black text-[#0B1B3D]">
          Daily Current Affairs PDF — अक्सर पूछे जाने वाले प्रश्न (FAQ)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
            <h3 className="text-sm font-extrabold text-[#0B1B3D]">
              हिन्दी और English दोनों PDF फ्री हैं?
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
              हाँ, Eternal Civil Academy की सभी Daily Current Affairs PDFs दोनों माध्यमों (Hindi &amp; English) में पूरी तरह फ्री डाउनलोड के लिए उपलब्ध हैं।
            </p>
          </div>
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
            <h3 className="text-sm font-extrabold text-[#0B1B3D]">
              किन परीक्षाओं के लिए उपयोगी है?
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
              ये PDFs खास तौर पर UPSC CSE, UPPSC PCS, UPPSC RO/ARO, BPSC, MPPSC, RAS और अन्य State PCS Prelims व Mains को ध्यान में रखकर तैयार की जाती हैं।
            </p>
          </div>
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
            <h3 className="text-sm font-extrabold text-[#0B1B3D]">
              पुरानी तारीख की PDF कैसे डाउनलोड करें?
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
              ऊपर दिए गए Date और Month फ़िल्टर से आप किसी भी तारीख या महीने की Daily Current Affairs PDF एक क्लिक में डाउनलोड कर सकते हैं।
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
