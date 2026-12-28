import { NextRequest, NextResponse } from "next/server";
import { FLAGSHIP_SCHEMES_10 } from "@/lib/flagshipSchemesData";
import { STATE_SCHEMES_DATA } from "@/lib/stateSchemesData";

const EDGE_CACHE = {
  headers: {
    "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    "CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
    "Vercel-CDN-Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
  },
};

export async function GET(req: NextRequest) {
  const type = (req.nextUrl.searchParams.get("type") || "flagship").toLowerCase();
  const state = (req.nextUrl.searchParams.get("state") || "").trim();

  if (type === "state") {
    const items = state
      ? STATE_SCHEMES_DATA.filter((s) => s.state === state)
      : STATE_SCHEMES_DATA;
    return NextResponse.json({ ok: true, items }, EDGE_CACHE);
  }

  return NextResponse.json({ ok: true, items: FLAGSHIP_SCHEMES_10 }, EDGE_CACHE);
}
