import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { TestSeriesProgram } from "@/lib/testSeriesProgramsTypes";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const STATE_KEY = "test_series_programs_v1";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) },
  });
}

async function verifyAdminBearer(req: NextRequest): Promise<boolean> {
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

async function resolveGithubReleasePdfUrl(targetUrl: string): Promise<string | null> {
  const m = targetUrl.match(
    /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/releases\/download\/([^/]+)\/([^?#]+)/i
  );
  if (!m) return targetUrl;

  const [, owner, repo, tag, rawFilename] = m;
  const filename = decodeURIComponent(rawFilename);

  try {
    const head = await fetch(targetUrl, { method: "HEAD", redirect: "follow", cache: "no-store" });
    if (head.ok) return targetUrl;
  } catch {}

  const ghToken = (process.env.GITHUB_PAT || process.env.GITHUB_TOKEN || "").trim();
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "ECA-PDF-Audit/1.0",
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

    let matched = assets.find((a) => String(a?.name || "") === filename);
    if (!matched) {
      const prefixMatch = filename.match(/^(.+_(?:Question_Paper|Solution_Hindi|Solution_English)_)[a-f0-9]+\.pdf$/i);
      if (prefixMatch) {
        const prefix = prefixMatch[1].toLowerCase();
        const candidates = assets
          .filter((a) => String(a?.name || "").toLowerCase().startsWith(prefix))
          .sort((a, b) =>
            String(b?.updated_at || b?.created_at || "").localeCompare(String(a?.updated_at || a?.created_at || ""))
          );
        if (candidates.length > 0) matched = candidates[0];
      }
    }
    if (!matched) return null;

    const dlUrl = String(matched.browser_download_url || "");
    if (dlUrl) {
      try {
        const h2 = await fetch(dlUrl, { method: "HEAD", redirect: "follow", cache: "no-store" });
        if (h2.ok) return dlUrl;
      } catch {}
    }

    if (ghToken && matched.id) {
      const assetRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/releases/assets/${matched.id}`,
        {
          headers: {
            Authorization: `Bearer ${ghToken}`,
            Accept: "application/octet-stream",
            "User-Agent": "ECA-PDF-Audit/1.0",
          },
          redirect: "manual",
          cache: "no-store",
        }
      );
      const signedLoc = assetRes.headers.get("location");
      if (signedLoc) return signedLoc;
    }
  } catch {}

  return null;
}

export async function GET(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminBearer(req);
    if (!isAdmin) {
      return NextResponse.json({ error: "Admin authentication required." }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const programId = (searchParams.get("programId") || "").trim();
    const testId = (searchParams.get("testId") || "").trim();
    const variant = (searchParams.get("variant") || "qEn").trim();

    if (!programId || !testId) {
      return NextResponse.json({ error: "Missing programId or testId." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json({ error: "Supabase admin client not configured." }, { status: 500 });
    }

    const { data, error } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", STATE_KEY)
      .maybeSingle();
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const programs: TestSeriesProgram[] = Array.isArray(data?.state_value) ? data.state_value : [];
    const program = programs.find((p) => p.id === programId || p.slug === programId);
    if (!program) {
      return NextResponse.json({ error: "Test Series not found." }, { status: 404 });
    }

    const test = (program.tests || []).find((t) => t.id === testId);
    if (!test) {
      return NextResponse.json({ error: "Test not found." }, { status: 404 });
    }

    let targetUrl = "";
    if (variant === "qEn") targetUrl = test.questionPdfEnUrl || "";
    else if (variant === "qHi") targetUrl = test.questionPdfHiUrl || "";
    else if (variant === "sHi") targetUrl = test.solutionPdfHiUrl || "";
    else if (variant === "sEn") targetUrl = test.solutionPdfEnUrl || "";

    if (!targetUrl) {
      return NextResponse.json({ error: "PDF URL not attached for this variant." }, { status: 404 });
    }

    let finalUrl = "";
    if (targetUrl.startsWith("private://")) {
      const withoutScheme = targetUrl.slice("private://".length);
      const slashIdx = withoutScheme.indexOf("/");
      const bucket = withoutScheme.slice(0, slashIdx);
      const filePath = withoutScheme.slice(slashIdx + 1);
      const { data: signed, error: signErr } = await sb.storage.from(bucket).createSignedUrl(filePath, 60);
      if (signErr || !signed?.signedUrl) {
        return NextResponse.json({ error: "Could not sign private PDF URL." }, { status: 404 });
      }
      finalUrl = signed.signedUrl;
    } else {
      const resolved = await resolveGithubReleasePdfUrl(targetUrl);
      if (!resolved) {
        return NextResponse.json(
          { error: "PDF file not found on GitHub Releases (try Rebuild PDFs)." },
          { status: 404 }
        );
      }
      finalUrl = resolved;
    }

    const upstream = await fetch(finalUrl, { redirect: "follow", cache: "no-store" });
    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { error: `Upstream PDF fetch failed (HTTP ${upstream.status}).` },
        { status: 502 }
      );
    }

    const headers = new Headers();
    headers.set("Content-Type", "application/pdf");
    headers.set("Cache-Control", "private, no-store");
    const cl = upstream.headers.get("content-length");
    if (cl) headers.set("Content-Length", cl);

    return new NextResponse(upstream.body, { status: 200, headers });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Audit proxy failed." }, { status: 500 });
  }
}
