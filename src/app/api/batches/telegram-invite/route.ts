import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getOrCreateBatchTelegramInvite } from "@/lib/telegramBatchInvite";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) },
  });
}

async function verifyRazorpayPaymentLive(paymentId: string): Promise<boolean> {
  const keyId = (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  if (!keyId || !keySecret || !paymentId.startsWith("pay_")) return false;
  try {
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const r = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Basic ${auth}` },
      cache: "no-store",
    });
    if (!r.ok) return false;
    const d = await r.json();
    const st = String(d?.status || "").toLowerCase();
    return st === "captured" || st === "authorized";
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  try {
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json({ error: "Database not configured" }, { status: 500 });
    }

    const body = await req.json();
    const batchId = String(body?.batchId || "").trim();
    let utr = String(body?.utr || "").trim();

    if (!batchId) {
      return NextResponse.json({ error: "batchId is required" }, { status: 400 });
    }

    let verified = false;
    let studentName = "Student";
    let studentContact = "";

    // 1. Check approved order in upi_orders by UTR/Payment ID
    if (utr) {
      const { data: orderRow } = await sb
        .from("upi_orders")
        .select("student_name, student_contact, is_approved, utr_number")
        .eq("item_id", batchId)
        .eq("item_type", "batch")
        .eq("utr_number", utr)
        .eq("is_approved", true)
        .limit(1)
        .maybeSingle();

      if (orderRow?.is_approved) {
        verified = true;
        studentName = String(orderRow.student_name || "Student");
        studentContact = String(orderRow.student_contact || "");
      } else if (utr.startsWith("pay_")) {
        verified = await verifyRazorpayPaymentLive(utr);
      }
    }

    // 2. Also check logged-in student's cloud sync record if not yet verified
    if (!verified) {
      const authHeader = req.headers.get("authorization") || "";
      const token = authHeader.replace(/^Bearer\s+/i, "").trim();
      if (token) {
        try {
          const { data: uData } = await sb.auth.getUser(token);
          if (uData?.user?.id) {
            const { data: syncRow } = await sb
              .from("site_cms_state")
              .select("state_value")
              .eq("state_key", `student_sync:${uData.user.id}`)
              .maybeSingle();
            const orders = Array.isArray((syncRow?.state_value as any)?.orders)
              ? (syncRow?.state_value as any).orders
              : [];
            const matched = orders.find(
              (o: any) =>
                o?.itemId === batchId &&
                (o?.isApproved === true || String(o?.status || "").toLowerCase() === "approved")
            );
            if (matched) {
              verified = true;
              utr = String(matched.utrNumber || utr || `user-${uData.user.id}`).trim();
              studentName = String(
                matched.studentName ||
                  uData.user.user_metadata?.full_name ||
                  uData.user.user_metadata?.name ||
                  "Student"
              );
              studentContact = String(matched.studentContact || uData.user.email || "");
            }
          }
        } catch {}
      }
    }

    if (!verified || !utr) {
      return NextResponse.json(
        { error: "Batch payment not verified yet. Please complete payment first." },
        { status: 403 }
      );
    }

    const res = await getOrCreateBatchTelegramInvite(sb, {
      batchId,
      paymentId: utr,
      studentName,
      studentContact,
    });

    if (!res.ok || !res.inviteLink) {
      return NextResponse.json(
        { error: res.reason || "Could not generate private Telegram invite link" },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        inviteLink: res.inviteLink,
        invites: res.invites || [{ label: "Join Private Channel", inviteLink: res.inviteLink }],
        memberLimit: 1,
        alreadyIssued: Boolean(res.alreadyIssued),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message || "Failed to generate invite link" },
      { status: 500 }
    );
  }
}
