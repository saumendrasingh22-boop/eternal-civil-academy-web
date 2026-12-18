"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, GraduationCap, Newspaper, FileCheck2, BookOpen } from "lucide-react";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

const NAV_ITEMS = [
  { href: "/", label: "Home", subtitle: "Eternal Civil Academy", icon: Home },
  { href: "/current-affairs", label: "Daily CA", subtitle: "Daily Current Affairs & News", icon: Newspaper },
  { href: "/test-series", label: "Test Series", subtitle: "UPSC & State PCS Mocks", icon: FileCheck2 },
  { href: "/material", label: "Material", subtitle: "Bilingual Notes & PDFs", icon: BookOpen },
  { href: "/batches", label: "Batch", subtitle: "Courses & Mentorship", icon: GraduationCap },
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

  // Zero-rerender DOM refs for true 60/120fps 1:1 finger tracking
  const pillTrackRef = useRef<HTMLDivElement | null>(null);
  const leftPeekRef = useRef<HTMLDivElement | null>(null);
  const rightPeekRef = useRef<HTMLDivElement | null>(null);
  const leftBarRef = useRef<HTMLDivElement | null>(null);
  const rightBarRef = useRef<HTMLDivElement | null>(null);
  const pendingEnterDirRef = useRef<"next" | "prev" | null>(null);
  const commitTimerRef = useRef<number | null>(null);

  const [optimisticIdx, setOptimisticIdx] = useState<number | null>(null);

  const curPath = (pathname || "/").replace(/\/+$/, "") || "/";
  const routeActiveIdx = NAV_ITEMS.findIndex((item) =>
    item.href === "/" ? curPath === "/" : curPath === item.href || curPath.startsWith(item.href + "/")
  );
  const displayActiveIdx = optimisticIdx !== null ? optimisticIdx : routeActiveIdx;

  const prevItem = routeActiveIdx > 0 ? NAV_ITEMS[routeActiveIdx - 1] : null;
  const nextItem = routeActiveIdx >= 0 && routeActiveIdx < NAV_ITEMS.length - 1 ? NAV_ITEMS[routeActiveIdx + 1] : null;

  // Clear optimistic highlight & hide any peek panels once route arrives
  useEffect(() => {
    setOptimisticIdx(null);
    const hidePeek = (el: HTMLDivElement | null, dir: "left" | "right") => {
      if (!el) return;
      el.style.transition = "opacity 140ms ease-out";
      el.style.opacity = "0";
      window.setTimeout(() => {
        el.style.visibility = "hidden";
        el.style.transition = "none";
        el.style.transform = dir === "right" ? "translate3d(100%, 0, 0)" : "translate3d(-100%, 0, 0)";
        el.style.opacity = "1";
      }, 150);
    };
    hidePeek(leftPeekRef.current, "left");
    hidePeek(rightPeekRef.current, "right");
  }, [pathname]);

  // Keep sliding pill synced with active tab (no inline React transform prop so drag is never overwritten!)
  useIsomorphicLayoutEffect(() => {
    const pill = pillTrackRef.current;
    if (!pill || displayActiveIdx < 0) return;
    pill.style.transition = "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)";
    pill.style.transform = `translate3d(${displayActiveIdx * 100}%, 0, 0)`;
  }, [displayActiveIdx]);

  // Smooth directional slide-in when arriving on a new tab
  useIsomorphicLayoutEffect(() => {
    const dir = pendingEnterDirRef.current;
    if (!dir || typeof document === "undefined") return;
    pendingEnterDirRef.current = null;

    const mainEl = document.querySelector("main") as HTMLElement | null;
    if (!mainEl) return;

    const startOffset = dir === "next" ? "20%" : "-20%";
    mainEl.style.transition = "none";
    mainEl.style.transform = `translate3d(${startOffset}, 0, 0)`;
    mainEl.style.opacity = "0.78";
    void mainEl.offsetWidth;

    const raf = window.requestAnimationFrame(() => {
      mainEl.style.transition =
        "transform 210ms cubic-bezier(0.22, 1, 0.36, 1), opacity 190ms ease-out";
      mainEl.style.transform = "translate3d(0, 0, 0)";
      mainEl.style.opacity = "1";
    });
    const clean = window.setTimeout(() => {
      mainEl.style.transition = "";
      mainEl.style.transform = "";
      mainEl.style.opacity = "";
    }, 240);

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
    }, 210);
  };

  // Prefetch all 5 bottom-nav routes on idle so swiping is instant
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

  // Mobile-only 1:1 continuous finger-tracking swipe (ZERO setState during drag, passive:false on x-lock!)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (curPath.startsWith("/test-series/live-cbt")) return;
    if (routeActiveIdx === -1) return;

    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let startTime = 0;
    let axis: "none" | "x" | "y" = "none";
    let tracking = false;
    let mainEl: HTMLElement | null = null;
    let prevBodyOverflowX = "";

    const restoreBodyOverflow = () => {
      document.body.style.overflowX = prevBodyOverflowX;
    };

    const resetVisuals = (animate: boolean) => {
      const pill = pillTrackRef.current;
      const lp = leftPeekRef.current;
      const rp = rightPeekRef.current;

      if (mainEl) {
        if (animate) {
          mainEl.style.transition = "transform 210ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out";
          mainEl.style.transform = "translate3d(0, 0, 0)";
          mainEl.style.opacity = "1";
          const capturedMain = mainEl;
          window.setTimeout(() => {
            capturedMain.style.transition = "";
            capturedMain.style.transform = "";
            capturedMain.style.opacity = "";
            restoreBodyOverflow();
          }, 230);
        } else {
          mainEl.style.transition = "";
          mainEl.style.transform = "";
          mainEl.style.opacity = "";
          restoreBodyOverflow();
        }
      } else {
        restoreBodyOverflow();
      }

      if (pill) {
        pill.style.transition = animate ? "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)" : "";
        pill.style.transform = `translate3d(${routeActiveIdx * 100}%, 0, 0)`;
      }

      const snapBackPeek = (el: HTMLDivElement | null, dir: "left" | "right") => {
        if (!el || el.style.visibility !== "visible") return;
        if (animate) {
          el.style.transition = "transform 210ms cubic-bezier(0.22, 1, 0.36, 1)";
          el.style.transform = dir === "right" ? "translate3d(100%, 0, 0)" : "translate3d(-100%, 0, 0)";
          window.setTimeout(() => {
            el.style.visibility = "hidden";
            el.style.transition = "none";
          }, 220);
        } else {
          el.style.visibility = "hidden";
          el.style.transition = "none";
          el.style.transform = dir === "right" ? "translate3d(100%, 0, 0)" : "translate3d(-100%, 0, 0)";
        }
      };
      snapBackPeek(lp, "left");
      snapBackPeek(rp, "right");
    };

    const onTouchStart = (e: TouchEvent) => {
      if (window.innerWidth >= 1024 || e.touches.length !== 1) {
        tracking = false;
        return;
      }
      if (document.querySelector(".eca-cbt-shell, [aria-modal='true']")) {
        tracking = false;
        return;
      }
      if (hasHorizontalScrollableAncestor(e.target)) {
        tracking = false;
        return;
      }
      const t = e.touches[0];
      // Leave 20px screen-edge free for Android/iOS system back gesture
      if (t.clientX < 20 || t.clientX > window.innerWidth - 20) {
        tracking = false;
        return;
      }
      if (commitTimerRef.current) {
        window.clearTimeout(commitTimerRef.current);
        commitTimerRef.current = null;
      }
      startX = t.clientX;
      startY = t.clientY;
      lastX = t.clientX;
      startTime = Date.now();
      axis = "none";
      tracking = true;
      mainEl = document.querySelector("main") as HTMLElement | null;
      prevBodyOverflowX = document.body.style.overflowX;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      lastX = t.clientX;

      if (axis === "none") {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.15) {
          axis = "x";
          document.body.style.overflowX = "hidden";
        } else {
          axis = "y";
          tracking = false;
          return;
        }
      }
      if (axis !== "x") return;

      // Prevent browser scroll/overscroll from fighting horizontal tab slide
      if (e.cancelable) e.preventDefault();

      const w = Math.max(320, window.innerWidth);
      const swipingLeft = dx < 0;
      const nextIdx = swipingLeft ? routeActiveIdx + 1 : routeActiveIdx - 1;
      const outOfBounds = nextIdx < 0 || nextIdx >= NAV_ROUTES.length;
      const effectiveDx = outOfBounds ? dx * 0.22 : Math.max(-w, Math.min(w, dx));

      // 1. Slide current <main> 1:1 with finger
      if (mainEl) {
        mainEl.style.transition = "none";
        mainEl.style.transform = `translate3d(${effectiveDx}px, 0, 0)`;
      }

      // 2. Slide adjacent incoming tab curtain pixel-for-pixel glued to <main>'s edge!
      const lp = leftPeekRef.current;
      const rp = rightPeekRef.current;
      if (!outOfBounds) {
        if (swipingLeft && rp) {
          if (lp && lp.style.visibility === "visible") lp.style.visibility = "hidden";
          rp.style.visibility = "visible";
          rp.style.opacity = "1";
          rp.style.transition = "none";
          rp.style.transform = `translate3d(${w + effectiveDx}px, 0, 0)`;
          if (rightBarRef.current) {
            rightBarRef.current.style.width = `${Math.min(100, Math.round((Math.abs(effectiveDx) / 90) * 100))}%`;
          }
        } else if (!swipingLeft && lp) {
          if (rp && rp.style.visibility === "visible") rp.style.visibility = "hidden";
          lp.style.visibility = "visible";
          lp.style.opacity = "1";
          lp.style.transition = "none";
          lp.style.transform = `translate3d(${-w + effectiveDx}px, 0, 0)`;
          if (leftBarRef.current) {
            leftBarRef.current.style.width = `${Math.min(100, Math.round((Math.abs(effectiveDx) / 90) * 100))}%`;
          }
        }

        // 3. Glide bottom-nav active pill 1:1 with finger!
        const pill = pillTrackRef.current;
        if (pill) {
          const frac = Math.max(-1, Math.min(1, -effectiveDx / (w * 0.6)));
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
      const dx = (t ? t.clientX : lastX) - startX;
      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = Math.abs(dx) / elapsed;

      const swipingLeft = dx < 0;
      const nextIdx = swipingLeft ? routeActiveIdx + 1 : routeActiveIdx - 1;
      const outOfBounds = nextIdx < 0 || nextIdx >= NAV_ROUTES.length;
      const shouldCommit = !outOfBounds && (Math.abs(dx) >= 58 || (Math.abs(dx) >= 32 && velocity >= 0.32));

      if (!shouldCommit) {
        resetVisuals(true);
        return;
      }

      // Commit swipe smoothly: finish sliding current page out & incoming tab fully in!
      const w = Math.max(320, window.innerWidth);
      const targetHref = NAV_ROUTES[nextIdx];
      const dir: "next" | "prev" = swipingLeft ? "next" : "prev";
      const activePeek = swipingLeft ? rightPeekRef.current : leftPeekRef.current;

      try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(8);
        }
      } catch {}

      triggerTabPress(targetHref);
      setOptimisticIdx(nextIdx);
      pendingEnterDirRef.current = dir;

      if (pillTrackRef.current) {
        pillTrackRef.current.style.transition = "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)";
        pillTrackRef.current.style.transform = `translate3d(${nextIdx * 100}%, 0, 0)`;
      }
      if (mainEl) {
        mainEl.style.transition = "transform 175ms cubic-bezier(0.22, 1, 0.36, 1)";
        mainEl.style.transform = `translate3d(${swipingLeft ? -w : w}px, 0, 0)`;
      }
      if (activePeek) {
        activePeek.style.transition = "transform 175ms cubic-bezier(0.22, 1, 0.36, 1)";
        activePeek.style.transform = "translate3d(0, 0, 0)";
      }

      const capturedMain = mainEl;
      commitTimerRef.current = window.setTimeout(() => {
        commitTimerRef.current = null;
        if (capturedMain) {
          capturedMain.style.transition = "";
          capturedMain.style.transform = "";
          capturedMain.style.opacity = "";
        }
        restoreBodyOverflow();
        try {
          window.dispatchEvent(new CustomEvent("eca-tab-reset", { detail: { href: targetHref } }));
        } catch {}
        if (curPath !== "/") {
          router.replace(targetHref);
        } else {
          router.push(targetHref);
        }
      }, 170);
    };

    const onTouchCancel = () => {
      if (!tracking) return;
      tracking = false;
      resetVisuals(true);
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchCancel, { passive: true });

    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchCancel);
      restoreBodyOverflow();
    };
  }, [curPath, routeActiveIdx, router]);

  useEffect(() => {
    return () => {
      if (pressTimerRef.current) window.clearTimeout(pressTimerRef.current);
      if (commitTimerRef.current) window.clearTimeout(commitTimerRef.current);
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
      pendingEnterDirRef.current = idx > routeActiveIdx ? "next" : "prev";
      setOptimisticIdx(idx);
    }
    try {
      window.dispatchEvent(new CustomEvent("eca-tab-reset", { detail: { href } }));
    } catch {}
  };

  const PrevIcon = prevItem?.icon;
  const NextIcon = nextItem?.icon;

  return (
    <>
      {/* Pre-mounted Left Adjacent Tab Slide Curtain (zero-rerender 1:1 finger tracking) */}
      {prevItem && PrevIcon && (
        <div
          ref={leftPeekRef}
          aria-hidden="true"
          style={{ visibility: "hidden", transform: "translate3d(-100%, 0, 0)" }}
          className="eca-swipe-peek-panel lg:hidden fixed inset-0 bottom-15 z-30 pointer-events-none flex flex-col items-center justify-center px-6 will-change-transform"
        >
          <div className="flex flex-col items-center gap-3 text-center max-w-[240px]">
            <div className="w-14 h-14 rounded-2xl bg-[#122344] dark:bg-white/10 text-white flex items-center justify-center shadow-md border border-white/15">
              <PrevIcon className="w-7 h-7" strokeWidth={2.2} />
            </div>
            <div className="space-y-0.5">
              <div className="text-base font-extrabold tracking-tight">{prevItem.label}</div>
              <div className="text-xs font-medium opacity-70">{prevItem.subtitle}</div>
            </div>
            <div className="w-28 h-1 rounded-full bg-slate-300/60 dark:bg-white/15 overflow-hidden mt-1">
              <div
                ref={leftBarRef}
                className="h-full rounded-full bg-[#122344] dark:bg-white"
                style={{ width: "20%" }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Pre-mounted Right Adjacent Tab Slide Curtain (zero-rerender 1:1 finger tracking) */}
      {nextItem && NextIcon && (
        <div
          ref={rightPeekRef}
          aria-hidden="true"
          style={{ visibility: "hidden", transform: "translate3d(100%, 0, 0)" }}
          className="eca-swipe-peek-panel lg:hidden fixed inset-0 bottom-15 z-30 pointer-events-none flex flex-col items-center justify-center px-6 will-change-transform"
        >
          <div className="flex flex-col items-center gap-3 text-center max-w-[240px]">
            <div className="w-14 h-14 rounded-2xl bg-[#122344] dark:bg-white/10 text-white flex items-center justify-center shadow-md border border-white/15">
              <NextIcon className="w-7 h-7" strokeWidth={2.2} />
            </div>
            <div className="space-y-0.5">
              <div className="text-base font-extrabold tracking-tight">{nextItem.label}</div>
              <div className="text-xs font-medium opacity-70">{nextItem.subtitle}</div>
            </div>
            <div className="w-28 h-1 rounded-full bg-slate-300/60 dark:bg-white/15 overflow-hidden mt-1">
              <div
                ref={rightBarRef}
                className="h-full rounded-full bg-[#122344] dark:bg-white"
                style={{ width: "20%" }}
              />
            </div>
          </div>
        </div>
      )}

      <nav
        aria-label="Main Mobile Navigation"
        className="eca-main-bottom-nav lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 shadow-[0_-4px_14px_rgba(0,0,0,0.08)]"
      >
        <div className="relative grid grid-cols-5 h-15 px-1">
          {/* Smooth Sliding Active Tab Indicator Pill + Top Bar (tracks finger 1:1 during drag!) */}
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
    </>
  );
}
