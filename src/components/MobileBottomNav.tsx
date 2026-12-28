"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, GraduationCap, Newspaper, FileCheck2, BookOpen } from "lucide-react";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/current-affairs", label: "Daily CA", icon: Newspaper },
  { href: "/test-series", label: "Test Series", icon: FileCheck2 },
  { href: "/material", label: "Material", icon: BookOpen },
  { href: "/batches", label: "Batch", icon: GraduationCap },
] as const;

const NAV_ROUTES = NAV_ITEMS.map((i) => i.href);

function hasHorizontalScrollableAncestor(startEl: EventTarget | null): boolean {
  let el = startEl instanceof HTMLElement ? startEl : null;
  while (el && el !== document.body && el !== document.documentElement) {
    const tag = el.tagName;
    if (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      el.isContentEditable ||
      el.getAttribute("role") === "dialog" ||
      el.getAttribute("aria-modal") === "true" ||
      el.classList.contains("eca-cbt-shell")
    ) {
      return true;
    }
    const style = window.getComputedStyle(el);
    const ox = style.overflowX;
    if ((ox === "auto" || ox === "scroll") && el.scrollWidth > el.clientWidth + 6) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

export default function MobileBottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [pressedHref, setPressedHref] = useState<string | null>(null);
  const pressTimerRef = useRef<number | null>(null);
  const pillTrackRef = useRef<HTMLDivElement | null>(null);
  const shouldSoftFadeRef = useRef(false);
  const [optimisticIdx, setOptimisticIdx] = useState<number | null>(null);
  const navFallbackTimerRef = useRef<number | null>(null);

  const clearNavFallback = () => {
    if (navFallbackTimerRef.current) {
      window.clearTimeout(navFallbackTimerRef.current);
      navFallbackTimerRef.current = null;
    }
  };

  const armNavFallback = (href: string) => {
    if (typeof window === "undefined") return;
    clearNavFallback();
    const targetPath = (href.split("?")[0] || "/").replace(/\/+$/, "") || "/";
    navFallbackTimerRef.current = window.setTimeout(() => {
      navFallbackTimerRef.current = null;
      const nowPath = (window.location.pathname || "/").replace(/\/+$/, "") || "/";
      const arrived =
        nowPath === targetPath || (targetPath !== "/" && nowPath.startsWith(targetPath + "/"));
      if (!arrived) {
        setOptimisticIdx(null);
        window.location.assign(href);
      }
    }, 3200);
  };

  const curPath = (pathname || "/").replace(/\/+$/, "") || "/";
  const routeActiveIdx = NAV_ITEMS.findIndex((item) =>
    item.href === "/" ? curPath === "/" : curPath === item.href || curPath.startsWith(item.href + "/")
  );
  const displayActiveIdx = optimisticIdx !== null ? optimisticIdx : routeActiveIdx;

  // Clear optimistic highlight & fallback timer once target route arrives (or on bfcache restore)
  useEffect(() => {
    clearNavFallback();
    setOptimisticIdx(null);
  }, [pathname]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPageShow = () => {
      clearNavFallback();
      setOptimisticIdx(null);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  // Smoothly slide active indicator pill inside the bottom nav (never moves <main>!)
  useIsomorphicLayoutEffect(() => {
    const pill = pillTrackRef.current;
    if (!pill || displayActiveIdx < 0) return;
    pill.style.transition = "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
    pill.style.transform = `translate3d(${displayActiveIdx * 100}%, 0, 0)`;
  }, [displayActiveIdx]);

  // Ultra-clean opacity-only crossfade on tab switch (ZERO horizontal transform = ZERO screen wobble!)
  useIsomorphicLayoutEffect(() => {
    if (!shouldSoftFadeRef.current || typeof document === "undefined") return;
    shouldSoftFadeRef.current = false;

    const mainEl = document.querySelector("main") as HTMLElement | null;
    if (!mainEl) return;

    mainEl.style.transition = "none";
    mainEl.style.opacity = "0.9";
    const raf = window.requestAnimationFrame(() => {
      mainEl.style.transition = "opacity 140ms ease-out";
      mainEl.style.opacity = "1";
    });
    const clean = window.setTimeout(() => {
      mainEl.style.transition = "";
      mainEl.style.opacity = "";
    }, 170);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(clean);
    };
  }, [pathname]);

  const triggerTabPress = (href: string) => {
    if (pressTimerRef.current) window.clearTimeout(pressTimerRef.current);
    setPressedHref(href);
    pressTimerRef.current = window.setTimeout(() => {
      pressTimerRef.current = null;
      setPressedHref((cur) => (cur === href ? null : cur));
    }, 200);
  };

  // Prefetch all 5 bottom-nav routes on idle so switching is instant
  useEffect(() => {
    const run = () => {
      for (const r of NAV_ROUTES) {
        try {
          router.prefetch(r);
        } catch {}
      }
    };
    if (typeof (window as any).requestIdleCallback === "function") {
      const id = (window as any).requestIdleCallback(run, { timeout: 1200 });
      return () => {
        try {
          (window as any).cancelIdleCallback(id);
        } catch {}
      };
    }
    const tid = window.setTimeout(run, 450);
    return () => window.clearTimeout(tid);
  }, [router]);

  // Rock-solid, passive-only horizontal swipe between the 5 mobile tabs
  // Never transforms <main> and never mutates body overflow -> 0% screen wobble, 100% native vertical scroll!
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (curPath.startsWith("/test-series/live-cbt") || curPath.startsWith("/daily-practice-test/live-cbt") || (curPath.startsWith("/test-series/") && curPath !== "/test-series")) return;
    if (routeActiveIdx === -1) return;

    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let tracking = false;
    let axis: "none" | "x" | "y" = "none";

    const resetPill = () => {
      const pill = pillTrackRef.current;
      if (!pill) return;
      pill.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
      pill.style.transform = `translate3d(${routeActiveIdx * 100}%, 0, 0)`;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (window.innerWidth >= 1024 || e.touches.length !== 1) {
        tracking = false;
        return;
      }
      if (document.querySelector(".eca-cbt-shell, [aria-modal='true'], [data-eca-series-detail='1']")) {
        tracking = false;
        return;
      }
      if (hasHorizontalScrollableAncestor(e.target)) {
        tracking = false;
        return;
      }
      const t = e.touches[0];
      // Keep 24px screen-edge free for Android/iOS system back gesture
      if (t.clientX < 24 || t.clientX > window.innerWidth - 24) {
        tracking = false;
        return;
      }
      startX = t.clientX;
      startY = t.clientY;
      startTime = Date.now();
      axis = "none";
      tracking = true;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (axis === "none") {
        if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;
        // Strict horizontal-intent ratio (2.0x) so normal thumb scrolling NEVER triggers swipe
        if (Math.abs(dx) > Math.abs(dy) * 2.0) {
          axis = "x";
        } else {
          axis = "y";
          tracking = false;
          return;
        }
      }
      if (axis !== "x") return;

      // Gently preview only the bottom-nav pill (never moves the page itself!)
      const pill = pillTrackRef.current;
      if (pill) {
        const swipingLeft = dx < 0;
        const nextIdx = swipingLeft ? routeActiveIdx + 1 : routeActiveIdx - 1;
        if (nextIdx >= 0 && nextIdx < NAV_ROUTES.length) {
          const w = Math.max(320, window.innerWidth);
          const frac = Math.max(-0.85, Math.min(0.85, -dx / (w * 0.55)));
          pill.style.transition = "none";
          pill.style.transform = `translate3d(${(routeActiveIdx + frac) * 100}%, 0, 0)`;
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!tracking) return;
      tracking = false;
      if (axis !== "x") return;

      const t = e.changedTouches[0];
      if (!t) {
        resetPill();
        return;
      }
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = Math.abs(dx) / elapsed;

      const swipingLeft = dx < 0;
      const nextIdx = swipingLeft ? routeActiveIdx + 1 : routeActiveIdx - 1;
      const validHorizontal = Math.abs(dx) > Math.abs(dy) * 1.8;
      const shouldCommit =
        validHorizontal &&
        nextIdx >= 0 &&
        nextIdx < NAV_ROUTES.length &&
        (Math.abs(dx) >= 68 || (Math.abs(dx) >= 42 && velocity >= 0.35));

      if (!shouldCommit) {
        resetPill();
        return;
      }

      const targetHref = NAV_ROUTES[nextIdx];
      try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(8);
        }
      } catch {}

      triggerTabPress(targetHref);
      setOptimisticIdx(nextIdx);
      shouldSoftFadeRef.current = true;
      armNavFallback(targetHref);

      try {
        window.dispatchEvent(new CustomEvent("eca-tab-reset", { detail: { href: targetHref } }));
      } catch {}

      if (curPath !== "/") {
        router.replace(targetHref);
      } else {
        router.push(targetHref);
      }
    };

    const onTouchCancel = () => {
      if (!tracking) return;
      tracking = false;
      if (axis === "x") resetPill();
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchCancel, { passive: true });

    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [curPath, routeActiveIdx, router]);

  useEffect(() => {
    return () => {
      if (pressTimerRef.current) window.clearTimeout(pressTimerRef.current);
      clearNavFallback();
    };
  }, []);

  const handleTabClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string, idx: number) => {
    triggerTabPress(href);
    const norm = (p: string) => (p || "/").replace(/\/+$/, "") || "/";
    const current = norm(typeof window !== "undefined" ? window.location.pathname : pathname || "/");
    const targetPath = norm(href.split("?")[0] || "/");
    const isSameTab =
      current === targetPath || (targetPath !== "/" && current.startsWith(targetPath + "/"));

    if (isSameTab) {
      e.preventDefault();
      e.stopPropagation();
      try {
        window.dispatchEvent(new CustomEvent("eca-tab-reset", { detail: { href } }));
        if (current !== targetPath || window.location.search) {
          router.replace(href);
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
        window.dispatchEvent(new CustomEvent("eca-app-refresh"));
      } catch {}
      return;
    }

    if (routeActiveIdx >= 0 && idx !== routeActiveIdx) {
      setOptimisticIdx(idx);
      shouldSoftFadeRef.current = true;
      armNavFallback(href);
    }
    try {
      window.dispatchEvent(new CustomEvent("eca-tab-reset", { detail: { href } }));
    } catch {}
  };

  return (
    <nav
      aria-label="Main Mobile Navigation"
      className="eca-main-bottom-nav lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 shadow-[0_-4px_14px_rgba(0,0,0,0.08)] overflow-hidden"
    >
      <div className="relative grid grid-cols-5 h-16 px-1">
        {/* Smooth Sliding Active Tab Indicator Pill + Top Bar (strictly inside bottom nav) */}
        {displayActiveIdx >= 0 && (
          <div
            ref={pillTrackRef}
            aria-hidden="true"
            style={{ width: "20%" }}
            className="pointer-events-none absolute top-0 bottom-0 left-0 flex flex-col items-center justify-center px-1.5 py-1 will-change-transform"
          >
            <span className="eca-nav-sliding-bar absolute top-0 w-8 h-[2.5px] rounded-b-full" />
            <span className="eca-nav-sliding-pill w-full h-full rounded-xl" />
          </div>
        )}

        {NAV_ITEMS.map((item, idx) => {
          const Icon = item.icon;
          const active = displayActiveIdx === idx;
          const isPressed = pressedHref === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              replace={pathname !== "/"}
              onClick={(e) => handleTabClick(e, item.href, idx)}
              className={`eca-main-tab relative z-10 ${isPressed ? "eca-tab-pressed" : ""} flex flex-col items-center justify-center py-1.5 my-0.5 rounded-xl text-[10px] font-bold select-none transition-colors duration-200 ${
                active ? "text-[#C23B3B] dark:text-[#F87171]" : "text-slate-600 hover:text-[#0B1B3D]"
              }`}
            >
              <Icon
                className={`w-5 h-5 mb-0.5 transition-transform duration-200 ${
                  active ? "stroke-[2.5] -translate-y-[1px] scale-105" : "stroke-2"
                }`}
              />
              <span className="truncate max-w-[68px]">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
