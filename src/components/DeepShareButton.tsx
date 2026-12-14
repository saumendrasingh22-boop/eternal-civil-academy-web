"use client";

import React, { useState } from "react";
import { Share2, Check } from "lucide-react";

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
  const [copied, setCopied] = useState(false);

  const handleShare = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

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

    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title,
          text: shareText,
          url: fullUrl,
        });
        return;
      }
    } catch (err: any) {
      // User cancelled native share sheet -> do not show error
      if (err?.name === "AbortError") return;
    }

    // Clipboard fallback (Desktop & browsers without Web Share API)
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
      window.setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const baseClasses =
    tone === "dark"
      ? copied
        ? "bg-emerald-500/25 text-emerald-200 border-emerald-400/50"
        : "bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white border-white/20"
      : copied
      ? "bg-emerald-50 text-emerald-700 border-emerald-300"
      : "bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-[#0B1B3D] border-slate-200";

  return (
    <button
      type="button"
      onClick={handleShare}
      title={copied ? "Link Copied!" : `Share: ${title}`}
      aria-label={copied ? "Link Copied" : `Share ${title}`}
      className={`inline-flex items-center justify-center gap-1 rounded-lg border transition shrink-0 h-7 px-1.5 text-[10px] font-extrabold ${baseClasses} ${className}`}
    >
      {copied ? (
        <>
          <Check className="w-3.5 h-3.5" />
          <span>Copied</span>
        </>
      ) : (
        <Share2 className="w-3.5 h-3.5" />
      )}
    </button>
  );
}
