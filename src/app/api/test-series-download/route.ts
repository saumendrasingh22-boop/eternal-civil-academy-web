import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isTestTimeReached, type TestSeriesProgram } from "@/lib/testSeriesProgramsTypes";

export const dynamic = "force-dynamic";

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

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const programId = (sp.get("programId") || "").trim();
    const testId = (sp.get("testId") || "").trim();
    const variant = (sp.get("variant") || "qEn").trim();
    const utr = (sp.get("utr") || "").trim();

    if (!programId) {
      return NextResponse.json({ error: "Missing programId" }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    if (!sb) return NextResponse.json({ error: "Database unavailable" }, { status: 500 });

    const { data } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", STATE_KEY)
      .maybeSingle();
    const programs: TestSeriesProgram[] = Array.isArray(data?.state_value) ? data.state_value : [];
    const program = programs.find((p) => p.id === programId || p.slug === programId);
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
        // 1. Enforce exact scheduled date/time lock
        if (!isTestTimeReached(test, Date.now())) {
          return NextResponse.json(
            { error: "This test is scheduled for a future date and has not opened yet." },
            { status: 403 }
          );
        }

        // 2. Enforce Demo vs Paid lock
        const freeOpen = test.isDemoFree || test.manualOverride === "force_unlocked";
        if (!freeOpen) {
          let paidVerified = false;
          if (/^(\d{12}|pay_[A-Za-z0-9]+)$/.test(utr)) {
            const { data: ord } = await sb
              .from("payment_orders")
              .select("id, item_id, utr_number")
              .eq("utr_number", utr)
              .limit(1);
            if (Array.isArray(ord) && ord.length > 0) {
              paidVerified = true;
            }
          }
          if (!paidVerified) {
            return NextResponse.json(
              { error: "Locked test. Please complete payment to unlock this Test Series." },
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

    // Serve Private Supabase Storage file securely
    if (targetUrl.startsWith("private://")) {
      const withoutScheme = targetUrl.slice("private://".length);
      const slashIdx = withoutScheme.indexOf("/");
      const bucket = withoutScheme.slice(0, slashIdx);
      const filePath = withoutScheme.slice(slashIdx + 1);
      const { data: blob, error } = await sb.storage.from(bucket).download(filePath);
      if (error || !blob) {
        return NextResponse.json({ error: "Private PDF could not be fetched." }, { status: 404 });
      }
      const arr = await blob.arrayBuffer();
      return new NextResponse(arr, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${downloadName}"`,
          "Cache-Control": "private, no-store",
        },
      });
    }

    // Serve GitHub / external PDF via clean proxy download
    const upstream = await fetch(targetUrl, { cache: "no-store" });
    if (!upstream.ok) {
      return NextResponse.json({ error: "Upstream PDF not available" }, { status: 502 });
    }
    const arr = await upstream.arrayBuffer();
    return new NextResponse(arr, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${downloadName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Download failed" }, { status: 500 });
  }
}
