"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Share2, Check, Copy, X, Mail, Send, MessageCircle, Globe, MoreHorizontal } from "lucide-react";

interface DeepShareButtonProps {
  /** Relative path starting with / (e.g. "/test-series?series=uppcs-2027&test=t1") or full URL */
  path: string;
  /** Human-readable title shown in WhatsApp / Telegram share text */
  title: string;
  /** Optional short subtitle for richer share preview text */
  subtitle?: string;
  /** Visual style for light cards vs dark navy banners */
  tone?: "light" | "dark";
  /** Optional extra className */
  className?: string;
}

export default function DeepShareButton({
  path,
  title,
  subtitle,
  tone = "light",
  className = "",
}: DeepShareButtonProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      setCanNativeShare(true);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const getShareData = () => {
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://www.eternalcivilacademy.com";
    const fullUrl = /^https?:\/\//i.test(path)
      ? path
      : `${origin}${path.startsWith("/") ? path : `/${path}`}`;
    const shareText = subtitle
      ? `${title} — ${subtitle} | Eternal Civil Academy`
      : `${title} | Eternal Civil Academy`;
    return { fullUrl, shareText };
  };

  const handleOpen = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setCopied(false);
    setOpen(true);
  };

  const handleCopyLink = async () => {
    const { fullUrl } = getShareData();
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullUrl);
      } else if (typeof document !== "undefined") {
        const ta = document.createElement("textarea");
        ta.value = fullUrl;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {}
  };

  const handleNativeShare = async () => {
    const { fullUrl, shareText } = getShareData();
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title,
          text: shareText,
          url: fullUrl,
        });
        setOpen(false);
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
    }
  };

  const baseClasses =
    tone === "dark"
      ? "bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white border-white/20"
      : "bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-[#0B1B3D] border-slate-200";

  const { fullUrl, shareText } = open ? getShareData() : { fullUrl: "", shareText: "" };
  const encodedUrl = encodeURIComponent(fullUrl);
  const encodedText = encodeURIComponent(shareText);
  const encodedWhatsApp = encodeURIComponent(`${shareText}\n${fullUrl}`);

  const modal =
    open && mounted
      ? createPortal(
          <div
            className="fixed inset-0 z-[1000] bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
            }}
          >
            <div
              className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
            >
              {/* Header */}
              <div className="px-4 py-3.5 bg-[#0B1B3D] text-white flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#FF9933] flex items-center gap-1.5">
                    <Share2 className="w-3.5 h-3.5" /> Share / शेयर करें
                  </div>
                  <div className="text-sm font-extrabold truncate mt-0.5">{title}</div>
                  {subtitle && <div className="text-[11px] text-slate-300 truncate">{subtitle}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close Share"
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white shrink-0 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3.5">
                {/* 1st Primary Action: Copy Link Button */}
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className={`w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-xs sm:text-sm font-extrabold transition shadow-xs border ${
                    copied
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-[#0B1B3D] hover:bg-[#14347A] text-white border-[#0B1B3D]"
                  }`}
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4 shrink-0" />
                      <span>Link Copied! / लिंक कॉपी हो गया</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 shrink-0" />
                      <span>Copy Link / लिंक कॉपी करें</span>
                    </>
                  )}
                </button>

                {/* Link Preview Box */}
                <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-600 truncate select-all">
                  {fullUrl}
                </div>

                {/* Social Media & Platform Share Buttons */}
                <div className="grid grid-cols-3 gap-2">
                  <a
                    href={`https://wa.me/?text=${encodedWhatsApp}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setOpen(false)}
                    className="flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 transition"
                  >
                    <MessageCircle className="w-5 h-5" />
                    <span className="text-[11px] font-extrabold">WhatsApp</span>
                  </a>

                  <a
                    href={`https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setOpen(false)}
                    className="flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 transition"
                  >
                    <Send className="w-5 h-5" />
                    <span className="text-[11px] font-extrabold">Telegram</span>
                  </a>

                  <a
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setOpen(false)}
                    className="flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 transition"
                  >
                    <Globe className="w-5 h-5" />
                    <span className="text-[11px] font-extrabold">Facebook</span>
                  </a>

                  <a
                    href={`https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setOpen(false)}
                    className="flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0B1B3D] transition"
                  >
                    <Share2 className="w-5 h-5" />
                    <span className="text-[11px] font-extrabold">X (Twitter)</span>
                  </a>

                  <a
                    href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setOpen(false)}
                    className="flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 transition"
                  >
                    <Globe className="w-5 h-5" />
                    <span className="text-[11px] font-extrabold">LinkedIn</span>
                  </a>

                  <a
                    href={`mailto:?subject=${encodedText}&body=${encodedWhatsApp}`}
                    onClick={() => setOpen(false)}
                    className="flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 transition"
                  >
                    <Mail className="w-5 h-5" />
                    <span className="text-[11px] font-extrabold">Email</span>
                  </a>
                </div>

                {/* Native OS Share Sheet for All Other Installed Apps on Phone/Desktop */}
                {canNativeShare && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-200 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-extrabold transition"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                    <span>More Apps / अन्य ऐप्स पर शेयर करें</span>
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        title={`Share: ${title}`}
        aria-label={`Share ${title}`}
        className={`inline-flex items-center justify-center gap-1 rounded-lg border transition shrink-0 h-7 px-1.5 text-[10px] font-extrabold ${baseClasses} ${className}`}
      >
        <Share2 className="w-3.5 h-3.5" />
      </button>
      {modal}
    </>
  );
}
