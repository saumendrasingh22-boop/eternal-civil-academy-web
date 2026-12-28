import React from "react";
import type { Metadata } from "next";
import HomePageClient from "@/components/HomePageClient";
import { fetchInitialDailyCa, fetchInitialTestSeriesPrograms } from "@/lib/seoServerData";

export const revalidate = 1800;

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");

export const metadata: Metadata = {
  alternates: {
    canonical: SITE_URL,
  },
};

export default async function HomePage() {
  const [{ articles: initialLiveCa }, initialTestSeriesPrograms] = await Promise.all([
    fetchInitialDailyCa(12),
    fetchInitialTestSeriesPrograms(),
  ]);

  return (
    <HomePageClient
      initialLiveCa={initialLiveCa}
      initialTestSeriesPrograms={initialTestSeriesPrograms}
    />
  );
}
