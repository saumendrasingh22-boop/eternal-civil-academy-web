"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Send, Menu, X, ShieldCheck, ChevronDown, ArrowLeft } from "lucide-react";
import PwaInstaller from "./PwaInstaller";
import GlobalSearchModal from "./GlobalSearchModal";
import DarkModeToggle from "./DarkModeToggle";
import StudentAuthButton from "./StudentAuthButton";
import {
  loadNoCodeCms,
  DEFAULT_NAV_ITEMS,
  normalizeNavItems,
  NavTabItem,
} from "@/lib/noCodeCmsStore";

export default function Navbar() {
  const [refreshingTab, setRefreshingTab] = useState(false);

  const handleNavTabClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href: string,
    closeDrawer = false
  ) => {
    if (closeDrawer) setMobileMenuOpen(false);
    const norm = (p: string) => (p || "/").replace(/\/+$/, "") || "/";
    const targetPath = norm(href.split("?")[0] || "/");
    const targetSearch = href.includes("?") ? `?${href.split("?")[1]}` : "";
    const curPath = norm(typeof window !== "undefined" ? window.location.pathname : pathname || "/");
    const isSameTab =
      curPath === targetPath || (targetPath !== "/" && curPath.startsWith(targetPath + "/"));

    if (isSameTab) {
      e.preventDefault();
      e.stopPropagation();
      try {
        window.dispatchEvent(new CustomEvent("eca-tab-reset", { detail: { href } }));
        if (curPath !== targetPath || window.location.search !== targetSearch) {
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [drawerMounted, setDrawerMounted] = useState(false);
  const [rightDragX, setRightDragX] = useState(0);
  const [rightDragging, setRightDragging] = useState(false);
  const rightDragRef = useRef<{ x: number; y: number; time: number; locked: null | "h" | "v"; moved: boolean } | null>(null);

  useEffect(() => {
    setDrawerMounted(true);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) {
      setRightDragX(0);
      setRightDragging(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileMenuOpen]);

  const finishRightDrag = (dx: number, startTime: number) => {
    const dt = Math.max(1, Date.now() - startTime);
    const vx = Math.abs(dx) / dt;
    if (dx > 65 || (dx > 28 && vx > 0.45)) {
      setMobileMenuOpen(false);
    }
    setRightDragging(false);
    setRightDragX(0);
    rightDragRef.current = null;
  };

  const handleRightTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    rightDragRef.current = { x: t.clientX, y: t.clientY, time: Date.now(), locked: null, moved: false };
  };

  const handleRightTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = rightDragRef.current;
    if (!st || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - st.x;
    const dy = t.clientY - st.y;
    if (!st.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      st.locked = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
    }
    if (st.locked !== "h") return;
    const clamped = Math.max(0, dx);
    st.moved = true;
    setRightDragging(true);
    setRightDragX(clamped);
  };

  const handleRightTouchEnd = () => {
    const st = rightDragRef.current;
    if (!st) return;
    if (st.moved) {
      finishRightDrag(rightDragX, st.time);
    } else {
      rightDragRef.current = null;
    }
  };

  const handleRightMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const startTime = Date.now();
    let locked: null | "h" | "v" = null;
    let lastDx = 0;

    const onMove = (ev: MouseEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!locked) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        locked = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
      }
      if (locked !== "h") return;
      const clamped = Math.max(0, dx);
      lastDx = clamped;
      setRightDragging(true);
      setRightDragX(clamped);
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      if (locked === "h") {
        finishRightDrag(lastDx, startTime);
      }
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };
  const [navLinks, setNavLinks] = useState<NavTabItem[]>(DEFAULT_NAV_ITEMS);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onEsc);
    };
  }, [moreMenuOpen]);

  const pathname = usePathname() || "/";
  const router = useRouter();
  const [searchStr, setSearchStr] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncSearch = () => {
      setSearchStr(window.location.search || "");
    };
    syncSearch();

    const origPush = window.history.pushState;
    const origReplace = window.history.replaceState;
    const notify = () => {
      queueMicrotask(() => {
        try {
          setSearchStr(window.location.search || "");
        } catch {}
      });
    };

    window.history.pushState = function (...args: Parameters<History["pushState"]>) {
      const ret = origPush.apply(this, args);
      notify();
      return ret;
    };
    window.history.replaceState = function (...args: Parameters<History["replaceState"]>) {
      const ret = origReplace.apply(this, args);
      notify();
      return ret;
    };

    window.addEventListener("popstate", syncSearch);
    window.addEventListener("eca-tab-reset", syncSearch);

    return () => {
      window.history.pushState = origPush;
      window.history.replaceState = origReplace;
      window.removeEventListener("popstate", syncSearch);
      window.removeEventListener("eca-tab-reset", syncSearch);
    };
  }, [pathname]);

  // Mobile far-left slot: show User Profile Avatar ONLY on the 5 front main tabs (root level);
  // as soon as the user enters any inner page/series/batch/material sub-tab, swap it to the Back button.
  const isMobileMainTab = (() => {
    const sp = new URLSearchParams(searchStr || "");
    if (pathname === "/") return true;
    if (pathname === "/current-affairs") return true;
    if (pathname === "/batches") return !sp.get("batch");
    if (pathname === "/test-series") return !sp.get("series") && !sp.get("test");
    if (pathname === "/material") return !sp.get("tab") && !sp.get("date");
    return false;
  })();

  const handleHeaderBack = () => {
    try {
      const sp = new URLSearchParams(window.location.search || "");
      // Inside an opened Batch (?batch=...) -> step strictly 1 step back to All Batches (/batches)
      if (pathname === "/batches" && sp.get("batch")) {
        if (window.history.state?.ecaBatchSlug) {
          window.history.back();
        } else {
          window.history.replaceState({}, "", "/batches");
          window.dispatchEvent(new PopStateEvent("popstate"));
        }
        return;
      }
      // Inside a direct /batches/<slug> route -> step 1 step back to /batches
      if (pathname.startsWith("/batches/")) {
        router.replace("/batches");
        return;
      }

      const isTabMain =
        pathname !== "/" &&
        ((pathname === "/test-series" && !sp.get("series") && !sp.get("test")) ||
          (pathname === "/material" && !sp.get("tab") && !sp.get("date")) ||
          (pathname === "/batches" && !sp.get("batch")) ||
          (pathname !== "/test-series" &&
            pathname !== "/material" &&
            pathname !== "/batches" &&
            pathname.split("/").filter(Boolean).length === 1));
      if (isTabMain) {
        router.replace("/");
        return;
      }
      if (window.history.length > 1) {
        window.history.back();
      } else {
        router.replace("/");
      }
    } catch {
      router.replace("/");
    }
  };
  const isNavActive = (href: string) =>
    !href
      ? false
      : href === "/"
      ? pathname === "/"
      : pathname === href || pathname.startsWith(href + "/");

  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof window === "undefined") return;
    const updateH = () => {
      document.documentElement.style.setProperty("--eca-nav-h", `${Math.ceil(el.getBoundingClientRect().height)}px`);
    };
    updateH();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateH) : null;
    ro?.observe(el);
    window.addEventListener("resize", updateH);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", updateH);
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      const items = normalizeNavItems(loadNoCodeCms().navItems).filter((t) => t.visible);
      if (items.length > 0) setNavLinks(items);
    };
    sync();
    window.addEventListener("eca-nocode-cms-updated", sync);
    return () => window.removeEventListener("eca-nocode-cms-updated", sync);
  }, []);

  return (
    <header ref={headerRef} className="sticky top-0 z-40 shadow-md">
      {refreshingTab && (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 right-0 z-[10099] h-[3px] bg-gradient-to-r from-[#FF9933] via-[#E60000] to-[#14347A] animate-pulse"
        />
      )}
      {/* Tier 1: Primary Brand Identity Bar */}
      <div className="bg-[#0B1B3D] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-0 sm:h-16 md:h-20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-2.5 lg:gap-3 min-w-0 flex-1 overflow-hidden">
            <div className="hidden sm:flex items-center shrink-0">
              <StudentAuthButton size="md" enableGlobalModalListener={true} />
            </div>
            <Link href="/" onClick={(e) => handleNavTabClick(e, "/")} className="flex items-center gap-2 sm:gap-2.5 lg:gap-3 min-w-0 flex-1 overflow-hidden">
              <img
                src="/logo.jpg"
                alt="ETERNAL CIVIL ACADEMY"
                className="h-10 sm:h-10 md:h-12 lg:h-13 w-auto shrink-0 rounded-lg border border-white/20 object-contain bg-white"
              />
              <div className="min-w-0 overflow-hidden">
                <div className="text-[14.5px] sm:text-base md:text-lg lg:text-[19px] xl:text-2xl font-extrabold tracking-normal xl:tracking-wide text-white leading-tight truncate">
                  ETERNAL CIVIL ACADEMY
                </div>
                <p className="text-[11px] sm:text-xs italic text-slate-300 mt-0.5 tracking-normal font-normal truncate">
                  Your Success, Our Commitment
                </p>
              </div>
            </Link>
          </div>

          <div className="flex items-center justify-end gap-1.5 sm:gap-2.5 w-full sm:w-auto border-t border-white/10 pt-2 sm:border-t-0 sm:pt-0 shrink-0">
            {/* Mobile far-left slot: User Profile Avatar on 5 main front tabs; swaps to Back button as soon as user goes 1 step inside */}
            <div className="sm:hidden mr-auto flex items-center shrink-0">
              {isMobileMainTab ? (
                <StudentAuthButton size="sm" enableGlobalModalListener={false} />
              ) : (
                <button
                  type="button"
                  onClick={handleHeaderBack}
                  aria-label="Back"
                  title="Back"
                  className="eca-back-rect-btn inline-flex items-center justify-center h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white shrink-0"
                >
                  <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
                </button>
              )}
            </div>

            {/* Tablet/Laptop Back button whenever inside a sub-page */}
            {pathname !== "/" && (
              <button
                type="button"
                onClick={handleHeaderBack}
                aria-label="Back"
                title="Back"
                className="eca-back-rect-btn hidden sm:inline-flex sm:mr-1 items-center justify-center h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white shrink-0"
              >
                <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
              </button>
            )}
            {/* Mobile order: [Back (left)] ... [DarkMode] [App Install] [Search] [Menu] | Laptop order: [Back] [Search] [DarkMode] [App Install] [Links...] */}
            <div className="order-1 sm:order-2 flex items-center">
              <DarkModeToggle />
            </div>
            <div className="order-2 sm:order-3 flex items-center">
              <PwaInstaller />
            </div>
            <div className="order-3 sm:order-1 flex items-center">
              <GlobalSearchModal />
            </div>

            <Link
              href="/join-us"
              onClick={(e) => handleNavTabClick(e, "/join-us")}
              className="sm:order-4 hidden md:inline-flex items-center gap-1 bg-white/10 hover:bg-white/20 border border-white/20 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition"
            >
              <span>Join Us</span>
            </Link>

            <Link
              href="/contact-us"
              onClick={(e) => handleNavTabClick(e, "/contact-us")}
              className="sm:order-5 hidden md:inline-flex items-center gap-1 bg-white/10 hover:bg-white/20 border border-white/20 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition"
            >
              <span>Contact Us</span>
            </Link>

            <Link
              href="/admin"
              onClick={(e) => handleNavTabClick(e, "/admin")}
              className="sm:order-6 hidden sm:inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/20 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-yellow-400" />
              <span>Admin</span>
            </Link>

            <a
              href="https://t.me/EternalCivilAcademy"
              target="_blank"
              rel="noopener noreferrer"
              className="sm:order-7 hidden lg:inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white px-3.5 py-2 rounded-lg text-xs font-bold shadow transition"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Telegram</span>
            </a>

            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="order-4 sm:order-8 lg:hidden p-2 rounded-lg bg-white/10 hover:bg-white/20"
              aria-label="Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Tier 2: Desktop Keyword Mega Bar (Zero Scrollbars — Primary Tabs + Clean More Dropdown) */}
      <nav className="hidden lg:block bg-white border-b border-slate-200 text-[#0B1B3D] relative z-30">
        {(() => {
          const MAX_PRIMARY = 8;
          const primaryItems = navLinks.slice(0, MAX_PRIMARY);
          const overflowItems = navLinks.slice(MAX_PRIMARY);
          const overflowActive = overflowItems.some((it) => isNavActive(it.href));
          return (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-1 h-11 text-xs font-bold tracking-tight">
              <div className="flex items-center gap-1 xl:gap-1.5 min-w-0 flex-1 justify-between">
                {primaryItems.map((item) => {
                  const active = isNavActive(item.href);
                  return (
                    <Link
                      key={item.id || item.href}
                      href={item.href}
                      replace={pathname !== "/"}
                      aria-current={active ? "page" : undefined}
                      onClick={(e) => handleNavTabClick(e, item.href)}
                      className={`eca-desktop-tab px-2.5 xl:px-3 py-1.5 rounded-lg flex items-center gap-1 whitespace-nowrap select-none transition-all duration-150 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-[0.94] active:translate-y-[0.5px] ${
                        active
                          ? "eca-desktop-tab-active bg-slate-100 text-[#0B1B3D] font-extrabold border border-slate-300/80 shadow-[inset_0_1px_2px_rgba(11,27,61,0.06)]"
                          : item.highlight && item.href !== "/batches"
                          ? "text-[#0B1B3D] bg-slate-50/80 border border-transparent hover:bg-slate-100/80 hover:text-[#14347A]"
                          : "text-slate-700 border border-transparent hover:bg-slate-100/75 hover:text-[#0B1B3D]"
                      }`}
                    >
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>

              {overflowItems.length > 0 && (
                <div ref={moreMenuRef} className="relative shrink-0 ml-1">
                  <button
                    type="button"
                    onClick={() => setMoreMenuOpen((v) => !v)}
                    aria-expanded={moreMenuOpen}
                    className={`eca-desktop-tab px-3 py-1.5 rounded-lg flex items-center gap-1 whitespace-nowrap select-none transition ${
                      overflowActive || moreMenuOpen
                        ? "eca-desktop-tab-active bg-slate-100 text-[#0B1B3D] font-extrabold border border-slate-300/80"
                        : "text-slate-700 border border-transparent hover:bg-slate-100/75 hover:text-[#0B1B3D]"
                    }`}
                  >
                    <span>More</span>
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${moreMenuOpen ? "rotate-180" : ""}`} />
                  </button>
                  {moreMenuOpen && (
                    <div className="absolute right-0 top-full mt-1.5 w-56 rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 z-50">
                      {overflowItems.map((item) => {
                        const active = isNavActive(item.href);
                        return (
                          <Link
                            key={item.id || item.href}
                            href={item.href}
                            replace={pathname !== "/"}
                            onClick={(e) => {
                              setMoreMenuOpen(false);
                              handleNavTabClick(e, item.href);
                            }}
                            className={`flex items-center justify-between px-3.5 py-2 text-xs transition ${
                              active
                                ? "bg-slate-100 text-[#0B1B3D] font-extrabold"
                                : "text-slate-700 font-semibold hover:bg-slate-50 hover:text-[#0B1B3D]"
                            }`}
                          >
                            <span>{item.label}</span>
                            {active && <span className="w-1.5 h-1.5 rounded-full bg-[#E60000]" />}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </nav>

      {/* Smooth Right Slide-In Menu Drawer (Swipe / Drag Right to Close) */}
      {drawerMounted &&
        createPortal(
          <div
            className={`fixed inset-0 z-[10040] ${
              mobileMenuOpen ? "pointer-events-auto" : "pointer-events-none"
            }`}
            aria-hidden={!mobileMenuOpen}
          >
            {/* Fading Backdrop */}
            <div
              onClick={() => setMobileMenuOpen(false)}
              style={{
                opacity: mobileMenuOpen
                  ? rightDragging
                    ? Math.max(0.08, 1 - Math.abs(rightDragX) / 280)
                    : 1
                  : 0,
              }}
              className={`absolute inset-0 bg-slate-950/45 backdrop-blur-[1px] ${
                rightDragging ? "transition-none" : "transition-opacity duration-300 ease-out"
              }`}
            />

            {/* Right Slide-In Panel */}
            <aside
              role="dialog"
              aria-label="Navigation Menu"
              onTouchStart={handleRightTouchStart}
              onTouchMove={handleRightTouchMove}
              onTouchEnd={handleRightTouchEnd}
              onTouchCancel={handleRightTouchEnd}
              onMouseDown={handleRightMouseDown}
              style={{
                transform: mobileMenuOpen
                  ? `translate3d(${rightDragX}px, 0, 0)`
                  : "translate3d(100%, 0, 0)",
                touchAction: "pan-y",
              }}
              className={`fixed top-0 right-0 bottom-0 z-[10041] w-[82vw] max-w-[320px] bg-[#08132B] text-white border-l border-white/10 shadow-2xl flex flex-col overflow-hidden select-none ${
                rightDragging
                  ? "transition-none"
                  : "transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              }`}
            >
              {/* Drawer Header */}
              <div className="px-4 py-3.5 bg-[#0B1B3D] border-b border-white/10 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src="/logo.jpg"
                    alt="ECA"
                    className="h-7 w-7 rounded-md object-contain bg-white shrink-0"
                  />
                  <span className="text-xs font-extrabold tracking-wide text-white truncate">
                    MENU &amp; SECTIONS
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close Menu"
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Menu Links */}
              <div className="px-3.5 py-3 space-y-1 flex-1 overflow-y-auto">
                {navLinks.map((item) => {
                  const active = isNavActive(item.href);
                  return (
                    <Link
                      key={item.id || item.href}
                      href={item.href}
                      replace={pathname !== "/"}
                      aria-current={active ? "page" : undefined}
                      onClick={(e) => handleNavTabClick(e, item.href, true)}
                      className={`flex items-center justify-between py-2.5 px-3 rounded-xl text-sm border-b border-white/5 transition ${
                        active
                          ? "bg-white/15 text-white font-extrabold border-l-4 border-l-[#E60000]"
                          : "font-semibold hover:bg-white/10"
                      }`}
                    >
                      <span>{item.label}</span>
                      {active && <span className="w-2 h-2 rounded-full bg-[#E60000] shrink-0" />}
                    </Link>
                  );
                })}
                <Link
                  href="/join-us"
                  onClick={(e) => handleNavTabClick(e, "/join-us", true)}
                  className="block py-2.5 px-3 rounded-xl text-sm font-bold text-white hover:bg-white/10 border-b border-white/5"
                >
                  Join Us
                </Link>
                <Link
                  href="/contact-us"
                  onClick={(e) => handleNavTabClick(e, "/contact-us", true)}
                  className="block py-2.5 px-3 rounded-xl text-sm font-bold text-white hover:bg-white/10 border-b border-white/5"
                >
                  Contact Us
                </Link>
                <Link
                  href="/admin"
                  onClick={(e) => handleNavTabClick(e, "/admin", true)}
                  className="block py-2.5 px-3 rounded-xl text-sm font-bold text-yellow-300 hover:bg-white/10"
                >
                  Admin Panel
                </Link>
              </div>

              {/* Subtle bottom swipe hint */}
              <div className="px-4 py-2.5 border-t border-white/10 text-[10px] font-semibold text-slate-400 text-center shrink-0">
                Swipe right or tap outside to close →
              </div>
            </aside>
          </div>,
          document.body
        )}
    </header>
  );
}
