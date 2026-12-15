"use client";

import React from "react";

/**
 * Ultra-crisp, institutional vector brand lockup for Eternal Civil Academy
 * inside the Test Series CBT top strip (adapts cleanly to Light & Dark Mode).
 */
export default function EcaCbtBrandLogo() {
  return (
    <div
      className="eca-cbt-brand-pill inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-2.5 py-1 rounded-full border border-slate-200/90 bg-gradient-to-b from-white to-slate-50 shadow-[0_1px_2px_rgba(11,27,61,0.08)] select-none shrink-0"
      aria-label="Eternal Civil Academy"
    >
      {/* Precision Heraldic Shield Crest (Navy + Saffron Gold + Crimson accent) */}
      <svg
        viewBox="0 0 32 32"
        className="w-5 h-5 sm:w-[22px] sm:h-[22px] shrink-0 drop-shadow-[0_1px_1px_rgba(11,27,61,0.22)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ecaGoldRim" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FCD34D" />
            <stop offset="50%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#B45309" />
          </linearGradient>
          <linearGradient id="ecaNavyCore" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#173880" />
            <stop offset="100%" stopColor="#091530" />
          </linearGradient>
        </defs>
        {/* Outer gold shield */}
        <path
          d="M16 2.2L27.2 6.4V15.4C27.2 22.1 22.4 27.6 16 29.8C9.6 27.6 4.8 22.1 4.8 15.4V6.4L16 2.2Z"
          fill="url(#ecaNavyCore)"
          stroke="url(#ecaGoldRim)"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Subtle crimson top accent chevron */}
        <path
          d="M7.2 8.2L16 4.9L24.8 8.2V10.4L16 7.3L7.2 10.4V8.2Z"
          fill="#E60000"
          opacity="0.95"
        />
        {/* Crisp serif-style 'E' academic monogram */}
        <path
          d="M11.6 12.6H20.6V14.7H14.1V16.6H19.6V18.6H14.1V20.7H20.8V22.8H11.6V12.6Z"
          fill="#FFFFFF"
        />
        {/* Tiny gold apex star */}
        <circle cx="16" cy="25.2" r="1.25" fill="#FBBF24" />
      </svg>

      {/* Refined Dual-Line Brand Wordmark */}
      <div className="flex flex-col justify-center leading-none pr-0.5">
        <span className="eca-cbt-brand-title text-[10px] sm:text-[11px] font-black tracking-[0.15em] text-[#0B1B3D] leading-none">
          ETERNAL
        </span>
        <span className="h-[1.5px] w-full my-[2px] rounded-full bg-gradient-to-r from-[#E60000] via-[#FF9933] to-transparent opacity-90" />
        <span className="eca-cbt-brand-sub text-[6.5px] sm:text-[7.2px] font-extrabold tracking-[0.19em] text-[#B91C1C] leading-none uppercase">
          CIVIL ACADEMY
        </span>
      </div>
    </div>
  );
}
