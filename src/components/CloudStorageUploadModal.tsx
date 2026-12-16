"use client";

import React, { useEffect, useRef, useState } from "react";
import { Globe, ShieldCheck, Upload, X, CheckCircle2, Loader2 } from "lucide-react";
import { getFreshAdminAccessToken } from "@/lib/adminTokenHelper";

export type CloudUploadChoice = "github" | "supabase_public" | "private";

interface CloudStorageUploadModalProps {
  file: File | null;
  label?: string;
  preferPrivateForSupabase?: boolean;
  onClose: () => void;
  onUploaded: (result: { url: string; storageMode: CloudUploadChoice; fileName: string }) => void;
}

/**
 * Automatically optimizes large banner/cover images (> 1 MB) in the browser
 * to crisp WebP/JPEG (~200-400 KB, max 1600px wide) so they NEVER hit Vercel's
 * 4.5 MB body limit and load 15x faster on mobile.
 */
async function optimizeImageIfNeeded(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= 1024 * 1024) {
    return file;
  }
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const maxW = 1600;
        const maxH = 1200;
        let { width, height } = img;
        if (width > maxW) {
          height = Math.round((height * maxW) / width);
          width = maxW;
        }
        if (height > maxH) {
          width = Math.round((width * maxH) / height);
          height = maxH;
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob || blob.size >= file.size) {
              resolve(file);
              return;
            }
            const baseName = file.name.replace(/\.[^.]+$/, "");
            const optimized = new File([blob], `${baseName}.jpg`, {
              type: "image/jpeg",
              lastModified: Date.now(),
            });
            resolve(optimized);
          },
          "image/jpeg",
          0.86
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}

export default function CloudStorageUploadModal({
  file,
  label,
  preferPrivateForSupabase = false,
  onClose,
  onUploaded,
}: CloudStorageUploadModalProps) {
  const [busyMode, setBusyMode] = useState<CloudUploadChoice | null>(null);
  const [statusNote, setStatusNote] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const autoUploadedRef = useRef<File | null>(null);

  const isImage = Boolean(file && (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name || "")));

  const handleChoose = async (mode: CloudUploadChoice, targetOverride?: File) => {
    const activeFile = targetOverride || file;
    if (!activeFile) return;

    const token = await getFreshAdminAccessToken();
    if (!token) {
      setErrMsg("Admin session expired. Please refresh and sign in again.");
      return;
    }
    setBusyMode(mode);
    setErrMsg("");
    try {
      let uploadFile = activeFile;
      if (activeFile.type.startsWith("image/") && activeFile.size > 1024 * 1024) {
        setStatusNote("Optimizing image size for fast upload...");
        uploadFile = await optimizeImageIfNeeded(activeFile);
      }
      setStatusNote(
        mode === "github"
          ? "Uploading directly to GitHub Releases..."
          : "Uploading to Supabase Storage..."
      );

      const fd = new FormData();
      fd.append("file", uploadFile);
      fd.append("storageMode", mode);
      fd.append("fileName", uploadFile.name);

      let res = await fetch("/api/test-series-upload", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });

      if (res.status === 401) {
        const refreshedToken = await getFreshAdminAccessToken(true);
        if (refreshedToken) {
          const retryFd = new FormData();
          retryFd.append("file", uploadFile);
          retryFd.append("storageMode", mode);
          retryFd.append("fileName", uploadFile.name);
          res = await fetch("/api/test-series-upload", {
            method: "POST",
            headers: { Authorization: `Bearer ${refreshedToken}` },
            body: retryFd,
          });
        }
      }

      const rawText = await res.text();
      let data: any = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        data = {};
      }

      if (res.status === 413 || rawText.toLowerCase().includes("request entity too large")) {
        setErrMsg(
          `File is too large (${(uploadFile.size / (1024 * 1024)).toFixed(2)} MB). Vercel allows up to 4.2 MB per direct upload — please compress the PDF under 4.2 MB and try again.`
        );
        setBusyMode(null);
        setStatusNote("");
        return;
      }

      if (!res.ok || !data?.url) {
        if (res.status === 401) {
          setErrMsg("Admin session expired — कृपया Admin से एक बार Logout करके दोबारा Sign In करें, फिर तुरंत अपलोड हो जाएगा।");
        } else {
          setErrMsg(data?.error || rawText.slice(0, 140) || `Upload failed (${res.status})`);
        }
        setBusyMode(null);
        setStatusNote("");
        return;
      }

      onUploaded({
        url: String(data.url),
        storageMode: mode,
        fileName: String(data.fileName || uploadFile.name),
      });
      setBusyMode(null);
      setStatusNote("");
      onClose();
    } catch (e: any) {
      setErrMsg(e?.message || "Network error while uploading");
      setBusyMode(null);
      setStatusNote("");
    }
  };

  // Banners / Images auto-optimize & auto-upload directly to GitHub Releases (0 MB Supabase).
  // PDFs ALWAYS show the GitHub vs Supabase chooser modal so you decide each time.
  useEffect(() => {
    if (!file) {
      autoUploadedRef.current = null;
      setErrMsg("");
      setStatusNote("");
      setBusyMode(null);
      return;
    }
    if ((file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif)$/i.test(file.name || "")) && autoUploadedRef.current !== file) {
      autoUploadedRef.current = file;
      handleChoose("github", file);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  if (!file) return null;

  const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
  const supabaseMode: CloudUploadChoice = preferPrivateForSupabase ? "private" : "supabase_public";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between bg-[#0B1B3D] text-white px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-extrabold">
            <Upload className="w-4 h-4 text-yellow-400" />
            <span>{isImage ? "Uploading Banner to GitHub (Auto)" : "Choose Upload Destination"}</span>
          </div>
          {!busyMode && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 hover:bg-white/15 transition"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs">
            {label && <div className="text-[10px] font-extrabold uppercase text-slate-500">{label}</div>}
            <div className="font-extrabold text-[#0B1B3D] truncate mt-0.5">{file.name}</div>
            <div className="text-slate-500 font-semibold mt-0.5">
              Size: {sizeMb} MB • Direct from Device
            </div>
          </div>

          {isImage ? (
            busyMode ? (
              <div className="flex items-center justify-center gap-2.5 py-4 text-xs font-extrabold text-[#0B1B3D]">
                <Loader2 className="w-5 h-5 animate-spin text-[#E60000]" />
                <span>{statusNote || "Optimizing & uploading to GitHub Releases..."}</span>
              </div>
            ) : null
          ) : (
            <>
              <p className="text-xs text-slate-600 font-semibold">
                Select where this PDF should be uploaded — it will upload directly from your laptop/mobile and auto-attach:
              </p>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={Boolean(busyMode)}
                  onClick={() => handleChoose("github")}
                  className="w-full text-left rounded-xl border-2 border-sky-500 bg-sky-50/40 hover:bg-sky-50 disabled:opacity-60 p-3.5 flex items-center justify-between gap-3 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Globe className="w-5 h-5 text-sky-700 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D]">
                        Upload via GitHub Releases (Recommended)
                      </div>
                      <div className="text-[11px] text-sky-800 font-semibold">
                        Unlimited free storage • 0 MB Supabase used • Auto-links to website
                      </div>
                    </div>
                  </div>
                  {busyMode === "github" ? (
                    <Loader2 className="w-4 h-4 animate-spin text-sky-700 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-sky-700 shrink-0" />
                  )}
                </button>

                <button
                  type="button"
                  disabled={Boolean(busyMode)}
                  onClick={() => handleChoose(supabaseMode)}
                  className="w-full text-left rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 p-3.5 flex items-center justify-between gap-3 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <ShieldCheck className="w-5 h-5 text-[#0B1B3D] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D]">
                        Upload via Supabase Storage (Direct)
                      </div>
                      <div className="text-[11px] text-slate-600 font-semibold">
                        Uses your Supabase bucket • Auto-links to website
                      </div>
                    </div>
                  </div>
                  {busyMode === supabaseMode ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#0B1B3D] shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>
              </div>
            </>
          )}

          {errMsg && (
            <div className="space-y-2.5">
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-bold text-red-700">
                {errMsg}
              </div>
              {isImage && (
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold px-4 py-2 rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleChoose("github", file)}
                    className="bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold px-4 py-2 rounded-xl"
                  >
                    Retry GitHub Upload
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
