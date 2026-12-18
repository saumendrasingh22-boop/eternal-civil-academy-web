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
 * Downloads a PDF cleanly across Desktop, Android, iOS, and PWA without CORS blocks
 * or page reloads.
 * - For /api/test-series-download: resolves the direct signed/CDN PDF URL via same-origin
 *   JSON (?mode=json) first, then triggers a native browser download (zero CORS error,
 *   zero 4.5 MB limit, zero page reload).
 * - For same-origin streamed PDFs (/api/download-pdf, etc.): downloads via Blob -> ObjectURL
 *   and falls back to native link download if a 302 cross-origin redirect triggers CORS.
 */
export async function silentDownloadPdf(
  url: string,
  fallbackFilename = "EternalCivilAcademy.pdf"
): Promise<boolean> {
  if (typeof window === "undefined" || !url) return false;

  // 1. Test Series Download API: resolve direct CDN / signed URL via same-origin JSON (avoids GitHub/S3 CORS block)
  if (url.startsWith("/api/test-series-download")) {
    try {
      const sep = url.includes("?") ? "&" : "?";
      const res = await fetch(`${url}${sep}mode=json`, {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => null);
      if (data?.ok && typeof data.downloadUrl === "string" && data.downloadUrl) {
        triggerNativeLinkDownload(data.downloadUrl, data.filename || fallbackFilename);
        return true;
      }
      return false;
    } catch {
      triggerNativeLinkDownload(url, fallbackFilename);
      return true;
    }
  }

  // 2. General PDF endpoints (streamed same-origin Blob with CORS-safe fallback)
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

    let filename = fallbackFilename;
    const cd = res.headers.get("content-disposition") || "";
    const match = cd.match(/filename\*?=(?:UTF-8''|")?([^";\r\n]+)/i);
    if (match && match[1]) {
      try {
        filename = decodeURIComponent(match[1].replace(/["']/g, "").trim()) || fallbackFilename;
      } catch {
        filename = match[1].replace(/["']/g, "").trim() || fallbackFilename;
      }
    }

    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();

    window.setTimeout(() => {
      try {
        document.body.removeChild(a);
        URL.revokeObjectURL(blobUrl);
      } catch {}
    }, 10_000);

    return true;
  } catch {
    // Fallback if a 302 cross-origin redirect (>4MB PDF) caused fetch() to fail with CORS
    triggerNativeLinkDownload(url, fallbackFilename);
    return true;
  }
}
