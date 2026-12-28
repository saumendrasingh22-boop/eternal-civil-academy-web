import { NextRequest, NextResponse } from "next/server";
import { collectBatchAssetUrls, deleteOrphanedAssets } from "@/lib/backendCleanup";
import { createClient } from "@supabase/supabase-js";
import type { BatchItem, BatchModuleItem } from "@/lib/batchesStore";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const STATE_KEY = "batches_programs_v1";
const LEGACY_STATE_KEY = "batches";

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

async function loadBatchesFromDb(): Promise<BatchItem[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data } = await sb
    .from("site_cms_state")
    .select("state_key, state_value")
    .in("state_key", [STATE_KEY, LEGACY_STATE_KEY]);

  const rows = Array.isArray(data) ? data : [];
  const primary = rows.find((r) => r.state_key === STATE_KEY)?.state_value;
  if (Array.isArray(primary) && primary.length > 0) {
    return primary as BatchItem[];
  }
  const legacy = rows.find((r) => r.state_key === LEGACY_STATE_KEY)?.state_value;
  if (Array.isArray(legacy) && legacy.length > 0) {
    return legacy as BatchItem[];
  }
  return Array.isArray(primary) ? (primary as BatchItem[]) : [];
}

async function saveBatchesToDb(items: BatchItem[]): Promise<string | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return "Supabase not configured";
  const now = new Date().toISOString();
  const { error } = await sb.from("site_cms_state").upsert(
    [
      { state_key: STATE_KEY, state_value: items, updated_at: now },
      { state_key: LEGACY_STATE_KEY, state_value: items, updated_at: now },
    ],
    { onConflict: "state_key" }
  );
  return error ? error.message : null;
}

function sanitizeBatchForPublic(batch: BatchItem): BatchItem {
  const isFreeBatch = !batch.isPaid || Number(batch.priceInr || 0) <= 0;
  const tgCount = Array.isArray(batch.privateTelegramChannels)
    ? batch.privateTelegramChannels.filter((c) => c && String(c.chatId || "").trim()).length
    : batch.privateTelegramChatId && String(batch.privateTelegramChatId).trim()
    ? 1
    : 0;
  return {
    ...batch,
    privateTelegramChatId: undefined,
    privateTelegramChannels: undefined,
    hasPrivateTelegram: tgCount > 0,
    privateTelegramCount: tgCount,
    modules: (batch.modules || [])
      .slice()
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((m: BatchModuleItem) => {
        if (isFreeBatch || m.isDemoFree) return m;
        return {
          ...m,
          videoUrl: m.videoUrl ? "__LOCKED__" : undefined,
          pdfUrl: m.pdfUrl ? "__LOCKED__" : undefined,
        };
      }),
  };
}

export async function GET(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminRequest(req);
    const includeDrafts = req.nextUrl.searchParams.get("admin") === "1" && isAdmin;
    const slug = (req.nextUrl.searchParams.get("slug") || "").trim().toLowerCase();

    const all = await loadBatchesFromDb();
    const visible = includeDrafts
      ? all
      : all.filter((b) => b.isPublished !== false).map(sanitizeBatchForPublic);

    const headers: Record<string, string> = includeDrafts
      ? { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" }
      : {
          "Cache-Control": "public, max-age=60, s-maxage=1800, stale-while-revalidate=86400",
          "CDN-Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400",
          "Vercel-CDN-Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400",
        };

    if (slug) {
      const found = visible.find(
        (b) => (b.slug || "").toLowerCase() === slug || (b.id || "").toLowerCase() === slug
      );
      return NextResponse.json({ batch: found || null }, { headers });
    }

    return NextResponse.json({ batches: visible }, { headers });
  } catch (err: any) {
    return NextResponse.json(
      { batches: [], error: err?.message || "Failed to load batches" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminRequest(req);
    if (!isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const incoming = body?.batch as BatchItem | undefined;
    if (!incoming || !incoming.title?.trim()) {
      return NextResponse.json({ error: "Batch title is required" }, { status: 400 });
    }

    const all = await loadBatchesFromDb();
    const now = new Date().toISOString();
    const cleanSlug =
      (incoming.slug || incoming.title)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") || `batch-${Date.now()}`;

    const priceNum = Math.max(0, Number(incoming.priceInr) || 0);
    const mrpNum = Math.max(priceNum, Number(incoming.mrpInr) || priceNum);

    const idx = all.findIndex((b) => b.id === incoming.id && Boolean(incoming.id));
    const savedBatch: BatchItem = {
      ...incoming,
      id: incoming.id || `batch-${Date.now()}`,
      slug: cleanSlug,
      title: incoming.title.trim(),
      titleHi: (incoming.titleHi || "").trim() || undefined,
      examTag: (incoming.examTag || "UPSC").trim(),
      batchType: (incoming.batchType || "Foundation").trim(),
      startDate: (incoming.startDate || "Upcoming").trim(),
      duration: (incoming.duration || "6 Months").trim(),
      mode: (incoming.mode || "Online Live + Recorded").trim(),
      medium: incoming.medium || "Bilingual (English & Hindi)",
      faculty: (incoming.faculty || "Saum Yadav & Team ECA").trim(),
      highlights: Array.isArray(incoming.highlights)
        ? incoming.highlights.map((h) => String(h).trim()).filter(Boolean)
        : [],
      description: (incoming.description || "").trim(),
      descriptionHi: (incoming.descriptionHi || "").trim() || undefined,
      coverImage: (incoming.coverImage || "").trim(),
      isPaid: priceNum > 0,
      priceInr: priceNum,
      mrpInr: mrpNum,
      status: (incoming.status || "Admissions Open").trim(),
      syllabusPdfUrl: (incoming.syllabusPdfUrl || "").trim(),
      telegramGroupUrl: (incoming.telegramGroupUrl || "https://t.me/EternalCivilAcademy").trim(),
      customPaymentUrl: (incoming.customPaymentUrl || "").trim() || undefined,
      isPublished: incoming.isPublished !== false,
      modules: Array.isArray(incoming.modules) ? incoming.modules : [],
      uploadedBy: incoming.uploadedBy || "admin",
      isLocked: Boolean(incoming.isLocked),
      createdAt: idx >= 0 ? all[idx].createdAt || now : incoming.createdAt || now,
      updatedAt: now,
    };

    const prevBatch = idx >= 0 ? all[idx] : null;
    const next = idx >= 0 ? all.map((b, i) => (i === idx ? savedBatch : b)) : [savedBatch, ...all];
    const err = await saveBatchesToDb(next);
    if (err) {
      return NextResponse.json({ error: err }, { status: 500 });
    }

    // Auto-delete replaced/removed batch banner or syllabus/module PDFs from storage
    let assetsRemoved = 0;
    if (prevBatch) {
      const stillInUseUrls = new Set(next.flatMap((b) => collectBatchAssetUrls(b)));
      assetsRemoved = await deleteOrphanedAssets(getSupabaseAdmin(), collectBatchAssetUrls(prevBatch), stillInUseUrls);
    }

    return NextResponse.json({ batch: savedBatch, batches: next, assetsRemoved });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to save batch" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminRequest(req);
    if (!isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const id = (req.nextUrl.searchParams.get("id") || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Missing batch id" }, { status: 400 });
    }
    const all = await loadBatchesFromDb();
    const targetBatch = all.find((b) => b.id === id) || null;
    const next = all.filter((b) => b.id !== id);
    const err = await saveBatchesToDb(next);
    if (err) {
      return NextResponse.json({ error: err }, { status: 500 });
    }

    // Cascade-delete batch cover banner, syllabus PDF & module files from storage
    let assetsRemoved = 0;
    if (targetBatch) {
      const stillInUseUrls = new Set(next.flatMap((b) => collectBatchAssetUrls(b)));
      assetsRemoved = await deleteOrphanedAssets(getSupabaseAdmin(), collectBatchAssetUrls(targetBatch), stillInUseUrls);
    }
    return NextResponse.json({ deleted: id, batches: next, assetsRemoved });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete batch" },
      { status: 500 }
    );
  }
}
