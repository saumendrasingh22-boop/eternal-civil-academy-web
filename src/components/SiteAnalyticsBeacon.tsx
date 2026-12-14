"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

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
  const enterTsRef = useRef<number>(Date.now());
  const lastPathRef = useRef<string>("");

  useEffect(() => {
    const path = pathname || "/";
    if (path.startsWith("/admin")) return;

    const visitorId = getOrCreateVisitorId();
    const device = window.innerWidth < 768 ? "mobile" : "desktop";
    const now = Date.now();

    // Flush duration of previous route if navigating inside SPA
    if (lastPathRef.current && lastPathRef.current !== path) {
      const spent = Math.round((now - enterTsRef.current) / 1000);
      if (spent >= 2) {
        sendBeaconPayload({
          type: "duration",
          visitorId,
          path: lastPathRef.current,
          device,
          durationSec: spent,
        });
      }
    }

    lastPathRef.current = path;
    enterTsRef.current = now;

    // Defer visit beacon slightly so Hero & critical resources get 100% of 2G/3G bandwidth first
    const visitTimer = window.setTimeout(() => {
      sendBeaconPayload({
        type: "visit",
        visitorId,
        path,
        device,
      });
    }, 1100);

    // Flush duration when user leaves tab or closes browser
    const flushDuration = () => {
      const spent = Math.round((Date.now() - enterTsRef.current) / 1000);
      if (spent >= 2) {
        sendBeaconPayload({
          type: "duration",
          visitorId,
          path,
          device,
          durationSec: spent,
        });
        enterTsRef.current = Date.now();
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushDuration();
    };

    window.addEventListener("pagehide", flushDuration);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(visitTimer);
      window.removeEventListener("pagehide", flushDuration);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [pathname]);

  return null;
}
