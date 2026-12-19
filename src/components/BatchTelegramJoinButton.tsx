"use client";

import React, { useState } from "react";
import { Send, Loader2, ExternalLink, ShieldCheck } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";

interface BatchTelegramJoinButtonProps {
  batchId: string;
  utr?: string;
  fullWidth?: boolean;
}

export default function BatchTelegramJoinButton({
  batchId,
  utr,
  fullWidth = false,
}: BatchTelegramJoinButtonProps) {
  const [loading, setLoading] = useState(false);
  const [inviteLink, setInviteLink] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");

  const handleGetInvite = async () => {
    if (inviteLink) {
      window.open(inviteLink, "_blank", "noopener,noreferrer");
      return;
    }
    setLoading(true);
    setErrorMsg("");
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      try {
        const sb = getSupabaseBrowserClient();
        if (sb) {
          const { data } = await sb.auth.getSession();
          if (data?.session?.access_token) {
            headers["Authorization"] = `Bearer ${data.session.access_token}`;
          }
        }
      } catch {}

      const r = await fetch("/api/batches/telegram-invite", {
        method: "POST",
        headers,
        body: JSON.stringify({ batchId, utr: utr || "" }),
      });
      const d = await r.json();
      if (!r.ok || !d?.ok || !d?.inviteLink) {
        setErrorMsg(d?.error || "Could not generate private Telegram link right now.");
        return;
      }
      setInviteLink(d.inviteLink);
      window.open(d.inviteLink, "_blank", "noopener,noreferrer");
    } catch (e: any) {
      setErrorMsg(e?.message || "Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={fullWidth ? "w-full space-y-1.5" : "inline-flex flex-col gap-1"}>
      <button
        type="button"
        disabled={loading}
        onClick={handleGetInvite}
        className={`${
          fullWidth ? "w-full justify-center" : ""
        } inline-flex items-center gap-1.5 bg-[#0088cc] hover:bg-[#0077b5] text-white text-xs font-extrabold px-4 py-2.5 rounded-xl shadow transition disabled:opacity-60`}
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : inviteLink ? (
          <ExternalLink className="w-3.5 h-3.5" />
        ) : (
          <Send className="w-3.5 h-3.5" />
        )}
        <span>
          {loading
            ? "Generating 1-Time Link..."
            : inviteLink
            ? "Open Private Telegram Batch"
            : "Join Private Telegram Batch"}
        </span>
      </button>

      {inviteLink && (
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200 bg-emerald-950/60 border border-emerald-400/30 rounded-lg px-2.5 py-1.5">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
          <span>1-Person Link: सिर्फ़ आप ही जॉइन कर सकते हैं (फॉरवर्ड करने पर काम नहीं करेगा)।</span>
        </div>
      )}

      {errorMsg && (
        <div className="text-[11px] font-bold text-amber-200 bg-red-950/70 border border-red-400/30 rounded-lg px-2.5 py-1.5">
          {errorMsg}
        </div>
      )}
    </div>
  );
}
