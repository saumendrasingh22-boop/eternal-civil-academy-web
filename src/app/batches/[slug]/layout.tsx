import type { Metadata } from "next";

const BASE = "https://www.eternalcivilacademy.com";

function formatSlugTitle(slug: string): string {
  return decodeURIComponent(slug || "Batch Details")
    .replace(/[-_]+/g, " ")
    .replace(/\w/g, (c) => c.toUpperCase())
    .trim();
}

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const readable = formatSlugTitle(params.slug);
  const url = `${BASE}/batches/${encodeURIComponent(params.slug)}`;
  const description = `${readable} — Complete UPSC & State PCS batch schedule, bilingual classes, test series, and enrollment details at Eternal Civil Academy.`;

  return {
    title: `${readable} — UPSC & State PCS Batch`,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: `${readable} | ETERNAL CIVIL ACADEMY`,
      description,
      url,
      siteName: "ETERNAL CIVIL ACADEMY",
      locale: "hi_IN",
      type: "website",
      images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: readable }],
    },
  };
}

export default function BatchSlugLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
