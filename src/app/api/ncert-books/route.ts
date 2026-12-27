import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const STATE_KEY = "ncert_catalog_v1";
const CUSTOM_CONTENT_KEY = "custom_content";

interface NcertBookRecord {
  id: string;
  className: string;
  subject: string;
  edition?: string;
  medium: "en" | "hi";
  title: string;
  pdfUrl: string;
  sizeMb?: number;
  fileName?: string;
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) },
  });
}

function detectClassName(text: string, fallback = "Combined"): string {
  const m = text.match(/\bclass\s*0?([6-9]|1[0-2])\b/i) || text.match(/कक्षा\s*0?([6-9]|1[0-2])/i);
  if (m) return `Class ${Number(m[1])}`;
  return fallback;
}

function detectSubject(text: string, fallback = "History"): string {
  const t = text.toLowerCase();
  if (/history|itihas|इतिहास|hamare\s*atit|हमारे\s*अतीत|our\s*pasts|themes\s*in\s*indian\s*history|world\s*history/.test(t)) {
    return "History";
  }
  if (/geography|bhugol|भूगोल|earth\s*our\s*habitat|contemporary\s*india/.test(t)) {
    return "Geography";
  }
  if (/polity|political|civics|rajniti|राजनीति|social\s*and\s*political\s*life|democratic\s*politics|constitution/.test(t)) {
    return "Polity";
  }
  if (/econom|arthshastra|अर्थशास्त्र/.test(t)) {
    return "Economy";
  }
  if (/environment|ecology|पर्यावरण/.test(t)) {
    return "Environment";
  }
  if (/art\s*(&|and)\s*culture|fine\s*arts|कला/.test(t)) {
    return "Art & Culture";
  }
  if (/sociolog|समाजशास्त्र/.test(t)) {
    return "Sociology";
  }
  if (/math|गणित/.test(t)) {
    return "Mathematics";
  }
  if (/science|vigyan|विज्ञान|physics|chemistry|biology/.test(t)) {
    return "Science";
  }
  return fallback;
}

function isValidUrl(url: unknown): url is string {
  const u = String(url || "").trim();
  return Boolean(u && u !== "#" && !u.startsWith("#"));
}

function normalizeCatalogBook(raw: any): NcertBookRecord {
  const title = String(raw?.title || "").trim();
  const fileName = String(raw?.fileName || "").trim();
  const pdfUrl = String(raw?.pdfUrl || "").trim();
  const combined = `${title} ${fileName} ${pdfUrl}`;

  let className = String(raw?.className || "Combined").trim();
  let subject = String(raw?.subject || "General").trim();
  let medium: "en" | "hi" = raw?.medium === "hi" ? "hi" : "en";

  // Fix known miscategorized Hindi History NCERTs (e.g., Hamare Atit tagged as Science/en)
  if (/hamare[\s_-]*atit|हमारे\s*अतीत/i.test(combined)) {
    subject = "History";
    medium = "hi";
    className = detectClassName(combined, className);
  } else if (/our[\s_-]*pasts/i.test(combined)) {
    subject = "History";
    medium = "en";
    className = detectClassName(combined, className);
  }

  return {
    ...raw,
    id: String(raw?.id || `ncert-${Math.random().toString(36).slice(2, 9)}`),
    className,
    subject,
    edition: raw?.edition || "New NCERT",
    medium,
    title,
    pdfUrl,
  };
}

export async function GET() {
  try {
    const sb = getSupabaseAdmin();
    if (!sb) return NextResponse.json({ books: [] });

    const { data: rows } = await sb
      .from("site_cms_state")
      .select("state_key, state_value")
      .in("state_key", [STATE_KEY, CUSTOM_CONTENT_KEY]);

    const catalogRow = rows?.find((r: any) => r.state_key === STATE_KEY);
    const customRow = rows?.find((r: any) => r.state_key === CUSTOM_CONTENT_KEY);

    const rawCatalog = Array.isArray(catalogRow?.state_value) ? catalogRow.state_value : [];
    const books: NcertBookRecord[] = rawCatalog.map(normalizeCatalogBook);

    // Track (normalizedPdfUrl + medium) to avoid duplicate cards
    const seenKeys = new Set<string>(
      books.map((b) => `${b.pdfUrl.trim().toLowerCase()}::${b.medium}`)
    );

    // Merge any admin-uploaded NCERT items from custom_content directly into the main NCERT library
    const rawCustom = Array.isArray(customRow?.state_value) ? customRow.state_value : [];
    for (const item of rawCustom) {
      const section = String(item?.section || "").toLowerCase();
      if (!section.includes("ncert")) continue;
      // Exclude NCERT Crux if explicitly tagged as Crux
      if (section.includes("crux")) continue;

      const title = String(item?.title || "").trim();
      if (!title) continue;

      const hiUrl = isValidUrl(item?.hindiPdfUrl) ? item.hindiPdfUrl.trim() : "";
      const enUrl = isValidUrl(item?.englishPdfUrl) ? item.englishPdfUrl.trim() : "";
      const combined = `${title} ${hiUrl} ${enUrl}`;

      const className = detectClassName(combined, "Combined");
      const subject = detectSubject(combined, "History");
      const edition = /\bold\b/i.test(combined) ? "Old NCERT" : "New NCERT";

      if (hiUrl) {
        const keyHi = `${hiUrl.toLowerCase()}::hi`;
        if (!seenKeys.has(keyHi)) {
          seenKeys.add(keyHi);
          books.unshift({
            id: `${item.id || "custom-ncert"}-hi`,
            className,
            subject,
            edition,
            medium: "hi",
            title,
            pdfUrl: hiUrl,
          });
        }
      }

      if (enUrl) {
        const keyEn = `${enUrl.toLowerCase()}::en`;
        if (!seenKeys.has(keyEn)) {
          seenKeys.add(keyEn);
          books.unshift({
            id: `${item.id || "custom-ncert"}-en`,
            className,
            subject,
            edition,
            medium: "en",
            title,
            pdfUrl: enUrl,
          });
        }
      }
    }

    return NextResponse.json(
      { books },
      {
        headers: {
          "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
          "CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
          "Vercel-CDN-Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
        },
      }
    );
  } catch {
    return NextResponse.json({ books: [] });
  }
}
