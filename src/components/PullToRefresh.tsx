"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

/**
 * Native-app style Pull-to-Refresh + In-App Soft Refresh indicator.
 * Uses Next.js router.refresh() + live client data events instead of window.location.reload()
 * so Android/iOS standalone PWAs NEVER flash Chrome's address/URL bar.
 */
export default function PullToRefresh() {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const [pullY, setPullY] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const startRef = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const pullYRef = useRef(0);
  const refreshingRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const runInAppRefresh = () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    setPullY(54);

    try {
      router.refresh();
    } catch {}

    try {
      window.dispatchEvent(new CustomEvent("eca-app-refresh-data"));
    } catch {}

    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      refreshingRef.current = false;
      setRefreshing(false);
      setPullY(0);
      pullYRef.current = 0;
    }, 680);
  };

  useEffect(() => {
    const onManualRefresh = () => {
      runInAppRefresh();
    };
    window.addEventListener("eca-app-refresh", onManualRefresh);
    return () => {
      window.removeEventListener("eca-app-refresh", onManualRefresh);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [router]);

  useEffect(() => {
    // Never allow pull-to-refresh inside Live CBT exam simulator
    if (pathname.startsWith("/test-series/live-cbt") || pathname.startsWith("/daily-practice-test/live-cbt")) return;

    const onTouchStart = (e: TouchEvent) => {
      if (refreshingRef.current || e.touches.length !== 1) return;
      if (window.scrollY > 2) {
        startRef.current = null;
        return;
      }
      // Do not trigger inside open fixed dialogs/modals
      const target = e.target as HTMLElement | null;
      if (target?.closest('[role="dialog"], .eca-cbt-shell') || document.querySelector(".eca-cbt-shell, [aria-modal='true']")) {
        startRef.current = null;
        return;
      }
      const t = e.touches[0];
      startRef.current = { x: t.clientX, y: t.clientY, active: false };
    };

    const onTouchMove = (e: TouchEvent) => {
      const st = startRef.current;
      if (!st || refreshingRef.current || e.touches.length !== 1) return;
      if (window.scrollY > 2 && !st.active) {
        startRef.current = null;
        return;
      }
      const t = e.touches[0];
      const dx = t.clientX - st.x;
      const dy = t.clientY - st.y;

      if (!st.active) {
        if (dy < 10) return;
        if (Math.abs(dx) > dy * 0.75) {
          startRef.current = null;
          return;
        }
        st.active = true;
      }

      if (dy > 0) {
        const damped = Math.min(82, Math.round(dy * 0.45));
        pullYRef.current = damped;
        setPullY(damped);
      } else {
        pullYRef.current = 0;
        setPullY(0);
      }
    };

    const onTouchEnd = () => {
      const st = startRef.current;
      startRef.current = null;
      if (!st || !st.active) return;
      if (pullYRef.current >= 52) {
        runInAppRefresh();
      } else {
        pullYRef.current = 0;
        setPullY(0);
      }
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [pathname, router]);

  if (pullY <= 0 && !refreshing) return null;

  const progress = Math.min(1, pullY / 56);

  return (
    <>
      {refreshing && (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 right-0 z-[10099] h-[3px] bg-gradient-to-r from-[#FF9933] via-[#E60000] to-[#14347A] animate-pulse pointer-events-none"
        />
      )}
      <div
        aria-hidden="true"
        style={{
          transform: `translate3d(-50%, ${Math.max(8, pullY)}px, 0) scale(${0.72 + progress * 0.28})`,
          opacity: refreshing ? 1 : Math.min(1, progress * 1.15),
        }}
        className={`fixed top-2 left-1/2 z-[10095] pointer-events-none w-9 h-9 rounded-full bg-white border border-slate-200 shadow-lg flex items-center justify-center ${
          refreshing ? "transition-transform duration-200 ease-out" : ""
        }`}
      >
        <RefreshCw
          style={{
            transform: refreshing ? undefined : `rotate(${Math.round(progress * 260)}deg)`,
          }}
          className={`w-4 h-4 text-[#0B1B3D] ${refreshing ? "animate-spin text-[#E60000]" : ""}`}
        />
      </div>
    </>
  );
}
