"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

declare global {
  interface Window {
    __ecaTestActive?: boolean;
  }
}

function getParentTabForDeepPath(pathname: string): string | null {
  if (!pathname || pathname === "/") return null;
  if (pathname.startsWith("/test-series/")) return "/test-series";
  if (pathname.startsWith("/current-affairs/")) return "/current-affairs";
  if (pathname.startsWith("/batches/")) return "/batches";
  if (pathname.startsWith("/state-special/")) return "/state-special";
  if (pathname.startsWith("/student-hub/")) return "/student-hub";
  if (pathname.startsWith("/p/")) return "/";
  return null;
}

export default function GlobalBackGuard() {
  const pathname = usePathname();
  const router = useRouter();

  // 1. Preserve exact scroll position when stepping 1 step back
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if ("scrollRestoration" in window.history) {
        window.history.scrollRestoration = "auto";
      }
    } catch {}
  }, []);

  // 2. External Deep-Link Back Guard (WhatsApp / Telegram -> stay inside website tab on Back!)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const parentTab = getParentTabForDeepPath(pathname || "");
    const hasInternalNav = Boolean(window.sessionStorage.getItem("eca_internal_nav_v1"));
    const isExternalEntry =
      !hasInternalNav &&
      (!document.referrer || !document.referrer.startsWith(window.location.origin));

    try {
      window.sessionStorage.setItem("eca_internal_nav_v1", "1");
    } catch {}

    if (parentTab && isExternalEntry && !window.history.state?.ecaDeepGuarded) {
      try {
        const currentUrl = window.location.pathname + window.location.search + window.location.hash;
        window.history.replaceState({ ecaDeepParent: parentTab }, "", parentTab);
        window.history.pushState({ ecaDeepGuarded: true, parentTab }, "", currentUrl);
      } catch {}
    }

    const onPopState = (ev: PopStateEvent) => {
      if (window.__ecaTestActive) return;
      const targetParent = ev.state?.ecaDeepParent;
      if (typeof targetParent === "string" && targetParent.startsWith("/")) {
        router.replace(targetParent);
      }
    };

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [pathname, router]);

  // 3. Desktop Backspace (outside text inputs) -> strictly 1 step back in-place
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
