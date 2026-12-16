import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const STATE_KEY = "question_reports_v1";

export interface QuestionReportItem {
  id: string;
  slug: string;
  testTitle: string;
  questionNo: number;
  questionId: number;
  questionPreview: string;
  reason: string;
  note?: string;
  lang: "en" | "hi";
  reportedAt: string;
  status?: "open" | "resolved";
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) },
  });
}

async function verifyAdminRequest(req: NextRequest): Promise<boolean> {
  const auth = req.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return false;
  const botSecret = (process.env.BOT_API_SECRET || "").trim();
  if (botSecret && token === botSecret) return true;
  const sb = getSupabaseAdmin();
  if (!sb) return false;
  try {
    const { data, error } = await sb.auth.getUser(token);
    return !error && Boolean(data?.user?.email);
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminRequest(req);
    if (!isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const sb = getSupabaseAdmin();
    if (!sb) return NextResponse.json({ reports: [] });
    const { data } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", STATE_KEY)
      .maybeSingle();
    const list = Array.isArray(data?.state_value) ? data.state_value : [];
    return NextResponse.json({ reports: list });
  } catch (err: any) {
    return NextResponse.json({ reports: [], error: err?.message || "Failed" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const reason = String(body?.reason || "").trim().slice(0, 80);
    const slug = String(body?.slug || "").trim().slice(0, 120);
    if (!reason || !slug) {
      return NextResponse.json({ error: "Reason and test slug required" }, { status: 400 });
    }
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json({ ok: true, localOnly: true });
    }
    const { data } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", STATE_KEY)
      .maybeSingle();
    const existing: QuestionReportItem[] = Array.isArray(data?.state_value) ? data.state_value : [];
    const entry: QuestionReportItem = {
      id: `qr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      slug,
      testTitle: String(body?.testTitle || slug).trim().slice(0, 140),
      questionNo: Math.max(1, Number(body?.questionNo) || 1),
      questionId: Number(body?.questionId) || 0,
      questionPreview: String(body?.questionPreview || "").trim().slice(0, 180),
      reason,
      note: String(body?.note || "").trim().slice(0, 300) || undefined,
      lang: body?.lang === "hi" ? "hi" : "en",
      reportedAt: new Date().toISOString(),
    };
    const next = [entry, ...existing].slice(0, 200);
    const { error } = await sb.from("site_cms_state").upsert(
      { state_key: STATE_KEY, state_value: next, updated_at: new Date().toISOString() },
      { onConflict: "state_key" }
    );
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, id: entry.id });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed to submit report" }, { status: 500 });
  }
}


export async function PATCH(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminRequest(req);
    if (!isAdmin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const body = await req.json();
    const id = String(body?.id || "").trim();
    const status = body?.status === "resolved" ? "resolved" : "open";
    if (!id) return NextResponse.json({ error: "Report id required" }, { status: 400 });
    const sb = getSupabaseAdmin();
    if (!sb) return NextResponse.json({ ok: true });
    const { data } = await sb.from("site_cms_state").select("state_value").eq("state_key", STATE_KEY).maybeSingle();
    const list: QuestionReportItem[] = Array.isArray(data?.state_value) ? data.state_value : [];
    const next = list.map((r) => (r.id === id ? { ...r, status } : r));
    const { error } = await sb.from("site_cms_state").upsert(
      { state_key: STATE_KEY, state_value: next, updated_at: new Date().toISOString() },
      { onConflict: "state_key" }
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminRequest(req);
    if (!isAdmin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const id = String(new URL(req.url).searchParams.get("id") || "").trim();
    if (!id) return NextResponse.json({ error: "Report id required" }, { status: 400 });
    const sb = getSupabaseAdmin();
    if (!sb) return NextResponse.json({ ok: true });
    const { data } = await sb.from("site_cms_state").select("state_value").eq("state_key", STATE_KEY).maybeSingle();
    const list: QuestionReportItem[] = Array.isArray(data?.state_value) ? data.state_value : [];
    const next = list.filter((r) => r.id !== id);
    const { error } = await sb.from("site_cms_state").upsert(
      { state_key: STATE_KEY, state_value: next, updated_at: new Date().toISOString() },
      { onConflict: "state_key" }
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}
