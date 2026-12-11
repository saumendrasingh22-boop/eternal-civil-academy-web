"use client";

import React, { useState } from "react";
import { Lock, Loader2 } from "lucide-react";
import UpiUnlockModal from "@/components/UpiUnlockModal";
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

export default function RazorpayPayButton({
  itemId,
  itemType = "test_series",
  itemTitle,
  priceInr,
  unlockStatus = "locked",
  pendingUtr,
  buttonLabel = "Pay & Unlock",
  onUnlocked,
}: {
  itemId: string;
  itemType?: "premium_notes" | "test_series" | "answer_evaluation" | "batch";
  itemTitle: string;
  priceInr: number;
  unlockStatus?: "locked" | "pending" | "approved" | "rejected";
  pendingUtr?: string;
  buttonLabel?: string;
  onUnlocked?: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [fallbackUpi, setFallbackUpi] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  // If Razorpay is not yet configured on Vercel, show existing UPI Modal seamlessly
  const hasPublicKey = Boolean((process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "").trim());
  if (fallbackUpi || !hasPublicKey) {
    return (
      <UpiUnlockModal
        itemId={itemId}
        itemType={itemType}
        itemTitle={itemTitle}
        priceInr={priceInr}
        unlockStatus={unlockStatus}
        pendingUtr={pendingUtr}
        buttonLabel={buttonLabel}
        onOrderSubmitted={onUnlocked}
      />
    );
  }

  const startRazorpay = async () => {
    setErrMsg("");
    setLoading(true);
    try {
      const res = await fetch("/api/razorpay/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, itemTitle, priceInr }),
      });
      const data = await res.json();
      if (res.status === 503 || data?.configured === false) {
        setFallbackUpi(true);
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
              priceInr,
            }),
          });
          const vData = await vRes.json();
          if (vRes.ok && vData?.verified) {
            // Save local approved state immediately so UI unlocks in 0ms
            submitUpiOrder({
              itemId,
              itemType,
              itemTitle,
              priceInr,
              studentName: "Razorpay Verified",
              studentContact: "Razorpay",
              utrNumber: String(response.razorpay_payment_id || ""),
            });
            if (onUnlocked) onUnlocked();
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
    <div className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={loading}
        onClick={startRazorpay}
        className="inline-flex items-center justify-center gap-1.5 bg-[#E60000] hover:bg-red-700 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold px-4 py-2.5 rounded-xl shadow transition"
      >
        {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
        <span>
          {buttonLabel} (₹{priceInr})
        </span>
      </button>
      {errMsg && <span className="text-[10px] font-bold text-red-600">{errMsg}</span>}
    </div>
  );
}
