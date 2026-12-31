import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { normalizeCouponCode, type CouponCode } from "@/lib/couponsHelper";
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

async function fetchOrderNotesFromRazorpay(orderId: string): Promise<Record<string, any>> {
  const keyId = (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  if (!keyId || !keySecret || !orderId) return {};
  try {
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
      method: "GET",
      headers: { Authorization: `Basic ${auth}` },
      cache: "no-store",
    });
    if (!res.ok) return {};
    const order = await res.json();
    return order?.notes && typeof order.notes === "object" ? order.notes : {};
  } catch {
    return {};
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

    // Fallback: if mobile UPI/Netbanking app switch momentarily dropped the browser JWT,
    // recover the authoritative userId/student metadata from Razorpay's server-side Order notes.
    let orderNotes: Record<string, any> = {};
    let resolvedUserId = String(authedUser?.id || "").trim();
    if (!resolvedUserId && orderId) {
      orderNotes = await fetchOrderNotesFromRazorpay(orderId);
      resolvedUserId = String(orderNotes?.userId || "").trim();
    }

    const resolvedItemId = itemId || String(orderNotes?.itemId || "").trim();
    const resolvedItemType = itemType || String(orderNotes?.itemType || "test_series").trim();
    const resolvedItemTitle = itemTitle || String(orderNotes?.itemTitle || "ECA Test Series").trim();

    const studentName = String(
      body?.studentName ||
        authedUser?.user_metadata?.full_name ||
        authedUser?.user_metadata?.name ||
        orderNotes?.studentName ||
        (couponCode ? `Razorpay (${couponCode})` : "Student")
    ).trim();
    const studentContact = String(
      body?.studentContact ||
        authedUser?.user_metadata?.phone ||
        authedUser?.email ||
        orderNotes?.studentPhone ||
        orderNotes?.email ||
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
          item_type: resolvedItemType,
          item_id: resolvedItemId,
          amount_inr: priceInr,
          utr_number: paymentId,
          is_approved: true,
        });
      }

      // Permanently bind approved unlock inside student's cloud sync record (idempotent)
      if (resolvedUserId && resolvedItemId) {
        const rowKey = `student_sync:${resolvedUserId}`;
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
          itemId: resolvedItemId,
          itemType: resolvedItemType,
          itemTitle: resolvedItemTitle,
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
          ...prevOrders.filter((o: any) => o?.itemId !== resolvedItemId && o?.utrNumber !== paymentId),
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
    if (sb && resolvedItemType === "batch" && resolvedItemId && paymentId) {
      try {
        const tgRes = await getOrCreateBatchTelegramInvite(sb, {
          batchId: resolvedItemId,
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
      cloudSynced: Boolean(resolvedUserId && resolvedItemId),
      ...(telegramInviteLink ? { telegramInviteLink } : {}),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Verification error" }, { status: 500 });
  }
}
