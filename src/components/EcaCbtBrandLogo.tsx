"use client";

import React from "react";

/**
 * Original Eternal Civil Academy logo (/logo.jpg) mounted inside a precision
 * bezel-trimmed enamel badge frame — crisp, standard, and refined in both
 * Light Mode and Dark Mode with zero white sticker border.
 */
export default function EcaCbtBrandLogo() {
  return (
    <div
      className="eca-cbt-orig-logo relative inline-flex items-center justify-center rounded-[7px] overflow-hidden ring-1 ring-[#0B1B3D]/20 shadow-[0_2px_6px_rgba(11,27,61,0.18)] select-none shrink-0"
      aria-label="Eternal Civil Academy"
    >
      <img
        src="/logo.jpg"
        alt="Eternal Civil Academy"
        className="block h-[26px] sm:h-[30px] w-auto object-cover scale-[1.04]"
        draggable={false}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[7px] bg-gradient-to-b from-white/15 via-transparent to-black/10 ring-1 ring-inset ring-white/25"
      />
    </div>
  );
}
