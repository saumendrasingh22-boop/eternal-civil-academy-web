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
    const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
    if (!webhookSecret) {
      return NextResponse.json(
        { error: "RAZORPAY_WEBHOOK_SECRET is not configured on server" },
        { status: 500 }
      );
    }

    const signature = (req.headers.get("x-razorpay-signature") || "").trim();
    if (!signature) {
      return NextResponse.json({ error: "Missing x-razorpay-signature header" }, { status: 400 });
    }

    // Must verify HMAC against exact raw body string before JSON.parse
    const rawBody = await req.text();
    const expected = crypto
      .createHmac("sha256", webhookSecret)
      .update(rawBody)
      .digest("hex");

    if (!safeHexEqual(expected, signature)) {
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 });
    }

    const payload = JSON.parse(rawBody);
    const event = String(payload?.event || "").trim();

    // Only process finalized paid/captured events
    if (event !== "payment.captured" && event !== "order.paid") {
      return NextResponse.json({ ok: true, ignored: event || "unknown_event" });
    }

    const paymentEntity = payload?.payload?.payment?.entity || null;
    const orderEntity = payload?.payload?.order?.entity || null;

    if (!paymentEntity || !paymentEntity.id) {
      return NextResponse.json({ ok: true, ignored: "no_payment_entity" });
    }
    if (event === "payment.captured" && paymentEntity.status && paymentEntity.status !== "captured") {
      return NextResponse.json({ ok: true, ignored: `status_${paymentEntity.status}` });
    }

    const paymentId = String(paymentEntity.id).trim();
    const orderId = String(paymentEntity.order_id || orderEntity?.id || "").trim();
    const amountPaise = Number(paymentEntity.amount || orderEntity?.amount_paid || orderEntity?.amount || 0);
    const priceInr = Math.max(0, Math.round(amountPaise / 100));

    // Merge notes from order entity and payment entity; fetch from Razorpay API if itemId or userId is missing
    let notes: Record<string, any> = {
      ...(orderEntity?.notes && typeof orderEntity.notes === "object" ? orderEntity.notes : {}),
      ...(paymentEntity?.notes && typeof paymentEntity.notes === "object" ? paymentEntity.notes : {}),
    };

    if ((!notes.itemId || !notes.userId) && orderId) {
      const remoteNotes = await fetchOrderNotesFromRazorpay(orderId);
      notes = { ...remoteNotes, ...notes };
    }

    const itemId = String(notes.itemId || "").trim();
    const itemType = String(notes.itemType || "test_series").trim();
    const itemTitle = String(notes.itemTitle || "ECA Test Series").trim();
    const userId = String(notes.userId || "").trim();
    const couponCode = normalizeCouponCode(notes.couponCode || "");

    const studentName = String(
      notes.studentName ||
        (couponCode ? `Razorpay (${couponCode})` : "Student")
    ).trim();
    const studentContact = String(
      notes.studentPhone ||
        notes.email ||
        paymentEntity.contact ||
        paymentEntity.email ||
        "Razorpay"
    ).trim();

    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json({ error: "Supabase admin not configured" }, { status: 500 });
    }

    // 1. Idempotent upi_orders insert (never duplicates even if /verify and /webhook both run)
    const { data: existingOrder, error: lookupErr } = await sb
      .from("upi_orders")
      .select("id")
      .eq("utr_number", paymentId)
      .limit(1);

    if (lookupErr) {
      return NextResponse.json({ error: lookupErr.message }, { status: 500 });
    }

    const alreadyRecorded = Array.isArray(existingOrder) && existingOrder.length > 0;
    if (!alreadyRecorded) {
      const { error: insertErr } = await sb.from("upi_orders").insert({
        student_name: studentName,
        student_contact: studentContact,
        item_type: itemType,
        item_id: itemId || orderId || "razorpay_item",
        amount_inr: priceInr,
        utr_number: paymentId,
        is_approved: true,
      });
      if (insertErr) {
        return NextResponse.json({ error: insertErr.message }, { status: 500 });
      }
    }

    // 2. Permanently unlock item inside student_sync:<userId> (idempotent — heals partial failures too)
    if (userId && itemId) {
      const rowKey = `student_sync:${userId}`;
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

      const { error: upsertErr } = await sb.from("site_cms_state").upsert(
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
      if (upsertErr) {
        return NextResponse.json({ error: upsertErr.message }, { status: 500 });
      }
    }

    // 3. Increment coupon usedCount only on first recording
    if (couponCode && !alreadyRecorded) {
      try {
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
      } catch {}
    }

    // 4. Pre-generate single-use Telegram batch invite if this is a paid batch
    if (itemType === "batch" && itemId && paymentId) {
      try {
        await getOrCreateBatchTelegramInvite(sb, {
          batchId: itemId,
          paymentId,
          studentName,
          studentContact,
        });
      } catch {}
    }

    return NextResponse.json({
      ok: true,
      event,
      paymentId,
      alreadyRecorded,
      unlocked: Boolean(userId && itemId),
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Webhook processing error" }, { status: 500 });
  }
}
