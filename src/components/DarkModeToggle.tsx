"use client";

import React, { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const STORAGE_KEY = "eca_theme_mode_v1";

export default function DarkModeToggle() {
  const [isDark, setIsDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      const active = saved === "dark";
      setIsDark(active);
      document.documentElement.classList.toggle("eca-dark", active);
    } catch {}
  }, []);

  const toggleMode = () => {
    const next = !isDark;
    setIsDark(next);
    try {
      document.documentElement.classList.toggle("eca-dark", next);
      window.localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
    } catch {}
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? "Switch to Bright Mode" : "Switch to Dark Mode"}
      title={isDark ? "Switch to Bright Mode" : "Switch to Dark Mode"}
      onClick={toggleMode}
      className={`group inline-flex items-center gap-2 rounded-full p-1 pr-2.5 transition-all duration-300 select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9933] ${
        isDark
          ? "bg-gradient-to-b from-[#1E293B] to-[#0F172A] border border-slate-600/80 shadow-[0_2px_10px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.12)]"
          : "bg-gradient-to-b from-[#F1F5F9] to-[#E2E8F0] border border-slate-300/90 shadow-[0_2px_8px_rgba(11,27,61,0.10),inset_0_1px_0_rgba(255,255,255,0.9)]"
      }`}
    >
      {/* iPhone Mute-Switch Style Recessed Metallic Track */}
      <span
        className={`relative inline-flex items-center w-12 h-6 rounded-full p-0.5 transition-all duration-300 ${
          isDark
            ? "bg-gradient-to-b from-[#060B16] to-[#111C33] shadow-[inset_0_2px_5px_rgba(0,0,0,0.85)] ring-1 ring-white/10"
            : "bg-gradient-to-b from-[#CBD5E1] to-[#E2E8F0] shadow-[inset_0_2px_4px_rgba(15,23,42,0.28)] ring-1 ring-slate-400/30"
        }`}
      >
        {/* Iconic iPhone Mute Orange/Saffron Tactile Accent Bar inside Left Groove (visible when Dark Mode is ON) */}
        <span
          className={`absolute left-1.5 top-1/2 -translate-y-1/2 w-1.5 h-3 rounded-full transition-opacity duration-300 ${
            isDark
              ? "bg-gradient-to-b from-[#FF9933] to-[#EA580C] opacity-100 shadow-[0_0_6px_rgba(255,153,51,0.8)]"
              : "opacity-0"
          }`}
        />

        {/* Tactile Sliding Brushed-Metal Switch Thumb */}
        <span
          className={`relative z-10 w-5 h-5 rounded-full flex items-center justify-center transition-all duration-300 ease-out ${
            isDark
              ? "translate-x-6 bg-gradient-to-b from-[#334155] via-[#1E293B] to-[#0F172A] border border-slate-400/40 shadow-[0_2px_6px_rgba(0,0,0,0.7),inset_0_1px_1px_rgba(255,255,255,0.25)]"
              : "translate-x-0 bg-gradient-to-b from-white via-[#F8FAFC] to-[#E2E8F0] border border-white shadow-[0_2px_5px_rgba(15,23,42,0.28),inset_0_1px_1px_rgba(255,255,255,1)]"
          }`}
        >
          {mounted && isDark ? (
            <Moon className="w-3 h-3 text-[#FF9933] fill-[#FF9933]/30" />
          ) : (
            <Sun className="w-3 h-3 text-[#EA580C]" />
          )}
        </span>
      </span>

      <span
        className={`text-[10px] font-extrabold uppercase tracking-wider transition-colors ${
          isDark ? "text-slate-100" : "text-[#0B1B3D]"
        }`}
      >
        {mounted && isDark ? "Dark" : "Light"}
      </span>
    </button>
  );
}
