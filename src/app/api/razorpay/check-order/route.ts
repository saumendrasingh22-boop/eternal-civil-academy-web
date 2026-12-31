import { NextRequest, NextResponse } from "next/server";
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

/**
 * Authenticated post-payment reconciliation endpoint.
 * Called automatically when a student returns from PhonePe/GPay/Paytm/Netbanking
 * or if the Razorpay JS handler was dropped by a mobile browser reload.
 * Verifies the order directly against Razorpay's API and immediately unlocks the item.
 */
export async function POST(req: NextRequest) {
  try {
    const keyId = (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "").trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
    if (!keyId || !keySecret) {
      return NextResponse.json({ error: "Razorpay not configured" }, { status: 503 });
    }

    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json({ error: "Supabase admin not configured" }, { status: 500 });
    }

    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: userRes, error: userErr } = await sb.auth.getUser(token);
    if (userErr || !userRes?.user?.id) {
      return NextResponse.json({ error: "Session expired" }, { status: 401 });
    }
    const authedUser = userRes.user;

    const body = await req.json();
    const orderId = String(body?.orderId || "").trim();
    if (!orderId || !orderId.startsWith("order_")) {
      return NextResponse.json({ error: "Invalid orderId" }, { status: 400 });
    }

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");

    // 1. Fetch authoritative Razorpay Order + Payments in parallel
    const [orderRes, paymentsRes] = await Promise.all([
      fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
        method: "GET",
        headers: { Authorization: `Basic ${auth}` },
        cache: "no-store",
      }),
      fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}/payments`, {
        method: "GET",
        headers: { Authorization: `Basic ${auth}` },
        cache: "no-store",
      }),
    ]);

    if (!orderRes.ok) {
      return NextResponse.json({ ok: false, unlocked: false, status: "order_lookup_failed" }, { status: 200 });
    }

    const order = await orderRes.json();
    const notes: Record<string, any> = order?.notes && typeof order.notes === "object" ? order.notes : {};

    // Strict ownership guard: student can only reconcile their own order
    const orderOwnerId = String(notes.userId || "").trim();
    if (orderOwnerId && orderOwnerId !== authedUser.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const paymentsJson = paymentsRes.ok ? await paymentsRes.json() : { items: [] };
    const items: any[] = Array.isArray(paymentsJson?.items) ? paymentsJson.items : [];

    // Prefer captured payment; fallback to authorized if order is marked paid
    const paidPayment =
      items.find((p) => String(p?.status || "").toLowerCase() === "captured") ||
      (String(order?.status || "").toLowerCase() === "paid"
        ? items.find((p) => String(p?.status || "").toLowerCase() === "authorized") || items[0]
        : null);

    if (!paidPayment || !paidPayment.id) {
      const latest = items[0] || null;
      return NextResponse.json({
        ok: true,
        unlocked: false,
        status: String(latest?.status || order?.status || "created"),
        errorDescription: String(latest?.error_description || latest?.error_reason || "").trim(),
      });
    }

    const paymentId = String(paidPayment.id).trim();
    const itemId = String(notes.itemId || body?.itemId || "").trim();
    const itemType = String(notes.itemType || body?.itemType || "test_series").trim();
    const itemTitle = String(notes.itemTitle || body?.itemTitle || "ECA Test Series").trim();
    const couponCode = normalizeCouponCode(notes.couponCode || body?.couponCode || "");
    const amountPaise = Number(paidPayment.amount || order.amount_paid || order.amount || 0);
    const priceInr = Math.max(0, Math.round(amountPaise / 100));

    const studentName = String(
      notes.studentName ||
        authedUser.user_metadata?.full_name ||
        authedUser.user_metadata?.name ||
        (couponCode ? `Razorpay (${couponCode})` : "Student")
    ).trim();
    const studentContact = String(
      notes.studentPhone ||
        notes.email ||
        authedUser.user_metadata?.phone ||
        authedUser.email ||
        paidPayment.contact ||
        paidPayment.email ||
        "Razorpay"
    ).trim();

    // 2. Idempotent upi_orders insert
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

    // 3. Permanently bind approved unlock inside student's cloud sync record (idempotent)
    if (authedUser.id && itemId) {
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

    // 4. Increment coupon usedCount once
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

    // 5. Generate Telegram batch invite if batch
    let telegramInviteLink = "";
    if (itemType === "batch" && itemId && paymentId) {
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
      unlocked: true,
      paymentId,
      orderId,
      itemId,
      itemType,
      itemTitle,
      priceInr,
      ...(telegramInviteLink ? { telegramInviteLink } : {}),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Order check error" }, { status: 500 });
  }
}
