import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const MAX_PAYLOAD_BYTES = 260_000; // ~250 KB cap per student to protect Supabase free tier

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) },
  });
}

async function verifyStudentToken(req: NextRequest) {
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;
  const sb = getSupabaseAdmin();
  if (!sb) return null;
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user?.id) return null;
  return { user: data.user, sb };
}

export async function GET(req: NextRequest) {
  try {
    const verified = await verifyStudentToken(req);
    if (!verified) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
    const rowKey = `student_sync:${verified.user.id}`;
    const { data, error } = await verified.sb
      .from("site_cms_state")
      .select("state_value, updated_at")
      .eq("state_key", rowKey)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      userId: verified.user.id,
      email: verified.user.email || "",
      data: data?.state_value || null,
      updatedAt: data?.updated_at || null,
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const verified = await verifyStudentToken(req);
    if (!verified) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const rawText = await req.text();
    if (rawText.length > MAX_PAYLOAD_BYTES) {
      return NextResponse.json({ ok: false, error: "Payload too large" }, { status: 413 });
    }

    const body = JSON.parse(rawText || "{}");
    const payload = body?.data && typeof body.data === "object" ? body.data : null;
    if (!payload) {
      return NextResponse.json({ ok: false, error: "Invalid sync payload" }, { status: 400 });
    }

    const safePayload = {
      profile: payload.profile && typeof payload.profile === "object" ? payload.profile : {},
      attempts: payload.attempts && typeof payload.attempts === "object" ? payload.attempts : {},
      paused: payload.paused && typeof payload.paused === "object" ? payload.paused : {},
      savedQuestions:
        payload.savedQuestions && typeof payload.savedQuestions === "object" ? payload.savedQuestions : {},
      bookmarks: Array.isArray(payload.bookmarks) ? payload.bookmarks.slice(0, 200) : [],
      orders: Array.isArray(payload.orders) ? payload.orders.slice(0, 100) : [],
      syncedAt: new Date().toISOString(),
    };

    const rowKey = `student_sync:${verified.user.id}`;
    const { error } = await verified.sb.from("site_cms_state").upsert(
      {
        state_key: rowKey,
        state_value: safePayload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "state_key" }
    );

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, syncedAt: safePayload.syncedAt });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Server error" }, { status: 500 });
  }
}
