import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const ANALYTICS_KEY = "site_analytics_v1";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

function getIstDateKey(tsMs = Date.now()): string {
  const ist = new Date(tsMs + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

interface DayBucket {
  visits: number;
  uniqueCount: number;
  visitorHashes?: string[];
  totalSeconds: number;
  mobile: number;
  desktop: number;
}

interface PageBucket {
  visits: number;
  totalSeconds: number;
}

interface AnalyticsStore {
  totalVisits: number;
  totalSeconds: number;
  byDay: Record<string, DayBucket>;
  byPage: Record<string, PageBucket>;
  activeSessions: Record<string, { ts: number; path: string; device: string }>;
  recentVisits: { ts: number; path: string; device: string; durationSec: number }[];
}

function emptyStore(): AnalyticsStore {
  return {
    totalVisits: 0,
    totalSeconds: 0,
    byDay: {},
    byPage: {},
    activeSessions: {},
    recentVisits: [],
  };
}

function normalizePath(raw: string): string {
  let p = String(raw || "/").split("?")[0].trim() || "/";
  if (p.length > 80) p = p.slice(0, 80);
  if (!p.startsWith("/")) p = "/" + p;
  return p;
}

export async function POST(req: NextRequest) {
  try {
    const ua = (req.headers.get("user-agent") || "").toLowerCase();
    if (/(bot|crawler|spider|headless|lighthouse|pingdom|uptime)/i.test(ua)) {
      return NextResponse.json({ ok: true, ignored: "bot" });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const type = body.type === "duration" || body.type === "heartbeat" ? body.type : "visit";
    const path = normalizePath(body.path || "/");
    if (path.startsWith("/admin")) {
      return NextResponse.json({ ok: true, ignored: "admin" });
    }

    const visitorId = String(body.visitorId || "anon").slice(0, 32);
    const device = body.device === "mobile" ? "mobile" : "desktop";
    const durationSec = Math.max(0, Math.min(1800, Math.round(Number(body.durationSec) || 0)));
    const now = Date.now();
    const todayKey = getIstDateKey(now);

    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json({ ok: false, reason: "no_supabase" });
    }

    const { data } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", ANALYTICS_KEY)
      .maybeSingle();

    const store: AnalyticsStore =
      data?.state_value && typeof data.state_value === "object"
        ? {
            ...emptyStore(),
            ...(data.state_value as Partial<AnalyticsStore>),
          }
        : emptyStore();

    if (!store.byDay[todayKey]) {
      store.byDay[todayKey] = {
        visits: 0,
        uniqueCount: 0,
        visitorHashes: [],
        totalSeconds: 0,
        mobile: 0,
        desktop: 0,
      };
    }
    const day = store.byDay[todayKey];

    if (!store.byPage[path]) {
      store.byPage[path] = { visits: 0, totalSeconds: 0 };
    }
    const page = store.byPage[path];

    // Prune active sessions older than 5 minutes
    const cutoff = now - 5 * 60 * 1000;
    const nextActive: AnalyticsStore["activeSessions"] = {};
    for (const [vid, info] of Object.entries(store.activeSessions || {})) {
      if (info && info.ts >= cutoff) nextActive[vid] = info;
    }
    nextActive[visitorId] = { ts: now, path, device };
    store.activeSessions = nextActive;

    if (type === "visit") {
      store.totalVisits = (store.totalVisits || 0) + 1;
      day.visits = (day.visits || 0) + 1;
      if (device === "mobile") day.mobile = (day.mobile || 0) + 1;
      else day.desktop = (day.desktop || 0) + 1;

      const hashes = Array.isArray(day.visitorHashes) ? day.visitorHashes : [];
      if (!hashes.includes(visitorId)) {
        day.uniqueCount = (day.uniqueCount || 0) + 1;
        if (hashes.length < 500) hashes.push(visitorId);
        day.visitorHashes = hashes;
      }

      page.visits = (page.visits || 0) + 1;

      store.recentVisits = [
        { ts: now, path, device, durationSec: 0 },
        ...(Array.isArray(store.recentVisits) ? store.recentVisits : []),
      ].slice(0, 40);
    } else if (type === "duration" && durationSec > 0) {
      store.totalSeconds = (store.totalSeconds || 0) + durationSec;
      day.totalSeconds = (day.totalSeconds || 0) + durationSec;
      page.totalSeconds = (page.totalSeconds || 0) + durationSec;

      if (Array.isArray(store.recentVisits)) {
        const recent = store.recentVisits.find((r) => r.path === path && r.durationSec === 0);
        if (recent) recent.durationSec = durationSec;
      }
    }

    // Keep only last 90 days to keep JSON ultra-compact
    const dayKeys = Object.keys(store.byDay).sort();
    if (dayKeys.length > 90) {
      for (const oldKey of dayKeys.slice(0, dayKeys.length - 90)) {
        delete store.byDay[oldKey];
      }
    }
    // Clear visitorHashes on older days to save space while preserving uniqueCount
    for (const k of Object.keys(store.byDay)) {
      if (k !== todayKey && store.byDay[k].visitorHashes) {
        delete store.byDay[k].visitorHashes;
      }
    }

    await sb.from("site_cms_state").upsert(
      {
        state_key: ANALYTICS_KEY,
        state_value: store,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "state_key" }
    );

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}

export async function GET() {
  try {
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json(
        { ok: false, error: "Supabase environment variables not configured." },
        { status: 500 }
      );
    }

    const [ordersRes, analyticsRes, programsRes] = await Promise.all([
      sb
        .from("upi_orders")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500),
      sb
        .from("site_cms_state")
        .select("state_value, updated_at")
        .eq("state_key", ANALYTICS_KEY)
        .maybeSingle(),
      sb
        .from("site_cms_state")
        .select("state_value")
        .eq("state_key", "test_series_programs_v1")
        .maybeSingle(),
    ]);

    // Build ID -> Human-Readable Title map for Test Series
    const titleMap: Record<string, string> = {};
    const progList = Array.isArray(programsRes?.data?.state_value)
      ? programsRes.data.state_value
      : [];
    for (const p of progList as any[]) {
      if (p?.id) titleMap[String(p.id)] = String(p.titleEn || p.titleHi || p.id);
      if (p?.slug) titleMap[String(p.slug)] = String(p.titleEn || p.titleHi || p.slug);
    }

    const rawOrders = Array.isArray(ordersRes?.data) ? ordersRes.data : [];
    const todayKey = getIstDateKey();

    let totalEnrollments = 0;
    let todayEnrollments = 0;
    let totalRevenueInr = 0;
    let todayRevenueInr = 0;

    const seriesMap: Record<
      string,
      { itemId: string; title: string; itemType: string; count: number; revenueInr: number }
    > = {};

    const enrollments = rawOrders.map((row: any) => {
      const itemId = String(row.item_id || "unknown");
      const itemType = String(row.item_type || "test_series");
      const title = titleMap[itemId] || row.item_title || itemId;
      const amountInr = Number(row.amount_inr) || 0;
      const isApproved = row.is_approved !== false;
      const createdAt = String(row.created_at || "");
      const createdDay = createdAt ? getIstDateKey(new Date(createdAt).getTime()) : "";

      if (isApproved) {
        totalEnrollments += 1;
        totalRevenueInr += amountInr;
        if (createdDay === todayKey) {
          todayEnrollments += 1;
          todayRevenueInr += amountInr;
        }
        if (!seriesMap[itemId]) {
          seriesMap[itemId] = { itemId, title, itemType, count: 0, revenueInr: 0 };
        }
        seriesMap[itemId].count += 1;
        seriesMap[itemId].revenueInr += amountInr;
      }

      return {
        id: String(row.id || row.utr_number || Math.random()),
        studentName: String(row.student_name || "Student"),
        studentContact: String(row.student_contact || "—"),
        itemId,
        itemTitle: title,
        itemType,
        amountInr,
        utrNumber: String(row.utr_number || "—"),
        isApproved,
        createdAt,
      };
    });

    const seriesBreakdown = Object.values(seriesMap).sort(
      (a, b) => b.count - a.count || b.revenueInr - a.revenueInr
    );

    const store: AnalyticsStore =
      analyticsRes?.data?.state_value && typeof analyticsRes.data.state_value === "object"
        ? { ...emptyStore(), ...(analyticsRes.data.state_value as Partial<AnalyticsStore>) }
        : emptyStore();

    const now = Date.now();
    const cutoff = now - 5 * 60 * 1000;
    const liveActiveList = Object.values(store.activeSessions || {}).filter(
      (s) => s && s.ts >= cutoff
    );

    const todayStats = store.byDay[todayKey] || {
      visits: 0,
      uniqueCount: 0,
      totalSeconds: 0,
      mobile: 0,
      desktop: 0,
    };

    // Build last 14 days trend array
    const dailyTrend = [];
    let totalMobile = 0;
    let totalDesktop = 0;
    for (let i = 13; i >= 0; i--) {
      const dk = getIstDateKey(now - i * 86400 * 1000);
      const b = store.byDay[dk] || { visits: 0, uniqueCount: 0, totalSeconds: 0, mobile: 0, desktop: 0 };
      totalMobile += b.mobile || 0;
      totalDesktop += b.desktop || 0;
      dailyTrend.push({
        date: dk,
        visits: b.visits || 0,
        uniqueVisitors: b.uniqueCount || 0,
        avgSeconds: b.visits > 0 ? Math.round((b.totalSeconds || 0) / b.visits) : 0,
      });
    }

    const topPages = Object.entries(store.byPage || {})
      .map(([path, b]) => ({
        path,
        visits: b.visits || 0,
        avgSeconds: b.visits > 0 ? Math.round((b.totalSeconds || 0) / b.visits) : 0,
      }))
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 12);

    const avgSecondsOverall =
      store.totalVisits > 0 ? Math.round((store.totalSeconds || 0) / store.totalVisits) : 0;

    return NextResponse.json({
      ok: true,
      generatedAt: new Date().toISOString(),
      summary: {
        totalEnrollments,
        todayEnrollments,
        totalRevenueInr,
        todayRevenueInr,
        liveActiveNow: liveActiveList.length,
        todayVisits: todayStats.visits || 0,
        todayUnique: todayStats.uniqueCount || 0,
        totalVisits: store.totalVisits || 0,
        avgSecondsOverall,
        mobileCount14d: totalMobile,
        desktopCount14d: totalDesktop,
      },
      seriesBreakdown,
      dailyTrend,
      topPages,
      enrollments,
      recentVisits: (store.recentVisits || []).slice(0, 20),
    });
  } catch (e: any) {
    return NextResponse.json(
      { ok: false, error: e?.message || "Failed to load analytics" },
      { status: 500 }
    );
  }
}
