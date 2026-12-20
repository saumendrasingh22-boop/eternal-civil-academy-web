"use client";

function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function triggerNativeLinkDownload(downloadUrl: string, filename: string): void {
  const a = document.createElement("a");
  a.href = downloadUrl;
  a.download = filename;
  a.rel = "noopener noreferrer";
  if (isIosDevice()) {
    a.target = "_blank";
  }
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
 * - For /api/test-series-download and /api/download-pdf: triggers a synchronous native
 *   download inside the active user tap gesture (0ms delay — prevents mobile Chrome/Safari
 *   Transient User Activation timeout that silently blocks async a.click() after fetch()).
 *   The server responds with a fast 302 redirect (or attachment stream), so there is zero
 *   CORS block, zero 4.5 MB limit, and zero page reload.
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
