import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { normalizeCouponCode, type CouponCode } from "@/lib/couponsHelper";
import { getOrCreateBatchTelegramInvite } from "@/lib/telegramBatchInvite";

export const dynamic = "force-dynamic";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

function safeHexEqual(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, "hex");
    const bb = Buffer.from(b, "hex");
    if (ba.length === 0 || ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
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

    if (!orderId || !paymentId || !signature) {
      return NextResponse.json({ error: "Incomplete Razorpay payment payload" }, { status: 400 });
    }

    const expected = crypto
      .createHmac("sha256", keySecret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    if (!safeHexEqual(expected, signature)) {
      return NextResponse.json({ error: "Payment signature verification failed" }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    let authedUser: any = null;
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (sb && token) {
      try {
        const { data } = await sb.auth.getUser(token);
        if (data?.user?.id) authedUser = data.user;
      } catch {}
    }

    const studentName = String(
      body?.studentName ||
        authedUser?.user_metadata?.full_name ||
        authedUser?.user_metadata?.name ||
        (couponCode ? `Razorpay (${couponCode})` : "Student")
    ).trim();
    const studentContact = String(
      body?.studentContact ||
        authedUser?.user_metadata?.phone ||
        authedUser?.email ||
        couponCode ||
        "Razorpay"
    ).trim();

    if (sb) {
      // Idempotency guard: prevent duplicate order rows / double coupon counts if webhook already processed this paymentId
      const { data: existingOrder } = await sb
        .from("upi_orders")
        .select("id")
        .eq("utr_number", paymentId)
        .limit(1);
      const alreadyRecorded = Array.isArray(existingOrder) && existingOrder.length > 0;

      if (!alreadyRecorded) {
        await sb.from("upi_orders").insert({
          student_name: studentName,
          student_contact: studentContact,
          item_type: itemType,
          item_id: itemId,
          amount_inr: priceInr,
          utr_number: paymentId,
          is_approved: true,
        });
      }

      // Permanently bind approved unlock inside student's cloud sync record (idempotent)
      if (authedUser?.id && itemId) {
        const rowKey = `student_sync:${authedUser.id}`;
        const { data: syncRow } = await sb
          .from("site_cms_state")
          .select("state_value")
          .eq("state_key", rowKey)
          .maybeSingle();
        const existingVal =
          syncRow?.state_value && typeof syncRow.state_value === "object" ? syncRow.state_value : {};
        const prevOrders = Array.isArray(existingVal.orders) ? existingVal.orders : [];
        const cloudOrder = {
          id: `ord-rzp-${paymentId}`,
          itemId,
          itemType,
          itemTitle,
          priceInr,
          studentName,
          studentContact,
          utrNumber: paymentId,
          status: "Approved",
          isApproved: true,
          submittedAt: new Date().toISOString(),
        };
        const nextOrders = [
          cloudOrder,
          ...prevOrders.filter((o: any) => o?.itemId !== itemId && o?.utrNumber !== paymentId),
        ];
        await sb.from("site_cms_state").upsert(
          {
            state_key: rowKey,
            state_value: {
              attempts: {},
              paused: {},
              savedQuestions: {},
              bookmarks: [],
              profile: {},
              ...existingVal,
              orders: nextOrders,
            },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "state_key" }
        );
      }

      // Increment coupon usedCount only once per paymentId
      if (couponCode && !alreadyRecorded) {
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

    let telegramInviteLink = "";
    if (sb && itemType === "batch" && itemId && paymentId) {
      try {
        const tgRes = await getOrCreateBatchTelegramInvite(sb, {
          batchId: itemId,
          paymentId,
          studentName,
          studentContact,
        });
        if (tgRes.ok && tgRes.inviteLink) {
          telegramInviteLink = tgRes.inviteLink;
        }
      } catch {}
    }

    return NextResponse.json({
      ok: true,
      verified: true,
      paymentId,
      orderId,
      ...(telegramInviteLink ? { telegramInviteLink } : {}),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Verification error" }, { status: 500 });
  }
}
