"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

declare global {
  interface Window {
    __ecaTestActive?: boolean;
  }
}

export default function GlobalBackGuard() {
  const pathname = usePathname();
  const [exitToast, setExitToast] = useState(false);
  const lastBackPressRef = useRef<number>(0);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const armedRootRef = useRef(false);

  // Preserve exact scroll position on step-by-step Back navigation
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if ("scrollRestoration" in window.history) {
        window.history.scrollRestoration = "auto";
      }
    } catch {}
  }, []);

  // Desktop Backspace (outside text inputs) -> 1 step back in-place (unless a test guard handles it)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Backspace") return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (window.__ecaTestActive) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() || "";
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      e.preventDefault();
      window.history.back();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Root ("/") double-back-to-exit guard for Mobile / PWA:
  // 1st Back at root -> toast ("Press Back again to exit"), 2nd Back within 2.2s -> closes app cleanly
  useEffect(() => {
    if (typeof window === "undefined") return;

    if (pathname !== "/") {
      armedRootRef.current = false;
      setExitToast(false);
      return;
    }

    // Arm a single root sentinel so 1st Back at root warns instead of closing abruptly
    if (!window.history.state?.ecaRootExitGuard && !armedRootRef.current) {
      try {
        window.history.pushState(
          { ...(window.history.state || {}), ecaRootExitGuard: true },
          "",
          window.location.href
        );
        armedRootRef.current = true;
      } catch {}
    }

    const onPopState = () => {
      if (window.__ecaTestActive) return;
      if (window.location.pathname !== "/") return;

      const now = Date.now();
      if (now - lastBackPressRef.current < 2200) {
        // 2nd Back press within 2.2s -> allow app/tab to close cleanly
        setExitToast(false);
        armedRootRef.current = false;
        try {
          window.close();
        } catch {}
        return;
      }

      // 1st Back press at root -> stay in place & show exit prompt
      lastBackPressRef.current = now;
      setExitToast(true);
      try {
        window.history.pushState(
          { ...(window.history.state || {}), ecaRootExitGuard: true },
          "",
          window.location.href
        );
        armedRootRef.current = true;
      } catch {}

      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setExitToast(false);
      }, 2200);
    };

    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [pathname]);

  if (!exitToast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 sm:bottom-6 left-1/2 -translate-x-1/2 z-[120] bg-[#0B1B3D] text-white text-xs font-extrabold px-4 py-2.5 rounded-full shadow-2xl border border-[#FF9933]/60 whitespace-nowrap pointer-events-none"
    >
      बाहर निकलने के लिए फिर से बैक दबाएं &bull; Press Back again to exit
    </div>
  );
}
