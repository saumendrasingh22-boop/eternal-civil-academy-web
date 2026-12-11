"use client";

import React, { useState } from "react";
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

export default function CloudStorageUploadModal({
  file,
  label,
  preferPrivateForSupabase = false,
  onClose,
  onUploaded,
}: CloudStorageUploadModalProps) {
  const [busyMode, setBusyMode] = useState<CloudUploadChoice | null>(null);
  const [errMsg, setErrMsg] = useState("");

  if (!file) return null;

  const sizeMb = (file.size / (1024 * 1024)).toFixed(2);

  const handleChoose = async (mode: CloudUploadChoice) => {
    const token = await getFreshAdminAccessToken();
    if (!token) {
      setErrMsg("Admin session expired. Please refresh and sign in again.");
      return;
    }
    setBusyMode(mode);
    setErrMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("storageMode", mode);
      fd.append("fileName", file.name);

      const res = await fetch("/api/test-series-upload", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data?.url) {
        setErrMsg(data?.error || `Upload failed (${res.status})`);
        setBusyMode(null);
        return;
      }
      onUploaded({
        url: String(data.url),
        storageMode: mode,
        fileName: String(data.fileName || file.name),
      });
      setBusyMode(null);
      onClose();
    } catch (e: any) {
      setErrMsg(e?.message || "Network error while uploading");
      setBusyMode(null);
    }
  };

  const supabaseMode: CloudUploadChoice = preferPrivateForSupabase ? "private" : "supabase_public";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between bg-[#0B1B3D] text-white px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-extrabold">
            <Upload className="w-4 h-4 text-amber-400" />
            Choose Upload Destination
          </div>
          <button
            type="button"
            disabled={Boolean(busyMode)}
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/10 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            {label && (
              <div className="text-[10px] font-extrabold uppercase tracking-wide text-slate-500 mb-0.5">
                {label}
              </div>
            )}
            <div className="text-xs font-extrabold text-[#0B1B3D] truncate">{file.name}</div>
            <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
              Size: {sizeMb} MB • From Laptop Storage
            </div>
          </div>

          <p className="text-xs font-semibold text-slate-600">
            Select where this file should be uploaded first — after uploading, it will automatically attach to your website:
          </p>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={Boolean(busyMode)}
              onClick={() => handleChoose("github")}
              className="w-full flex items-center justify-between gap-3 rounded-xl border-2 border-sky-600 bg-sky-50 hover:bg-sky-100 disabled:opacity-60 px-4 py-3 text-left transition"
            >
              <div className="flex items-start gap-2.5">
                <Globe className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-extrabold text-sky-950">
                    Upload via GitHub Releases (Recommended)
                  </div>
                  <div className="text-[11px] font-semibold text-sky-800/80">
                    Unlimited free storage • 0 MB Supabase used • Auto-links to website
                  </div>
                </div>
              </div>
              {busyMode === "github" ? (
                <Loader2 className="w-4 h-4 text-sky-700 animate-spin shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-sky-700 shrink-0" />
              )}
            </button>

            <button
              type="button"
              disabled={Boolean(busyMode)}
              onClick={() => handleChoose(supabaseMode)}
              className="w-full flex items-center justify-between gap-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 px-4 py-3 text-left transition"
            >
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[#0B1B3D] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-extrabold text-[#0B1B3D]">
                    Upload via Supabase Storage ({preferPrivateForSupabase ? "Private" : "Direct"})
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500">
                    Uses your Supabase bucket • Auto-links to website
                  </div>
                </div>
              </div>
              {busyMode === supabaseMode ? (
                <Loader2 className="w-4 h-4 text-[#0B1B3D] animate-spin shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>
          </div>

          {busyMode && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-bold text-amber-900">
              Uploading to {busyMode === "github" ? "GitHub Releases" : "Supabase Storage"}... Please wait.
            </div>
          )}

          {errMsg && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-[11px] font-bold text-red-700">
              {errMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
