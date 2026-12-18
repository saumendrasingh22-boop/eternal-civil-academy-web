"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface CbtSwipeDeckProps {
  currentIndex: number;
  totalCount: number;
  onIndexChange: (nextIndex: number) => void;
  className?: string;
  pageClassName?: string;
  prevPage?: React.ReactNode;
  nextPage?: React.ReactNode;
  onPullRefresh?: () => void | Promise<void>;
  children: React.ReactNode;
}

/**
 * Real Book-Page Continuous Horizontal Question Slider:
 * - Touch swipe: 1:1 real-time finger tracking with Q(n-1), Q(n), and Q(n+1)
 *   positioned side-by-side so pausing mid-drag shows both pages simultaneously.
 * - Committing a swipe glides seamlessly into the incoming page and swaps
 *   synchronously before paint (zero flicker, zero double-slide).
 * - Button / Palette / Keyboard navigation: crisp directional slide-in (190ms).
 */
export default function CbtSwipeDeck({
  currentIndex,
  totalCount,
  onIndexChange,
  className = "",
  pageClassName = "",
  prevPage,
  nextPage,
  onPullRefresh,
  children,
}: CbtSwipeDeckProps) {
  const [pullY, setPullY] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pullYRef = useRef(0);
  const refreshingRef = useRef(false);
  const pullTimerRef = useRef<number | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const currentPanelRef = useRef<HTMLDivElement | null>(null);
  const prevIndexRef = useRef<number>(currentIndex);
  const swipeCommitHandledRef = useRef<boolean>(false);
  const swipeCommitDirRef = useRef<"next" | "prev" | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const animRafRef = useRef<number | null>(null);

  const hasAdjacentPages = prevPage !== undefined || nextPage !== undefined;

  const gestureRef = useRef<{
    startX: number;
    startY: number;
    lastX: number;
    startTime: number;
    axis: "none" | "x" | "y";
    dragging: boolean;
  }>({
    startX: 0,
    startY: 0,
    lastX: 0,
    startTime: 0,
    axis: "none",
    dragging: false,
  });

  // Clean up pending timers/rAFs on unmount
  useEffect(() => {
    return () => {
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
      if (animRafRef.current) window.cancelAnimationFrame(animRafRef.current);
      if (pullTimerRef.current) window.clearTimeout(pullTimerRef.current);
    };
  }, []);

  // Sync or animate whenever currentIndex changes
  useIsomorphicLayoutEffect(() => {
    const prev = prevIndexRef.current;
    prevIndexRef.current = currentIndex;

    const el = trackRef.current;
    if (!el || prev === currentIndex) return;

    // Reset vertical scroll to top of the newly active question
    if (currentPanelRef.current) {
      currentPanelRef.current.scrollTop = 0;
    }
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }

    // If the commit animation already slid the adjacent book page fully into place,
    // snap track back to 0 synchronously before paint for 0-flicker continuity.
    if (swipeCommitHandledRef.current) {
      swipeCommitHandledRef.current = false;
      swipeCommitDirRef.current = null;
      if (animRafRef.current) window.cancelAnimationFrame(animRafRef.current);
      el.style.transition = "none";
      el.style.transform = "translate3d(0, 0, 0)";
      el.style.opacity = "1";
      return;
    }

    const fromSwipe = swipeCommitDirRef.current;
    swipeCommitDirRef.current = null;

    const dir: "next" | "prev" = fromSwipe ?? (currentIndex > prev ? "next" : "prev");
    const startOffset = fromSwipe
      ? dir === "next"
        ? "34%"
        : "-34%"
      : dir === "next"
      ? "38%"
      : "-38%";
    const durationMs = fromSwipe ? 165 : 190;

    if (animRafRef.current) window.cancelAnimationFrame(animRafRef.current);

    el.style.transition = "none";
    el.style.transform = `translate3d(${startOffset}, 0, 0)`;
    el.style.opacity = "0.55";

    void el.offsetWidth;

    animRafRef.current = window.requestAnimationFrame(() => {
      if (!trackRef.current) return;
      trackRef.current.style.transition = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${durationMs}ms ease-out`;
      trackRef.current.style.transform = "translate3d(0, 0, 0)";
      trackRef.current.style.opacity = "1";
    });
  }, [currentIndex]);

  const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
    if (e.touches.length !== 1) return;
    if (exitTimerRef.current) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
      swipeCommitHandledRef.current = false;
    }
    const t = e.touches[0];
    gestureRef.current = {
      startX: t.clientX,
      startY: t.clientY,
      lastX: t.clientX,
      startTime: Date.now(),
      axis: "none",
      dragging: true,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLElement>) => {
    const g = gestureRef.current;
    if (!g.dragging || e.touches.length !== 1) return;

    const t = e.touches[0];
    const dx = t.clientX - g.startX;
    const dy = t.clientY - g.startY;
    g.lastX = t.clientX;

    if (g.axis === "none") {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.12) {
        g.axis = "x";
      } else {
        g.axis = "y";
      }
    }

    if (g.axis === "y") {
      if (!onPullRefresh || refreshingRef.current) return;
      const scrollEl = currentPanelRef.current || mainRef.current;
      const scrollTop = scrollEl ? scrollEl.scrollTop : 0;
      if (scrollTop <= 2 && dy > 10) {
        const damped = Math.min(78, Math.round((dy - 10) * 0.45));
        pullYRef.current = damped;
        setPullY(damped);
      } else if (pullYRef.current > 0) {
        pullYRef.current = 0;
        setPullY(0);
      }
      return;
    }

    if (g.axis !== "x") return;

    const el = trackRef.current;
    if (!el) return;

    const atStart = currentIndex <= 0 && dx > 0;
    const atEnd = currentIndex >= totalCount - 1 && dx < 0;
    const w = trackRef.current?.clientWidth || mainRef.current?.clientWidth || 360;
    const rawDx = atStart || atEnd ? dx * 0.24 : dx;
    const clampedDx = Math.max(-w, Math.min(w, rawDx));

    el.style.transition = "none";
    el.style.transform = `translate3d(${clampedDx}px, 0, 0)`;
    if (!hasAdjacentPages) {
      const fade = 1 - Math.min(0.22, Math.abs(clampedDx) / (w * 2.1));
      el.style.opacity = String(fade);
    } else {
      el.style.opacity = "1";
    }
  };

  const finishGesture = () => {
    const g = gestureRef.current;
    if (!g.dragging) return;
    g.dragging = false;

    if (g.axis !== "x") {
      const wasPulling = g.axis === "y" && pullYRef.current >= 50 && Boolean(onPullRefresh) && !refreshingRef.current;
      g.axis = "none";
      if (wasPulling && onPullRefresh) {
        refreshingRef.current = true;
        setRefreshing(true);
        setPullY(48);
        Promise.resolve(onPullRefresh()).catch(() => {}).finally(() => {
          if (pullTimerRef.current) window.clearTimeout(pullTimerRef.current);
          pullTimerRef.current = window.setTimeout(() => {
            refreshingRef.current = false;
            setRefreshing(false);
            pullYRef.current = 0;
            setPullY(0);
            if (currentPanelRef.current) currentPanelRef.current.scrollTop = 0;
          }, 420);
        });
      } else if (pullYRef.current > 0) {
        pullYRef.current = 0;
        setPullY(0);
      }
      return;
    }
    g.axis = "none";

    const el = trackRef.current;
    if (!el) return;

    const dx = g.lastX - g.startX;
    const elapsed = Math.max(16, Date.now() - g.startTime);
    const velocity = Math.abs(dx) / elapsed;
    const w = el.clientWidth || mainRef.current?.clientWidth || 360;
    const distThreshold = Math.min(90, w * 0.24);

    const wantsNext = dx < 0 && currentIndex < totalCount - 1;
    const wantsPrev = dx > 0 && currentIndex > 0;
    const shouldCommit =
      (wantsNext || wantsPrev) &&
      (Math.abs(dx) >= distThreshold || (Math.abs(dx) >= 28 && velocity >= 0.32));

    if (shouldCommit) {
      const targetIdx = wantsNext ? currentIndex + 1 : currentIndex - 1;

      if (hasAdjacentPages && ((wantsNext && nextPage) || (wantsPrev && prevPage))) {
        // True continuous book-page finish: glide track cleanly to exact -w or +w
        const targetX = wantsNext ? -w : w;
        const remainingRatio = Math.max(0.15, 1 - Math.abs(dx) / Math.max(1, w));
        const finishMs = Math.round(Math.min(200, Math.max(110, remainingRatio * 200)));

        swipeCommitHandledRef.current = true;
        el.style.transition = `transform ${finishMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        el.style.transform = `translate3d(${targetX}px, 0, 0)`;
        el.style.opacity = "1";

        exitTimerRef.current = window.setTimeout(() => {
          exitTimerRef.current = null;
          onIndexChange(targetIdx);
        }, finishMs);
      } else {
        const exitX = wantsNext ? -Math.min(w * 0.72, 340) : Math.min(w * 0.72, 340);
        swipeCommitDirRef.current = wantsNext ? "next" : "prev";

        el.style.transition = "transform 115ms cubic-bezier(0.22, 1, 0.36, 1), opacity 115ms ease-out";
        el.style.transform = `translate3d(${exitX}px, 0, 0)`;
        el.style.opacity = "0.2";

        exitTimerRef.current = window.setTimeout(() => {
          exitTimerRef.current = null;
          onIndexChange(targetIdx);
        }, 105);
      }
    } else {
      // Smooth spring snap-back to current page
      el.style.transition = "transform 210ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out";
      el.style.transform = "translate3d(0, 0, 0)";
      el.style.opacity = "1";
    }
  };

  if (hasAdjacentPages) {
    return (
      <main
        ref={mainRef}
        className={`${className} overflow-hidden touch-pan-y relative`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishGesture}
        onTouchCancel={finishGesture}
      >
                {(pullY > 0 || refreshing) && (
          <div
            aria-hidden="true"
            style={{
              transform: `translate3d(-50%, ${Math.max(8, pullY)}px, 0) scale(${0.75 + Math.min(1, pullY / 52) * 0.25})`,
              opacity: refreshing ? 1 : Math.min(1, (pullY / 52) * 1.15),
            }}
            className="pointer-events-none absolute top-1 left-1/2 z-40 w-8 h-8 rounded-full bg-white dark:bg-[#1C273B] border border-slate-200 dark:border-slate-700 shadow-md flex items-center justify-center"
          >
            <RefreshCw
              style={{ transform: refreshing ? undefined : `rotate(${Math.round(Math.min(1, pullY / 52) * 260)}deg)` }}
              className={`w-4 h-4 text-[#122344] dark:text-slate-200 ${refreshing ? "animate-spin text-[#C23B3B]" : ""}`}
            />
          </div>
        )}
        <div ref={trackRef} className="relative w-full h-full will-change-transform">
          {currentIndex > 0 && prevPage && (
            <div
              aria-hidden="true"
              className={`absolute inset-y-0 -left-full w-full h-full overflow-y-auto pointer-events-none select-none border-r border-slate-200/70 dark:border-slate-700/70 ${pageClassName}`}
            >
              {prevPage}
            </div>
          )}

          <div
            ref={currentPanelRef}
            className={`w-full h-full overflow-y-auto [overflow-anchor:none] ${pageClassName}`}
          >
            {children}
          </div>

          {currentIndex < totalCount - 1 && nextPage && (
            <div
              aria-hidden="true"
              className={`absolute inset-y-0 left-full w-full h-full overflow-y-auto pointer-events-none select-none border-l border-slate-200/70 dark:border-slate-700/70 ${pageClassName}`}
            >
              {nextPage}
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <main
      ref={mainRef}
      className={`${className} overflow-x-hidden touch-pan-y`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={finishGesture}
      onTouchCancel={finishGesture}
    >
      <div ref={trackRef} className="will-change-transform">
        {children}
      </div>
    </main>
  );
}
