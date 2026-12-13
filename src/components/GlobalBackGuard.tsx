"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    __ecaTestActive?: boolean;
  }
}

export default function GlobalBackGuard() {
  // 1. Preserve exact scroll position when stepping 1 step back (never jump to top/bottom)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if ("scrollRestoration" in window.history) {
        window.history.scrollRestoration = "auto";
      }
    } catch {}
  }, []);

  // 2. Desktop Backspace (outside text inputs) -> strictly 1 step back in-place
  //    Never closes the app prematurely; when a test is active, the test's own Pause/Submit/Close modal handles it.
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

      if (window.history.length > 1) {
        e.preventDefault();
        window.history.back();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return null;
}
