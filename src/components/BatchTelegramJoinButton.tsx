"use client";

import React, { useState } from "react";
import { Send, Loader2, ExternalLink, ShieldCheck } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";

interface IssuedLinkItem {
  label: string;
  inviteLink: string;
}

interface BatchTelegramJoinButtonProps {
  batchId: string;
  utr?: string;
  channelCount?: number;
  fullWidth?: boolean;
}

export default function BatchTelegramJoinButton({
  batchId,
  utr,
  channelCount = 1,
  fullWidth = false,
}: BatchTelegramJoinButtonProps) {
  const [loading, setLoading] = useState(false);
  const [invites, setInvites] = useState<IssuedLinkItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string>("");

  const handleGetInvites = async () => {
    if (invites.length === 1) {
      window.open(invites[0].inviteLink, "_blank", "noopener,noreferrer");
      return;
    }
    if (invites.length > 1) return;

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
      const list: IssuedLinkItem[] = Array.isArray(d?.invites) && d.invites.length > 0
        ? d.invites
        : d?.inviteLink
        ? [{ label: "Join Private Channel", inviteLink: d.inviteLink }]
        : [];

      if (!r.ok || !d?.ok || list.length === 0) {
        setErrorMsg(d?.error || "Could not generate private Telegram link right now.");
        return;
      }
      setInvites(list);
      if (list.length === 1) {
        window.open(list[0].inviteLink, "_blank", "noopener,noreferrer");
      }
    } catch (e: any) {
      setErrorMsg(e?.message || "Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={fullWidth ? "w-full space-y-2" : "inline-flex flex-col gap-1.5"}>
      {invites.length <= 1 && (
        <button
          type="button"
          disabled={loading}
          onClick={handleGetInvites}
          className={`${
            fullWidth ? "w-full justify-center" : ""
          } inline-flex items-center gap-1.5 bg-[#0088cc] hover:bg-[#0077b5] text-white text-xs font-extrabold px-4 py-2.5 rounded-xl shadow transition disabled:opacity-60`}
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : invites.length === 1 ? (
            <ExternalLink className="w-3.5 h-3.5" />
          ) : (
            <Send className="w-3.5 h-3.5" />
          )}
          <span>
            {loading
              ? "Generating 1-Time Link..."
              : invites.length === 1
              ? invites[0].label
              : channelCount > 1
              ? `Join Private Telegram (${channelCount} Channels)`
              : "Join Private Channel"}
          </span>
        </button>
      )}

      {invites.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {invites.map((item, idx) => (
            <a
              key={`${item.label}-${idx}`}
              href={item.inviteLink}
              target="_blank"
              rel="noopener noreferrer"
              className={`${
                fullWidth ? "w-full justify-center" : ""
              } inline-flex items-center gap-1.5 bg-[#0088cc] hover:bg-[#0077b5] text-white text-xs font-extrabold px-3.5 py-2 rounded-xl shadow transition`}
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
            </a>
          ))}
        </div>
      )}

      {invites.length > 0 && (
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200 bg-emerald-950/60 border border-emerald-400/30 rounded-lg px-2.5 py-1.5">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
          <span>1-Person Link: हर चैनल में सिर्फ़ आप ही जॉइन कर सकते हैं (फॉरवर्ड करने पर काम नहीं करेगा)।</span>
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
