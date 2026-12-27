"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

declare global {
  interface Window {
    __ecaTestActive?: boolean;
  }
}

/**
 * Returns true if the given pathname + search is the MAIN landing page of a top-level tab
 * (i.e. NOT Home "/" and NOT a nested sub-page/sub-view inside a tab).
 */
function isTabMainPage(pathname: string, search: string): boolean {
  if (!pathname || pathname === "/") return false;
  const sp = new URLSearchParams(search || "");
  if (pathname === "/test-series") return !sp.get("series") && !sp.get("test") && !sp.get("testId");
  if (pathname === "/material") return !sp.get("tab") && !sp.get("date");
  // Any single-segment top-level tab page (/current-affairs, /batches, /pyq, /syllabus, /schemes, /monthly-magazine, /state-special, /student-hub, etc.)
  const segments = pathname.split("/").filter(Boolean);
  return segments.length === 1;
}

/**
 * Builds the exact step-by-step ancestor chain back to Home ("/") for any deep-linked URL.
 * Example:
 *  - /test-series/live-cbt?series=uppcs-2027  -> ["/", "/test-series", "/test-series?series=uppcs-2027"]
 *  - /test-series?series=uppcs-2027           -> ["/", "/test-series"]
 *  - /material?tab=daily-pdf&date=2026-12-14  -> ["/", "/material"]
 *  - /batches/upsc-2027                       -> ["/", "/batches"]
 *  - /test-series                             -> ["/"]
 *  - /                                        -> []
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

  if (pathname === "/daily-practice-test/live-cbt") {
    const from = (sp.get("from") || "").trim().toLowerCase();
    if (from === "test-series") return ["/", "/test-series"];
    if (from === "home") return ["/"];
    return ["/", "/daily-practice-test"];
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
  const pathname = usePathname() || "/";
  const router = useRouter();
  const renderedPathRef = useRef<string>(pathname);
  const wasOnTabMainRef = useRef<boolean>(false);
  const homeBackPressMsRef = useRef<number>(0);
  const rearmTimerRef = useRef<number | null>(null);
  const [showExitToast, setShowExitToast] = useState<boolean>(false);

  useEffect(() => {
    renderedPathRef.current = pathname;
    if (typeof window !== "undefined") {
      wasOnTabMainRef.current = isTabMainPage(pathname, window.location.search || "");
      try {
        window.sessionStorage.setItem("eca_session_alive_v1", "1");
      } catch {}
      if (!pathname.startsWith("/test-series/live-cbt") && !pathname.startsWith("/daily-practice-test/live-cbt") && pathname !== "/") {
        try {
          window.localStorage.removeItem("eca_active_cbt_session_v1");
        } catch {}
      }
      if (pathname === "/") {
        try {
          window.localStorage.removeItem("eca_last_exited_tab_v1");
        } catch {}
      }
    }
  }, [pathname]);

  // Record last non-CBT tab ONLY on pagehide (actual tab/app close), NEVER hijacking visibilitychange
  // so returning after viewing a downloaded PDF keeps the user at the EXACT same page, tab, and scroll position.
  // On a true cold re-open (browser/PWA killed & reopened), layout.tsx redirects non-CBT tabs to Home ("/").
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (pathname === "/" || pathname.startsWith("/test-series/live-cbt") || pathname.startsWith("/daily-practice-test/live-cbt") || pathname.startsWith("/admin")) {
      return;
    }

    const recordTabExit = () => {
      try {
        if (window.__ecaTestActive) return;
        if (document.querySelector(".razorpay-container, [role='dialog']")) return;
        window.localStorage.setItem(
          "eca_last_exited_tab_v1",
          JSON.stringify({
            path: window.location.pathname || "/",
            full: (window.location.pathname || "/") + (window.location.search || ""),
            at: Date.now(),
          })
        );
      } catch {}
    };

    window.addEventListener("pagehide", recordTabExit);
    return () => {
      window.removeEventListener("pagehide", recordTabExit);
    };
  }, [pathname]);

  // 1. Keep manual scrollRestoration on Home ("/") and Test Series routes so browser never clamps scrollY onto Footer
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if ("scrollRestoration" in window.history) {
        window.history.scrollRestoration =
          pathname === "/" || pathname.startsWith("/test-series") ? "manual" : "auto";
      }
      if (pathname === "/" && !window.location.hash) {
        window.scrollTo(0, 0);
        requestAnimationFrame(() => {
          if (window.location.pathname === "/" && !window.location.hash) {
            window.scrollTo(0, 0);
          }
        });
      }
    } catch {}
  }, [pathname]);

  // 2. Home Tab Double-Back-to-Exit Guard:
  //    On Home ("/"), 1st Back shows "Press Back again to exit" (2.2s); 2nd Back exits app/website cleanly!
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (pathname !== "/") {
      setShowExitToast(false);
      homeBackPressMsRef.current = 0;
      if (rearmTimerRef.current) {
        window.clearTimeout(rearmTimerRef.current);
        rearmTimerRef.current = null;
      }
      return;
    }

    // Arm single lightweight Home exit guard if not already on top
    try {
      if (!window.history.state?.ecaHomeExitGuard) {
        window.history.pushState(
          { ...(window.history.state || {}), ecaHomeExitGuard: true },
          "",
          window.location.pathname + window.location.search + window.location.hash
        );
      }
    } catch {}

    const onHomePopState = () => {
      if (window.__ecaTestActive) return;
      if (renderedPathRef.current !== "/") return;
      // Only handle when still on "/"
      if (window.location.pathname !== "/") return;

      const now = Date.now();
      if (now - homeBackPressMsRef.current < 2200) {
        // 2nd Back within 2.2s -> allow clean exit!
        setShowExitToast(false);
        homeBackPressMsRef.current = 0;
        if (rearmTimerRef.current) {
          window.clearTimeout(rearmTimerRef.current);
          rearmTimerRef.current = null;
        }
        return;
      }

      // 1st Back on Home -> show compact exit toast; re-arm guard after 2.2s if user doesn't press again
      homeBackPressMsRef.current = now;
      setShowExitToast(true);
      if (rearmTimerRef.current) window.clearTimeout(rearmTimerRef.current);
      rearmTimerRef.current = window.setTimeout(() => {
        setShowExitToast(false);
        homeBackPressMsRef.current = 0;
        if (renderedPathRef.current === "/" && window.location.pathname === "/") {
          try {
            if (!window.history.state?.ecaHomeExitGuard) {
              window.history.pushState(
                { ...(window.history.state || {}), ecaHomeExitGuard: true },
                "",
                window.location.pathname + window.location.search + window.location.hash
              );
            }
          } catch {}
        }
      }, 2200);
    };

    window.addEventListener("popstate", onHomePopState);
    return () => {
      window.removeEventListener("popstate", onHomePopState);
      if (rearmTimerRef.current) {
        window.clearTimeout(rearmTimerRef.current);
        rearmTimerRef.current = null;
      }
    };
  }, [pathname]);

  // 3. External Deep-Link Multi-Level Back Chain + Tab-Main-Page -> Direct-to-Home Safety Net:
  //    Sub-view -> Tab Main Page -> Home ("/") -> Double Back to Exit Website
  useEffect(() => {
    if (typeof window === "undefined") return;

    let hasInternalNav = false;
    try {
      hasInternalNav = Boolean(window.sessionStorage.getItem("eca_internal_nav_v1"));
    } catch {}
    const isExternalEntry =
      !hasInternalNav &&
      (!document.referrer || !document.referrer.startsWith(window.location.origin));

    try {
      window.sessionStorage.setItem("eca_internal_nav_v1", "1");
    } catch {}

    const chain = getBreadcrumbChain(pathname, window.location.search || "");
    if (isExternalEntry && chain.length > 0 && !window.history.state?.ecaChainBuilt) {
      try {
        const currentFull = window.location.pathname + window.location.search + window.location.hash;
        // Replace external entry with Home ("/") so Home sits cleanly at root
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
      // Live CBT owns its own clean SPA return to /test-series; never hijack its exit popstate
      if (renderedPathRef.current.startsWith("/test-series/live-cbt") || renderedPathRef.current.startsWith("/daily-practice-test/live-cbt")) return;

      const nowPath = window.location.pathname || "/";
      const nowSearch = window.location.search || "";

      // Failsafe: Phone Back from /daily-practice-test must NEVER re-enter an exited /daily-practice-test/live-cbt test
      if (nowPath === "/daily-practice-test/live-cbt") {
        const fromPath = renderedPathRef.current || "";
        if (fromPath === "/daily-practice-test" || fromPath === "/test-series") {
          router.replace("/");
          return;
        }
      }

      // Failsafe: Phone Back from /test-series or /test-series/<slug> must NEVER re-enter an exited /test-series/live-cbt test
      if (nowPath === "/test-series/live-cbt") {
        const fromPath = renderedPathRef.current || "";
        if (fromPath === "/test-series") {
          router.replace("/");
          return;
        }
        if (fromPath.startsWith("/test-series/")) {
          router.replace("/test-series", { scroll: false });
          return;
        }
      }

      // Pre-align scroll position when stepping back from /test-series/<slug> -> /test-series so the dark-blue Footer never flashes
      if (nowPath === "/test-series" && renderedPathRef.current.startsWith("/test-series/")) {
        try {
          const savedFrontY = Number(window.sessionStorage.getItem("eca_series_front_scrollY_v1"));
          if (Number.isFinite(savedFrontY) && savedFrontY >= 0 && window.sessionStorage.getItem("eca_series_front_scrollY_v1") !== null) {
            window.scrollTo({ top: savedFrontY, behavior: "auto" });
          } else {
            window.scrollTo({ top: 0, behavior: "auto" });
          }
        } catch {}
      }

      // Same-route query transitions (e.g. /test-series?series=X <-> /test-series) are owned by that page
      if (nowPath === renderedPathRef.current) {
        wasOnTabMainRef.current = isTabMainPage(nowPath, nowSearch);
        return;
      }

      const target = ev.state?.ecaChainTarget;
      if (typeof target === "string" && target.startsWith("/")) {
        try {
          const targetUrl = new URL(target, window.location.origin);
          if (targetUrl.pathname !== renderedPathRef.current) {
            router.replace(target);
          }
          return;
        } catch {
          router.replace(target);
          return;
        }
      }

      // Keep normal browser history smooth without unexpectedly redirecting across tabs

      wasOnTabMainRef.current = isTabMainPage(nowPath, nowSearch);
    };

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [pathname, router]);

  // 4. Desktop Backspace (outside text inputs):
  //    - Inside any tab / sub-page -> strictly 1 step back in sequence
  //    - On Tab Main Page -> directly to Home ("/")
  //    - On Home ("/") -> 1st press shows "Press Back again to exit", 2nd press within 2.2s exits cleanly!
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Backspace") return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (window.__ecaTestActive) return;
      // Live CBT owns its own Backspace handling across Instructions, Live Attempt, Solutions, and Scorecard
      if (renderedPathRef.current.startsWith("/test-series/live-cbt") || renderedPathRef.current.startsWith("/daily-practice-test/live-cbt")) return;
      // Never hijack Backspace when any modal/dialog overlay is open
      if (document.querySelector('[role="dialog"][aria-modal="true"], [data-eca-modal="true"]')) return;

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

      // If on Home ("/"): 1st Backspace pops guard & shows toast; 2nd Backspace within 2.2s exits!
      if (renderedPathRef.current === "/") {
        const now = Date.now();
        if (now - homeBackPressMsRef.current < 2200) {
          setShowExitToast(false);
          homeBackPressMsRef.current = 0;
          if (window.history.length > 1) {
            window.history.back();
          } else {
            window.close();
          }
          return;
        }
        // Trigger 1st Backspace -> pops homeGuard (which shows toast via onHomePopState)
        if (window.history.state?.ecaHomeExitGuard) {
          window.history.back();
        } else {
          homeBackPressMsRef.current = now;
          setShowExitToast(true);
          if (rearmTimerRef.current) window.clearTimeout(rearmTimerRef.current);
          rearmTimerRef.current = window.setTimeout(() => {
            setShowExitToast(false);
            homeBackPressMsRef.current = 0;
          }, 2200);
        }
        return;
      }

      // If on ANY Tab's Main Page -> go straight to Home ("/") without entering another tab!
      if (isTabMainPage(window.location.pathname || "/", window.location.search || "")) {
        router.replace("/");
        return;
      }

      // Otherwise inside a sub-view/nested page -> step strictly 1 ancestor level back (never fly out of website)
      const chain = getBreadcrumbChain(window.location.pathname || "/", window.location.search || "");
      if (chain.length > 0) {
        router.replace(chain[chain.length - 1], { scroll: false });
      } else {
        router.replace("/");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);

  if (!showExitToast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-8 left-1/2 -translate-x-1/2 z-[10050] px-4 py-2.5 rounded-full bg-[#0B1B3D]/95 text-white text-xs sm:text-sm font-bold shadow-xl border border-white/15 whitespace-nowrap pointer-events-none"
    >
      Press Back again to exit
    </div>
  );
}
