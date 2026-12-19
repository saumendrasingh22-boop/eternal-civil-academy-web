import type { SupabaseClient } from "@supabase/supabase-js";
import type { BatchItem, BatchPrivateTelegramSlot } from "@/lib/batchesStore";

export interface IssuedTelegramInvite {
  label: string;
  inviteLink: string;
  chatId?: string;
}

export interface BatchTelegramInviteResult {
  ok: boolean;
  inviteLink?: string;
  invites?: IssuedTelegramInvite[];
  alreadyIssued?: boolean;
  reason?: string;
}

const BATCHES_PRIMARY_KEY = "batches_programs_v1";
const BATCHES_LEGACY_KEY = "batches";

function getTelegramBotToken(): string {
  return (
    process.env.TELEGRAM_BOT_GROUP_ACCESS ||
    process.env.TELEGRAM_BATCH_BOT_TOKEN ||
    ""
  ).trim();
}

export function extractConfiguredTelegramSlots(batch: BatchItem | null | undefined): BatchPrivateTelegramSlot[] {
  if (!batch) return [];
  const slots: BatchPrivateTelegramSlot[] = [];
  const seen = new Set<string>();

  if (Array.isArray(batch.privateTelegramChannels)) {
    batch.privateTelegramChannels.slice(0, 15).forEach((s, idx) => {
      const chatId = String(s?.chatId || "").trim();
      if (!chatId || seen.has(chatId)) return;
      seen.add(chatId);
      const defaultLbl = idx === 0 ? "Join Private Channel" : `Private Group ${idx + 1}`;
      slots.push({
        label: String(s?.label || "").trim() || defaultLbl,
        chatId,
      });
    });
  }

  // Backward compatibility with single legacy field
  const legacyId = String(batch.privateTelegramChatId || "").trim();
  if (legacyId && !seen.has(legacyId)) {
    seen.add(legacyId);
    slots.unshift({ label: "Join Private Channel", chatId: legacyId });
  }

  return slots.slice(0, 15);
}

export async function findBatchById(
  sb: SupabaseClient,
  batchId: string
): Promise<BatchItem | null> {
  const { data } = await sb
    .from("site_cms_state")
    .select("state_key, state_value")
    .in("state_key", [BATCHES_PRIMARY_KEY, BATCHES_LEGACY_KEY]);

  const rows = Array.isArray(data) ? data : [];
  const primary = rows.find((r) => r.state_key === BATCHES_PRIMARY_KEY)?.state_value;
  const legacy = rows.find((r) => r.state_key === BATCHES_LEGACY_KEY)?.state_value;
  const list: BatchItem[] =
    Array.isArray(primary) && primary.length > 0
      ? (primary as BatchItem[])
      : Array.isArray(legacy)
      ? (legacy as BatchItem[])
      : [];

  return list.find((b) => b.id === batchId || b.slug === batchId) || null;
}

/**
 * Generates (or returns the already-issued) strictly 1-person (`member_limit: 1`)
 * Telegram private channel/group invite links (up to 15 channels/groups per batch)
 * for a verified paid Batch enrollment.
 * Idempotently bound to `(batchId, paymentId, chatId)` so refreshing or re-clicking NEVER mints duplicate links.
 */
export async function getOrCreateBatchTelegramInvite(
  sb: SupabaseClient,
  opts: {
    batchId: string;
    paymentId: string;
    studentName?: string;
    studentContact?: string;
  }
): Promise<BatchTelegramInviteResult> {
  const batchId = String(opts.batchId || "").trim();
  const paymentId = String(opts.paymentId || "").trim();
  if (!batchId || !paymentId) {
    return { ok: false, reason: "Missing batchId or paymentId" };
  }

  const batch = await findBatchById(sb, batchId);
  const configuredSlots = extractConfiguredTelegramSlots(batch);
  if (configuredSlots.length === 0) {
    return { ok: false, reason: "Private Telegram channel/group not configured for this batch" };
  }

  const cacheKey = `batch_tg_invite:${batchId}:${paymentId}`;
  const { data: existing } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", cacheKey)
    .maybeSingle();

  const existingVal = (existing?.state_value || {}) as any;
  const cachedByChatId = new Map<string, string>();
  if (Array.isArray(existingVal.invites)) {
    for (const item of existingVal.invites) {
      if (item?.chatId && item?.inviteLink) {
        cachedByChatId.set(String(item.chatId).trim(), String(item.inviteLink).trim());
      }
    }
  } else if (existingVal.inviteLink && configuredSlots[0]?.chatId) {
    cachedByChatId.set(configuredSlots[0].chatId, String(existingVal.inviteLink).trim());
  }

  // Fast path: all configured channels already have cached 1-person links
  if (configuredSlots.every((s) => cachedByChatId.has(s.chatId))) {
    const invites = configuredSlots.map((s) => ({
      label: s.label,
      inviteLink: cachedByChatId.get(s.chatId)!,
    }));
    return {
      ok: true,
      inviteLink: invites[0].inviteLink,
      invites,
      alreadyIssued: true,
    };
  }

  const botToken = getTelegramBotToken();
  if (!botToken) {
    return {
      ok: false,
      reason: "Telegram bot token not configured on server (add TELEGRAM_BOT_GROUP_ACCESS on Vercel)",
    };
  }

  const cleanName = String(opts.studentName || "Student")
    .replace(/[^\w\s.-]/g, "")
    .trim()
    .slice(0, 18);
  const shortPay = paymentId.slice(-8);
  const labelTag = `${cleanName || "Student"} (${shortPay})`.slice(0, 32);

  const storedInvites: IssuedTelegramInvite[] = [];
  let lastError = "";

  for (const slot of configuredSlots) {
    const existingLink = cachedByChatId.get(slot.chatId);
    if (existingLink) {
      storedInvites.push({ label: slot.label, chatId: slot.chatId, inviteLink: existingLink });
      continue;
    }

    try {
      const tgRes = await fetch(
        `https://api.telegram.org/bot${botToken}/createChatInviteLink`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: slot.chatId,
            member_limit: 1,
            name: labelTag,
          }),
          cache: "no-store",
        }
      );
      const tgData = await tgRes.json();
      const link = String(tgData?.result?.invite_link || "").trim();
      if (tgRes.ok && tgData?.ok && link) {
        storedInvites.push({ label: slot.label, chatId: slot.chatId, inviteLink: link });
      } else {
        lastError = String(tgData?.description || "Telegram API failed to create invite link");
      }
    } catch (err: any) {
      lastError = err?.message || "Telegram network error";
    }
  }

  if (storedInvites.length === 0) {
    return { ok: false, reason: lastError || "Could not generate invite link" };
  }

  await sb.from("site_cms_state").upsert(
    {
      state_key: cacheKey,
      state_value: {
        inviteLink: storedInvites[0].inviteLink,
        invites: storedInvites,
        batchId,
        paymentId,
        studentName: opts.studentName || "Student",
        studentContact: opts.studentContact || "",
        memberLimit: 1,
        createdAt: existingVal.createdAt || new Date().toISOString(),
      },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "state_key" }
  );

  // Strip raw chatId before returning to client
  const publicInvites = storedInvites.map(({ label, inviteLink }) => ({ label, inviteLink }));
  return {
    ok: true,
    inviteLink: publicInvites[0].inviteLink,
    invites: publicInvites,
    alreadyIssued: false,
  };
}
