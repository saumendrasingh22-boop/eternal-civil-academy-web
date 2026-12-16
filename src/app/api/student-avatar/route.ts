import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const PUBLIC_BUCKET = "eca-public-media";
const AVATAR_FOLDER = "student-avatars";
const MAX_AVATAR_BYTES = 150_000; // 150 KB strict ceiling (144x144 JPEG is ~6-12 KB)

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

function safeUserPathSegment(userId: string): string {
  return String(userId || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "");
}

async function ensurePublicBucket(sb: NonNullable<ReturnType<typeof getSupabaseAdmin>>) {
  try {
    const { data: buckets } = await sb.storage.listBuckets();
    if (!buckets?.some((b) => b.name === PUBLIC_BUCKET)) {
      await sb.storage.createBucket(PUBLIC_BUCKET, {
        public: true,
        fileSizeLimit: 25 * 1024 * 1024,
      });
    }
  } catch {
    // Non-fatal: bucket likely already exists
  }
}

export async function POST(req: NextRequest) {
  try {
    const verified = await verifyStudentToken(req);
    if (!verified) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const dataUrl = typeof body?.dataUrl === "string" ? body.dataUrl.trim() : "";
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
    if (!match) {
      return NextResponse.json(
        { ok: false, error: "Invalid image format. Only JPG, PNG, or WebP supported." },
        { status: 400 }
      );
    }

    const rawMime = match[1].toLowerCase();
    const contentType = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    const base64Data = match[2];
    const buf = Buffer.from(base64Data, "base64");

    if (!buf.length || buf.length > MAX_AVATAR_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Compressed avatar exceeds 150 KB limit." },
        { status: 413 }
      );
    }

    const safeUid = safeUserPathSegment(verified.user.id);
    if (!safeUid) {
      return NextResponse.json({ ok: false, error: "Invalid user ID." }, { status: 400 });
    }

    await ensurePublicBucket(verified.sb);

    // Always use a single deterministic path per user so re-uploads cleanly overwrite old photo (0 orphans)
    const storagePath = `${AVATAR_FOLDER}/${safeUid}.jpg`;
    const { error: uploadErr } = await verified.sb.storage
      .from(PUBLIC_BUCKET)
      .upload(storagePath, buf, {
        contentType,
        upsert: true,
        cacheControl: "3600",
      });

    if (uploadErr) {
      return NextResponse.json(
        { ok: false, error: uploadErr.message || "Storage upload failed." },
        { status: 500 }
      );
    }

    const { data: pub } = verified.sb.storage.from(PUBLIC_BUCKET).getPublicUrl(storagePath);
    const baseUrl = pub?.publicUrl || "";
    if (!baseUrl) {
      return NextResponse.json({ ok: false, error: "Could not resolve public URL." }, { status: 500 });
    }

    const versionedUrl = `${baseUrl}?v=${Date.now()}`;
    return NextResponse.json({
      ok: true,
      url: versionedUrl,
      bytes: buf.length,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Avatar upload error." },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const verified = await verifyStudentToken(req);
    if (!verified) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const safeUid = safeUserPathSegment(verified.user.id);
    if (!safeUid) {
      return NextResponse.json({ ok: false, error: "Invalid user ID." }, { status: 400 });
    }

    const paths = [
      `${AVATAR_FOLDER}/${safeUid}.jpg`,
      `${AVATAR_FOLDER}/${safeUid}.png`,
      `${AVATAR_FOLDER}/${safeUid}.webp`,
    ];

    await verified.sb.storage.from(PUBLIC_BUCKET).remove(paths).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Avatar delete error." },
      { status: 500 }
    );
  }
}
