import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { loadQuizzesBySlugs, saveSingleQuiz } from "@/lib/smartQuizStore";
import {
  collectProgramAssetUrls,
  collectProgramQuizSlugs,
  deleteOrphanedAssets,
  purgeDeletedTestsData,
  purgeDeletedProgramRecords,
} from "@/lib/backendCleanup";
import {
  isTestTimeReached,
  type TestSeriesProgram,
  type ScheduledSeriesTest,
} from "@/lib/testSeriesProgramsTypes";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const preferredRegion = "bom1";

const STATE_KEY = "test_series_programs_v1";
const PROGRAMS_CACHE_TTL_MS = 3 * 60 * 1000; // 3-minute warm server RAM cache
let _programsCache: { expiresAt: number; data: TestSeriesProgram[] } | null = null;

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

async function loadPrograms(bypassCache = false): Promise<TestSeriesProgram[]> {
  if (!bypassCache && _programsCache && _programsCache.expiresAt > Date.now()) {
    return _programsCache.data;
  }
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", STATE_KEY)
    .maybeSingle();
  const list = Array.isArray(data?.state_value) ? (data.state_value as TestSeriesProgram[]) : [];
  _programsCache = { expiresAt: Date.now() + PROGRAMS_CACHE_TTL_MS, data: list };
  return list;
}


async function syncLinkedQuizzes(tests: ScheduledSeriesTest[], prevTests?: ScheduledSeriesTest[]) {
  const sb = getSupabaseAdmin();
  if (!sb) return;
  const prevById = new Map<string, ScheduledSeriesTest>();
  for (const pt of prevTests || []) {
    if (pt?.id) prevById.set(pt.id, pt);
  }
  const linked = (tests || []).filter((t) => {
    if (!t.linkedSmartQuizSlug) return false;
    if (!prevTests) return true;
    const prev = prevById.get(t.id);
    if (!prev) return true;
    return (
      prev.titleEn !== t.titleEn ||
      prev.durationMinutes !== t.durationMinutes ||
      prev.maxMarks !== t.maxMarks ||
      prev.negativeMarks !== t.negativeMarks ||
      prev.negativeFraction !== t.negativeFraction ||
      prev.questionPdfEnUrl !== t.questionPdfEnUrl ||
      prev.solutionPdfEnUrl !== t.solutionPdfEnUrl ||
      prev.solutionPdfHiUrl !== t.solutionPdfHiUrl ||
      prev.linkedSmartQuizSlug !== t.linkedSmartQuizSlug
    );
  });
  if (linked.length === 0) return;
  try {
    const slugs = linked.map((t) => String(t.linkedSmartQuizSlug || "").trim()).filter(Boolean);
    const quizMap = await loadQuizzesBySlugs(sb, slugs);
    if (quizMap.size === 0) return;
    await Promise.all(
      linked.map(async (match) => {
        const slug = String(match.linkedSmartQuizSlug || "").trim();
        const q = quizMap.get(slug);
        if (!q) return;
        const qCount = Math.max(1, Array.isArray(q.questions) ? q.questions.length : match.totalQuestions || 150);
        const maxM = Math.max(1, Number(match.maxMarks) || qCount);
        const pos = Number((maxM / qCount).toFixed(4));
        const frac = match.negativeFraction || (match.negativeMarks === 0 ? "none" : match.negativeMarks === 0.25 ? "1/4" : "1/3");
        const neg = frac === "none" ? 0 : frac === "1/4" ? Number((pos / 4).toFixed(4)) : Number((pos / 3).toFixed(4));
        const qpUrl = match.questionPdfEnUrl || q.questionPdfEnUrl || q.pdfUrls?.questionEn;
        const sEnUrl = match.solutionPdfEnUrl || q.solutionPdfEnUrl || q.pdfUrls?.solutionEn;
        const sHiUrl = match.solutionPdfHiUrl || q.solutionPdfHiUrl || q.pdfUrls?.solutionHi;
        await saveSingleQuiz(sb, {
          ...q,
          titleEn: match.titleEn || q.titleEn,
          titleHi: match.titleEn || q.titleHi,
          durationMinutes: Number(match.durationMinutes) || q.durationMinutes || 120,
          positiveMarks: pos,
          negativeMarks: neg,
          questionPdfEnUrl: qpUrl,
          questionPdfHiUrl: qpUrl,
          solutionPdfEnUrl: sEnUrl,
          solutionPdfHiUrl: sHiUrl,
          pdfUrls: {
            questionEn: qpUrl,
            questionHi: qpUrl,
            solutionEn: sEnUrl,
            solutionHi: sHiUrl,
          },
        });
      })
    );
  } catch {}
}

async function savePrograms(items: TestSeriesProgram[]): Promise<string | null> {
  _programsCache = null;
  const sb = getSupabaseAdmin();
  if (!sb) return "Supabase not configured";
  const { error } = await sb.from("site_cms_state").upsert(
    { state_key: STATE_KEY, state_value: items, updated_at: new Date().toISOString() },
    { onConflict: "state_key" }
  );
  if (!error) {
    _programsCache = { expiresAt: Date.now() + PROGRAMS_CACHE_TTL_MS, data: items };
  }
  return error ? error.message : null;
}

function sanitizeForPublic(program: TestSeriesProgram, nowMs: number): TestSeriesProgram {
  return {
    ...program,
    tests: (program.tests || [])
      .slice()
      .sort((a, b) => (a.testNumber || 0) - (b.testNumber || 0))
      .map((t: ScheduledSeriesTest) => {
        const timeOpen = isTestTimeReached(t, nowMs);
        const publicOpen = timeOpen && (t.isDemoFree || t.manualOverride === "force_unlocked");
        const hasQEn = Boolean(t.questionPdfEnUrl);
        const hasQHi = Boolean(t.questionPdfHiUrl);
        const hasSEn = Boolean(t.solutionPdfEnUrl);
        const hasSHi = Boolean(t.solutionPdfHiUrl);

        if (publicOpen) {
          return {
            ...t,
            rawTxtArchiveUrl: undefined,
            hasQuestionPdfEn: hasQEn,
            hasQuestionPdfHi: hasQHi,
            hasSolutionPdfEn: hasSEn,
            hasSolutionPdfHi: hasSHi,
          };
        }
        // Strip raw PDF URLs so locked/upcoming PDFs cannot be extracted from network JSON
        return {
          ...t,
          questionPdfEnUrl: undefined,
          questionPdfHiUrl: undefined,
          solutionPdfEnUrl: undefined,
          solutionPdfHiUrl: undefined,
          rawTxtArchiveUrl: undefined,
          hasQuestionPdfEn: hasQEn,
          hasQuestionPdfHi: hasQHi,
          hasSolutionPdfEn: hasSEn,
          hasSolutionPdfHi: hasSHi,
        };
      }),
  };
}

export async function GET(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminRequest(req);
    const includeDrafts = req.nextUrl.searchParams.get("admin") === "1" && isAdmin;
    const slug = (req.nextUrl.searchParams.get("slug") || "").trim();

    const bypassCache = includeDrafts || Boolean(req.nextUrl.searchParams.get("_t"));
    const all = await loadPrograms(bypassCache);
    const nowMs = Date.now();
    const visible = includeDrafts
      ? all
      : all.filter((p) => p.isPublished !== false).map((p) => sanitizeForPublic(p, nowMs));

    const cacheHeaders: Record<string, string> = bypassCache
      ? { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" }
      : {
        "Cache-Control": "public, max-age=60, s-maxage=1800, stale-while-revalidate=86400",
        "CDN-Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400",
        "Vercel-CDN-Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400",
      };

    if (slug) {
      const found = visible.find((p) => p.slug === slug || p.id === slug) || null;
      return NextResponse.json({ program: found, serverNowIso: new Date(nowMs).toISOString() }, { headers: cacheHeaders });
    }

    return NextResponse.json({ programs: visible, serverNowIso: new Date(nowMs).toISOString() }, { headers: cacheHeaders });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Failed to load test series" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const ok = await verifyAdminRequest(req);
    if (!ok) {
      return NextResponse.json({ error: "Unauthorized admin request" }, { status: 401 });
    }

    const body = await req.json();
    const action = String(body?.action || "");
    _programsCache = null;
    const existing = await loadPrograms(true);

    if (action === "save_program") {
      const incoming = body?.program as TestSeriesProgram;
      if (!incoming || !incoming.titleEn?.trim()) {
        return NextResponse.json({ error: "Program title is required" }, { status: 400 });
      }
      const nowIso = new Date().toISOString();
      const safeSlug = (
        incoming.slug ||
        incoming.titleEn
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .slice(0, 50) + "-" + Date.now().toString().slice(-4)
      ).trim();

      const item: TestSeriesProgram = {
        ...incoming,
        id: incoming.id || `ts-${Date.now()}`,
        slug: safeSlug,
        titleEn: incoming.titleEn.trim(),
        titleHi: (incoming.titleHi || incoming.titleEn).trim(),
        examTag: (incoming.examTag || "UPSC / PCS").trim(),
        introEn: (incoming.introEn || "").trim(),
        introHi: (incoming.introHi || incoming.introEn || "").trim(),
        highlights: Array.isArray(incoming.highlights) ? incoming.highlights.filter(Boolean) : [],
        priceInr: Math.max(0, Number(incoming.priceInr) || 0),
        originalPriceInr: incoming.originalPriceInr ? Number(incoming.originalPriceInr) : undefined,
        customPaymentUrl: (incoming.customPaymentUrl || "").trim() || undefined,
        purchaseOpenAtIso: (incoming.purchaseOpenAtIso || "").trim() || undefined,
        isPublished: incoming.isPublished !== false,
        tests: (Array.isArray(incoming.tests) ? incoming.tests : []).map((t) => {
          const prevProg = existing.find((p) => p.id === (incoming.id || "") || p.slug === safeSlug);
          const dbTest = prevProg?.tests?.find((dt) => dt.id === t.id);
          if (
            dbTest &&
            dbTest.pdfBuildStatus === "ready" &&
            dbTest.pdfBuildJobId &&
            dbTest.pdfBuildJobId !== t.pdfBuildJobId &&
            (t.pdfBuildStatus === "queued" || t.pdfBuildStatus === "building" || !t.questionPdfEnUrl || t.questionPdfEnUrl !== dbTest.questionPdfEnUrl)
          ) {
            return {
              ...t,
              questionPdfEnUrl: dbTest.questionPdfEnUrl || t.questionPdfEnUrl,
              questionPdfHiUrl: dbTest.questionPdfHiUrl,
              solutionPdfHiUrl: dbTest.solutionPdfHiUrl || t.solutionPdfHiUrl,
              solutionPdfEnUrl: dbTest.solutionPdfEnUrl || t.solutionPdfEnUrl,
              linkedSmartQuizSlug: dbTest.linkedSmartQuizSlug || t.linkedSmartQuizSlug,
              pdfBuildStatus: dbTest.pdfBuildStatus,
              pdfBuildJobId: dbTest.pdfBuildJobId,
              pdfBuildMessage: dbTest.pdfBuildMessage,
            };
          }
          return t;
        }),
        createdAt: incoming.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const prevProg = existing.find((p) => p.id === item.id || p.slug === item.slug) || null;
      const next = [item, ...existing.filter((p) => p.id !== item.id && p.slug !== item.slug)];
      const err = await savePrograms(next);
      if (err) return NextResponse.json({ error: err }, { status: 500 });
      await syncLinkedQuizzes(item.tests || [], prevProg?.tests);

      // Auto-cleanup removed tests, replaced banners, and replaced PDFs from backend & storage
      let cleaned = { quizzesRemoved: 0, leaderboardsRemoved: 0, reportsRemoved: 0, assetsRemoved: 0 };
      if (prevProg) {
        const sb = getSupabaseAdmin();
        const stillInUseUrls = new Set(next.flatMap((pr) => collectProgramAssetUrls(pr)));
        const stillInUseSlugs = new Set(next.flatMap((pr) => collectProgramQuizSlugs(pr)));
        const prevUrls = collectProgramAssetUrls(prevProg);
        const prevSlugs = collectProgramQuizSlugs(prevProg);
        const [assetsRemoved, dbCleaned] = await Promise.all([
          deleteOrphanedAssets(sb, prevUrls, stillInUseUrls),
          purgeDeletedTestsData(sb, prevSlugs, stillInUseSlugs),
        ]);
        cleaned = { ...dbCleaned, assetsRemoved };
      }
      return NextResponse.json({ ok: true, program: item, total: next.length, cleaned });
    }

    if (action === "delete_program") {
      const id = String(body?.id || "");
      const targetProg = existing.find((p) => p.id === id) || null;
      const next = existing.filter((p) => p.id !== id);
      const err = await savePrograms(next);
      if (err) return NextResponse.json({ error: err }, { status: 500 });

      // v180 Deep Cascade-Delete: wipe quizzes, leaderboards, reports, banners, PDFs, payment orders & student enrollments
      let cleaned = {
        quizzesRemoved: 0,
        leaderboardsRemoved: 0,
        reportsRemoved: 0,
        assetsRemoved: 0,
        ordersRemoved: 0,
        studentSyncsCleaned: 0,
      };
      if (targetProg) {
        const sb = getSupabaseAdmin();
        const stillInUseUrls = new Set(next.flatMap((pr) => collectProgramAssetUrls(pr)));
        const stillInUseSlugs = new Set(next.flatMap((pr) => collectProgramQuizSlugs(pr)));
        const targetSlugs = collectProgramQuizSlugs(targetProg);
        const exclusiveDeletedSlugs = targetSlugs.filter((s) => !stillInUseSlugs.has(s));
        const [assetsRemoved, dbCleaned, progRecordsCleaned] = await Promise.all([
          deleteOrphanedAssets(sb, collectProgramAssetUrls(targetProg), stillInUseUrls),
          purgeDeletedTestsData(sb, targetSlugs, stillInUseSlugs),
          purgeDeletedProgramRecords(sb, targetProg.id, targetProg.slug || "", exclusiveDeletedSlugs),
        ]);
        cleaned = { ...dbCleaned, ...progRecordsCleaned, assetsRemoved };
      }
      return NextResponse.json({ ok: true, total: next.length, cleaned });
    }

    if (action === "toggle_test_lock") {
      const programId = String(body?.programId || "");
      const testId = String(body?.testId || "");
      const idx = existing.findIndex((p) => p.id === programId);
      if (idx === -1) return NextResponse.json({ error: "Program not found" }, { status: 404 });

      const prog = { ...existing[idx] };
      prog.tests = (prog.tests || []).map((t) => {
        if (t.id !== testId) return t;
        return {
          ...t,
          isDemoFree: typeof body?.isDemoFree === "boolean" ? body.isDemoFree : t.isDemoFree,
          manualOverride: body?.manualOverride || t.manualOverride || "auto",
        };
      });
      prog.updatedAt = new Date().toISOString();
      existing[idx] = prog;
      const err = await savePrograms(existing);
      if (err) return NextResponse.json({ error: err }, { status: 500 });
      return NextResponse.json({ ok: true, program: prog });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Server error" }, { status: 500 });
  }
}
