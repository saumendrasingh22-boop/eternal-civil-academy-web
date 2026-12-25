import type { BilingualCurrentAffairItem } from "@/lib/bilingualCaMap";

export interface EditorialAuthor {
  slug: string;
  nameEn: string;
  nameHi: string;
  roleEn: string;
  roleHi: string;
  isChiefAuthor: boolean;
  profileUrl: string;
}

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com"
).replace(/\/$/, "");

export const CHIEF_AUTHOR: EditorialAuthor = {
  slug: "saum-yadav",
  nameEn: "Saum Yadav",
  nameHi: "Saum Yadav",
  roleEn: "Founder & Director, Eternal Civil Academy",
  roleHi: "Founder & Director, Eternal Civil Academy",
  isChiefAuthor: true,
  profileUrl: `${SITE_URL}/contact-us`,
};

export const CONTRIBUTOR_AUTHORS: EditorialAuthor[] = [
  {
    slug: "vasudev-nandan",
    nameEn: "Vasudev Nandan",
    nameHi: "Vasudev Nandan",
    roleEn: "Academic Editorial Desk, Eternal Civil Academy",
    roleHi: "Academic Editorial Desk, Eternal Civil Academy",
    isChiefAuthor: false,
    profileUrl: `${SITE_URL}/contact-us`,
  },
  {
    slug: "shyam-mohan",
    nameEn: "Shyam Mohan",
    nameHi: "Shyam Mohan",
    roleEn: "Operations & Editorial Desk, Eternal Civil Academy",
    roleHi: "Operations & Editorial Desk, Eternal Civil Academy",
    isChiefAuthor: false,
    profileUrl: `${SITE_URL}/contact-us`,
  },
  {
    slug: "divya-yadav",
    nameEn: "Divya Yadav",
    nameHi: "Divya Yadav",
    roleEn: "Current Affairs Editorial Desk, Eternal Civil Academy",
    roleHi: "Current Affairs Editorial Desk, Eternal Civil Academy",
    isChiefAuthor: false,
    profileUrl: `${SITE_URL}/contact-us`,
  },
  {
    slug: "aarti-soni",
    nameEn: "Aarti Soni",
    nameHi: "Aarti Soni",
    roleEn: "UPSC & State PCS Research Desk, Eternal Civil Academy",
    roleHi: "UPSC & State PCS Research Desk, Eternal Civil Academy",
    isChiefAuthor: false,
    profileUrl: `${SITE_URL}/contact-us`,
  },
  {
    slug: "sonu-nagar",
    nameEn: "Sonu Nagar",
    nameHi: "Sonu Nagar",
    roleEn: "GS & Current Affairs Desk, Eternal Civil Academy",
    roleHi: "GS & Current Affairs Desk, Eternal Civil Academy",
    isChiefAuthor: false,
    profileUrl: `${SITE_URL}/contact-us`,
  },
  {
    slug: "sumit-rana",
    nameEn: "Sumit Rana",
    nameHi: "Sumit Rana",
    roleEn: "General Studies Research Desk, Eternal Civil Academy",
    roleHi: "General Studies Research Desk, Eternal Civil Academy",
    isChiefAuthor: false,
    profileUrl: `${SITE_URL}/contact-us`,
  },
  {
    slug: "chandan-mehta",
    nameEn: "Chandan Mehta",
    nameHi: "Chandan Mehta",
    roleEn: "Current Affairs Research Desk, Eternal Civil Academy",
    roleHi: "Current Affairs Research Desk, Eternal Civil Academy",
    isChiefAuthor: false,
    profileUrl: `${SITE_URL}/contact-us`,
  },
  {
    slug: "pankaj-tyagi",
    nameEn: "Pankaj Tyagi",
    nameHi: "Pankaj Tyagi",
    roleEn: "State PCS & GS Editorial Desk, Eternal Civil Academy",
    roleHi: "State PCS & GS Editorial Desk, Eternal Civil Academy",
    isChiefAuthor: false,
    profileUrl: `${SITE_URL}/contact-us`,
  },
];

const HIGH_IMPORTANCE_RE =
  /(budget|बजट|economic survey|आर्थिक सर्वेक्षण|supreme court|सुप्रीम कोर्ट|constitution|संविधान|amendment|संशोधन|g20|brics|sco|quad|unsc|united nations|संयुक्त राष्ट्र|isro|chandrayaan|gaganyaan|aditya|defence|रक्षा|rbi|monetary policy|niti aayog|नीति आयोग|finance commission|वित्त आयोग|election commission|निर्वाचन आयोग|parliament|संसद|olympics|ओलंपिक|cop\s?\d+|climate|जलवायु|upsc|uppcs|bpsc|ro[\s/-]*aro|national policy|राष्ट्रीय नीति|bilateral|summit|शिखर सम्मेलन|editorial|विश्लेषण|mahakumbh|महाकुंभ|census|जनगणना)/i;

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

/**
 * Resolves the editorial author for any Current Affairs article:
 * - Large, deep-analysis, or flagship/important articles -> Saum Yadav (Chief Author)
 * - Shorter daily news briefs -> deterministically assigned across the 8 ECA Editorial Desk contributors
 *   (Vasudev Nandan, Shyam Mohan, Divya Yadav, Aarti Soni, Sonu Nagar, Sumit Rana, Chandan Mehta, Pankaj Tyagi)
 */
export function resolveArticleAuthor(
  article: Partial<BilingualCurrentAffairItem> & {
    slug?: string;
    title?: string;
    titleHi?: string;
    whyInNews?: string;
    whyInNewsHi?: string;
    mainsAngle?: string;
    mainsAngleHi?: string;
    keyPoints?: string[];
    keyPointsHi?: string[];
    examRelevance?: string;
  }
): EditorialAuthor {
  const keyPointsCount = Math.max(
    Array.isArray(article.keyPoints) ? article.keyPoints.length : 0,
    Array.isArray(article.keyPointsHi) ? article.keyPointsHi.length : 0
  );

  const enTextLen =
    String(article.whyInNews || "").length +
    String(article.mainsAngle || "").length +
    (Array.isArray(article.keyPoints) ? article.keyPoints.join(" ").length : 0);

  const hiTextLen =
    String(article.whyInNewsHi || "").length +
    String(article.mainsAngleHi || "").length +
    (Array.isArray(article.keyPointsHi) ? article.keyPointsHi.join(" ").length : 0);

  const maxBodyLen = Math.max(enTextLen, hiTextLen);
  const hasRichMainsAnalysis =
    String(article.mainsAngle || "").trim().length >= 160 ||
    String(article.mainsAngleHi || "").trim().length >= 160;

  const titleHaystack = `${article.title || ""} ${article.titleHi || ""} ${article.examRelevance || ""}`;
  const isFlagshipTopic = HIGH_IMPORTANCE_RE.test(titleHaystack);
  const isLargeArticle = maxBodyLen >= 1350 || keyPointsCount >= 6 || (hasRichMainsAnalysis && maxBodyLen >= 900);

  if (isLargeArticle || isFlagshipTopic) {
    return CHIEF_AUTHOR;
  }

  const seed = String(article.slug || article.title || "eca").trim().toLowerCase();
  const idx = stableHash(seed) % CONTRIBUTOR_AUTHORS.length;
  return CONTRIBUTOR_AUTHORS[idx];
}

/**
 * Converts a YYYY-MM-DD or ISO string to a valid Google News ISO 8601 timestamp with +05:30 (IST).
 */
export function toIsoIstTimestamp(dateStr?: string | null, fallbackIso?: string | null): string {
  const raw = String(dateStr || "").trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(raw)) return raw;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return `${raw}T07:00:00+05:30`;
  const fb = String(fallbackIso || "").trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(fb)) return fb;
  return new Date().toISOString();
}

/**
 * Builds a crawlable 1200x630 Google Discover & Google News cover image URL via /api/og-share.
 */
export function buildDiscoverOgImageUrl(
  siteUrl: string,
  opts: {
    title: string;
    badge?: string;
    sub?: string;
    authorName: string;
    date?: string;
  }
): string {
  const base = siteUrl.replace(/\/$/, "");
  const params = new URLSearchParams();
  params.set("type", "article");
  params.set("title", String(opts.title || "UPSC & State PCS Analysis").replace(/\*\*/g, "").slice(0, 110));
  if (opts.badge) params.set("badge", String(opts.badge).slice(0, 44));
  if (opts.sub) params.set("sub", String(opts.sub).replace(/\*\*/g, "").slice(0, 140));
  params.set("author", String(opts.authorName || CHIEF_AUTHOR.nameEn).slice(0, 48));
  if (opts.date) params.set("date", String(opts.date).slice(0, 24));
  return `${base}/api/og-share?${params.toString()}`;
}
