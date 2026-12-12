import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const STATE_KEY = "ncert_catalog_v1";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) },
  });
}

export async function GET() {
  try {
    const sb = getSupabaseAdmin();
    if (!sb) return NextResponse.json({ books: [] });
    const { data } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", STATE_KEY)
      .maybeSingle();
    const books = Array.isArray(data?.state_value) ? data.state_value : [];
    return NextResponse.json({ books });
  } catch {
    return NextResponse.json({ books: [] });
  }
}
