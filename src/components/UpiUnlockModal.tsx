"use client";

import React from "react";
import RazorpayPayButton, { type RazorpayPayButtonProps } from "@/components/RazorpayPayButton";

/**
 * Unified Payment Wrapper:
 * Every existing and future paid section across the website (PDFs, Study Material,
 * Test Series, Mains Evaluation, Batches) automatically uses 1-click Razorpay Auto-Unlock
 * with zero manual UPI ID or UTR number forms.
 */
export default function UpiUnlockModal(props: RazorpayPayButtonProps & Record<string, any>) {
  return (
    <RazorpayPayButton
      itemId={props.itemId}
      itemType={props.itemType || "test_series"}
      itemTitle={props.itemTitle}
      priceInr={props.priceInr}
      unlockStatus={props.unlockStatus}
      pendingUtr={props.pendingUtr}
      buttonLabel={props.buttonLabel || "Pay & Unlock"}
      onUnlocked={props.onUnlocked || props.onOrderSubmitted}
      onOrderSubmitted={props.onOrderSubmitted}
    />
  );
}
