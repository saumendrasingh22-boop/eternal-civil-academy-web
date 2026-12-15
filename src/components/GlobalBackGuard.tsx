"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

declare global {
  interface Window {
    __ecaTestActive?: boolean;
  }
}

/**
 * Builds the exact step-by-step ancestor chain back to Home ("/") for any deep-linked URL.
 * Example:
 *  - /test-series/live-cbt?series=uppcs-2027  -> ["/", "/test-series", "/test-series?series=uppcs-2027"]
 *  - /test-series?series=uppcs-2027           -> ["/", "/test-series"]
 *  - /material?tab=daily-pdf&date=2026-12-14  -> ["/", "/material"]
 *  - /batches/upsc-2027                       -> ["/", "/batches"]
 *  - /test-series                             -> ["/"]
 *  - /                                        -> []  (Back on Home exits website)
 */
function getBreadcrumbChain(pathname: string, search: string): string[] {
  if (!pathname || pathname === "/") return [];

  const sp = new URLSearchParams(search || "");

  if (pathname === "/test-series/live-cbt") {
    const series = (sp.get("series") || "").trim();
    if (series) {
      return ["/", "/test-series", `/test-series?series=${encodeURIComponent(series)}`];
    }
    return ["/", "/test-series"];
  }

  if (pathname.startsWith("/test-series/")) {
    return ["/", "/test-series"];
  }

  if (pathname === "/test-series") {
    const series = (sp.get("series") || "").trim();
    if (series) {
      return ["/", "/test-series"];
    }
    return ["/"];
  }

  if (pathname === "/material") {
    if (sp.get("tab") || sp.get("date")) {
      return ["/", "/material"];
    }
    return ["/"];
  }

  if (pathname.startsWith("/current-affairs/")) return ["/", "/current-affairs"];
  if (pathname.startsWith("/batches/")) return ["/", "/batches"];
  if (pathname.startsWith("/state-special/")) return ["/", "/state-special"];
  if (pathname.startsWith("/student-hub/")) return ["/", "/student-hub"];

  // Any other top-level page (/pyq, /syllabus, /schemes, /p/..., etc.) steps back to Home ("/")
  return ["/"];
}

export default function GlobalBackGuard() {
  const pathname = usePathname();
  const router = useRouter();
  const renderedPathRef = useRef<string>(pathname || "/");

  useEffect(() => {
    renderedPathRef.current = pathname || "/";
  }, [pathname]);

  // 1. Keep manual scrollRestoration on Test Series routes so browser never clamps scrollY onto Footer during Back
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if ("scrollRestoration" in window.history) {
        window.history.scrollRestoration = pathname?.startsWith("/test-series") ? "manual" : "auto";
      }
    } catch {}
  }, [pathname]);

  // 2. External Deep-Link Multi-Level Back Chain:
  //    Test -> Test Series -> All Test Series -> Home ("/") -> Exit Website
  useEffect(() => {
    if (typeof window === "undefined") return;

    const hasInternalNav = Boolean(window.sessionStorage.getItem("eca_internal_nav_v1"));
    const isExternalEntry =
      !hasInternalNav &&
      (!document.referrer || !document.referrer.startsWith(window.location.origin));

    try {
      window.sessionStorage.setItem("eca_internal_nav_v1", "1");
    } catch {}

    const chain = getBreadcrumbChain(pathname || "/", window.location.search || "");
    if (isExternalEntry && chain.length > 0 && !window.history.state?.ecaChainBuilt) {
      try {
        const currentFull = window.location.pathname + window.location.search + window.location.hash;
        // Replace external entry with Home ("/") so pressing Back on Home exits the website
        window.history.replaceState(
          { ecaChainTarget: chain[0], ecaChainBuilt: true },
          "",
          chain[0]
        );
        // Push each intermediate parent tab
        for (let i = 1; i < chain.length; i++) {
          const isSeriesRoot = chain[i] === "/test-series";
          window.history.pushState(
            {
              ecaChainTarget: chain[i],
              ecaChainBuilt: true,
              ...(isSeriesRoot ? { ecaSeriesRoot: true } : {}),
            },
            "",
            chain[i]
          );
        }
        // Push the current deep-linked URL on top
        window.history.pushState(
          { ecaChainCurrent: true, ecaChainBuilt: true },
          "",
          currentFull
        );
      } catch {}
    }

    const onPopState = (ev: PopStateEvent) => {
      if (window.__ecaTestActive) return;
      const target = ev.state?.ecaChainTarget;
      if (typeof target === "string" && target.startsWith("/")) {
        try {
          const targetUrl = new URL(target, window.location.origin);
          // If stepping across different Next.js routes (e.g. /test-series -> / or /live-cbt -> /test-series?series=X),
          // navigate cleanly with router.replace so the browser history index stays intact.
          if (targetUrl.pathname !== renderedPathRef.current) {
            router.replace(target);
          }
        } catch {
          router.replace(target);
        }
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
