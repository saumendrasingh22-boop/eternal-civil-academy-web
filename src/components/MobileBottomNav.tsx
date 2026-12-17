"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, GraduationCap, Newspaper, FileCheck2, BookOpen } from "lucide-react";

const NAV_ROUTES = ["/", "/current-affairs", "/test-series", "/material", "/batches"] as const;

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

  const triggerTabPress = (href: string) => {
    if (pressTimerRef.current) window.clearTimeout(pressTimerRef.current);
    setPressedHref(href);
    pressTimerRef.current = window.setTimeout(() => {
      pressTimerRef.current = null;
      setPressedHref((cur) => (cur === href ? null : cur));
    }, 210);
  };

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
    const tid = window.setTimeout(run, 650);
    return () => window.clearTimeout(tid);
  }, [router]);

  // Mobile-only horizontal swipe between bottom navigation tabs with spring press animation
  useEffect(() => {
    if (typeof window === "undefined") return;
    const curPath = (pathname || "/").replace(/\/+$/, "") || "/";
    // Never intercept horizontal gestures inside Live CBT exam / solutions
    if (curPath.startsWith("/test-series/live-cbt")) return;

    const activeIdx = NAV_ROUTES.findIndex((r) =>
      r === "/" ? curPath === "/" : curPath === r || curPath.startsWith(r + "/")
    );
    if (activeIdx === -1) return;

    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let tracking = false;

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
      startX = t.clientX;
      startY = t.clientY;
      startTime = Date.now();
      tracking = true;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!tracking || e.changedTouches.length !== 1) return;
      tracking = false;

      const t = e.changedTouches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      const elapsed = Date.now() - startTime;

      if (elapsed > 650) return;
      if (Math.abs(dx) < 68) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.45) return;

      // Swipe left (dx < 0) => next tab; swipe right (dx > 0) => previous tab
      const nextIdx = dx < 0 ? activeIdx + 1 : activeIdx - 1;
      if (nextIdx < 0 || nextIdx >= NAV_ROUTES.length) return;

      const targetHref = NAV_ROUTES[nextIdx];
      triggerTabPress(targetHref);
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
      tracking = false;
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchCancel, { passive: true });

    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [pathname, router]);

  useEffect(() => {
    return () => {
      if (pressTimerRef.current) window.clearTimeout(pressTimerRef.current);
    };
  }, []);

  const items = [
    { href: "/", label: "Home", icon: Home },
    { href: "/current-affairs", label: "Daily CA", icon: Newspaper },
    { href: "/test-series", label: "Test Series", icon: FileCheck2 },
    { href: "/material", label: "Material", icon: BookOpen },
    { href: "/batches", label: "Batch", icon: GraduationCap },
  ];

  const [refreshing] = useState(false);

  const handleTabClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    triggerTabPress(href);
    const norm = (p: string) => (p || "/").replace(/\/+$/, "") || "/";
    const curPath = norm(typeof window !== "undefined" ? window.location.pathname : pathname || "/");
    const targetPath = norm(href.split("?")[0] || "/");
    const isSameTab =
      curPath === targetPath || (targetPath !== "/" && curPath.startsWith(targetPath + "/"));

    if (isSameTab) {
      e.preventDefault();
      e.stopPropagation();
      try {
        window.dispatchEvent(new CustomEvent("eca-tab-reset", { detail: { href } }));
        if (curPath !== targetPath || window.location.search) {
          router.replace(href);
        }
        window.scrollTo({ top: 0, behavior: "smooth" });
        window.dispatchEvent(new CustomEvent("eca-app-refresh"));
      } catch {}
      return;
    }
    try {
      window.dispatchEvent(new CustomEvent("eca-tab-reset", { detail: { href } }));
    } catch {}
  };

  return (
    <>
      {refreshing && (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 right-0 z-[10099] h-[3px] bg-gradient-to-r from-[#FF9933] via-[#E60000] to-[#14347A] animate-pulse"
        />
      )}
    <nav
      aria-label="Main Mobile Navigation"
      className="eca-main-bottom-nav lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 shadow-[0_-4px_14px_rgba(0,0,0,0.08)]"
    >
      <div className="grid grid-cols-5 h-15 px-1">
        {items.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
          const isPressed = pressedHref === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              replace={pathname !== "/"}
              onClick={(e) => handleTabClick(e, item.href)}
              className={`eca-main-tab ${isPressed ? "eca-tab-pressed" : ""} flex flex-col items-center justify-center py-1.5 my-0.5 rounded-xl text-[10px] font-bold select-none ${
                active ? "text-[#E60000]" : "text-slate-600 hover:text-[#0B1B3D]"
              }`}
            >
              <Icon className={`w-5 h-5 mb-0.5 ${active ? "stroke-[2.5]" : "stroke-2"}`} />
              <span className="truncate max-w-[68px]">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
    </>
  );
}
