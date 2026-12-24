import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getAllTrendingTopics,
  getSubjectMeta,
  getTopicBySlug,
  getTopicsBySubject,
} from "@/data/trendingTopics";
import TrendingTopicReader from "@/components/TrendingTopicReader";

const SITE_URL = "https://www.eternalcivilacademy.com";

export function generateStaticParams() {
  return getAllTrendingTopics().map((t) => ({
    subject: t.subjectSlug,
    slug: t.slug,
  }));
}

export function generateMetadata({
  params,
}: {
  params: { subject: string; slug: string };
}): Metadata {
  const topic = getTopicBySlug(params.subject, params.slug);
  if (!topic) {
    return {
      title: "Topic Not Found",
    };
  }

  const canonicalUrl = `${SITE_URL}/trending-topics/${topic.subjectSlug}/${topic.slug}`;

  return {
    title: topic.seoTitle,
    description: topic.seoDescription,
    keywords: topic.keywords,
    alternates: {
      canonical: canonicalUrl,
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
      title: `${topic.seoTitle} | Eternal Civil Academy`,
      description: topic.seoDescription,
      url: canonicalUrl,
      siteName: "Eternal Civil Academy",
      locale: "hi_IN",
      alternateLocale: ["en_IN"],
      images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: topic.titleHi }],
      type: "article",
    },
    twitter: {
      card: "summary_large_image",
      title: topic.seoTitle,
      description: topic.seoDescription,
      images: ["/logo.jpg"],
    },
  };
}

export default function TrendingTopicDetailPage({
  params,
}: {
  params: { subject: string; slug: string };
}) {
  const topic = getTopicBySlug(params.subject, params.slug);
  if (!topic) notFound();

  const subjectMeta = getSubjectMeta(topic.subjectSlug);
  const subjectTopics = getTopicsBySubject(topic.subjectSlug);
  const currentIdx = subjectTopics.findIndex((t) => t.slug === topic.slug);
  const prevTopic = currentIdx > 0 ? subjectTopics[currentIdx - 1] : null;
  const nextTopic =
    currentIdx >= 0 && currentIdx < subjectTopics.length - 1
      ? subjectTopics[currentIdx + 1]
      : null;

  const canonicalUrl = `${SITE_URL}/trending-topics/${topic.subjectSlug}/${topic.slug}`;

  const articleJsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: topic.titleHi,
    alternativeHeadline: topic.titleEn,
    description: topic.seoDescription,
    image: [`${SITE_URL}/logo.jpg`],
    datePublished: "2026-12-24",
    dateModified: "2026-12-24",
    articleSection: subjectMeta?.shortEn || "Indian Polity",
    keywords: topic.keywords.join(", "),
    inLanguage: ["hi", "en"],
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": canonicalUrl,
    },
    author: {
      "@type": "Organization",
      name: "Eternal Civil Academy",
      url: SITE_URL,
    },
    publisher: {
      "@type": "Organization",
      name: "Eternal Civil Academy",
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/logo.jpg`,
      },
    },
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
      {
        "@type": "ListItem",
        position: 3,
        name: subjectMeta?.shortEn || "Indian Polity",
        item: `${SITE_URL}/trending-topics`,
      },
      {
        "@type": "ListItem",
        position: 4,
        name: topic.titleEn,
        item: canonicalUrl,
      },
    ],
  };

  const faqJsonLd =
    topic.faqs.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: topic.faqs.map((f) => ({
            "@type": "Question",
            name: f.qHi,
            acceptedAnswer: {
              "@type": "Answer",
              text: `${f.aHi} (${f.aEn})`,
            },
          })),
        }
      : null;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {faqJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
        />
      )}

      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="text-xs font-bold text-slate-500 flex flex-wrap items-center gap-1.5"
      >
        <Link href="/" className="hover:text-[#0B1B3D]">
          Home
        </Link>
        <span>/</span>
        <Link href="/trending-topics" className="hover:text-[#0B1B3D]">
          Trending Topics
        </Link>
        <span>/</span>
        <span className="text-[#0B1B3D] truncate">{topic.partBadgeHi}</span>
      </nav>

      {/* Topic Header */}
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center px-3 py-1 rounded-full bg-red-50 border border-red-200 text-[#E60000] text-xs font-extrabold">
            {topic.partBadgeHi} • {topic.partBadgeEn}
          </span>
          <span className="text-xs font-bold text-slate-500">
            Eternal Civil Academy • Bilingual GS Notes
          </span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1B3D] leading-tight">
          {topic.titleHi}
        </h1>
        <p className="text-sm sm:text-base font-bold text-slate-600">
          {topic.titleEn}
        </p>
      </header>

      {/* Interactive Bilingual Reader */}
      <TrendingTopicReader
        topic={topic}
        prevTopic={
          prevTopic
            ? {
                subjectSlug: prevTopic.subjectSlug,
                slug: prevTopic.slug,
                titleHi: prevTopic.titleHi,
                titleEn: prevTopic.titleEn,
              }
            : null
        }
        nextTopic={
          nextTopic
            ? {
                subjectSlug: nextTopic.subjectSlug,
                slug: nextTopic.slug,
                titleHi: nextTopic.titleHi,
                titleEn: nextTopic.titleEn,
              }
            : null
        }
      />
    </div>
  );
}
