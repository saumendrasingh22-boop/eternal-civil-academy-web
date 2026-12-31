"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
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

const PENDING_ORDER_STORAGE_KEY = "eca_pending_rzp_order_v1";

interface PendingRazorpayOrder {
  orderId: string;
  itemId: string;
  itemType: string;
  itemTitle: string;
  priceInr: number;
  couponCode: string;
  createdAtMs: number;
}

function savePendingOrder(order: PendingRazorpayOrder) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PENDING_ORDER_STORAGE_KEY, JSON.stringify(order));
  } catch {}
}

function readPendingOrder(): PendingRazorpayOrder | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_ORDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.orderId || !parsed?.itemId) return null;
    // Expire pending reconciliation window after 25 minutes
    if (Date.now() - Number(parsed.createdAtMs || 0) > 25 * 60 * 1000) {
      window.sessionStorage.removeItem(PENDING_ORDER_STORAGE_KEY);
      return null;
    }
    return parsed as PendingRazorpayOrder;
  } catch {
    return null;
  }
}

function clearPendingOrder(orderId?: string) {
  if (typeof window === "undefined") return;
  try {
    if (orderId) {
      const cur = readPendingOrder();
      if (cur && cur.orderId !== orderId) return;
    }
    window.sessionStorage.removeItem(PENDING_ORDER_STORAGE_KEY);
  } catch {}
}

function detectInAppBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /Telegram|FBAN|FBAV|Instagram|WhatsApp|Line\/|MicroMessenger|;\s*wv\)/i.test(ua);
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

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errMsg, setErrMsg] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCouponState | null>(null);

  const reconcilingRef = useRef(false);
  const handlerSucceededRef = useRef(false);

  const cleanLabel = /upi/i.test(buttonLabel) ? "Pay & Unlock" : buttonLabel;
  const effectivePrice = appliedCoupon ? appliedCoupon.finalPrice : priceInr;

  const getAuthSession = useCallback(async () => {
    try {
      const sb = getSupabaseBrowserClient();
      if (!sb) return null;
      const { data } = await sb.auth.getSession();
      return data?.session || null;
    } catch {
      return null;
    }
  }, []);

  const applyInstantLocalUnlock = useCallback(
    (payId: string, paidAmountInr: number, usedCoupon: string, orderId?: string) => {
      clearPendingOrder(orderId);
      submitUpiOrder({
        itemId,
        itemType,
        itemTitle,
        priceInr: paidAmountInr,
        studentName: "Razorpay Verified",
        studentContact: usedCoupon || "Razorpay",
        utrNumber: payId,
      });
      markLocalRazorpayApproved(payId);
      setShowCheckoutModal(false);
      setVerifying(false);
      setErrMsg("");
      if (onUnlocked) onUnlocked();
      if (onOrderSubmitted) onOrderSubmitted();
    },
    [itemId, itemType, itemTitle, onUnlocked, onOrderSubmitted]
  );

  // Automatic server-side reconciliation for mobile UPI app switches & Netbanking redirects
  const reconcilePendingOrder = useCallback(
    async (maxAttempts = 1, showOverlay = false) => {
      if (reconcilingRef.current) return false;
      const pending = readPendingOrder();
      if (!pending || pending.itemId !== itemId) return false;

      reconcilingRef.current = true;
      if (showOverlay) setVerifying(true);
      try {
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const curSess = await getAuthSession();
          if (!curSess?.access_token) break;
          try {
            const cRes = await fetch("/api/razorpay/check-order", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${curSess.access_token}`,
              },
              body: JSON.stringify({
                orderId: pending.orderId,
                itemId: pending.itemId,
                itemType: pending.itemType,
                itemTitle: pending.itemTitle,
                priceInr: pending.priceInr,
                couponCode: pending.couponCode,
              }),
            });
            const cData = await cRes.json();
            if (cRes.ok && cData?.unlocked && cData?.paymentId) {
              handlerSucceededRef.current = true;
              applyInstantLocalUnlock(
                String(cData.paymentId),
                Number(cData.priceInr) || pending.priceInr,
                pending.couponCode,
                pending.orderId
              );
              return true;
            }
          } catch {}
          if (attempt < maxAttempts - 1) {
            await sleep(2000);
          }
        }
        return false;
      } finally {
        reconcilingRef.current = false;
        if (showOverlay) setVerifying(false);
      }
    },
    [itemId, getAuthSession, applyInstantLocalUnlock]
  );

  useEffect(() => {
    setMounted(true);
    setIsInAppBrowser(detectInAppBrowser());

    // Reconcile immediately on mount (if Android browser reloaded after UPI/Netbanking app switch)
    reconcilePendingOrder(2, false);

    const onReturn = () => {
      if (document.visibilityState === "visible") {
        reconcilePendingOrder(2, false);
      }
    };
    const onFocus = () => {
      reconcilePendingOrder(2, false);
    };

    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onFocus);
    };
  }, [reconcilePendingOrder]);

  const openModal = () => {
    setErrMsg("");
    setShowCheckoutModal(true);
  };

  const closeModal = () => {
    if (loading || verifying) return;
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
        label: d.label || `${d.code} Applied`,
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
    handlerSucceededRef.current = false;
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

      const finalPaidInr = Number(data.finalAmountInr) || effectivePrice;
      const usedCode = appliedCoupon?.code || "";

      // Persist pending order BEFORE opening Razorpay so mobile UPI/Netbanking app switches auto-reconcile
      savePendingOrder({
        orderId: String(data.orderId),
        itemId,
        itemType,
        itemTitle,
        priceInr: finalPaidInr,
        couponCode: usedCode,
        createdAtMs: Date.now(),
      });

      setShowCheckoutModal(false);

      const rzp = new window.Razorpay({
        key: data.keyId,
        amount: data.amount,
        currency: data.currency || "INR",
        name: "ETERNAL CIVIL ACADEMY",
        description: itemTitle.slice(0, 120),
        image: "https://www.eternalcivilacademy.com/icons/icon-192.png",
        order_id: data.orderId,
        retry: { enabled: true, max_count: 3 },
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
          setVerifying(true);
          let verifiedOk = false;
          let lastError = "Verification failed. Checking order status automatically...";
          const payId = String(response?.razorpay_payment_id || "");

          // 3 automatic verification attempts (resilient to Android ERR_NETWORK_CHANGED on UPI app return)
          for (let attempt = 0; attempt < 3; attempt++) {
            try {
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
                  priceInr: finalPaidInr,
                  couponCode: usedCode,
                }),
              });
              const vData = await vRes.json();
              if (vRes.ok && vData?.verified) {
                verifiedOk = true;
                handlerSucceededRef.current = true;
                applyInstantLocalUnlock(payId, finalPaidInr, usedCode, String(data.orderId));
                break;
              }
              lastError = vData?.error || lastError;
            } catch (err: any) {
              lastError = err?.message || lastError;
            }
            if (attempt < 2) {
              await sleep(1200 * (attempt + 1));
            }
          }

          if (!verifiedOk) {
            // Fallback: directly reconcile order against Razorpay API
            const recovered = await reconcilePendingOrder(2, false);
            if (!recovered) {
              setVerifying(false);
              setErrMsg(
                `${lastError}${payId ? ` (Payment ID: ${payId})` : ""}`
              );
              setShowCheckoutModal(true);
            }
          }
        },
        modal: {
          ondismiss: () => {
            setLoading(false);
            // If user completed UPI/Netbanking payment and modal dismissed before JS handler fired,
            // auto-check Razorpay order status up to 3 times over ~5 seconds.
            if (!handlerSucceededRef.current) {
              reconcilePendingOrder(3, false);
            }
          },
        },
      });

      if (typeof rzp.on === "function") {
        rzp.on("payment.failed", (failRes: any) => {
          const reason = String(
            failRes?.error?.description ||
              failRes?.error?.reason ||
              "Payment could not be completed."
          ).trim();
          const isNetbanking =
            /netbank/i.test(String(failRes?.error?.source || "")) ||
            /netbank|bank/i.test(reason);
          setErrMsg(
            isNetbanking
              ? `${reason} Tip: If Netbanking failed in your browser, please try UPI or open this page in Chrome.`
              : `${reason} Please try again or use UPI for instant enrollment.`
          );
          setShowCheckoutModal(true);
        });
      }

      rzp.open();
    } catch (e: any) {
      setErrMsg(e?.message || "Payment error");
    } finally {
      setLoading(false);
    }
  };

  const verifyingOverlay =
    verifying && mounted
      ? createPortal(
          <div className="fixed inset-0 z-[130] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-xs w-full p-6 text-center shadow-2xl border border-slate-200">
              <Loader2 className="w-8 h-8 animate-spin text-[#0B1B3D] mx-auto" />
              <h4 className="mt-3 text-sm font-black text-[#0B1B3D]">
                Verifying Payment &amp; Unlocking...
              </h4>
              <p className="mt-1 text-xs text-slate-600">
                Please wait a moment. Do not close or refresh this page.
              </p>
            </div>
          </div>,
          document.body
        )
      : null;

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

                {isInAppBrowser && (
                  <div className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl">
                    Tip: UPI works fastest inside Telegram/WhatsApp browser. For Netbanking, open in Chrome if your bank popup is blocked.
                  </div>
                )}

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
        disabled={loading || verifying}
        onClick={openModal}
        className={`inline-flex items-center justify-center gap-1.5 disabled:opacity-60 bg-[#E60000] hover:bg-red-700 text-white font-extrabold shadow transition ${
          compact
            ? "text-xs px-3.5 py-2 rounded-lg"
            : "text-xs sm:text-sm px-4 py-2.5 rounded-xl"
        }`}
      >
        {loading || verifying ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Lock className="w-3.5 h-3.5" />
        )}
        <span>
          {verifying
            ? "Unlocking..."
            : hidePriceInButton
              ? cleanLabel
              : `${cleanLabel} (₹${priceInr})`}
        </span>
      </button>
      {modalNode}
      {verifyingOverlay}
    </>
  );
}
