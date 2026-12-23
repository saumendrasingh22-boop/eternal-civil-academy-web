import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { evaluateCoupon, type CouponCode } from "@/lib/couponsHelper";
import { PREMIUM_BOOK_COVERS } from "@/lib/siteData";

export const dynamic = "force-dynamic";

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) },
  });
}

async function resolveServerItemPrice(sb: any, itemId: string, itemType: string): Promise<number | null> {
  if (!sb || !itemId) return null;

  if (itemType === "test_series") {
    const { data } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", "test_series_programs_v1")
      .maybeSingle();
    const list = Array.isArray(data?.state_value) ? data.state_value : [];
    const match = list.find((p: any) => p?.id === itemId || p?.slug === itemId);
    if (match && Number.isFinite(Number(match.priceInr))) {
      return Math.max(0, Math.round(Number(match.priceInr)));
    }
  }

  if (itemType === "batch") {
    const { data } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", "batches_programs_v1")
      .maybeSingle();
    const list = Array.isArray(data?.state_value) ? data.state_value : [];
    const match = list.find((b: any) => b?.id === itemId || b?.slug === itemId);
    if (match && Number.isFinite(Number(match.priceInr))) {
      return Math.max(0, Math.round(Number(match.priceInr)));
    }
  }

  if (itemType === "premium_notes") {
    const { data } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", "premium_books")
      .maybeSingle();
    const list = Array.isArray(data?.state_value) ? data.state_value : PREMIUM_BOOK_COVERS;
    const match = list.find((bk: any) => bk?.id === itemId || bk?.slug === itemId);
    if (match && Number.isFinite(Number(match.priceInr))) {
      return Math.max(0, Math.round(Number(match.priceInr)));
    }
  }

  return null;
}

export async function POST(req: NextRequest) {
  try {
    const keyId = (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "").trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();

    if (!keyId || !keySecret) {
      return NextResponse.json(
        { configured: false, error: "Razorpay keys not configured yet on Vercel." },
        { status: 503 }
      );
    }

    const sb = getSupabaseAdmin();
    // 1. Require authenticated student before payment
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token || !sb) {
      return NextResponse.json(
        { loginRequired: true, error: "Please login first before making a payment." },
        { status: 401 }
      );
    }
    const { data: userRes, error: userErr } = await sb.auth.getUser(token);
    if (userErr || !userRes?.user?.id) {
      return NextResponse.json(
        { loginRequired: true, error: "Session expired. Please login again to pay." },
        { status: 401 }
      );
    }

    const body = await req.json();
    const itemId = String(body?.itemId || "test-series").slice(0, 80);
    const itemType = String(body?.itemType || "test_series").slice(0, 40);
    const itemTitle = String(body?.itemTitle || "ECA Test Series").slice(0, 80);
    const couponCode = String(body?.couponCode || "").trim();

    // 2. Server-side real price lookup (prevents ₹1 price-tampering)
    const serverPrice = await resolveServerItemPrice(sb, itemId, itemType);
    const clientPrice = Math.max(1, Math.round(Number(body?.priceInr) || 0));
    const basePriceInr = serverPrice !== null && serverPrice > 0 ? serverPrice : clientPrice;

    let finalAmountInr = basePriceInr;
    let appliedCode = "";

    if (couponCode) {
      const { data } = await sb
        .from("site_cms_state")
        .select("state_value")
        .eq("state_key", "coupons_v1")
        .maybeSingle();
      const coupons = Array.isArray(data?.state_value) ? (data.state_value as CouponCode[]) : [];
      const evalRes = evaluateCoupon(coupons, couponCode, itemId, basePriceInr);
      if (!evalRes.valid) {
        return NextResponse.json({ error: evalRes.error || "Invalid coupon code" }, { status: 400 });
      }
      if (evalRes.isFree || evalRes.finalPrice <= 0) {
        return NextResponse.json(
          { error: "This coupon makes the item 100% free — use Unlock Free button." },
          { status: 400 }
        );
      }
      finalAmountInr = evalRes.finalPrice;
      appliedCode = evalRes.coupon?.code || "";
    }

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: finalAmountInr * 100, // paise
        currency: "INR",
        receipt: `eca_${itemId.replace(/[^a-zA-Z0-9_-]/g, "")}_${Date.now().toString().slice(-6)}`.slice(0, 40),
        notes: {
          itemId,
          itemType,
          itemTitle,
          userId: userRes.user.id,
          email: userRes.user.email || "",
          studentName: String(
            userRes.user.user_metadata?.full_name ||
              userRes.user.user_metadata?.name ||
              ""
          ).slice(0, 80),
          studentPhone: String(userRes.user.user_metadata?.phone || "").slice(0, 24),
          ...(appliedCode ? { couponCode: appliedCode } : {}),
        },
      }),
    });

    const data = await rzpRes.json();
    if (!rzpRes.ok || !data?.id) {
      return NextResponse.json(
        { error: data?.error?.description || "Could not create Razorpay order" },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      configured: true,
      keyId,
      orderId: data.id,
      amount: data.amount,
      finalAmountInr,
      appliedCode,
      currency: data.currency || "INR",
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Order creation failed" }, { status: 500 });
  }
}
