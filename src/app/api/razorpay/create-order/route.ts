import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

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

    const body = await req.json();
    const amountInr = Math.max(1, Math.round(Number(body?.priceInr) || 0));
    const itemId = String(body?.itemId || "test-series").slice(0, 40);
    const itemTitle = String(body?.itemTitle || "ECA Test Series").slice(0, 80);

    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountInr * 100, // paise
        currency: "INR",
        receipt: `eca_${itemId.replace(/[^a-zA-Z0-9_-]/g, "")}_${Date.now().toString().slice(-6)}`.slice(0, 40),
        notes: { itemId, itemTitle },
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
      currency: data.currency || "INR",
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Order creation failed" }, { status: 500 });
  }
}
