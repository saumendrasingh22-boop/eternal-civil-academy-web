"use client";

import React, { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    try {
      const msg = String(error?.message || error?.name || "");
      const isChunkOrHydration =
        /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
          msg
        );
      if (isChunkOrHydration && typeof window !== "undefined") {
        const key = "eca_chunk_reload_v1";
        const last = Number(window.sessionStorage.getItem(key) || "0");
        if (!last || Date.now() - last > 15000) {
          window.sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
        }
      }
    } catch {}
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, sans-serif", background: "#F2F4F7", color: "#0B1B3D" }}>
        <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "20px" }}>
          <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: "16px", maxWidth: "420px", width: "100%", padding: "28px", textAlign: "center", boxShadow: "0 4px 20px rgba(11,27,61,0.08)" }}>
            <h1 style={{ fontSize: "19px", fontWeight: 800, margin: "0 0 8px" }}>Page Refresh Needed</h1>
            <p style={{ fontSize: "13px", color: "#475569", margin: "0 0 20px", lineHeight: 1.5 }}>
              A new update was just deployed or the connection was interrupted. Tap Reload to open the latest page.
            </p>
            <div style={{ display: "flex", gap: "10px", justifyContent: "center", flexWrap: "wrap" }}>
              <button
                onClick={() => {
                  try {
                    window.location.reload();
                  } catch {
                    reset();
                  }
                }}
                style={{ background: "#E60000", color: "#FFFFFF", border: "none", borderRadius: "10px", padding: "10px 18px", fontSize: "13px", fontWeight: 800, cursor: "pointer" }}
              >
                Reload Page
              </button>
              <a
                href="/"
                style={{ background: "#0B1B3D", color: "#FFFFFF", textDecoration: "none", borderRadius: "10px", padding: "10px 18px", fontSize: "13px", fontWeight: 700 }}
              >
                Go to Home
              </a>
            </div>
          </div>
        </div>
      </body>
    </html>
  );
}
