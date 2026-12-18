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

  // Real-time refs for 60/120fps finger tracking (zero React re-renders during drag)
  const pillTrackRef = useRef<HTMLDivElement | null>(null);
  const peekPanelRef = useRef<HTMLDivElement | null>(null);
  const peekBarRef = useRef<HTMLDivElement | null>(null);
  const pendingEnterDirRef = useRef<"next" | "prev" | null>(null);
  const commitTimerRef = useRef<number | null>(null);

  const [peekTargetIdx, setPeekTargetIdx] = useState<number | null>(null);
  const [peekSide, setPeekSide] = useState<"right" | "left">("right");
  const [optimisticIdx, setOptimisticIdx] = useState<number | null>(null);

  const curPath = (pathname || "/").replace(/\/+$/, "") || "/";
  const routeActiveIdx = NAV_ITEMS.findIndex((item) =>
    item.href === "/" ? curPath === "/" : curPath === item.href || curPath.startsWith(item.href + "/")
  );
  const displayActiveIdx = optimisticIdx !== null ? optimisticIdx : routeActiveIdx;

  // Clear optimistic highlight once route actually arrives
  useEffect(() => {
    setOptimisticIdx(null);
  }, [pathname]);

  // Smooth directional slide-in when arriving on a new tab via swipe or tab tap
  useIsomorphicLayoutEffect(() => {
    const dir = pendingEnterDirRef.current;
    if (!dir || typeof document === "undefined") return;
    pendingEnterDirRef.current = null;

    const mainEl = document.querySelector("main") as HTMLElement | null;
    if (!mainEl) return;

    const startOffset = dir === "next" ? "26%" : "-26%";
    mainEl.style.transition = "none";
    mainEl.style.transform = `translate3d(${startOffset}, 0, 0)`;
    mainEl.style.opacity = "0.72";
    void mainEl.offsetWidth;

    const raf = window.requestAnimationFrame(() => {
      mainEl.style.transition =
        "transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out";
      mainEl.style.transform = "translate3d(0, 0, 0)";
      mainEl.style.opacity = "1";
    });
    const clean = window.setTimeout(() => {
      mainEl.style.transition = "";
      mainEl.style.transform = "";
      mainEl.style.opacity = "";
    }, 250);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(clean);
    };
  }, [pathname]);

  // Keep sliding pill synced whenever active tab changes
  useEffect(() => {
    const pill = pillTrackRef.current;
    if (!pill || displayActiveIdx < 0) return;
    pill.style.transition = "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)";
    pill.style.transform = `translate3d(${displayActiveIdx * 100}%, 0, 0)`;
  }, [displayActiveIdx]);

  const triggerTabPress = (href: string) => {
    if (pressTimerRef.current) window.clearTimeout(pressTimerRef.current);
    setPressedHref(href);
    pressTimerRef.current = window.setTimeout(() => {
      pressTimerRef.current = null;
      setPressedHref((cur) => (cur === href ? null : cur));
    }, 210);
  };

  // Prefetch all 5 bottom-nav routes on idle so swiping is 0ms instant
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
    const tid = window.setTimeout(run, 500);
    return () => window.clearTimeout(tid);
  }, [router]);

  // Mobile-only 1:1 continuous finger-tracking swipe between bottom tabs + incoming tab peek + live pill glide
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
    let activePeekIdx: number | null = null;
    let mainEl: HTMLElement | null = null;

    const resetVisuals = (animate: boolean) => {
      const pill = pillTrackRef.current;
      const peek = peekPanelRef.current;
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
          }, 230);
        } else {
          mainEl.style.transition = "";
          mainEl.style.transform = "";
          mainEl.style.opacity = "";
        }
      }
      if (pill) {
        pill.style.transition = animate ? "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)" : "";
        pill.style.transform = `translate3d(${routeActiveIdx * 100}%, 0, 0)`;
      }
      if (peek) {
        if (animate) {
          peek.style.transition = "transform 210ms cubic-bezier(0.22, 1, 0.36, 1)";
          peek.style.transform =
            activePeekIdx !== null && activePeekIdx > routeActiveIdx
              ? "translate3d(100%, 0, 0)"
              : "translate3d(-100%, 0, 0)";
          window.setTimeout(() => {
            setPeekTargetIdx(null);
          }, 220);
        } else {
          setPeekTargetIdx(null);
        }
      } else {
        setPeekTargetIdx(null);
      }
      activePeekIdx = null;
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
      // Ignore extreme screen-edge system back gestures (< 22px from edge)
      if (t.clientX < 22 || t.clientX > window.innerWidth - 22) {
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
      activePeekIdx = null;
      mainEl = document.querySelector("main") as HTMLElement | null;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      lastX = t.clientX;

      if (axis === "none") {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.25) {
          axis = "x";
        } else {
          axis = "y";
          tracking = false;
          return;
        }
      }
      if (axis !== "x") return;

      const w = Math.max(320, window.innerWidth);
      const nextIdx = dx < 0 ? routeActiveIdx + 1 : routeActiveIdx - 1;
      const outOfBounds = nextIdx < 0 || nextIdx >= NAV_ROUTES.length;
      const effectiveDx = outOfBounds ? dx * 0.22 : Math.max(-w * 0.85, Math.min(w * 0.85, dx));

      // 1. Slide current <main> 1:1 with finger
      if (mainEl) {
        mainEl.style.transition = "none";
        mainEl.style.transform = `translate3d(${effectiveDx}px, 0, 0)`;
      }

      // 2. Show & slide incoming next-tab preview panel alongside current page
      if (!outOfBounds) {
        if (activePeekIdx !== nextIdx) {
          activePeekIdx = nextIdx;
          setPeekSide(dx < 0 ? "right" : "left");
          setPeekTargetIdx(nextIdx);
        }
        const peek = peekPanelRef.current;
        if (peek) {
          peek.style.transition = "none";
          const peekX = dx < 0 ? w + effectiveDx : -w + effectiveDx;
          peek.style.transform = `translate3d(${peekX}px, 0, 0)`;
        }
        const bar = peekBarRef.current;
        if (bar) {
          const pct = Math.min(100, Math.round((Math.abs(effectiveDx) / 90) * 100));
          bar.style.width = `${pct}%`;
        }

        // 3. Glide bottom-nav active pill in real time with finger!
        const pill = pillTrackRef.current;
        if (pill) {
          const frac = Math.max(-1, Math.min(1, -effectiveDx / (w * 0.55)));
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

      const nextIdx = dx < 0 ? routeActiveIdx + 1 : routeActiveIdx - 1;
      const outOfBounds = nextIdx < 0 || nextIdx >= NAV_ROUTES.length;
      const shouldCommit = !outOfBounds && (Math.abs(dx) >= 62 || (Math.abs(dx) >= 34 && velocity >= 0.35));

      if (!shouldCommit) {
        resetVisuals(true);
        return;
      }

      // Commit swipe smoothly!
      const w = Math.max(320, window.innerWidth);
      const targetHref = NAV_ROUTES[nextIdx];
      const dir: "next" | "prev" = dx < 0 ? "next" : "prev";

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
        const exitX = dir === "next" ? -w * 0.45 : w * 0.45;
        mainEl.style.transition = "transform 165ms cubic-bezier(0.22, 1, 0.36, 1), opacity 155ms ease-out";
        mainEl.style.transform = `translate3d(${exitX}px, 0, 0)`;
        mainEl.style.opacity = "0.25";
      }
      if (peekPanelRef.current) {
        peekPanelRef.current.style.transition = "transform 165ms cubic-bezier(0.22, 1, 0.36, 1)";
        peekPanelRef.current.style.transform = "translate3d(0, 0, 0)";
      }

      const capturedMain = mainEl;
      commitTimerRef.current = window.setTimeout(() => {
        commitTimerRef.current = null;
        if (capturedMain) {
          capturedMain.style.transition = "";
          capturedMain.style.transform = "";
          capturedMain.style.opacity = "";
        }
        setPeekTargetIdx(null);
        try {
          window.dispatchEvent(new CustomEvent("eca-tab-reset", { detail: { href: targetHref } }));
        } catch {}
        if (curPath !== "/") {
          router.replace(targetHref);
        } else {
          router.push(targetHref);
        }
      }, 155);
    };

    const onTouchCancel = () => {
      if (!tracking) return;
      tracking = false;
      resetVisuals(true);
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

  const peekItem = peekTargetIdx !== null ? NAV_ITEMS[peekTargetIdx] : null;
  const PeekIcon = peekItem?.icon;

  return (
    <>
      {/* Real-time Incoming Next-Tab Slide Preview Curtain (mobile only) */}
      {peekItem && PeekIcon && (
        <div
          ref={peekPanelRef}
          aria-hidden="true"
          style={{
            transform: peekSide === "right" ? "translate3d(100%, 0, 0)" : "translate3d(-100%, 0, 0)",
          }}
          className="eca-swipe-peek-panel lg:hidden fixed inset-0 bottom-15 z-30 pointer-events-none flex flex-col items-center justify-center px-6 will-change-transform"
        >
          <div className="flex flex-col items-center gap-3 text-center max-w-[240px]">
            <div className="w-14 h-14 rounded-2xl bg-[#122344] dark:bg-white/10 text-white flex items-center justify-center shadow-md border border-white/15">
              <PeekIcon className="w-7 h-7" strokeWidth={2.2} />
            </div>
            <div className="space-y-0.5">
              <div className="text-base font-extrabold tracking-tight">{peekItem.label}</div>
              <div className="text-xs font-medium opacity-70">{peekItem.subtitle}</div>
            </div>
            <div className="w-28 h-1 rounded-full bg-slate-300/60 dark:bg-white/15 overflow-hidden mt-1">
              <div
                ref={peekBarRef}
                className="h-full rounded-full bg-[#122344] dark:bg-white transition-[width] duration-75"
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
          {/* Smooth Sliding Active Tab Indicator Pill + Top Bar (tracks finger 1:1 during swipe!) */}
          {displayActiveIdx >= 0 && (
            <div
              ref={pillTrackRef}
              aria-hidden="true"
              style={{
                width: "20%",
                transform: `translate3d(${displayActiveIdx * 100}%, 0, 0)`,
              }}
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
