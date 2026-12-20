import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isTestTimeReached, type TestSeriesProgram } from "@/lib/testSeriesProgramsTypes";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const STATE_KEY = "test_series_programs_v1";

// Short in-memory server caches so warm Lambda hits resolve in ~50-150ms instead of 3-6s
let _programsCache: { data: TestSeriesProgram[]; expiresAt: number } | null = null;
const _resolvedGhUrlCache = new Map<string, { url: string; expiresAt: number }>();

async function getCachedPrograms(sb: any, forceFresh = false): Promise<TestSeriesProgram[]> {
  if (!forceFresh && _programsCache && Date.now() < _programsCache.expiresAt) {
    return _programsCache.data;
  }
  const { data } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", STATE_KEY)
    .maybeSingle();
  const list: TestSeriesProgram[] = Array.isArray(data?.state_value) ? data.state_value : [];
  _programsCache = { data: list, expiresAt: Date.now() + 60_000 };
  return list;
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

async function isAdminToken(req: NextRequest): Promise<boolean> {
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

/**
 * Resolves a GitHub Release PDF URL cleanly for BOTH public and private repos,
 * AND auto-heals if an old filename was superseded by a newer rebuilt asset on the same release!
 * Always returns a direct CDN / signed S3 URL so Vercel's 4.5 MB limit & 10s timeout are NEVER hit.
 */
async function resolveGithubReleasePdfUrl(targetUrl: string): Promise<string | null> {
  const m = targetUrl.match(
    /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/releases\/download\/([^/]+)\/([^?#]+)/i
  );
  if (!m) return targetUrl;

  const cached = _resolvedGhUrlCache.get(targetUrl);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.url;
  }

  const [, owner, repo, tag, rawFilename] = m;
  const filename = decodeURIComponent(rawFilename);

  // Fast path: HEAD with redirect:"manual" (~120ms). Always return targetUrl (never HEAD-signed Location, which 403s on GET).
  try {
    const head = await fetch(targetUrl, { method: "HEAD", redirect: "manual", cache: "no-store" });
    if (head.status >= 200 && head.status < 400) {
      _resolvedGhUrlCache.set(targetUrl, { url: targetUrl, expiresAt: Date.now() + 300_000 });
      return targetUrl;
    }
  } catch {}

  // Fallback / Private Repo / Auto-Heal path via GitHub Releases API
  const ghToken = (process.env.GITHUB_PAT || process.env.GITHUB_TOKEN || "").trim();
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "ECA-PDF-Downloader/2.0",
  };
  if (ghToken) headers["Authorization"] = `Bearer ${ghToken}`;

  try {
    const relRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(tag)}`,
      { headers, cache: "no-store" }
    );
    if (!relRes.ok) return null;
    const relData = await relRes.json();
    const assets: any[] = Array.isArray(relData?.assets) ? relData.assets : [];

    // 1. Exact filename match
    let matched = assets.find((a) => String(a?.name || "") === filename);

    // 2. Auto-heal: if old random-hex filename was deleted/superseded, pick the newest asset with same prefix
    // Example: ECA-B2601_Question_Paper_a1b2c3d4.pdf -> prefix "ECA-B2601_Question_Paper_"
    if (!matched) {
      const prefixMatch = filename.match(/^(.+_(?:Question_Paper|Solution_Hindi|Solution_English)_)[a-f0-9]+\.pdf$/i);
      if (prefixMatch) {
        const prefix = prefixMatch[1].toLowerCase();
        const candidates = assets
          .filter((a) => String(a?.name || "").toLowerCase().startsWith(prefix))
          .sort((a, b) => String(b?.updated_at || b?.created_at || "").localeCompare(String(a?.updated_at || a?.created_at || "")));
        if (candidates.length > 0) {
          matched = candidates[0];
        }
      }
    }

    if (!matched) return null;

    // If public browser_download_url works, return dlUrl directly (never HEAD-signed Location)
    const dlUrl = String(matched.browser_download_url || "");
    if (dlUrl && dlUrl !== targetUrl) {
      try {
        const h2 = await fetch(dlUrl, { method: "HEAD", redirect: "manual", cache: "no-store" });
        if (h2.status >= 200 && h2.status < 400) {
          _resolvedGhUrlCache.set(targetUrl, { url: dlUrl, expiresAt: Date.now() + 300_000 });
          return dlUrl;
        }
      } catch {}
    }

    // Private repo: ask GitHub API for a temporary signed S3 redirect URL (works in any student browser!)
    if (ghToken && matched.id) {
      const assetRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/releases/assets/${matched.id}`,
        {
          headers: {
            Authorization: `Bearer ${ghToken}`,
            Accept: "application/octet-stream",
            "User-Agent": "ECA-PDF-Downloader/2.0",
          },
          redirect: "manual",
          cache: "no-store",
        }
      );
      const signedLoc = assetRes.headers.get("location");
      if (signedLoc) {
        _resolvedGhUrlCache.set(targetUrl, { url: signedLoc, expiresAt: Date.now() + 45_000 });
        return signedLoc;
      }
    }
  } catch {}

  return null;
}

async function verifyRazorpayPaymentLive(paymentId: string): Promise<{ ok: boolean; amountInr: number }> {
  const keyId = (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  if (!keyId || !keySecret || !paymentId.startsWith("pay_")) return { ok: false, amountInr: 0 };
  try {
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const r = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Basic ${auth}` },
      cache: "no-store",
    });
    if (!r.ok) return { ok: false, amountInr: 0 };
    const p = await r.json();
    const st = String(p?.status || "").toLowerCase();
    if (st === "captured" || st === "authorized") {
      return { ok: true, amountInr: Math.round((Number(p?.amount) || 0) / 100) };
    }
  } catch {}
  return { ok: false, amountInr: 0 };
}

async function streamUrlThroughVercel(
  url: string,
  fallbackContentType: string,
  disposition?: string,
  cacheControl = "private, no-store"
): Promise<Response | null> {
  try {
    const up = await fetch(url, {
      redirect: "follow",
      cache: "no-store",
      headers: { "User-Agent": "ECA-Media-Stream/2.0" },
    });
    if (!up.ok || !up.body) return null;
    const headers = new Headers();
    headers.set("Content-Type", up.headers.get("content-type") || fallbackContentType);
    const cl = up.headers.get("content-length");
    if (cl) headers.set("Content-Length", cl);
    if (disposition) headers.set("Content-Disposition", disposition);
    headers.set("Cache-Control", cacheControl);
    return new Response(up.body, { status: 200, headers });
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const programId = (sp.get("programId") || "").trim();
    const testId = (sp.get("testId") || "").trim();
    const variant = (sp.get("variant") || "qEn").trim();
    const utr = (sp.get("utr") || "").trim();
    const rawDirectUrl = (sp.get("url") || "").trim();
    const responseMode = (sp.get("mode") || "").trim().toLowerCase();

    // Public Banner Image Resolver (handles Private GitHub Release banners via signed S3 redirect)
    if (variant === "banner" || variant === "media") {
      let bannerTarget = "";
      const expectedRepo = (process.env.GITHUB_REPO || "saumendrasingh22-boop/eternal-civil-academy-web").trim().toLowerCase();
      if (
        rawDirectUrl &&
        rawDirectUrl.toLowerCase().startsWith(`https://github.com/${expectedRepo}/releases/download/`)
      ) {
        bannerTarget = rawDirectUrl;
      } else if (programId) {
        const sbBanner = getSupabaseAdmin();
        if (sbBanner) {
          const { data: bData } = await sbBanner
            .from("site_cms_state")
            .select("state_value")
            .eq("state_key", STATE_KEY)
            .maybeSingle();
          const progs: TestSeriesProgram[] = Array.isArray(bData?.state_value) ? bData.state_value : [];
          const p = progs.find((x) => x.id === programId || x.slug === programId);
          bannerTarget = String(p?.bannerUrl || "").trim();
        }
      }
      if (!bannerTarget) {
        return NextResponse.json({ error: "Banner not found" }, { status: 404 });
      }
      const resolvedBanner = await resolveGithubReleasePdfUrl(bannerTarget);
      if (!resolvedBanner) {
        return NextResponse.json({ error: "Banner image could not be loaded from GitHub Releases" }, { status: 404 });
      }
      const isPdfMedia = /\.pdf(?:\?|$)/i.test(bannerTarget);
      const streamedBanner = await streamUrlThroughVercel(
        resolvedBanner,
        isPdfMedia ? "application/pdf" : "image/jpeg",
        isPdfMedia ? 'inline; filename="ECA_Document.pdf"' : undefined,
        "public, max-age=300"
      );
      if (streamedBanner) return streamedBanner;
      const bRes = NextResponse.redirect(resolvedBanner, 302);
      bRes.headers.set("Cache-Control", "public, max-age=300");
      return bRes;
    }

    if (!programId) {
      return NextResponse.json({ error: "Missing programId" }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    if (!sb) return NextResponse.json({ error: "Database unavailable" }, { status: 500 });

    let programs = await getCachedPrograms(sb, false);
    let program = programs.find((p) => p.id === programId || p.slug === programId);
    if (!program || (testId && !(program.tests || []).some((t) => t.id === testId))) {
      programs = await getCachedPrograms(sb, true);
      program = programs.find((p) => p.id === programId || p.slug === programId);
    }
    if (!program) {
      return NextResponse.json({ error: "Test series not found" }, { status: 404 });
    }

    let targetUrl = "";
    let downloadName = `ECA_${program.slug}_${variant}.pdf`;

    if (variant === "schedule") {
      targetUrl = program.schedulePdfUrl || "";
      downloadName = `ECA_${program.slug}_Schedule.pdf`;
    } else {
      const test = (program.tests || []).find((t) => t.id === testId);
      if (!test) return NextResponse.json({ error: "Test not found" }, { status: 404 });

      const admin = await isAdminToken(req);

      if (!admin) {
        if (!isTestTimeReached(test, Date.now())) {
          return NextResponse.json(
            { error: "This test is scheduled for a future date and has not opened yet." },
            { status: 403 }
          );
        }

        const freeOpen = Boolean(test.isDemoFree || test.manualOverride === "force_unlocked" || Number(program.priceInr) <= 0);
        if (!freeOpen) {
          let paidVerified = false;
          if (utr && /^[A-Za-z0-9_.:-]{4,120}$/.test(utr)) {
            const { data: ord } = await sb
              .from("upi_orders")
              .select("id, item_id, utr_number, is_approved")
              .eq("utr_number", utr)
              .limit(5);
            const matchedApproved = Array.isArray(ord)
              ? ord.find(
                  (row: any) =>
                    row?.is_approved === true &&
                    (!row?.item_id || String(row.item_id) === String(program.id))
                )
              : null;
            const belongsToOtherProgram = Array.isArray(ord)
              ? ord.some(
                  (row: any) =>
                    row?.item_id && String(row.item_id) !== String(program.id)
                )
              : false;
            if (matchedApproved) {
              paidVerified = true;
            }
            if (!paidVerified && !belongsToOtherProgram && utr.startsWith("pay_")) {
              const live = await verifyRazorpayPaymentLive(utr);
              if (live.ok) {
                paidVerified = true;
                await sb.from("upi_orders").insert({
                  student_name: "Razorpay Verified",
                  student_contact: "Razorpay",
                  item_type: "test_series",
                  item_id: program.id,
                  amount_inr: live.amountInr || program.priceInr || 0,
                  utr_number: utr,
                  is_approved: true,
                });
              }
            }
            if (!paidVerified && utr.startsWith("COUPON_")) {
              const codePart = utr.split("_")[1] || "";
              if (codePart) {
                const { data: cData } = await sb
                  .from("site_cms_state")
                  .select("state_value")
                  .eq("state_key", "coupons_v1")
                  .maybeSingle();
                const list = Array.isArray(cData?.state_value) ? cData.state_value : [];
                const matchedCoupon = list.find(
                  (c: any) => String(c?.code || "").trim().toUpperCase() === codePart.toUpperCase()
                );
                if (matchedCoupon) {
                  paidVerified = true;
                  await sb.from("upi_orders").insert({
                    student_name: `Coupon (${codePart})`,
                    student_contact: codePart,
                    item_type: "test_series",
                    item_id: program.id,
                    amount_inr: 0,
                    utr_number: utr,
                    is_approved: true,
                  });
                }
              }
            }
            if (!paidVerified && utr.startsWith("FREE_GRANT_")) {
              const { data: gData } = await sb
                .from("site_cms_state")
                .select("state_value")
                .eq("state_key", "direct_free_grants_v1")
                .maybeSingle();
              const gList = Array.isArray(gData?.state_value) ? gData.state_value : [];
              const matchedGrant = gList.find(
                (g: any) =>
                  g?.isActive !== false &&
                  String(g?.paymentRef || "").trim() === utr &&
                  (!g?.itemId || String(g.itemId) === String(program.id))
              );
              if (matchedGrant) {
                paidVerified = true;
              }
            }
          }
          if (!paidVerified) {
            return NextResponse.json(
              {
                error: "Locked test. Please complete payment to unlock this Test Series.",
                debug: {
                  hasUtr: Boolean(utr),
                  utrPrefix: utr.slice(0, 8),
                  priceInr: program.priceInr,
                },
              },
              { status: 403 }
            );
          }
        }
      }

      if (variant === "qEn") targetUrl = test.questionPdfEnUrl || "";
      else if (variant === "qHi") targetUrl = test.questionPdfHiUrl || "";
      else if (variant === "sEn") targetUrl = test.solutionPdfEnUrl || "";
      else if (variant === "sHi") targetUrl = test.solutionPdfHiUrl || "";
      downloadName = `ECA_${program.slug}_Test${test.testNumber}_${variant}.pdf`;
    }

    if (!targetUrl) {
      return NextResponse.json({ error: "PDF not uploaded yet for this test." }, { status: 404 });
    }

    // Private Supabase Storage file via 60s signed download URL
    if (targetUrl.startsWith("private://")) {
      const withoutScheme = targetUrl.slice("private://".length);
      const slashIdx = withoutScheme.indexOf("/");
      const bucket = withoutScheme.slice(0, slashIdx);
      const filePath = withoutScheme.slice(slashIdx + 1);
      const { data: signed, error } = await sb.storage
        .from(bucket)
        .createSignedUrl(filePath, 60, { download: downloadName });
      if (error || !signed?.signedUrl) {
        return NextResponse.json({ error: "Private PDF could not be fetched." }, { status: 404 });
      }
      if (responseMode === "json") {
        return NextResponse.json(
          { ok: true, downloadUrl: signed.signedUrl, filename: downloadName },
          { headers: { "Cache-Control": "private, no-store" } }
        );
      }
      const res = NextResponse.redirect(signed.signedUrl, 302);
      res.headers.set("Cache-Control", "private, no-store");
      return res;
    }

    // Resolve GitHub Release PDF (supports Public, Private via signed S3 URL, AND auto-heals superseded filenames!)
    const resolvedUrl = await resolveGithubReleasePdfUrl(targetUrl);
    if (!resolvedUrl) {
      return NextResponse.json(
        {
          error:
            "PDF file was not found on GitHub Releases. Please click 'Rebuild PDFs' once for this test in Admin Panel (takes ~60s).",
        },
        { status: 404 }
      );
    }

    if (responseMode === "json") {
      return NextResponse.json(
        { ok: true, downloadUrl: resolvedUrl, filename: downloadName },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    // Proxy-stream PDFs <= 4.2 MB directly from eternalcivilacademy.com so Indian mobile networks
    // (Jio/Airtel 5G+ IPv6 where github.com can return ERR_ADDRESS_UNREACHABLE) NEVER touch github.com!
    // Automatically falls back to 302 redirect only for rare oversized (> 4.2 MB) files.
    const MAX_PROXY_BYTES = 4_200_000;
    try {
      const upstream = await fetch(resolvedUrl, {
        headers: { "User-Agent": "ECA-PDF-Downloader/2.0" },
        redirect: "follow",
        cache: "no-store",
      });
      if (upstream.ok && upstream.body) {
        const lenHeader = Number(upstream.headers.get("content-length") || "0");
        if (lenHeader > 0 && lenHeader <= MAX_PROXY_BYTES) {
          const safeFilename = downloadName.replace(/[^A-Za-z0-9._-]/g, "_");
          return new NextResponse(upstream.body, {
            status: 200,
            headers: {
              "Content-Type": "application/pdf",
              "Content-Disposition": `attachment; filename="${safeFilename}"`,
              "Content-Length": String(lenHeader),
              "Cache-Control": "private, no-store",
              "X-Content-Type-Options": "nosniff",
            },
          });
        }
        try {
          await upstream.body.cancel();
        } catch {}
      }
    } catch {}

    // Fallback 302 redirect for rare oversized (> 4.2 MB) files or unexpected upstream stream errors
    const res = NextResponse.redirect(resolvedUrl, 302);
    res.headers.set("Cache-Control", "private, no-store");
    return res;
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Download failed" }, { status: 500 });
  }
}
