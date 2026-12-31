import React, { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import BookmarkButton from "@/components/BookmarkButton";
import CurrentAffairReader from "@/components/CurrentAffairReader";
import { ArrowLeft, GraduationCap } from "lucide-react";

import { createClient } from "@supabase/supabase-js";
import { BilingualCurrentAffairItem } from "@/lib/bilingualCaMap";
import { resolveArticleAuthor, buildDiscoverOgImageUrl, toIsoIstTimestamp } from "@/lib/editorialAuthors";

export const revalidate = 14400;

function mapRow(data: any): BilingualCurrentAffairItem {
  return {
    id: data.id,
    slug: data.slug,
    sectionType: data.section_type,
    stateName: data.state_name || undefined,
    examRelevance: data.exam_relevance || "GS-2",
    title: data.title,
    titleHi: data.title_hi || undefined,
    whyInNews: data.why_in_news,
    whyInNewsHi: data.why_in_news_hi || undefined,
    keyHighlights: Array.isArray(data.key_highlights) ? data.key_highlights : [],
    keyHighlightsHi: Array.isArray(data.key_highlights_hi) ? data.key_highlights_hi : undefined,
    prelimsFacts: Array.isArray(data.prelims_facts) ? data.prelims_facts : [],
    prelimsFactsHi: Array.isArray(data.prelims_facts_hi) ? data.prelims_facts_hi : undefined,
    mainsPerspective: data.mains_perspective || "",
    mainsPerspectiveHi: data.mains_perspective_hi || undefined,
    date: data.published_date || new Date().toISOString().slice(0, 10),
    englishPdfUrl: data.english_pdf_url || "#download-english-ca",
    hindiPdfUrl: data.hindi_pdf_url || "#download-hindi-ca",
    uploadedBy: data.uploaded_by || "auto_sync",
    isLocked: Boolean(data.is_locked),
  };
}

const fetchArticleAndRelated = cache(async function fetchArticleAndRelated(slug: string): Promise<{
  article: BilingualCurrentAffairItem | null;
  relatedArticles: BilingualCurrentAffairItem[];
  relatedBatch: { title?: string; slug?: string; startDate?: string; medium?: string } | null;
}> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return { article: null, relatedArticles: [], relatedBatch: null };
  }
  try {
    const sb = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      { global: { fetch: (u, o) => fetch(u, { ...o, next: { revalidate: 14400 } }) } }
    );
    const [{ data: rows }, { data: recentRows }, { data: batchRow }] = await Promise.all([
      sb
        .from("current_affairs")
        .select("*")
        .eq("slug", slug)
        .order("created_at", { ascending: false })
        .limit(1),
      sb
        .from("current_affairs")
        .select("id, slug, section_type, state_name, exam_relevance, title, title_hi, why_in_news, why_in_news_hi, published_date")
        .neq("slug", slug)
        .order("published_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(4),
      sb
        .from("site_cms_state")
        .select("state_value")
        .eq("state_key", "batches")
        .maybeSingle(),
    ]);

    const article = rows && rows[0] ? mapRow(rows[0]) : null;
    const relatedArticles = Array.isArray(recentRows) ? recentRows.slice(0, 3).map(mapRow) : [];
    const liveBatches = Array.isArray(batchRow?.state_value) ? batchRow.state_value : [];
    const relatedBatch = liveBatches.length > 0 ? liveBatches[0] : null;
    return { article, relatedArticles, relatedBatch };
  } catch {
    return { article: null, relatedArticles: [], relatedBatch: null };
  }
});

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const { article } = await fetchArticleAndRelated(params.slug);
  if (!article) {
    return { title: "Current Affairs — ETERNAL CIVIL ACADEMY" };
  }
  const hiTitle = String(article.titleHi || "").trim();
  const enTitle = String(article.title || "").trim();
  // Keep Google <title> crisp (~55-65 chars, never bloated or truncated):
  // If both short titles fit together, show both; otherwise lead with crisp Hindi title + short tag,
  // and place full English title + summary cleanly in meta description & NewsArticle schema.
  const shortHi = hiTitle.length > 52 ? `${hiTitle.slice(0, 50).trim()}…` : hiTitle;
  const shortEn = enTitle.length > 52 ? `${enTitle.slice(0, 50).trim()}…` : enTitle;
  const seoTitle = hiTitle
    ? hiTitle.length + enTitle.length <= 58
      ? `${hiTitle} (${enTitle})`
      : `${shortHi} | UPSC/PCS Notes`
    : `${shortEn} | Hindi & EN Notes`;

  const hiSummary = String(article.whyInNewsHi || "").trim();
  const enSummary = String(article.whyInNews || "").trim();
  const desc = hiTitle
    ? `${enTitle}: ${hiSummary || enSummary}`.slice(0, 160)
    : enSummary.slice(0, 160);
  const url = `${siteUrl}/current-affairs/${article.slug}`;
  const author = resolveArticleAuthor(article);
  const isoDate = toIsoIstTimestamp(article.date);
  const ogImageUrl = buildDiscoverOgImageUrl(siteUrl, {
    title: enTitle || hiTitle,
    badge: article.examRelevance ? `UPSC / PCS • ${article.examRelevance}` : "UPSC & STATE PCS ANALYSIS",
    sub: enSummary || hiSummary,
    authorName: author.nameEn,
    date: article.date,
  });

  return {
    title: seoTitle,
    description: desc,
    authors: [{ name: author.nameEn, url: author.profileUrl }],
    alternates: { canonical: url },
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
      type: "article",
      url,
      title: seoTitle,
      description: desc,
      siteName: "ETERNAL CIVIL ACADEMY",
      publishedTime: isoDate,
      modifiedTime: isoDate,
      authors: [author.nameEn],
      images: [{ url: ogImageUrl, width: 1200, height: 630, alt: hiTitle || enTitle }],
    },
    twitter: {
      card: "summary_large_image",
      title: seoTitle,
      description: desc,
      images: [ogImageUrl],
    },
  };
}

export default async function CurrentAffairDetailPage({ params }: { params: { slug: string } }) {
  const { article, relatedArticles, relatedBatch } = await fetchArticleAndRelated(params.slug);
  if (!article) {
    notFound();
  }

  const author = resolveArticleAuthor(article);
  const isoDate = toIsoIstTimestamp(article.date);
  const ogImageUrl = buildDiscoverOgImageUrl(siteUrl, {
    title: article.title || article.titleHi || "UPSC & State PCS Current Affairs",
    badge: article.examRelevance ? `UPSC / PCS • ${article.examRelevance}` : "UPSC & STATE PCS ANALYSIS",
    sub: article.whyInNews || article.whyInNewsHi || "",
    authorName: author.nameEn,
    date: article.date,
  });

  const newsSchema = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: article.title,
    ...(article.titleHi ? { alternativeHeadline: article.titleHi } : {}),
    description: article.whyInNewsHi ? `${article.whyInNewsHi} ${article.whyInNews}` : article.whyInNews,
    image: [{ "@type": "ImageObject", url: ogImageUrl, width: 1200, height: 630 }],
    inLanguage: article.titleHi ? ["hi", "en"] : "en",
    datePublished: isoDate,
    dateModified: isoDate,
    author: {
      "@type": "Person",
      name: author.nameEn,
      jobTitle: author.roleEn,
      url: author.profileUrl,
    },
    publisher: {
      "@type": "Organization",
      name: "ETERNAL CIVIL ACADEMY",
      url: siteUrl,
      logo: { "@type": "ImageObject", url: `${siteUrl}/logo.jpg` },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `${siteUrl}/current-affairs/${article.slug}`,
    },
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: siteUrl },
      { "@type": "ListItem", position: 2, name: "Current Affairs", item: `${siteUrl}/current-affairs` },
      { "@type": "ListItem", position: 3, name: article.title, item: `${siteUrl}/current-affairs/${article.slug}` },
    ],
  };

  return (
    <article className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(newsSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <Link
          href="/current-affairs"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1B3D] hover:text-[#E60000]"
        >
          <ArrowLeft className="w-4 h-4" /> Daily Current Affairs
        </Link>
        <BookmarkButton
          item={{
            slug: article.slug,
            title: article.title,
            examRelevance: article.examRelevance,
            date: article.date,
          }}
        />
      </div>

      {/* Bilingual English / Hindi Reader */}
      <CurrentAffairReader article={article} author={author} coverImageUrl={ogImageUrl} />

      {/* Daily Practice & PDF Internal Cross-Linking Strip */}
      <div className="mt-6 bg-slate-50 rounded-2xl border border-slate-200 p-4 sm:p-5 print:hidden">
        <div className="text-[11px] font-extrabold text-[#0B1B3D] uppercase tracking-wider mb-3">
          Practice &amp; Revise Today&apos;s Topics
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <Link
            href="/daily-practice-test"
            className="bg-white hover:border-[#0B1B3D] border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-extrabold text-[#0B1B3D] hover:text-[#E60000] transition flex items-center justify-between"
          >
            <span>Free Daily NCERT Quiz</span>
            <span>→</span>
          </Link>
          <Link
            href="/daily-current-affairs-pdf"
            className="bg-white hover:border-[#0B1B3D] border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-extrabold text-[#0B1B3D] hover:text-[#E60000] transition flex items-center justify-between"
          >
            <span>Daily Current Affairs PDF</span>
            <span>→</span>
          </Link>
          <Link
            href="/test-series"
            className="bg-white hover:border-[#0B1B3D] border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-extrabold text-[#0B1B3D] hover:text-[#E60000] transition flex items-center justify-between"
          >
            <span>UPSC &amp; PCS Test Series</span>
            <span>→</span>
          </Link>
        </div>
      </div>

      {/* Automatic Internal Linking: Related Articles + Recommended Batch */}
      <div className="mt-8 grid grid-cols-1 md:grid-cols-12 gap-5">
        {relatedArticles.length > 0 && (
          <div className="md:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm print:hidden">
            <h3 className="text-sm font-extrabold text-[#0B1B3D] uppercase tracking-wider mb-3">
              Related Current Affairs
            </h3>
            <div className="divide-y divide-slate-100">
              {relatedArticles.map((rel) => (
                <Link
                  key={rel.id}
                  href={`/current-affairs/${rel.slug}`}
                  className="py-2.5 block hover:text-[#E60000] transition"
                >
                  <span className="text-[10px] font-extrabold bg-red-50 text-[#E60000] px-2 py-0.5 rounded mr-2">
                    {rel.examRelevance}
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-[#0B1B3D] hover:text-[#E60000]">
                    {rel.title}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        <div
          className={`${
            relatedArticles.length > 0 ? "md:col-span-4" : "md:col-span-12"
          } bg-gradient-to-br from-[#0B1B3D] to-[#162F66] text-white rounded-2xl p-5 shadow-sm flex flex-col justify-between`}
        >
          <div>
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-yellow-300">
              <GraduationCap className="w-4 h-4" /> Featured Batch
            </div>
            <h3 className="text-sm font-extrabold mt-2 leading-snug">
              {relatedBatch?.title || "Explore Our Coaching Batches"}
            </h3>
            <p className="text-[11px] text-slate-300 mt-1">
              {relatedBatch?.startDate
                ? `Starts ${relatedBatch.startDate}${relatedBatch.medium ? ` • ${relatedBatch.medium}` : ""}`
                : "UPSC & State PCS Bilingual Batches"}
            </p>
          </div>
          <Link
            href={relatedBatch?.slug ? `/batches/${relatedBatch.slug}` : "/batches"}
            className="mt-4 inline-flex items-center justify-center bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold py-2.5 px-4 rounded-xl transition"
          >
            Explore Batch →
          </Link>
        </div>
      </div>
    </article>
  );
}
