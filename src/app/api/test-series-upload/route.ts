import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const PRIVATE_BUCKET = "eca-private-pdfs";
const PUBLIC_BUCKET = "eca-public-media";
const RELEASE_TAG = "PDFs";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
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

async function uploadToGithubRelease(
  buf: Buffer,
  assetName: string,
  contentType: string
): Promise<string> {
  const ghToken = (process.env.GITHUB_PAT || process.env.GITHUB_TOKEN || "").trim();
  const repo = (process.env.GITHUB_REPO || "saumendrasingh22-boop/eternal-civil-academy-web").trim();
  if (!ghToken) throw new Error("GITHUB_PAT / GITHUB_TOKEN not configured on Vercel");

  const headers = {
    Authorization: `Bearer ${ghToken}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "ECA-Web-Uploader/1.0",
  };

  let relRes = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${RELEASE_TAG}`, { headers });
  if (relRes.status === 404) {
    relRes = await fetch(`https://api.github.com/repos/${repo}/releases`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ tag_name: RELEASE_TAG, name: "ECA PDFs & Media", draft: false, prerelease: false }),
    });
  }
  if (!relRes.ok) throw new Error(`GitHub Release error: ${relRes.status}`);
  const rel = await relRes.json();
  const uploadUrl = String(rel.upload_url || "").split("{")[0];

  for (const a of rel.assets || []) {
    if (a.name === assetName) {
      await fetch(`https://api.github.com/repos/${repo}/releases/assets/${a.id}`, {
        method: "DELETE",
        headers,
      }).catch(() => {});
    }
  }

  const up = await fetch(`${uploadUrl}?name=${encodeURIComponent(assetName)}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": contentType || "application/octet-stream" },
    body: new Uint8Array(buf),
  });
  if (!up.ok) {
    const txt = await up.text();
    throw new Error(`GitHub upload failed (${up.status}): ${txt.slice(0, 160)}`);
  }
  const uploaded = await up.json();
  return String(uploaded.browser_download_url || "");
}

export async function POST(req: NextRequest) {
  try {
    const ok = await verifyAdminRequest(req);
    if (!ok) {
      return NextResponse.json({ error: "Unauthorized admin request" }, { status: 401 });
    }

    const form = await req.formData();
    const file = form.get("file");
    const rawMode = String(form.get("storageMode") || "github").trim();
    const storageMode =
      rawMode === "private"
        ? "private"
        : rawMode === "supabase_public"
        ? "supabase_public"
        : "github";
    const rawName = String(form.get("fileName") || (file instanceof File ? file.name : "file.pdf"));

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "File is required" }, { status: 400 });
    }

    const extMatch = rawName.match(/(\.[a-zA-Z0-9]{1,6})$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : ".pdf";
    const isImage = file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(ext);
    const contentType =
      file.type || (isImage ? "image/jpeg" : ext === ".pdf" ? "application/pdf" : "application/octet-stream");

    const safeBase = rawName
      .replace(/(\.[a-zA-Z0-9]{1,6})$/, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .slice(0, 70);
    const finalName = `${safeBase || "ECA_File"}_${Date.now().toString().slice(-5)}${ext}`;
    const buf = Buffer.from(await file.arrayBuffer());

    // 1. GitHub Releases (0 MB Supabase Storage)
    if (storageMode === "github") {
      const url = await uploadToGithubRelease(buf, finalName, contentType);
      return NextResponse.json({ ok: true, storageMode: "github", url, fileName: finalName });
    }

    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
    }

    // 2. Supabase Public Storage (direct public URL for general PDFs / banners)
    if (storageMode === "supabase_public") {
      const { data: buckets } = await sb.storage.listBuckets();
      if (!Array.isArray(buckets) || !buckets.some((b) => b.name === PUBLIC_BUCKET)) {
        await sb.storage.createBucket(PUBLIC_BUCKET, {
          public: true,
          fileSizeLimit: 52428800,
        });
      }
      const folder = isImage ? "banners" : "uploads";
      const storagePath = `${folder}/${finalName}`;
      const { error: upErr } = await sb.storage.from(PUBLIC_BUCKET).upload(storagePath, buf, {
        contentType,
        upsert: true,
      });
      if (upErr) {
        return NextResponse.json({ error: `Supabase upload failed: ${upErr.message}` }, { status: 500 });
      }
      const { data: pub } = sb.storage.from(PUBLIC_BUCKET).getPublicUrl(storagePath);
      return NextResponse.json({
        ok: true,
        storageMode: "supabase_public",
        url: pub.publicUrl,
        fileName: finalName,
      });
    }

    // 3. Supabase Private Bucket (protected)
    const { data: buckets } = await sb.storage.listBuckets();
    if (!Array.isArray(buckets) || !buckets.some((b) => b.name === PRIVATE_BUCKET)) {
      await sb.storage.createBucket(PRIVATE_BUCKET, {
        public: false,
        fileSizeLimit: 52428800,
      });
    }
    const storagePath = `series/${finalName}`;
    const { error: upErr } = await sb.storage.from(PRIVATE_BUCKET).upload(storagePath, buf, {
      contentType,
      upsert: true,
    });
    if (upErr) {
      return NextResponse.json({ error: `Private storage upload failed: ${upErr.message}` }, { status: 500 });
    }
    return NextResponse.json({
      ok: true,
      storageMode: "private",
      url: `private://${PRIVATE_BUCKET}/${storagePath}`,
      fileName: finalName,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Upload failed" }, { status: 500 });
  }
}
