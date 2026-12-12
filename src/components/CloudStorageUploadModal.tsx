"use client";

import React, { useEffect, useRef, useState } from "react";
import { Globe, Upload, X, Loader2 } from "lucide-react";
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
  onClose,
  onUploaded,
}: CloudStorageUploadModalProps) {
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState("");
  const lastFileRef = useRef<File | null>(null);

  const uploadToGithub = async (targetFile: File) => {
    const token = await getFreshAdminAccessToken();
    if (!token) {
      setErrMsg("Admin session expired. Please refresh and sign in again.");
      return;
    }
    setBusy(true);
    setErrMsg("");
    try {
      const fd = new FormData();
      fd.append("file", targetFile);
      fd.append("storageMode", "github");
      fd.append("fileName", targetFile.name);

      const res = await fetch("/api/test-series-upload", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok || !data?.url) {
        setErrMsg(data?.error || `GitHub upload failed (${res.status})`);
        setBusy(false);
        return;
      }
      onUploaded({
        url: String(data.url),
        storageMode: "github",
        fileName: String(data.fileName || targetFile.name),
      });
      setBusy(false);
      onClose();
    } catch (e: any) {
      setErrMsg(e?.message || "Network error while uploading to GitHub");
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!file) {
      lastFileRef.current = null;
      setErrMsg("");
      setBusy(false);
      return;
    }
    if (lastFileRef.current === file) return;
    lastFileRef.current = file;
    uploadToGithub(file);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  if (!file) return null;

  const sizeMb = (file.size / (1024 * 1024)).toFixed(2);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between bg-[#0B1B3D] text-white px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-extrabold">
            <Globe className="w-4 h-4 text-emerald-400" />
            <span>Auto-Uploading to GitHub (0 MB Supabase)</span>
          </div>
          {!busy && (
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
            <div className="font-extrabold text-[#0B1B3D] truncate">{file.name}</div>
            <div className="text-slate-500 font-semibold mt-0.5">
              {label ? `${label} • ` : ""}
              {sizeMb} MB • Destination: GitHub Releases (Free / Unlimited)
            </div>
          </div>

          {busy && (
            <div className="flex items-center justify-center gap-2.5 py-4 text-xs font-extrabold text-[#0B1B3D]">
              <Loader2 className="w-5 h-5 animate-spin text-[#E60000]" />
              <span>Uploading directly to GitHub Releases...</span>
            </div>
          )}

          {errMsg && (
            <div className="space-y-3">
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-bold text-red-700">
                {errMsg}
              </div>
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
                  onClick={() => uploadToGithub(file)}
                  className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs font-extrabold px-4 py-2 rounded-xl"
                >
                  <Upload className="w-3.5 h-3.5" /> Retry GitHub Upload
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
