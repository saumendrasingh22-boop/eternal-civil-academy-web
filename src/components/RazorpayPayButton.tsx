"use client";

import React, { useState } from "react";
import { Lock, Loader2, Tag, CheckCircle2, X, Gift } from "lucide-react";
import { submitUpiOrder } from "@/lib/paymentOrdersStore";

declare global {
  interface Window {
    Razorpay?: any;
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function markLocalRazorpayApproved(paymentId: string) {
  if (typeof window === "undefined" || !paymentId) return;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      const val = window.localStorage.getItem(k);
      if (!val || !val.includes(paymentId)) continue;
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) {
        const updated = parsed.map((row: any) =>
          row && (row.utrNumber === paymentId || row.utr === paymentId)
            ? { ...row, status: "approved", isApproved: true }
            : row
        );
        window.localStorage.setItem(k, JSON.stringify(updated));
      }
    }
  } catch {}
}

export interface RazorpayPayButtonProps {
  itemId: string;
  itemType?: "premium_notes" | "test_series" | "answer_evaluation" | "batch";
  itemTitle: string;
  priceInr: number;
  unlockStatus?: "locked" | "pending" | "approved" | "rejected";
  pendingUtr?: string;
  buttonLabel?: string;
  onUnlocked?: () => void;
  onOrderSubmitted?: () => void;
}

interface AppliedCouponState {
  code: string;
  discountAmount: number;
  finalPrice: number;
  isFree: boolean;
  label: string;
}

export default function RazorpayPayButton({
  itemId,
  itemType = "test_series",
  itemTitle,
  priceInr,
  buttonLabel = "Pay & Unlock",
  onUnlocked,
  onOrderSubmitted,
}: RazorpayPayButtonProps) {
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState("");
  const [showCouponBox, setShowCouponBox] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCouponState | null>(null);

  const cleanLabel = /upi/i.test(buttonLabel) ? "Pay & Unlock" : buttonLabel;
  const effectivePrice = appliedCoupon ? appliedCoupon.finalPrice : priceInr;

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    setErrMsg("");
    setCheckingCoupon(true);
    try {
      const res = await fetch("/api/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "validate",
          code,
          itemId,
          priceInr,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d?.valid) {
        setAppliedCoupon(null);
        setErrMsg(d?.error || "Invalid coupon code for this item.");
        return;
      }
      setAppliedCoupon({
        code: d.code,
        discountAmount: Number(d.discountAmount) || 0,
        finalPrice: Number(d.finalPrice) || 0,
        isFree: Boolean(d.isFree),
        label: String(d.label || `${d.code} Applied`),
      });
    } catch {
      setErrMsg("Could not verify coupon. Please try again.");
    } finally {
      setCheckingCoupon(false);
    }
  };

  const handleUnlockFreeWithCoupon = async () => {
    if (!appliedCoupon || !appliedCoupon.isFree) return;
    setErrMsg("");
    setLoading(true);
    try {
      const res = await fetch("/api/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "redeem_free",
          code: appliedCoupon.code,
          itemId,
          itemType,
          itemTitle,
          priceInr,
        }),
      });
      const d = await res.json();
      if (!res.ok || !d?.unlocked) {
        setErrMsg(d?.error || "Could not unlock with coupon.");
        return;
      }
      const payId = String(d.paymentId || `COUPON_${appliedCoupon.code}`);
      submitUpiOrder({
        itemId,
        itemType,
        itemTitle,
        priceInr: 0,
        studentName: `Coupon (${appliedCoupon.code})`,
        studentContact: appliedCoupon.code,
        utrNumber: payId,
      });
      markLocalRazorpayApproved(payId);
      if (onUnlocked) onUnlocked();
      if (onOrderSubmitted) onOrderSubmitted();
    } catch (e: any) {
      setErrMsg(e?.message || "Unlock failed");
    } finally {
      setLoading(false);
    }
  };

  const startRazorpay = async () => {
    if (appliedCoupon?.isFree) {
      await handleUnlockFreeWithCoupon();
      return;
    }
    setErrMsg("");
    setLoading(true);
    try {
      const res = await fetch("/api/razorpay/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId,
          itemTitle,
          priceInr,
          couponCode: appliedCoupon?.code || "",
        }),
      });
      const data = await res.json();
      if (res.status === 503 || data?.configured === false) {
        setErrMsg("Payment gateway is activating. Please try again in a moment.");
        return;
      }
      if (!res.ok || !data?.orderId) {
        setErrMsg(data?.error || "Could not start payment. Please try again.");
        return;
      }

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setErrMsg("Payment gateway failed to load. Check internet connection.");
        return;
      }

      const rzp = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency || "INR",
        name: "ETERNAL CIVIL ACADEMY",
        description: itemTitle.slice(0, 120),
        image: "https://www.eternalcivilacademy.com/icons/icon-192.png",
        order_id: data.orderId,
        theme: { color: "#0B1B3D" },
        handler: async (response: any) => {
          const vRes = await fetch("/api/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              itemId,
              itemType,
              itemTitle,
              priceInr: effectivePrice,
              couponCode: appliedCoupon?.code || "",
            }),
          });
          const vData = await vRes.json();
          if (vRes.ok && vData?.verified) {
            const payId = String(response.razorpay_payment_id || "");
            submitUpiOrder({
              itemId,
              itemType,
              itemTitle,
              priceInr: effectivePrice,
              studentName: "Razorpay Verified",
              studentContact: appliedCoupon?.code || "Razorpay",
              utrNumber: payId,
            });
            markLocalRazorpayApproved(payId);
            if (onUnlocked) onUnlocked();
            if (onOrderSubmitted) onOrderSubmitted();
          } else {
            setErrMsg(vData?.error || "Verification failed. Contact support with Payment ID.");
          }
        },
        modal: {
          ondismiss: () => setLoading(false),
        },
      });
      rzp.open();
    } catch (e: any) {
      setErrMsg(e?.message || "Payment error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="inline-flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          disabled={loading}
          onClick={startRazorpay}
          className={`inline-flex items-center justify-center gap-1.5 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold px-4 py-2.5 rounded-xl shadow transition ${
            appliedCoupon?.isFree
              ? "bg-emerald-600 hover:bg-emerald-700"
              : "bg-[#E60000] hover:bg-red-700"
          }`}
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : appliedCoupon?.isFree ? (
            <Gift className="w-3.5 h-3.5" />
          ) : (
            <Lock className="w-3.5 h-3.5" />
          )}
          <span>
            {appliedCoupon?.isFree ? (
              "Unlock Free Now (₹0)"
            ) : appliedCoupon ? (
              <>
                {cleanLabel} (₹{effectivePrice}){" "}
                <span className="line-through opacity-75 text-[11px] ml-0.5">₹{priceInr}</span>
              </>
            ) : (
              `${cleanLabel} (₹${priceInr})`
            )}
          </span>
        </button>

        {!appliedCoupon && (
          <button
            type="button"
            onClick={() => {
              setShowCouponBox((v) => !v);
              setErrMsg("");
            }}
            className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-300 sm:text-indigo-700 bg-white/95 hover:bg-indigo-50 border border-indigo-200 px-2.5 py-2 rounded-xl transition"
          >
            <Tag className="w-3 h-3" /> {showCouponBox ? "Hide Coupon" : "Have Coupon?"}
          </button>
        )}
      </div>

      {appliedCoupon && (
        <div className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-300 text-emerald-900 text-[11px] font-extrabold px-2.5 py-1 rounded-lg">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>{appliedCoupon.label}</span>
          <button
            type="button"
            onClick={() => {
              setAppliedCoupon(null);
              setCouponInput("");
              setErrMsg("");
            }}
            className="text-emerald-700 hover:text-red-600 ml-1"
            title="Remove coupon"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showCouponBox && !appliedCoupon && (
        <form onSubmit={handleApplyCoupon} className="flex items-center gap-1.5 bg-white p-1.5 rounded-xl border border-slate-300 shadow-xs">
          <input
            type="text"
            value={couponInput}
            onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
            placeholder="COUPON CODE"
            maxLength={32}
            className="w-32 sm:w-36 px-2.5 py-1 text-xs font-extrabold uppercase text-[#0B1B3D] bg-slate-50 rounded-lg border border-slate-200 focus:outline-none focus:border-indigo-500"
          />
          <button
            type="submit"
            disabled={checkingCoupon || !couponInput.trim()}
            className="bg-[#0B1B3D] hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-extrabold px-3 py-1.5 rounded-lg transition"
          >
            {checkingCoupon ? "..." : "Apply"}
          </button>
        </form>
      )}

      {errMsg && (
        <span className="text-[11px] font-bold text-red-600 bg-red-50 border border-red-200 px-2 py-0.5 rounded-md">
          {errMsg}
        </span>
      )}
    </div>
  );
}
