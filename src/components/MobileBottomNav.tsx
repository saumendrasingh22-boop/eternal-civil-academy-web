"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, GraduationCap, Newspaper, FileCheck2, BookOpen } from "lucide-react";

export default function MobileBottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [pressedHref, setPressedHref] = useState<string | null>(null);

  useEffect(() => {
    const routes = ["/", "/current-affairs", "/test-series", "/material", "/batches"];
    const run = () => {
      for (const r of routes) {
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

  const items = [
    { href: "/", label: "Home", icon: Home },
    { href: "/current-affairs", label: "Daily CA", icon: Newspaper },
    { href: "/test-series", label: "Test Series", icon: FileCheck2 },
    { href: "/material", label: "Material", icon: BookOpen },
    { href: "/batches", label: "Batch", icon: GraduationCap },
  ];

  const [refreshing, setRefreshing] = useState(false);

  const handleTabClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    setPressedHref(href);
    window.setTimeout(() => setPressedHref((cur) => (cur === href ? null : cur)), 170);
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
          className="fixed top-0 left-0 right-0 z-[10099] h-[3px] bg-gradient-to-r from-[#60A5FA] via-[#2563EB] to-[#14347A] animate-pulse"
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
                active ? "eca-sky-nav-active text-[#2563EB]" : "text-slate-600 hover:text-[#0B1B3D]"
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
