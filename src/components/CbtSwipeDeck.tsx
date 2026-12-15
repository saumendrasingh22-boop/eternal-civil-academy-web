"use client";

import React, { useEffect, useLayoutEffect, useRef } from "react";

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface CbtSwipeDeckProps {
  currentIndex: number;
  totalCount: number;
  onIndexChange: (nextIndex: number) => void;
  className?: string;
  children: React.ReactNode;
}

/**
 * Native Testbook-style horizontal question slider:
 * - Button clicks (Save & Next / Previous / Palette): brisk directional slide-in (190ms).
 * - Touch swipe: 1:1 real-time finger-tracking drag at exact finger speed, with smart
 *   vertical-scroll axis locking, edge rubber-banding, and velocity-aware snap/commit.
 */
export default function CbtSwipeDeck({
  currentIndex,
  totalCount,
  onIndexChange,
  className = "",
  children,
}: CbtSwipeDeckProps) {
  const mainRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const prevIndexRef = useRef<number>(currentIndex);
  const swipeCommitDirRef = useRef<"next" | "prev" | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const animRafRef = useRef<number | null>(null);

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
    };
  }, []);

  // Animate new question sliding in whenever currentIndex changes
  useIsomorphicLayoutEffect(() => {
    const prev = prevIndexRef.current;
    prevIndexRef.current = currentIndex;

    const el = trackRef.current;
    if (!el || prev === currentIndex) return;

    // Reset scroll to top of new question
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }

    const fromSwipe = swipeCommitDirRef.current;
    swipeCommitDirRef.current = null;

    const dir: "next" | "prev" = fromSwipe ?? (currentIndex > prev ? "next" : "prev");
    const startOffset = fromSwipe
      ? dir === "next"
        ? "34%"
        : "-34%"
      : dir === "next"
      ? "40%"
      : "-40%";
    const durationMs = fromSwipe ? 165 : 195;

    if (animRafRef.current) window.cancelAnimationFrame(animRafRef.current);

    el.style.transition = "none";
    el.style.transform = `translate3d(${startOffset}, 0, 0)`;
    el.style.opacity = "0.45";

    // Force reflow so the browser registers the starting frame before transitioning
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
        return;
      }
    }

    if (g.axis !== "x") return;

    const el = trackRef.current;
    if (!el) return;

    const atStart = currentIndex <= 0 && dx > 0;
    const atEnd = currentIndex >= totalCount - 1 && dx < 0;
    const effectiveDx = atStart || atEnd ? dx * 0.24 : dx;
    const w = mainRef.current?.clientWidth || 360;
    const fade = 1 - Math.min(0.22, Math.abs(effectiveDx) / (w * 2.1));

    el.style.transition = "none";
    el.style.transform = `translate3d(${effectiveDx}px, 0, 0)`;
    el.style.opacity = String(fade);
  };

  const finishGesture = () => {
    const g = gestureRef.current;
    if (!g.dragging) return;
    g.dragging = false;

    if (g.axis !== "x") {
      g.axis = "none";
      return;
    }
    g.axis = "none";

    const el = trackRef.current;
    if (!el) return;

    const dx = g.lastX - g.startX;
    const elapsed = Math.max(16, Date.now() - g.startTime);
    const velocity = Math.abs(dx) / elapsed; // px per ms
    const w = mainRef.current?.clientWidth || 360;
    const distThreshold = Math.min(82, w * 0.22);

    const wantsNext = dx < 0 && currentIndex < totalCount - 1;
    const wantsPrev = dx > 0 && currentIndex > 0;
    const shouldCommit =
      (wantsNext || wantsPrev) &&
      (Math.abs(dx) >= distThreshold || (Math.abs(dx) >= 28 && velocity >= 0.32));

    if (shouldCommit) {
      const targetIdx = wantsNext ? currentIndex + 1 : currentIndex - 1;
      const exitX = wantsNext ? -Math.min(w * 0.72, 340) : Math.min(w * 0.72, 340);
      swipeCommitDirRef.current = wantsNext ? "next" : "prev";

      el.style.transition = "transform 115ms cubic-bezier(0.22, 1, 0.36, 1), opacity 115ms ease-out";
      el.style.transform = `translate3d(${exitX}px, 0, 0)`;
      el.style.opacity = "0.2";

      exitTimerRef.current = window.setTimeout(() => {
        exitTimerRef.current = null;
        onIndexChange(targetIdx);
      }, 105);
    } else {
      // Smooth spring snap-back
      el.style.transition = "transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out";
      el.style.transform = "translate3d(0, 0, 0)";
      el.style.opacity = "1";
    }
  };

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
