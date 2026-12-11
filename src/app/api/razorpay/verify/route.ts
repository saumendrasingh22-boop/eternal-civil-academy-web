import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export async function POST(req: NextRequest) {
  try {
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
    if (!keySecret) {
      return NextResponse.json({ error: "Razorpay secret not configured" }, { status: 500 });
    }

    const body = await req.json();
    const orderId = String(body?.razorpay_order_id || "").trim();
    const paymentId = String(body?.razorpay_payment_id || "").trim();
    const signature = String(body?.razorpay_signature || "").trim();
    const itemId = String(body?.itemId || "").trim();
    const itemType = String(body?.itemType || "test_series").trim();
    const itemTitle = String(body?.itemTitle || "ECA Test Series").trim();
    const priceInr = Number(body?.priceInr) || 0;
    const studentName = String(body?.studentName || "Student").trim();
    const studentContact = String(body?.studentContact || "").trim();

    if (!orderId || !paymentId || !signature) {
      return NextResponse.json({ error: "Incomplete Razorpay payment payload" }, { status: 400 });
    }

    // Strict HMAC-SHA256 verification
    const expected = crypto
      .createHmac("sha256", keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    if (expected !== signature) {
      return NextResponse.json({ error: "Payment signature verification failed" }, { status: 400 });
    }

    // Save verified order into Supabase payment_orders
    const sb = getSupabaseAdmin();
    if (sb) {
      await sb.from("payment_orders").insert({
        item_id: itemId,
        item_type: itemType,
        item_title: itemTitle,
        amount_inr: priceInr,
        student_name: studentName,
        student_contact: studentContact,
        utr_number: paymentId,
        status: "Approved",
        is_approved: true,
      });
    }

    return NextResponse.json({
      ok: true,
      verified: true,
      paymentId,
      orderId,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Verification error" }, { status: 500 });
  }
}
