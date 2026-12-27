import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const ALLOWED_HOSTS = [
  "github.com",
  "objects.githubusercontent.com",
  "raw.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "drive.google.com",
  "eternalcivilacademy.com",
  "www.eternalcivilacademy.com",
];

function isAllowedHost(host: string): boolean {
  const h = host.toLowerCase();
  return ALLOWED_HOSTS.includes(h) || h.endsWith(".githubusercontent.com") || h.endsWith(".supabase.co");
}

async function resolveDirectAssetUrl(rawUrl: string): Promise<string> {
  // For GitHub Release URLs, resolve the 302 Location (release-assets.githubusercontent.com)
  // via a 0-byte manual-redirect GET so student mobile networks (Jio/Airtel IPv6) bypass github.com
  // AND 0 KB of PDF bytes pass through Vercel Fast Origin Transfer!
  if (/^https:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\//i.test(rawUrl)) {
    try {
      const probe = await fetch(rawUrl, {
        method: "GET",
        redirect: "manual",
        cache: "no-store",
        headers: { "User-Agent": "Mozilla/5.0 (ECA-PDF-Download)" },
      });
      const loc = probe.headers.get("location");
      try {
        await probe.body?.cancel();
      } catch {}
      if (loc && /^https:\/\//i.test(loc)) {
        return loc;
      }
    } catch {}
  }
  return rawUrl;
}

export async function GET(req: NextRequest) {
  const rawUrl = req.nextUrl.searchParams.get("url") || "";
  if (!rawUrl) return NextResponse.json({ error: "Missing url" }, { status: 400 });

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return NextResponse.json({ error: "Invalid url" }, { status: 400 });
  }

  if (parsed.protocol !== "https:" || !isAllowedHost(parsed.hostname)) {
    return NextResponse.json({ error: "Host not allowed" }, { status: 403 });
  }

  try {
    const directUrl = await resolveDirectAssetUrl(parsed.toString());
    const isSigned = /[?&](?:X-Amz-Signature|Signature|token|sig)=/i.test(directUrl);
    const res = NextResponse.redirect(directUrl, 302);
    if (isSigned) {
      res.headers.set("Cache-Control", "private, no-store");
    } else {
      res.headers.set("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800");
      res.headers.set("CDN-Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
      res.headers.set("Vercel-CDN-Cache-Control", "public, s-maxage=86400, stale-while-revalidate=604800");
    }
    return res;
  } catch {
    return NextResponse.redirect(parsed.toString(), 302);
  }
}
