"use client";

import React from "react";

/**
 * Original Eternal Civil Academy logo (/logo-cbt.png — cleanly trimmed with
 * balanced crimson breathing space on left of 'E' and right of 'L') mounted
 * inside a precision bezel enamel badge frame for Light & Dark Mode.
 */
export default function EcaCbtBrandLogo() {
  return (
    <div
      className="eca-cbt-orig-logo relative inline-flex items-center justify-center rounded-[7px] overflow-hidden bg-[#FA0202] ring-1 ring-[#0B1B3D]/20 shadow-[0_2px_6px_rgba(11,27,61,0.18)] select-none shrink-0"
      aria-label="Eternal Civil Academy"
    >
      <img
        src="/logo-cbt.png"
        alt="Eternal Civil Academy"
        className="block h-[26px] sm:h-[30px] w-auto object-contain"
        draggable={false}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[7px] bg-gradient-to-b from-white/14 via-transparent to-black/10 ring-1 ring-inset ring-white/25"
      />
    </div>
  );
}
