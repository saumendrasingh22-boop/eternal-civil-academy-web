import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { normalizeCouponCode, type CouponCode } from "@/lib/couponsHelper";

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
    const couponCode = normalizeCouponCode(body?.couponCode || "");
    const studentName = String(body?.studentName || (couponCode ? `Razorpay (${couponCode})` : "Student")).trim();
    const studentContact = String(body?.studentContact || couponCode || "").trim();

    if (!orderId || !paymentId || !signature) {
      return NextResponse.json({ error: "Incomplete Razorpay payment payload" }, { status: 400 });
    }

    const expected = crypto
      .createHmac("sha256", keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    if (expected !== signature) {
      return NextResponse.json({ error: "Payment signature verification failed" }, { status: 400 });
    }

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

      // Increment coupon usedCount if a coupon was applied
      if (couponCode) {
        const { data } = await sb
          .from("site_cms_state")
          .select("state_value")
          .eq("state_key", "coupons_v1")
          .maybeSingle();
        if (Array.isArray(data?.state_value)) {
          const updated = (data.state_value as CouponCode[]).map((c) =>
            normalizeCouponCode(c.code) === couponCode
              ? { ...c, usedCount: (c.usedCount || 0) + 1 }
              : c
          );
          await sb.from("site_cms_state").upsert(
            { state_key: "coupons_v1", state_value: updated, updated_at: new Date().toISOString() },
            { onConflict: "state_key" }
          );
        }
      }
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
