import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  evaluateCoupon,
  normalizeCouponCode,
  type CouponCode,
} from "@/lib/couponsHelper";
import { getOrCreateBatchTelegramInvite } from "@/lib/telegramBatchInvite";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const COUPONS_KEY = "coupons_v1";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) },
  });
}

async function isAdmin(req: NextRequest): Promise<boolean> {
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

async function loadCoupons(): Promise<CouponCode[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", COUPONS_KEY)
    .maybeSingle();
  return Array.isArray(data?.state_value) ? (data.state_value as CouponCode[]) : [];
}

async function saveCoupons(coupons: CouponCode[]): Promise<string | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return "Supabase not configured";
  const { error } = await sb.from("site_cms_state").upsert(
    { state_key: COUPONS_KEY, state_value: coupons, updated_at: new Date().toISOString() },
    { onConflict: "state_key" }
  );
  return error ? error.message : null;
}

export async function GET(req: NextRequest) {
  try {
    const ok = await isAdmin(req);
    if (!ok) return NextResponse.json({ error: "Unauthorized admin request" }, { status: 401 });
    const coupons = await loadCoupons();
    return NextResponse.json({ ok: true, coupons });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Failed to load coupons" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body?.action || "");

    // Public: validate coupon for a specific itemId & price
    if (action === "validate") {
      const code = String(body?.code || "");
      const itemId = String(body?.itemId || "").trim();
      const priceInr = Number(body?.priceInr) || 0;
      const coupons = await loadCoupons();
      const result = evaluateCoupon(coupons, code, itemId, priceInr);
      return NextResponse.json({
        ok: true,
        valid: result.valid,
        error: result.error,
        code: result.coupon?.code || normalizeCouponCode(code),
        originalPrice: result.originalPrice,
        discountAmount: result.discountAmount,
        finalPrice: result.finalPrice,
        isFree: result.isFree,
        label: result.label,
      });
    }

    // Public: redeem 100% free coupon (finalPrice === 0) without Razorpay
    if (action === "redeem_free") {
      const code = String(body?.code || "");
      const itemId = String(body?.itemId || "").trim();
      const itemType = String(body?.itemType || "test_series").trim();
      const itemTitle = String(body?.itemTitle || "ECA Test Series").trim();
      const priceInr = Number(body?.priceInr) || 0;

      const coupons = await loadCoupons();
      const result = evaluateCoupon(coupons, code, itemId, priceInr);
      if (!result.valid || !result.coupon) {
        return NextResponse.json({ error: result.error || "Invalid coupon code" }, { status: 400 });
      }
      if (!result.isFree || result.finalPrice > 0) {
        return NextResponse.json(
          { error: "This coupon provides a partial discount, not 100% free unlock." },
          { status: 400 }
        );
      }

      const couponRef = `COUPON_${result.coupon.code}_${Date.now().toString(36).toUpperCase()}`;

      // Increment usage count
      const nextCoupons = coupons.map((c) =>
        c.id === result.coupon!.id ? { ...c, usedCount: (c.usedCount || 0) + 1 } : c
      );
      await saveCoupons(nextCoupons);

      // Record approved order in Supabase upi_orders & bind to student's cloud sync record
      const sb = getSupabaseAdmin();
      let authedUser: any = null;
      const authHeader = req.headers.get("authorization") || "";
      const bearerToken = authHeader.replace(/^Bearer\s+/i, "").trim();
      if (sb && bearerToken) {
        try {
          const { data: uData } = await sb.auth.getUser(bearerToken);
          if (uData?.user?.id) authedUser = uData.user;
        } catch {}
      }

      const studentName = String(
        body?.studentName ||
          authedUser?.user_metadata?.full_name ||
          authedUser?.user_metadata?.name ||
          `Coupon (${result.coupon.code})`
      ).trim();
      const studentContact = String(
        body?.studentContact ||
          authedUser?.user_metadata?.phone ||
          authedUser?.email ||
          result.coupon.code
      ).trim();

      let telegramInviteLink = "";
      if (sb) {
        await sb.from("upi_orders").insert({
          student_name: studentName,
          student_contact: studentContact,
          item_type: itemType,
          item_id: itemId,
          amount_inr: 0,
          utr_number: couponRef,
          is_approved: true,
        });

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
            id: `ord-cpn-${Date.now()}`,
            itemId,
            itemType,
            itemTitle,
            priceInr: 0,
            studentName,
            studentContact,
            utrNumber: couponRef,
            status: "Approved",
            isApproved: true,
            submittedAt: new Date().toISOString(),
          };
          const nextOrders = [cloudOrder, ...prevOrders.filter((o: any) => o?.itemId !== itemId)];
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

        if (itemType === "batch" && itemId) {
          try {
            const tgRes = await getOrCreateBatchTelegramInvite(sb, {
              batchId: itemId,
              paymentId: couponRef,
              studentName,
              studentContact,
            });
            if (tgRes.ok && tgRes.inviteLink) telegramInviteLink = tgRes.inviteLink;
          } catch {}
        }
      }

      return NextResponse.json({
        ok: true,
        unlocked: true,
        paymentId: couponRef,
        code: result.coupon.code,
        ...(telegramInviteLink ? { telegramInviteLink } : {}),
      });
    }

    // Admin actions below
    const ok = await isAdmin(req);
    if (!ok) return NextResponse.json({ error: "Unauthorized admin request" }, { status: 401 });

    const coupons = await loadCoupons();

    if (action === "save_coupon") {
      const raw = body?.coupon || {};
      const code = normalizeCouponCode(raw.code);
      if (!code || code.length < 3) {
        return NextResponse.json({ error: "Coupon code must be at least 3 characters." }, { status: 400 });
      }
      const discountType = raw.discountType === "flat" ? "flat" : "percent";
      const discountValue = Number(raw.discountValue) || 0;
      if (discountValue <= 0 || (discountType === "percent" && discountValue > 100)) {
        return NextResponse.json({ error: "Enter a valid discount value (1–100% or ₹1+)." }, { status: 400 });
      }
      const scopeType = raw.scopeType === "specific" ? "specific" : "all";
      const applicableItemIds = Array.isArray(raw.applicableItemIds)
        ? raw.applicableItemIds.map((x: any) => String(x).trim()).filter(Boolean)
        : [];
      if (scopeType === "specific" && applicableItemIds.length === 0) {
        return NextResponse.json(
          { error: "Select at least one Test Series or Batch when using 'Selected Test Series & Batches Only'." },
          { status: 400 }
        );
      }

      const existingIdx = coupons.findIndex((c) => c.id === raw.id || normalizeCouponCode(c.code) === code);
      const saved: CouponCode = {
        id: existingIdx >= 0 ? coupons[existingIdx].id : `cpn-${Date.now().toString(36)}`,
        code,
        discountType,
        discountValue,
        scopeType,
        applicableItemIds,
        maxUses: Math.max(0, Math.round(Number(raw.maxUses) || 0)),
        usedCount: existingIdx >= 0 ? coupons[existingIdx].usedCount || 0 : 0,
        expiresAt: raw.expiresAt ? String(raw.expiresAt).trim() : "",
        isActive: raw.isActive !== false,
        createdAt: existingIdx >= 0 ? coupons[existingIdx].createdAt : new Date().toISOString(),
      };

      const nextCoupons =
        existingIdx >= 0
          ? coupons.map((c, idx) => (idx === existingIdx ? saved : c))
          : [saved, ...coupons];
      const err = await saveCoupons(nextCoupons);
      if (err) return NextResponse.json({ error: err }, { status: 500 });
      return NextResponse.json({ ok: true, coupon: saved, coupons: nextCoupons });
    }

    if (action === "toggle_coupon") {
      const id = String(body?.id || "");
      const nextCoupons = coupons.map((c) => (c.id === id ? { ...c, isActive: !c.isActive } : c));
      const err = await saveCoupons(nextCoupons);
      if (err) return NextResponse.json({ error: err }, { status: 500 });
      return NextResponse.json({ ok: true, coupons: nextCoupons });
    }

    if (action === "delete_coupon") {
      const id = String(body?.id || "");
      const nextCoupons = coupons.filter((c) => c.id !== id);
      const err = await saveCoupons(nextCoupons);
      if (err) return NextResponse.json({ error: err }, { status: 500 });
      return NextResponse.json({ ok: true, coupons: nextCoupons });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Server error" }, { status: 500 });
  }
}
