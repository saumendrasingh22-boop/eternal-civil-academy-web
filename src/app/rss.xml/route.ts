import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { resolveArticleAuthor, buildDiscoverOgImageUrl, CHIEF_AUTHOR } from "@/lib/editorialAuthors";

function esc(str: string): string {
  return (str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");
  const entries: {
    title: string;
    link: string;
    description: string;
    pubDate: string;
    category: string;
    author: string;
    imageUrl: string;
  }[] = [];

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    try {
      const supabase = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      );
      const [{ data: caRows }, { data: cmsRow }, { data: batchCmsRow }] = await Promise.all([
        supabase
          .from("current_affairs")
          .select("slug, title, title_hi, why_in_news, why_in_news_hi, exam_relevance, published_date, created_at")
          .order("created_at", { ascending: false })
          .limit(35),
        supabase
          .from("site_cms_state")
          .select("state_value")
          .eq("state_key", "nocode_cms")
          .maybeSingle(),
        supabase
          .from("site_cms_state")
          .select("state_value")
          .eq("state_key", "batches")
          .maybeSingle(),
      ]);

      caRows?.forEach((r: any) => {
        const author = resolveArticleAuthor({
          slug: r.slug,
          title: r.title,
          titleHi: r.title_hi,
          whyInNews: r.why_in_news,
          whyInNewsHi: r.why_in_news_hi,
          examRelevance: r.exam_relevance,
        });
        entries.push({
          title: r.title_hi || r.title,
          link: `${siteUrl}/current-affairs/${r.slug}`,
          description: r.why_in_news_hi || r.why_in_news || r.title,
          pubDate: new Date(r.created_at || Date.now()).toUTCString(),
          category: r.exam_relevance || "Current Affairs",
          author: author.nameEn,
          imageUrl: buildDiscoverOgImageUrl(siteUrl, {
            title: r.title || r.title_hi || "UPSC Current Affairs",
            badge: r.exam_relevance ? `UPSC / PCS • ${r.exam_relevance}` : "UPSC & STATE PCS ANALYSIS",
            authorName: author.nameEn,
            date: r.published_date || undefined,
          }),
        });
      });

      const customPages = cmsRow?.state_value?.customPages;
      if (Array.isArray(customPages)) {
        customPages
          .filter((p: any) => p.active && p.slug)
          .slice(0, 15)
          .forEach((p: any) => {
            entries.push({
              title: p.title,
              link: `${siteUrl}/p/${p.slug}`,
              description: (p.subtitle || p.content || p.title).slice(0, 240),
              pubDate: new Date().toUTCString(),
              category: p.category || "ECA Update",
              author: CHIEF_AUTHOR.nameEn,
              imageUrl: buildDiscoverOgImageUrl(siteUrl, {
                title: p.title,
                badge: p.category || "ECA UPDATE",
                authorName: CHIEF_AUTHOR.nameEn,
              }),
            });
          });
      }

      const liveBatches = batchCmsRow?.state_value;
      if (Array.isArray(liveBatches)) {
        liveBatches
          .filter((b: any) => b && b.slug && b.title)
          .slice(0, 6)
          .forEach((b: any) => {
            entries.push({
              title: b.title,
              link: `${siteUrl}/batches/${b.slug}`,
              description: (b.subtitle || b.description || b.title).slice(0, 240),
              pubDate: new Date().toUTCString(),
              category: "Online Batch",
              author: CHIEF_AUTHOR.nameEn,
              imageUrl: buildDiscoverOgImageUrl(siteUrl, {
                title: b.title,
                badge: "ONLINE BATCH",
                authorName: CHIEF_AUTHOR.nameEn,
              }),
            });
          });
      }
    } catch {}
  }

  const itemsXml = entries
    .map(
      (e) => `    <item>
      <title>${esc(e.title)}</title>
      <link>${esc(e.link)}</link>
      <guid isPermaLink="true">${esc(e.link)}</guid>
      <description>${esc(e.description)}</description>
      <pubDate>${esc(e.pubDate)}</pubDate>
      <category>${esc(e.category)}</category>
      <dc:creator>${esc(e.author)}</dc:creator>
      <media:content url="${esc(e.imageUrl)}" medium="image" width="1200" height="630" />
    </item>`
    )
    .join("\n");

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:dc="http://purl.org/dc/elements/1.1/"
     xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>ETERNAL CIVIL ACADEMY — UPSC &amp; State PCS Current Affairs</title>
    <link>${esc(siteUrl)}</link>
    <description>Daily Bilingual UPSC, UPPCS, BPSC, MPPSC &amp; RO/ARO Current Affairs, Editorial Analysis, Free NCERT Live Quizzes &amp; Exam Updates by Saum Yadav &amp; Team ECA.</description>
    <language>hi-IN</language>
    <atom:link href="${esc(siteUrl)}/rss.xml" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>`;

  return new NextResponse(rss, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=900, stale-while-revalidate=1800",
    },
  });
}
