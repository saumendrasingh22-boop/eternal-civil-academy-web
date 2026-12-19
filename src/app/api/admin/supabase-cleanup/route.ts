import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

interface CleanupCategoryStat {
  id: string;
  title: string;
  subtitle: string;
  rowCount: number;
  approxKb: number;
  safety: "safe" | "caution";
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

async function verifyAdmin(req: NextRequest): Promise<boolean> {
  const auth = req.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return false;
  const sb = getSupabaseAdmin();
  if (!sb) return false;
  try {
    const { data, error } = await sb.auth.getUser(token);
    return !error && Boolean(data?.user?.email);
  } catch {
    return false;
  }
}

function approxSizeKb(val: any): number {
  try {
    const bytes = Buffer.byteLength(JSON.stringify(val ?? ""), "utf8");
    return Math.round((bytes / 1024) * 10) / 10;
  } catch {
    return 0;
  }
}

async function safeTableCount(sb: any, table: string, filterFn?: (q: any) => any): Promise<number> {
  try {
    let q = sb.from(table).select("*", { count: "exact", head: true });
    if (filterFn) q = filterFn(q);
    const { count, error } = await q;
    if (error) return 0;
    return Number(count) || 0;
  } catch {
    return 0;
  }
}

async function scanAllCategories(sb: any): Promise<CleanupCategoryStat[]> {
  const sixtyDaysAgo = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();

  const [
    upiPendingCount,
    upiAllCount,
    auditCount,
    tgAttemptsCount,
    oldCaCount,
    cmsSingleRows,
    leaderboardRows,
    tgInviteRows,
  ] = await Promise.all([
    safeTableCount(sb, "upi_orders", (q) => q.eq("is_approved", false)),
    safeTableCount(sb, "upi_orders"),
    safeTableCount(sb, "admin_audit_logs"),
    safeTableCount(sb, "telegram_quiz_attempts"),
    safeTableCount(sb, "current_affairs", (q) => q.lt("created_at", sixtyDaysAgo)),
    sb
      .from("site_cms_state")
      .select("state_key, state_value")
      .in("state_key", [
        "site_analytics_v1",
        "question_reports_v1",
        "test_series_txt_jobs_v1",
        "test_leaderboard_v1",
        "batches",
        "batches_programs_v1",
      ])
      .then((r: any) => (Array.isArray(r?.data) ? r.data : []))
      .catch(() => []),
    sb
      .from("site_cms_state")
      .select("state_key, state_value")
      .like("state_key", "test_leaderboard_t:%")
      .then((r: any) => (Array.isArray(r?.data) ? r.data : []))
      .catch(() => []),
    sb
      .from("site_cms_state")
      .select("state_key, state_value")
      .like("state_key", "batch_tg_invite:%")
      .then((r: any) => (Array.isArray(r?.data) ? r.data : []))
      .catch(() => []),
  ]);

  const byKey = new Map<string, any>();
  for (const r of cmsSingleRows) byKey.set(r.state_key, r.state_value);

  const analyticsVal = byKey.get("site_analytics_v1");
  const reportsVal = byKey.get("question_reports_v1");
  const jobsVal = byKey.get("test_series_txt_jobs_v1");
  const legacyLbVal = byKey.get("test_leaderboard_v1");
  const legacyBatchesVal = byKey.get("batches");
  const primaryBatchesVal = byKey.get("batches_programs_v1");

  const lbRowsCount =
    leaderboardRows.length +
    (legacyLbVal && typeof legacyLbVal === "object" && Object.keys(legacyLbVal).length > 0 ? 1 : 0);
  const lbKb =
    leaderboardRows.reduce((acc: number, r: any) => acc + approxSizeKb(r.state_value), 0) +
    approxSizeKb(legacyLbVal);

  const tgInviteKb = tgInviteRows.reduce(
    (acc: number, r: any) => acc + approxSizeKb(r.state_value),
    0
  );

  const hasLegacyBatchDup =
    Array.isArray(primaryBatchesVal) &&
    primaryBatchesVal.length > 0 &&
    Array.isArray(legacyBatchesVal) &&
    legacyBatchesVal.length > 0;

  return [
    {
      id: "upi_orders_unapproved",
      title: "Pending / Unapproved UPI Orders (पुराने अनअप्रूव्ड UPI ऑर्डर)",
      subtitle: "upi_orders में वे पुराने ऑर्डर जो approve नहीं हुए (100% सुरक्षित)",
      rowCount: upiPendingCount,
      approxKb: Math.round(upiPendingCount * 0.6 * 10) / 10,
      safety: "safe",
    },
    {
      id: "upi_orders_all",
      title: "All UPI / Payment Logs Table (पूरी upi_orders लॉग टेबल)",
      subtitle: "सारे पुराने पेमेंट लॉग्स हटाएँ (स्टूडेंट्स का अनलॉक student_sync में सुरक्षित रहता है)",
      rowCount: upiAllCount,
      approxKb: Math.round(upiAllCount * 0.6 * 10) / 10,
      safety: "caution",
    },
    {
      id: "admin_audit_logs",
      title: "Admin Audit Logs (एडमिन एक्टिविटी लॉग्स)",
      subtitle: "admin_audit_logs टेबल की पुरानी हिस्ट्री (भविष्य में बहुत बढ़ती है)",
      rowCount: auditCount,
      approxKb: Math.round(auditCount * 0.5 * 10) / 10,
      safety: "safe",
    },
    {
      id: "telegram_quiz_attempts",
      title: "Telegram Quiz Attempts (टेलीग्राम क्विज़ हिस्ट्री)",
      subtitle: "telegram_quiz_attempts टेबल के पुराने रिकॉर्ड्स",
      rowCount: tgAttemptsCount,
      approxKb: Math.round(tgAttemptsCount * 0.8 * 10) / 10,
      safety: "safe",
    },
    {
      id: "site_analytics",
      title: "Website Analytics Cache (ट्रैफ़िक/व्यूज़ एनालिटिक्स डेटा)",
      subtitle: "site_analytics_v1 का बढ़ता हुआ डेटा रीसेट करें",
      rowCount: analyticsVal ? 1 : 0,
      approxKb: approxSizeKb(analyticsVal),
      safety: "safe",
    },
    {
      id: "question_reports",
      title: "Student Question Reports (प्रश्न रिपोर्ट इनबॉक्स)",
      subtitle: "question_reports_v1 में जमा पुरानी प्रश्न रिपोर्ट्स साफ करें",
      rowCount: Array.isArray(reportsVal) ? reportsVal.length : 0,
      approxKb: approxSizeKb(reportsVal),
      safety: "safe",
    },
    {
      id: "txt_build_jobs",
      title: "PDF Rebuild Job Logs (PDF रीबिल्ड जॉब हिस्ट्री)",
      subtitle: "test_series_txt_jobs_v1 में जमा पुराने बिल्ड लॉग्स साफ करें",
      rowCount: Array.isArray(jobsVal) ? jobsVal.length : 0,
      approxKb: approxSizeKb(jobsVal),
      safety: "safe",
    },
    {
      id: "test_leaderboards",
      title: "Test Series Leaderboards (टेस्ट सीरीज लीडरबोर्ड रैंक डेटा)",
      subtitle: "सभी टेस्ट्स के जमा हुए लीडरबोर्ड स्कोर (बड़े बैच में Supabase लोड बढ़ाते हैं)",
      rowCount: lbRowsCount,
      approxKb: Math.round(lbKb * 10) / 10,
      safety: "caution",
    },
    {
      id: "old_current_affairs",
      title: "Old Current Affairs (> 60 Days) (60 दिन से पुराने करेंट अफेयर्स)",
      subtitle: "पिछले 60 दिन का डेटा सुरक्षित रखकर उससे पुराना हटाएँ",
      rowCount: oldCaCount,
      approxKb: Math.round(oldCaCount * 2.5 * 10) / 10,
      safety: "safe",
    },
    {
      id: "batch_tg_invites",
      title: "Private Telegram Invite Cache (बैच टेलीग्राम लिंक कैश)",
      subtitle: "batch_tg_invite:* के पुराने कैश्ड इनवाइट रिकॉर्ड्स",
      rowCount: tgInviteRows.length,
      approxKb: Math.round(tgInviteKb * 10) / 10,
      safety: "caution",
    },
    {
      id: "legacy_duplicate_keys",
      title: "Legacy Duplicate CMS Keys (पुरानी डुप्लिकेट कॉपी)",
      subtitle: "पुरानी 'batches' मिरर कॉपी हटाएँ (मुख्य batches_programs_v1 सुरक्षित रहेगा)",
      rowCount: hasLegacyBatchDup ? 1 : 0,
      approxKb: hasLegacyBatchDup ? approxSizeKb(legacyBatchesVal) : 0,
      safety: "safe",
    },
  ];
}

async function clearCategory(sb: any, catId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    if (catId === "upi_orders_unapproved") {
      const { error } = await sb.from("upi_orders").delete().eq("is_approved", false);
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    if (catId === "upi_orders_all") {
      const { error } = await sb.from("upi_orders").delete().neq("id", "00000000-0000-0000-0000-000000000000");
      if (error) {
        // Fallback if id is numeric/bigint
        const r2 = await sb.from("upi_orders").delete().gte("amount_inr", -1);
        return r2.error ? { ok: false, error: r2.error.message } : { ok: true };
      }
      return { ok: true };
    }
    if (catId === "admin_audit_logs") {
      const { error } = await sb.from("admin_audit_logs").delete().not("id", "is", null);
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    if (catId === "telegram_quiz_attempts") {
      const { error } = await sb.from("telegram_quiz_attempts").delete().not("id", "is", null);
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    if (catId === "site_analytics") {
      const { error } = await sb.from("site_cms_state").delete().eq("state_key", "site_analytics_v1");
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    if (catId === "question_reports") {
      const { error } = await sb.from("site_cms_state").delete().eq("state_key", "question_reports_v1");
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    if (catId === "txt_build_jobs") {
      const { error } = await sb.from("site_cms_state").delete().eq("state_key", "test_series_txt_jobs_v1");
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    if (catId === "test_leaderboards") {
      await sb.from("site_cms_state").delete().eq("state_key", "test_leaderboard_v1");
      const { error } = await sb.from("site_cms_state").delete().like("state_key", "test_leaderboard_t:%");
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    if (catId === "old_current_affairs") {
      const sixtyDaysAgo = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
      const { error } = await sb.from("current_affairs").delete().lt("created_at", sixtyDaysAgo);
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    if (catId === "batch_tg_invites") {
      const { error } = await sb.from("site_cms_state").delete().like("state_key", "batch_tg_invite:%");
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    if (catId === "legacy_duplicate_keys") {
      const { error } = await sb.from("site_cms_state").delete().eq("state_key", "batches");
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    return { ok: false, error: `Unknown category: ${catId}` };
  } catch (e: any) {
    return { ok: false, error: e?.message || "Delete error" };
  }
}

export async function GET(req: NextRequest) {
  try {
    if (!(await verifyAdmin(req))) {
      return NextResponse.json({ error: "Unauthorized admin request" }, { status: 401 });
    }
    const sb = getSupabaseAdmin();
    if (!sb) return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });

    const categories = await scanAllCategories(sb);
    const totalRows = categories.reduce((a, c) => a + c.rowCount, 0);
    const totalKb = Math.round(categories.reduce((a, c) => a + c.approxKb, 0) * 10) / 10;

    return NextResponse.json({ ok: true, categories, totalRows, totalKb });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Scan failed" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!(await verifyAdmin(req))) {
      return NextResponse.json({ error: "Unauthorized admin request" }, { status: 401 });
    }
    const sb = getSupabaseAdmin();
    if (!sb) return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });

    const body = await req.json();
    const mode = String(body?.mode || "selected");
    const allIds = [
      "upi_orders_unapproved",
      "upi_orders_all",
      "admin_audit_logs",
      "telegram_quiz_attempts",
      "site_analytics",
      "question_reports",
      "txt_build_jobs",
      "test_leaderboards",
      "old_current_affairs",
      "batch_tg_invites",
      "legacy_duplicate_keys",
    ];

    const targetIds: string[] =
      mode === "all"
        ? allIds
        : Array.isArray(body?.categoryIds)
        ? body.categoryIds.map((x: any) => String(x)).filter((id: string) => allIds.includes(id))
        : [];

    if (targetIds.length === 0) {
      return NextResponse.json({ error: "Please select at least one data category to clear." }, { status: 400 });
    }

    const cleared: string[] = [];
    const errors: Array<{ id: string; error: string }> = [];

    for (const id of targetIds) {
      const res = await clearCategory(sb, id);
      if (res.ok) cleared.push(id);
      else errors.push({ id, error: res.error || "Failed" });
    }

    const categories = await scanAllCategories(sb);
    const totalRows = categories.reduce((a, c) => a + c.rowCount, 0);
    const totalKb = Math.round(categories.reduce((a, c) => a + c.approxKb, 0) * 10) / 10;

    return NextResponse.json({
      ok: errors.length === 0,
      cleared,
      errors,
      categories,
      totalRows,
      totalKb,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Cleanup failed" }, { status: 500 });
  }
}
