"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Lock, Loader2, Tag, CheckCircle2, X, Gift, ShieldCheck } from "lucide-react";
import { submitUpiOrder } from "@/lib/paymentOrdersStore";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";
import { readLocalStudentSnapshot } from "@/lib/studentCloudSync";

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
            ? { ...row, status: "Approved", isApproved: true }
            : row
        );
        window.localStorage.setItem(k, JSON.stringify(updated));
      }
    }
    window.dispatchEvent(new Event("eca-upi-orders-updated"));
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
  compact?: boolean;
  hidePriceInButton?: boolean;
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
  compact = false,
  hidePriceInButton = false,
  onUnlocked,
  onOrderSubmitted,
}: RazorpayPayButtonProps) {
  const [mounted, setMounted] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCouponState | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const cleanLabel = /upi/i.test(buttonLabel) ? "Pay & Unlock" : buttonLabel;
  const effectivePrice = appliedCoupon ? appliedCoupon.finalPrice : priceInr;

  const openModal = () => {
    setErrMsg("");
    setShowCheckoutModal(true);
  };

  const closeModal = () => {
    if (loading) return;
    setShowCheckoutModal(false);
    setErrMsg("");
  };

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
      const session = await getAuthSession();
      const hdrs: Record<string, string> = { "Content-Type": "application/json" };
      if (session?.access_token) {
        hdrs.Authorization = `Bearer ${session.access_token}`;
      }
      const res = await fetch("/api/coupons", {
        method: "POST",
        headers: hdrs,
        body: JSON.stringify({
          action: "redeem_free",
          code: appliedCoupon.code,
          itemId,
          itemType,
          itemTitle,
          priceInr,
          studentName: session?.user?.user_metadata?.full_name || session?.user?.user_metadata?.name || "",
          studentContact: session?.user?.user_metadata?.phone || session?.user?.email || "",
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
      setShowCheckoutModal(false);
      if (onUnlocked) onUnlocked();
      if (onOrderSubmitted) onOrderSubmitted();
    } catch (e: any) {
      setErrMsg(e?.message || "Unlock failed");
    } finally {
      setLoading(false);
    }
  };

  const getAuthSession = async () => {
    try {
      const sb = getSupabaseBrowserClient();
      if (!sb) return null;
      const { data } = await sb.auth.getSession();
      return data?.session || null;
    } catch {
      return null;
    }
  };

  const startRazorpay = async () => {
    const session = await getAuthSession();
    if (!session?.access_token) {
      setErrMsg("Please login first so your purchased course stays saved across devices.");
      try {
        window.dispatchEvent(new CustomEvent("eca-open-login-modal"));
      } catch {}
      return;
    }
    if (appliedCoupon?.isFree) {
      await handleUnlockFreeWithCoupon();
      return;
    }
    setErrMsg("");
    setLoading(true);
    try {
      const res = await fetch("/api/razorpay/create-order", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          itemId,
          itemType,
          itemTitle,
          priceInr,
          couponCode: appliedCoupon?.code || "",
        }),
      });
      const data = await res.json();
      if (res.status === 401 || data?.loginRequired) {
        setErrMsg("Please login first before making a payment.");
        try {
          window.dispatchEvent(new CustomEvent("eca-open-login-modal"));
        } catch {}
        return;
      }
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

      setShowCheckoutModal(false);

      const rzp = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency || "INR",
        name: "ETERNAL CIVIL ACADEMY",
        description: itemTitle.slice(0, 120),
        image: "https://www.eternalcivilacademy.com/icons/icon-192.png",
        order_id: data.orderId,
        prefill: (() => {
          const snap = readLocalStudentSnapshot();
          const u = session?.user;
          return {
            name: snap.profile?.fullName || u?.user_metadata?.full_name || "",
            email: snap.profile?.email || u?.email || "",
            contact: snap.profile?.phone || u?.user_metadata?.phone || "",
          };
        })(),
        theme: { color: "#0B1B3D" },
        handler: async (response: any) => {
          const curSess = await getAuthSession();
          const vRes = await fetch("/api/razorpay/verify", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(curSess?.access_token ? { Authorization: `Bearer ${curSess.access_token}` } : {}),
            },
            body: JSON.stringify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              itemId,
              itemType,
              itemTitle,
              priceInr: Number(data.finalAmountInr) || effectivePrice,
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
            setShowCheckoutModal(true);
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

  const modalNode =
    showCheckoutModal && mounted
      ? createPortal(
          <div
            className="fixed inset-0 z-[120] bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={closeModal}
          >
            <div
              className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <div className="bg-[#0B1B3D] text-white px-5 py-3.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                    Enroll &amp; Instant Unlock
                  </div>
                  <h3 className="text-sm sm:text-base font-extrabold leading-snug mt-0.5 line-clamp-2">
                    {itemTitle}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={loading}
                  className="text-slate-300 hover:text-white p-1 rounded-lg hover:bg-white/10 transition shrink-0"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 space-y-4">
                {/* Price Breakdown */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-600 font-semibold">
                    <span>Program Fee</span>
                    <span className="font-bold text-slate-800">₹{priceInr}</span>
                  </div>

                  {appliedCoupon && (
                    <div className="flex items-center justify-between text-emerald-700 font-bold">
                      <span className="inline-flex items-center gap-1">
                        <Tag className="w-3.5 h-3.5" />
                        Coupon ({appliedCoupon.code})
                      </span>
                      <span>-₹{appliedCoupon.discountAmount}</span>
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-black text-[#0B1B3D]">
                    <span>Total Payable</span>
                    <span className={appliedCoupon?.isFree ? "text-emerald-600" : "text-[#E60000]"}>
                      {appliedCoupon?.isFree ? "₹0 (FREE)" : `₹${effectivePrice}`}
                    </span>
                  </div>
                </div>

                {/* Coupon Code Box Inside Enrollment Modal */}
                <div className="space-y-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B1B3D]">
                    <Tag className="w-3.5 h-3.5 text-indigo-600" />
                    Have a Coupon Code? <span className="font-semibold text-slate-400">(Optional)</span>
                  </label>

                  {appliedCoupon ? (
                    <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-extrabold px-3 py-2 rounded-xl">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="truncate">{appliedCoupon.label}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedCoupon(null);
                          setCouponInput("");
                          setErrMsg("");
                        }}
                        className="text-emerald-700 hover:text-red-600 text-[11px] font-extrabold shrink-0 inline-flex items-center gap-0.5"
                      >
                        <X className="w-3.5 h-3.5" /> Remove
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleApplyCoupon} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        placeholder="Enter coupon code"
                        maxLength={32}
                        className="flex-1 min-w-0 px-3 py-2 text-xs font-extrabold uppercase text-[#0B1B3D] bg-slate-50 rounded-xl border border-slate-300 focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="submit"
                        disabled={checkingCoupon || !couponInput.trim()}
                        className="bg-[#0B1B3D] hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold px-4 py-2 rounded-xl transition shrink-0"
                      >
                        {checkingCoupon ? "Checking..." : "Apply"}
                      </button>
                    </form>
                  )}
                </div>

                {errMsg && (
                  <div className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-xl">
                    {errMsg}
                  </div>
                )}

                {/* Primary Pay / Unlock CTA */}
                <button
                  type="button"
                  disabled={loading}
                  onClick={startRazorpay}
                  className={`w-full inline-flex items-center justify-center gap-2 disabled:opacity-60 text-white text-sm font-extrabold px-4 py-3 rounded-xl shadow-md transition ${
                    appliedCoupon?.isFree
                      ? "bg-emerald-600 hover:bg-emerald-700"
                      : "bg-[#E60000] hover:bg-red-700"
                  }`}
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : appliedCoupon?.isFree ? (
                    <Gift className="w-4 h-4" />
                  ) : (
                    <Lock className="w-4 h-4" />
                  )}
                  <span>
                    {appliedCoupon?.isFree
                      ? "Unlock Free Now (₹0)"
                      : `Proceed to Pay ₹${effectivePrice}`}
                  </span>
                </button>

                <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-500">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>100% Secure Checkout • Instant Auto-Unlock</span>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        disabled={loading}
        onClick={openModal}
        className={`inline-flex items-center justify-center gap-1.5 disabled:opacity-60 bg-[#E60000] hover:bg-red-700 text-white font-extrabold shadow transition ${
          compact
            ? "text-xs px-3.5 py-2 rounded-lg"
            : "text-xs sm:text-sm px-4 py-2.5 rounded-xl"
        }`}
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Lock className="w-3.5 h-3.5" />
        )}
        <span>
          {hidePriceInButton ? cleanLabel : `${cleanLabel} (₹${priceInr})`}
        </span>
      </button>
      {modalNode}
    </>
  );
}
