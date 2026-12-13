"use client";

import { useEffect } from "react";

const KEY_MAP: { apiKey: string; storageKey: string; eventName: string }[] = [
  { apiKey: "nocode_cms", storageKey: "eca_nocode_cms_state_v2", eventName: "eca-nocode-cms-updated" },
  { apiKey: "batches", storageKey: "eca_batches_store_v1", eventName: "eca-batches-updated" },
  { apiKey: "cover_slides", storageKey: "eca_cover_page_slides_v1", eventName: "eca-cover-slides-updated" },
  { apiKey: "live_tests", storageKey: "eca_live_mock_tests_v1", eventName: "eca-live-tests-updated" },
  { apiKey: "site_settings", storageKey: "eca_super_admin_site_settings_v2", eventName: "eca-settings-updated" },
  { apiKey: "premium_books", storageKey: "eca_premium_books_v2", eventName: "eca-premium-books-updated" },
  { apiKey: "custom_content", storageKey: "eca_custom_content_v1", eventName: "eca-custom-content-updated" },
];

export default function CloudStateHydrator() {
  useEffect(() => {
    let active = true;

    // 1. Auto-detect 2G / Save-Data networks and enable ultra-smooth Lite CSS mode
    const applyNetMode = () => {
      try {
        const conn = (navigator as any)?.connection;
        const slow =
          Boolean(conn?.saveData) ||
          conn?.effectiveType === "2g" ||
          conn?.effectiveType === "slow-2g";
        document.documentElement.classList.toggle("eca-lite-net", slow);
      } catch {}
    };
    applyNetMode();
    try {
      const conn = (navigator as any)?.connection;
      if (conn?.addEventListener) conn.addEventListener("change", applyNetMode);
    } catch {}

    // 2. Register 2G/Offline-First Service Worker automatically on idle
    const runIdle = (fn: () => void, fallbackMs: number) => {
      if (typeof (window as any).requestIdleCallback === "function") {
        const id = (window as any).requestIdleCallback(fn, { timeout: fallbackMs + 800 });
        return () => {
          try {
            (window as any).cancelIdleCallback(id);
          } catch {}
        };
      }
      const tid = window.setTimeout(fn, fallbackMs);
      return () => window.clearTimeout(tid);
    };

    const cancelSw = runIdle(() => {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      }
    }, 1200);

    // 3. Defer global CMS sync until after initial Hero & Quizzes paint (prevents 2G API congestion)
    const cancelCms = runIdle(() => {
      if (!active) return;
      fetch("/api/cms-state?key=all", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!active || !data?.synced || !data?.values) return;
          for (const item of KEY_MAP) {
            const val = data.values[item.apiKey];
            if (val !== undefined && val !== null) {
              try {
                window.localStorage.setItem(item.storageKey, JSON.stringify(val));
                window.dispatchEvent(new Event(item.eventName));
              } catch {}
            }
          }
        })
        .catch(() => {});
    }, 900);

    return () => {
      active = false;
      cancelSw();
      cancelCms();
      try {
        const conn = (navigator as any)?.connection;
        if (conn?.removeEventListener) conn.removeEventListener("change", applyNetMode);
      } catch {}
    };
  }, []);

  return null;
}
