import type { SupabaseClient } from "@supabase/supabase-js";
import type { BatchItem } from "@/lib/batchesStore";

export interface BatchTelegramInviteResult {
  ok: boolean;
  inviteLink?: string;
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
 * Telegram private channel invite link for a verified paid Batch enrollment.
 * Idempotently bound to `(batchId, paymentId)` so refreshing or re-clicking NEVER mints a 2nd link.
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

  const cacheKey = `batch_tg_invite:${batchId}:${paymentId}`;

  // 1. Return previously minted 1-person link if already generated for this payment
  const { data: existing } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", cacheKey)
    .maybeSingle();

  const savedLink = String((existing?.state_value as any)?.inviteLink || "").trim();
  if (savedLink) {
    return { ok: true, inviteLink: savedLink, alreadyIssued: true };
  }

  // 2. Lookup Batch's Private Telegram Channel ID
  const batch = await findBatchById(sb, batchId);
  const chatId = String(batch?.privateTelegramChatId || "").trim();
  if (!chatId) {
    return { ok: false, reason: "Private Telegram channel not configured for this batch" };
  }

  // 3. Read Bot Token from Vercel env
  const botToken = getTelegramBotToken();
  if (!botToken) {
    return { ok: false, reason: "Telegram bot token not configured on server (add TELEGRAM_BOT_GROUP_ACCESS on Vercel)" };
  }

  // 4. Mint strictly 1-person invite link via official Telegram Bot API
  const cleanName = String(opts.studentName || "Student")
    .replace(/[^\w\s.-]/g, "")
    .trim()
    .slice(0, 18);
  const shortPay = paymentId.slice(-8);
  const label = `${cleanName || "Student"} (${shortPay})`.slice(0, 32);

  try {
    const tgRes = await fetch(
      `https://api.telegram.org/bot${botToken}/createChatInviteLink`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          member_limit: 1,
          name: label,
        }),
        cache: "no-store",
      }
    );
    const tgData = await tgRes.json();
    const inviteLink = String(tgData?.result?.invite_link || "").trim();
    if (!tgRes.ok || !tgData?.ok || !inviteLink) {
      return {
        ok: false,
        reason: String(tgData?.description || "Telegram API failed to create invite link"),
      };
    }

    // 5. Persist idempotently so 1 payment = strictly 1 invite link forever
    await sb.from("site_cms_state").upsert(
      {
        state_key: cacheKey,
        state_value: {
          inviteLink,
          batchId,
          paymentId,
          studentName: opts.studentName || "Student",
          studentContact: opts.studentContact || "",
          memberLimit: 1,
          createdAt: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: "state_key" }
    );

    return { ok: true, inviteLink, alreadyIssued: false };
  } catch (err: any) {
    return { ok: false, reason: err?.message || "Telegram network error" };
  }
}
