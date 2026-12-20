"use client";

let _pdfToastTimer: number | null = null;

function showPdfDownloadToast(): void {
  if (typeof document === "undefined") return;
  try {
    const existing = document.getElementById("eca-pdf-dl-toast");
    if (existing) existing.remove();
    if (_pdfToastTimer !== null) {
      window.clearTimeout(_pdfToastTimer);
      _pdfToastTimer = null;
    }

    const isDark = document.documentElement.classList.contains("eca-dark");
    const toast = document.createElement("div");
    toast.id = "eca-pdf-dl-toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.style.cssText = [
      "position:fixed",
      "left:50%",
      "bottom:84px",
      "transform:translateX(-50%) translateY(8px)",
      "z-index:9999",
      "pointer-events:none",
      "display:inline-flex",
      "align-items:center",
      "gap:8px",
      "padding:9px 16px",
      "border-radius:9999px",
      "font-size:12.5px",
      "font-weight:700",
      "letter-spacing:0.01em",
      "white-space:nowrap",
      "opacity:0",
      "transition:opacity 180ms ease, transform 180ms ease",
      isDark
        ? "background:#1E293B;color:#F8FAFC;border:1px solid rgba(148,163,184,0.32);box-shadow:0 10px 25px rgba(0,0,0,0.45);"
        : "background:#0B1B3D;color:#FFFFFF;border:1px solid rgba(255,255,255,0.14);box-shadow:0 10px 25px rgba(11,27,61,0.28);",
    ].join(";");

    const dot = document.createElement("span");
    dot.style.cssText =
      "width:8px;height:8px;border-radius:9999px;background:#22C55E;flex-shrink:0;";
    const label = document.createElement("span");
    label.textContent = "PDF downloading started...";

    toast.appendChild(dot);
    toast.appendChild(label);
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
      toast.style.opacity = "1";
      toast.style.transform = "translateX(-50%) translateY(0)";
    });

    _pdfToastTimer = window.setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateX(-50%) translateY(8px)";
      window.setTimeout(() => {
        try {
          toast.remove();
        } catch {}
      }, 220);
      _pdfToastTimer = null;
    }, 2200);
  } catch {}
}

function triggerNativeLinkDownload(downloadUrl: string, filename: string): void {
  showPdfDownloadToast();
  const a = document.createElement("a");
  a.href = downloadUrl;
  a.download = filename;
  a.rel = "noopener noreferrer";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    try {
      document.body.removeChild(a);
    } catch {}
  }, 3000);
}

/**
 * Downloads a PDF cleanly across Desktop, Android, iOS, and PWA on the VERY FIRST TAP.
 * - Triggers a synchronous native download inside the active user tap gesture (0ms delay),
 *   so mobile Chrome/Safari never block it due to Transient User Activation expiry.
 * - Shows a lightweight 2.2s "PDF downloading started..." pill toast for immediate feedback.
 */
export async function silentDownloadPdf(
  url: string,
  fallbackFilename = "EternalCivilAcademy.pdf"
): Promise<boolean> {
  if (typeof window === "undefined" || !url) return false;

  // 1. Instant 0ms synchronous native download for our API download endpoints
  if (url.startsWith("/api/test-series-download") || url.startsWith("/api/download-pdf")) {
    triggerNativeLinkDownload(url, fallbackFilename);
    return true;
  }

  // 2. General direct PDF URLs: trigger native link download synchronously
  if (/^https?:\/\//i.test(url)) {
    triggerNativeLinkDownload(url, fallbackFilename);
    return true;
  }

  // 3. Fallback same-origin Blob download for any other local endpoint
  try {
    showPdfDownloadToast();
    const res = await fetch(url, {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
    });
    if (!res.ok) return false;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("application/json")) return false;

    const blob = await res.blob();
    if (!blob || blob.size === 0) return false;

    const blobUrl = URL.createObjectURL(blob);
    triggerNativeLinkDownload(blobUrl, fallbackFilename);
    window.setTimeout(() => {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {}
    }, 10_000);
    return true;
  } catch {
    triggerNativeLinkDownload(url, fallbackFilename);
    return true;
  }
}
