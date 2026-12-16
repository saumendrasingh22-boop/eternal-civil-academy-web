"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Share2, Check, Copy, X, Mail, Send, MessageCircle, Globe, MoreHorizontal, ArrowRight } from "lucide-react";

interface DeepShareButtonProps {
  /** Relative path starting with / (e.g. "/test-series?series=uppcs-2027&test=t1") or full URL */
  path: string;
  /** Human-readable title shown in WhatsApp / Telegram share text */
  title: string;
  /** Optional short subtitle for richer share preview text */
  subtitle?: string;
  /** Optional concise bullet details (e.g. ["150 MCQs • 120 Mins", "Bilingual CBT & PDFs"]) */
  details?: string[];
  /** Optional call-to-action label shown above link */
  ctaLabel?: string;
  /** Visual style for light cards vs dark navy banners */
  tone?: "light" | "dark";
  /** Optional extra className */
  className?: string;
}

export default function DeepShareButton({
  path,
  title,
  subtitle,
  details,
  ctaLabel = "Click here to visit",
  tone = "light",
  className = "",
}: DeepShareButtonProps) {
  const [open, setOpen] = useState(false);
  const [copiedMode, setCopiedMode] = useState<"" | "card" | "link">("");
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

  const cleanDetails = (details || []).map((d) => String(d || "").trim()).filter(Boolean).slice(0, 3);

  const getShareData = () => {
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://www.eternalcivilacademy.com";
    const fullUrl = /^https?:\/\//i.test(path)
      ? path
      : `${origin}${path.startsWith("/") ? path : `/${path}`}`;

    const lines: string[] = [`*${title.trim()}*`];
    if (subtitle && subtitle.trim()) {
      lines.push(subtitle.trim());
    }
    if (cleanDetails.length > 0) {
      lines.push(cleanDetails.map((d) => `• ${d}`).join("\n"));
    }
    const shareBody = lines.join("\n");
    const fullFormattedMessage = `${shareBody}\n\n👉 ${ctaLabel}:\n${fullUrl}`;

    return { fullUrl, shareBody, fullFormattedMessage };
  };

  const handleOpen = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setCopiedMode("");
    setOpen(true);
  };

  const copyTextToClipboard = async (text: string, mode: "card" | "link") => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else if (typeof document !== "undefined") {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(""), 2200);
    } catch {}
  };

  const handleNativeShare = async () => {
    const { fullUrl, shareBody } = getShareData();
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({
          title,
          text: `${shareBody}\n\n👉 ${ctaLabel}:`,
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

  const { fullUrl, shareBody, fullFormattedMessage } = open
    ? getShareData()
    : { fullUrl: "", shareBody: "", fullFormattedMessage: "" };
  const encodedUrl = encodeURIComponent(fullUrl);
  const encodedTelegramText = encodeURIComponent(`${shareBody}\n\n👉 ${ctaLabel}`);
  const encodedWhatsApp = encodeURIComponent(fullFormattedMessage);
  const encodedTitle = encodeURIComponent(title);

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
                {/* Clean Editorial Share Card Preview (No ugly long raw URL dump) */}
                <div className="rounded-xl bg-gradient-to-br from-[#0B1B3D] to-[#14347A] text-white p-3.5 space-y-2 border border-slate-200/20 shadow-xs">
                  <div className="text-xs sm:text-sm font-extrabold leading-snug">{title}</div>
                  {subtitle && <div className="text-[11px] text-slate-200 leading-snug">{subtitle}</div>}
                  {cleanDetails.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {cleanDetails.map((d, idx) => (
                        <span
                          key={idx}
                          className="text-[10px] font-bold bg-white/12 border border-white/20 text-slate-100 px-2 py-0.5 rounded-md"
                        >
                          {d}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="pt-1.5 flex items-center justify-between border-t border-white/15">
                    <span className="text-[10px] font-semibold text-slate-300">eternalcivilacademy.com</span>
                    <span className="inline-flex items-center gap-1 bg-[#FF9933] text-[#0B1B3D] text-[10px] font-black px-2.5 py-1 rounded-md">
                      <span>{ctaLabel}</span>
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>

                {/* Primary Actions: Copy Clean Share Card & Link | Copy Link Only */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => copyTextToClipboard(fullFormattedMessage, "card")}
                    className={`w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-extrabold transition shadow-xs border ${
                      copiedMode === "card"
                        ? "bg-emerald-600 text-white border-emerald-600"
                        : "bg-[#0B1B3D] hover:bg-[#14347A] text-white border-[#0B1B3D]"
                    }`}
                  >
                    {copiedMode === "card" ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Copy Message + Link</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => copyTextToClipboard(fullUrl, "link")}
                    className={`w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-extrabold transition border ${
                      copiedMode === "link"
                        ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                        : "bg-slate-50 hover:bg-slate-100 text-[#0B1B3D] border-slate-200"
                    }`}
                  >
                    {copiedMode === "link" ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>Link Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 shrink-0" />
                        <span>Copy Link Only</span>
                      </>
                    )}
                  </button>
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
                    href={`https://t.me/share/url?url=${encodedUrl}&text=${encodedTelegramText}`}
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
                    href={`https://twitter.com/intent/tweet?text=${encodedTelegramText}&url=${encodedUrl}`}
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
                    href={`mailto:?subject=${encodedTitle}&body=${encodedWhatsApp}`}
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
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#0B1B3D] text-xs font-extrabold transition"
                  >
                    <MoreHorizontal className="w-4 h-4 shrink-0" />
                    <span>More Apps / अन्य ऐप पर शेयर करें</span>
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
        title="Share / शेयर करें"
        aria-label={`Share ${title}`}
        className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border transition shrink-0 ${baseClasses} ${className}`}
      >
        <Share2 className="w-3.5 h-3.5" />
      </button>
      {modal}
    </>
  );
}
