"use client";

/**
 * Downloads a PDF silently in-place via fetch -> Blob -> ObjectURL so PWA / mobile browsers
 * NEVER reload, restart the app, or open a new tab.
 */
export async function silentDownloadPdf(
  url: string,
  fallbackFilename = "EternalCivilAcademy.pdf"
): Promise<boolean> {
  if (typeof window === "undefined" || !url) return false;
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
    return false;
  }
}
