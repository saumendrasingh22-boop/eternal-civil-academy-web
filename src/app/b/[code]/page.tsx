import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { DEFAULT_BATCHES } from "@/lib/batchesStore";
import ShortLinkRedirect from "@/components/ShortLinkRedirect";

export const dynamic = "force-dynamic";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");

const SOCIAL_PREVIEW_BOT_RE =
  /telegrambot|whatsapp|facebookexternalhit|facebot|twitterbot|linkedinbot|discordbot|slackbot|pinterest|googlebot|bingbot|duckduckbot|applebot|skypeuripreview|viber|line\/|kakaotalk|embedly|quora link preview|redditbot|snapchat/i;

function isSocialPreviewBot(userAgent: string): boolean {
  return SOCIAL_PREVIEW_BOT_RE.test(userAgent);
}

async function findBatchByCode(rawCode: string) {
  const code = decodeURIComponent(String(rawCode || "")).trim();
  if (!code) return null;
  const q = code.toLowerCase();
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
  params,
}: {
  params: { code: string };
}): Promise<Metadata> {
  const batch = await findBatchByCode(params?.code || "");
  if (!batch) {
    return {
      title: "Online Batches (UPSC & State PCS) | Eternal Civil Academy",
      description: "Structured UPSC, UPPSC, BPSC & State PCS Online Batches with PDF Notes and Mentorship.",
    };
  }

  const cleanSlug = String(batch.slug || batch.id).trim();
  const title = String(batch.title || "Online Batch").trim();
  const examTag = String(batch.examTag || "UPSC / PCS").trim();
  const batchType = String(batch.batchType || "ONLINE BATCH").trim();
  const priceTag = batch.isPaid && Number(batch.priceInr) > 0 ? `₹${batch.priceInr}` : "FREE";
  const shortIntro = String(batch.description || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 150);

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
    cta: "Explore Batch Details →",
  }).toString()}`;

  const shortUrl = `${SITE_URL}/b/${encodeURIComponent(cleanSlug)}`;
  const desc = (shortIntro || `${title} — ${pills.join(" • ")}`).slice(0, 220);

  return {
    title: `${title} | Eternal Civil Academy`,
    description: desc,
    openGraph: {
      title: `${title} (${priceTag})`,
      description: desc,
      url: shortUrl,
      type: "website",
      images: [{ url: ogImg, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} (${priceTag})`,
      description: desc,
      images: [ogImg],
    },
  };
}

export default async function ShortBatchLinkPage({
  params,
}: {
  params: { code: string };
}) {
  const batch = await findBatchByCode(params?.code || "");
  const ua = headers().get("user-agent") || "";

  if (!batch) {
    if (!isSocialPreviewBot(ua)) {
      redirect("/batches");
    }
    return <ShortLinkRedirect to="/batches" title="Online Batches" />;
  }

  const cleanSlug = String(batch.slug || batch.id).trim();
  const destUrl = `/batches?batch=${encodeURIComponent(cleanSlug)}`;

  if (!isSocialPreviewBot(ua)) {
    redirect(destUrl);
  }

  return <ShortLinkRedirect to={destUrl} title={String(batch.title || "Batch")} />;
}
