"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const PATH_COOLDOWN_MS = 3 * 60 * 1000; // At most 1 visit beacon per path every 3 minutes per browser session

function getOrCreateVisitorId(): string {
  try {
    const key = "eca_vid_v1";
    let id = window.localStorage.getItem(key);
    if (!id) {
      id = "v_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      window.localStorage.setItem(key, id);
    }
    return id;
  } catch {
    return "v_anon";
  }
}

function shouldSendVisitForPath(path: string): boolean {
  try {
    const storeKey = "eca_vid_paths_v1";
    const raw = window.sessionStorage.getItem(storeKey);
    const seen: Record<string, number> = raw ? JSON.parse(raw) : {};
    const now = Date.now();
    const lastTs = Number(seen[path] || 0);
    if (lastTs > 0 && now - lastTs < PATH_COOLDOWN_MS) {
      return false;
    }
    seen[path] = now;
    // Keep sessionStorage compact
    const keys = Object.keys(seen);
    if (keys.length > 40) {
      for (const k of keys.slice(0, keys.length - 40)) {
        delete seen[k];
      }
    }
    window.sessionStorage.setItem(storeKey, JSON.stringify(seen));
    return true;
  } catch {
    return true;
  }
}

function sendBeaconPayload(payload: Record<string, unknown>) {
  try {
    const body = JSON.stringify(payload);
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      navigator.sendBeacon("/api/analytics", blob);
      return;
    }
    fetch("/api/analytics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {}
}

export default function SiteAnalyticsBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    const path = pathname || "/";
    if (path.startsWith("/admin")) return;
    if (!shouldSendVisitForPath(path)) return;

    const visitorId = getOrCreateVisitorId();
    const device = window.innerWidth < 768 ? "mobile" : "desktop";

    // Defer visit beacon so Hero, CBT, and critical resources get 100% of network bandwidth first
    const visitTimer = window.setTimeout(() => {
      sendBeaconPayload({
        type: "visit",
        visitorId,
        path,
        device,
      });
    }, 1500);

    return () => {
      window.clearTimeout(visitTimer);
    };
  }, [pathname]);

  return null;
}
