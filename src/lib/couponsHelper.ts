export type CouponDiscountType = "percent" | "flat";
export type CouponScopeType = "all" | "specific";

export interface CouponCode {
  id: string;
  code: string;
  discountType: CouponDiscountType;
  discountValue: number;
  scopeType: CouponScopeType;
  applicableItemIds: string[];
  maxUses: number; // 0 = unlimited
  usedCount: number;
  expiresAt?: string; // YYYY-MM-DD optional
  isActive: boolean;
  createdAt: string;
}

export interface CouponEvaluationResult {
  valid: boolean;
  error?: string;
  coupon?: CouponCode;
  originalPrice: number;
  discountAmount: number;
  finalPrice: number;
  isFree: boolean;
  label?: string;
}

export function normalizeCouponCode(raw: string): string {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

export function evaluateCoupon(
  coupons: CouponCode[],
  rawCode: string,
  itemId: string,
  originalPriceInr: number
): CouponEvaluationResult {
  const originalPrice = Math.max(0, Math.round(Number(originalPriceInr) || 0));
  const code = normalizeCouponCode(rawCode);
  if (!code) {
    return { valid: false, error: "Please enter a coupon code.", originalPrice, discountAmount: 0, finalPrice: originalPrice, isFree: false };
  }

  const found = (coupons || []).find((c) => normalizeCouponCode(c.code) === code);
  if (!found) {
    return { valid: false, error: "Invalid coupon code.", originalPrice, discountAmount: 0, finalPrice: originalPrice, isFree: false };
  }

  if (!found.isActive) {
    return { valid: false, error: "This coupon code is currently inactive.", originalPrice, discountAmount: 0, finalPrice: originalPrice, isFree: false };
  }

  if (found.expiresAt && found.expiresAt.trim()) {
    const expEndMs = Date.parse(`${found.expiresAt.trim()}T23:59:59+05:30`);
    if (Number.isFinite(expEndMs) && Date.now() > expEndMs) {
      return { valid: false, error: "This coupon code has expired.", originalPrice, discountAmount: 0, finalPrice: originalPrice, isFree: false };
    }
  }

  if (found.maxUses > 0 && (found.usedCount || 0) >= found.maxUses) {
    return { valid: false, error: "This coupon code has reached its maximum usage limit.", originalPrice, discountAmount: 0, finalPrice: originalPrice, isFree: false };
  }

  if (found.scopeType === "specific") {
    const allowed = Array.isArray(found.applicableItemIds) ? found.applicableItemIds : [];
    if (!itemId || !allowed.includes(itemId)) {
      return {
        valid: false,
        error: "This coupon code is not valid for this Test Series / item.",
        originalPrice,
        discountAmount: 0,
        finalPrice: originalPrice,
        isFree: false,
      };
    }
  }

  let discountAmount = 0;
  if (found.discountType === "percent") {
    const pct = Math.min(100, Math.max(0, Number(found.discountValue) || 0));
    discountAmount = Math.round((originalPrice * pct) / 100);
  } else {
    discountAmount = Math.min(originalPrice, Math.max(0, Math.round(Number(found.discountValue) || 0)));
  }

  const finalPrice = Math.max(0, originalPrice - discountAmount);
  const isFree = finalPrice === 0;
  const label = isFree
    ? `${found.code} Applied (100% FREE!)`
    : found.discountType === "percent"
    ? `${found.code} Applied (${found.discountValue}% OFF — Saved ₹${discountAmount})`
    : `${found.code} Applied (₹${discountAmount} OFF)`;

  return {
    valid: true,
    coupon: found,
    originalPrice,
    discountAmount,
    finalPrice,
    isFree,
    label,
  };
}
