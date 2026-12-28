import React from "react";
import CurrentAffairsPageClient from "@/components/CurrentAffairsPageClient";
import { fetchInitialDailyCa } from "@/lib/seoServerData";

export const revalidate = 1800;

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");

export default async function CurrentAffairsPage() {
  const { articles, hasMore } = await fetchInitialDailyCa(20);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Daily Current Affairs for UPSC & State PCS (English & Hindi)",
    url: `${SITE_URL}/current-affairs`,
    description:
      "Daily structured UPSC, UPPSC, BPSC, RO/ARO & State PCS Current Affairs covering GS-1, GS-2, GS-3, GS-4, Prelims Facts & Mains Perspective in English & Hindi.",
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: articles.length,
      itemListElement: articles.slice(0, 15).map((a, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: a.titleHi || a.title,
        url: `${SITE_URL}/current-affairs/${encodeURIComponent(a.slug)}`,
      })),
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <CurrentAffairsPageClient initialArticles={articles} initialHasMore={hasMore} />
    </>
  );
}
