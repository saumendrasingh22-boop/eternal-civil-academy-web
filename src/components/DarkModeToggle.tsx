"use client";

import React, { useEffect, useLayoutEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

const STORAGE_KEY = "eca_theme_mode_v1";
const THEME_EVENT = "eca-theme-change";
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function applyThemeToRoot(active: boolean) {
  try {
    const r = document.documentElement;
    r.classList.toggle("eca-dark", active);
    if (active) {
      r.style.backgroundColor = "#070E1F";
      r.style.colorScheme = "dark";
    } else {
      r.style.backgroundColor = "";
      r.style.colorScheme = "";
    }
  } catch {}
}

export default function DarkModeToggle() {
  const [isDark, setIsDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  useIsomorphicLayoutEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      const active = saved === "dark" || document.documentElement.classList.contains("eca-dark");
      setIsDark(active);
      applyThemeToRoot(active);
    } catch {}
    setMounted(true);
  }, []);

  useEffect(() => {
    const syncFromExternal = () => {
      try {
        const active = window.localStorage.getItem(STORAGE_KEY) === "dark";
        setIsDark(active);
        applyThemeToRoot(active);
      } catch {}
    };
    window.addEventListener("storage", syncFromExternal);
    window.addEventListener(THEME_EVENT, syncFromExternal);
    return () => {
      window.removeEventListener("storage", syncFromExternal);
      window.removeEventListener(THEME_EVENT, syncFromExternal);
    };
  }, []);

  const toggleMode = () => {
    const next = !isDark;
    setIsDark(next);
    applyThemeToRoot(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
      window.dispatchEvent(new Event(THEME_EVENT));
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
      className={`group inline-flex items-center gap-1.5 rounded-full p-0.5 sm:pr-2 ${
        mounted ? "transition-all duration-300" : ""
      } select-none cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9933] ${
        isDark
          ? "bg-gradient-to-b from-[#1E293B] to-[#091224] border border-slate-500/60 shadow-[0_2px_8px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.14)]"
          : "bg-gradient-to-b from-[#1C3366] to-[#0D1E42] border border-white/25 shadow-[0_2px_8px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.18)]"
      }`}
    >
      {/* Compact iPhone Mute-Switch Style Recessed Metallic Track */}
      <span
        className={`relative inline-flex items-center w-10 h-5 rounded-full p-0.5 ${
          mounted ? "transition-all duration-300" : ""
        } ${
          isDark
            ? "bg-gradient-to-b from-[#040812] to-[#0F1B33] shadow-[inset_0_2px_4px_rgba(0,0,0,0.9)] ring-1 ring-white/10"
            : "bg-gradient-to-b from-[#09142B] to-[#152A54] shadow-[inset_0_2px_4px_rgba(0,0,0,0.6)] ring-1 ring-white/15"
        }`}
      >
        {/* Iconic iPhone Mute Orange/Saffron Tactile Indicator Bar inside Left Slot */}
        <span
          className={`absolute left-1.5 top-1/2 -translate-y-1/2 w-1 h-2.5 rounded-full ${
            mounted ? "transition-opacity duration-300" : ""
          } ${
            isDark
              ? "bg-gradient-to-b from-[#FF9933] to-[#EA580C] opacity-100 shadow-[0_0_6px_rgba(255,153,51,0.95)]"
              : "opacity-0"
          }`}
        />

        {/* Compact Brushed-Metal Sliding Switch Thumb */}
        <span
          className={`relative z-10 w-4 h-4 rounded-full flex items-center justify-center ${
            mounted ? "transition-all duration-300 ease-out" : ""
          } ${
            isDark
              ? "translate-x-5 bg-gradient-to-b from-[#334155] via-[#1E293B] to-[#0F172A] border border-slate-400/50 shadow-[0_1px_4px_rgba(0,0,0,0.8),inset_0_1px_0.5px_rgba(255,255,255,0.3)]"
              : "translate-x-0 bg-gradient-to-b from-white via-[#F8FAFC] to-[#E2E8F0] border border-white shadow-[0_1px_4px_rgba(0,0,0,0.4),inset_0_1px_0.5px_rgba(255,255,255,1)]"
          }`}
        >
          {mounted && isDark ? (
            <Moon className="w-2.5 h-2.5 text-[#FF9933] fill-[#FF9933]/35" />
          ) : (
            <Sun className="w-2.5 h-2.5 text-[#EA580C]" />
          )}
        </span>
      </span>

      <span className="hidden sm:inline text-[10px] font-extrabold uppercase tracking-wider text-slate-100">
        {mounted && isDark ? "Dark" : "Light"}
      </span>
    </button>
  );
}
