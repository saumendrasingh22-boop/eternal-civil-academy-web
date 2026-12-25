import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolveArticleAuthor, buildDiscoverOgImageUrl, toIsoIstTimestamp } from "@/lib/editorialAuthors";

function escapeXml(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");
  const items: { loc: string; title: string; pubDate: string; keywords: string; imageUrl: string }[] = [];

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      );
      const [{ data: caRows }, { data: cmsRow }] = await Promise.all([
        supabase
          .from("current_affairs")
          .select("slug, title, title_hi, why_in_news, exam_relevance, state_name, published_date, created_at")
          .order("created_at", { ascending: false })
          .limit(40),
        supabase
          .from("site_cms_state")
          .select("state_value")
          .eq("state_key", "nocode_cms")
          .maybeSingle(),
      ]);

      if (caRows) {
        for (const row of caRows) {
          const author = resolveArticleAuthor({
            slug: row.slug,
            title: row.title,
            titleHi: row.title_hi,
            whyInNews: row.why_in_news,
            examRelevance: row.exam_relevance,
          });
          const imageUrl = buildDiscoverOgImageUrl(siteUrl, {
            title: row.title || row.title_hi || "UPSC Current Affairs",
            badge: row.exam_relevance ? `UPSC / PCS • ${row.exam_relevance}` : "UPSC & STATE PCS ANALYSIS",
            authorName: author.nameEn,
            date: row.published_date || undefined,
          });
          items.push({
            loc: `${siteUrl}/current-affairs/${row.slug}`,
            title: row.title_hi || row.title,
            pubDate: toIsoIstTimestamp(row.published_date, row.created_at),
            keywords: [
              "UPSC Current Affairs",
              "State PCS",
              row.exam_relevance || "GS",
              row.state_name || "India",
            ]
              .filter(Boolean)
              .join(", "),
            imageUrl,
          });
        }
      }

      const customPages = cmsRow?.state_value?.customPages;
      if (Array.isArray(customPages)) {
        for (const p of customPages.filter((x: any) => x.active && x.slug).slice(0, 15)) {
          const imageUrl = buildDiscoverOgImageUrl(siteUrl, {
            title: p.title || "Eternal Civil Academy Update",
            badge: p.category || "EXAM UPDATE",
            authorName: "Saum Yadav",
          });
          items.push({
            loc: `${siteUrl}/p/${p.slug}`,
            title: p.title,
            pubDate: new Date().toISOString(),
            keywords: `ETERNAL CIVIL ACADEMY, UPSC, State PCS, ${p.category || "Update"}`,
            imageUrl,
          });
        }
      }
    } catch {}
  }

  const urlsXml = items
    .map(
      (item) => `  <url>
    <loc>${escapeXml(item.loc)}</loc>
    <news:news>
      <news:publication>
        <news:name>ETERNAL CIVIL ACADEMY</news:name>
        <news:language>hi</news:language>
      </news:publication>
      <news:publication_date>${escapeXml(item.pubDate)}</news:publication_date>
      <news:title>${escapeXml(item.title)}</news:title>
      <news:keywords>${escapeXml(item.keywords)}</news:keywords>
    </news:news>
    <image:image>
      <image:loc>${escapeXml(item.imageUrl)}</image:loc>
      <image:title>${escapeXml(item.title)}</image:title>
    </image:image>
  </url>`
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urlsXml}
</urlset>`;

  return new NextResponse(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=1800",
    },
  });
}
