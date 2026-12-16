import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import BatchesPageClient from "@/components/BatchesPageClient";
import { DEFAULT_BATCHES } from "@/lib/batchesStore";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");

async function findBatchForMeta(batchSlug: string) {
  if (!batchSlug) return null;
  const q = batchSlug.toLowerCase();
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (url && key) {
      const sb = createClient(url, key, { auth: { persistSession: false } });
      const { data } = await sb
        .from("site_cms_state")
        .select("state_value")
        .in("state_key", ["batches_programs_v1", "batches"]);
      if (Array.isArray(data)) {
        for (const row of data) {
          const list = Array.isArray(row?.state_value) ? row.state_value : [];
          const hit = list.find(
            (b: any) =>
              String(b?.slug || "").toLowerCase() === q || String(b?.id || "").toLowerCase() === q
          );
          if (hit) return hit;
        }
      }
    }
  } catch {}
  return (
    DEFAULT_BATCHES.find(
      (b) => b.slug.toLowerCase() === q || b.id.toLowerCase() === q
    ) || null
  );
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: { batch?: string };
}): Promise<Metadata> {
  const batchParam = (searchParams?.batch || "").trim();

  if (!batchParam) {
    const ogAll = `${SITE_URL}/api/og-share?${new URLSearchParams({
      type: "batch",
      badge: "UPSC & STATE PCS BATCHES",
      title: "Foundation & Target Online Batches",
      sub: "Structured Live + Recorded Classes, PDF Notes & Mentorship.",
      meta: "Bilingual Medium|Structured Modules|PDF Notes|Expert Guidance",
      cta: "Click Here to Visit →",
    }).toString()}`;
    return {
      title: "Online Batches (UPSC & State PCS)",
      description: "Structured UPSC, UPPSC, BPSC & State PCS Online Batches with PDF Notes and Mentorship.",
      openGraph: {
        title: "Online Batches (UPSC & State PCS)",
        description: "Structured UPSC, UPPSC, BPSC & State PCS Online Batches with PDF Notes and Mentorship.",
        url: `${SITE_URL}/batches`,
        images: [{ url: ogAll, width: 1200, height: 630, alt: "Online Batches" }],
      },
      twitter: {
        card: "summary_large_image",
        title: "Online Batches (UPSC & State PCS)",
        description: "Structured UPSC, UPPSC, BPSC & State PCS Online Batches.",
        images: [ogAll],
      },
    };
  }

  const batch = await findBatchForMeta(batchParam);
  if (!batch) {
    return {
      title: "Online Batches",
      description: "UPSC & State PCS Online Batches.",
    };
  }

  const title = String(batch.title || "Online Batch").trim();
  const examTag = String(batch.examTag || "UPSC / PCS").trim();
  const batchType = String(batch.batchType || "ONLINE BATCH").trim();
  const priceTag = batch.isPaid && Number(batch.priceInr) > 0 ? `₹${batch.priceInr}` : "FREE";
  const shortIntro = String(batch.description || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);

  const pills = [
    batch.medium ? String(batch.medium) : "Bilingual",
    batch.mode ? String(batch.mode) : "Live + Recorded",
    batch.duration ? String(batch.duration) : "Full Course",
    batch.startDate ? `Starts ${batch.startDate}` : "Open Now",
  ];

  const ogImg = `${SITE_URL}/api/og-share?${new URLSearchParams({
    type: "batch",
    badge: `${examTag} • ${batchType}`,
    title,
    sub: shortIntro || `${examTag} structured batch with classes & PDF notes.`,
    meta: pills.join("|"),
    price: priceTag,
    cta: "Click Here to Visit →",
  }).toString()}`;

  const canonicalUrl = `${SITE_URL}/batches?batch=${encodeURIComponent(batch.slug || batch.id)}`;

  return {
    title,
    description: (shortIntro || `${title} — ${pills.join(" • ")}`).slice(0, 220),
    openGraph: {
      title: `${title} (${priceTag})`,
      description: (shortIntro || `${title} — ${pills.join(" • ")}`).slice(0, 220),
      url: canonicalUrl,
      images: [{ url: ogImg, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} (${priceTag})`,
      description: (shortIntro || `${title} — ${pills.join(" • ")}`).slice(0, 220),
      images: [ogImg],
    },
  };
}

export default function BatchesPage() {
  return <BatchesPageClient />;
}
