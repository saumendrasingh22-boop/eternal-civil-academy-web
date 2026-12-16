"use client";

import React, { useState, useEffect, useRef } from "react";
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
  const triggerTabReset = (href: string) => {
    try {
      window.dispatchEvent(new CustomEvent("eca-tab-reset", { detail: { href } }));
      if (window.location.pathname === href) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch {}
  };
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [navLinks, setNavLinks] = useState<NavTabItem[]>(DEFAULT_NAV_ITEMS);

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
      const isTabMain =
        pathname !== "/" &&
        ((pathname === "/test-series" && !sp.get("series") && !sp.get("test")) ||
          (pathname === "/material" && !sp.get("tab") && !sp.get("date")) ||
          (pathname !== "/test-series" && pathname !== "/material" && pathname.split("/").filter(Boolean).length === 1));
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
      {/* Tier 1: Primary Brand Identity Bar */}
      <div className="bg-[#0B1B3D] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-0 sm:h-16 md:h-20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <div className="hidden sm:flex items-center shrink-0">
              <StudentAuthButton size="md" enableGlobalModalListener={true} />
            </div>
            <Link href="/" className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <img
                src="/logo.jpg"
                alt="ETERNAL CIVIL ACADEMY"
                className="h-10 sm:h-11 md:h-14 w-auto shrink-0 rounded-lg border border-white/20 object-contain bg-white"
              />
              <div className="min-w-0">
                <div className="text-[14.5px] sm:text-xl md:text-2xl font-extrabold tracking-normal sm:tracking-wide text-white leading-tight whitespace-nowrap">
                  ETERNAL CIVIL ACADEMY
                </div>
                <p className="text-[11px] sm:text-xs italic text-slate-300 mt-0.5 tracking-normal font-normal whitespace-nowrap">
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
              className="sm:order-4 hidden md:inline-flex items-center gap-1 bg-white/10 hover:bg-white/20 border border-white/20 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition"
            >
              <span>Join Us</span>
            </Link>

            <Link
              href="/contact-us"
              className="sm:order-5 hidden md:inline-flex items-center gap-1 bg-white/10 hover:bg-white/20 border border-white/20 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition"
            >
              <span>Contact Us</span>
            </Link>

            <Link
              href="/admin"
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

      {/* Tier 2: Desktop Keyword Mega Bar */}
      <nav className="hidden lg:block bg-white border-b border-slate-200 text-[#0B1B3D]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between h-11 text-xs font-bold tracking-tight overflow-x-auto">
          {navLinks.map((item) => {
            const active = isNavActive(item.href);
            return (
              <Link
                key={item.id || item.href}
                href={item.href}
                replace={pathname !== "/"}
                aria-current={active ? "page" : undefined}
                className={`eca-desktop-tab px-3 py-1.5 rounded-lg flex items-center gap-1 whitespace-nowrap select-none transition-all duration-150 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-[0.94] active:translate-y-[0.5px] ${
                  active
                    ? "eca-desktop-tab-active bg-slate-100 text-[#0B1B3D] font-extrabold border border-slate-300/80 shadow-[inset_0_1px_2px_rgba(11,27,61,0.06)]"
                    : item.highlight && item.href !== "/batches"
                    ? "text-[#0B1B3D] bg-slate-50/80 border border-transparent hover:bg-slate-100/80 hover:text-[#14347A]"
                    : "text-slate-700 border border-transparent hover:bg-slate-100/75 hover:text-[#0B1B3D]"
                }`}
              >
                <span>{item.label}</span>
                {["Material", "PYQ", "State Special", "Syllabus"].includes(item.label) && (
                  <ChevronDown className={`w-3 h-3 ${active ? "opacity-80" : "opacity-55"}`} />
                )}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#08132B] text-white px-4 py-4 space-y-1.5 border-t border-white/10 max-h-[80vh] overflow-y-auto">
          {navLinks.map((item) => {
            const active = isNavActive(item.href);
            return (
              <Link
                key={item.id || item.href}
                href={item.href}
                replace={pathname !== "/"}
                aria-current={active ? "page" : undefined}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center justify-between py-2.5 px-3 rounded-lg text-sm border-b border-white/5 transition ${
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
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2.5 px-3 rounded-lg text-sm font-bold text-white hover:bg-white/10 border-b border-white/5"
          >
            Join Us
          </Link>
          <Link
            href="/contact-us"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2.5 px-3 rounded-lg text-sm font-bold text-white hover:bg-white/10 border-b border-white/5"
          >
            Contact Us
          </Link>
          <Link
            href="/admin"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2.5 px-3 rounded-lg text-sm font-bold text-yellow-300 hover:bg-white/10"
          >
            Admin Panel
          </Link>
        </div>
      )}
    </header>
  );
}
