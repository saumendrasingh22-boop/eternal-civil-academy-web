import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export const DIRECT_GRANTS_KEY = "direct_free_grants_v1";

export interface DirectFreeGrant {
  id: string;
  email: string;
  phone: string; // normalized last 10 digits
  rawPhone: string;
  studentName: string;
  itemId: string;
  itemType: "test_series" | "batch";
  itemTitle: string;
  paymentRef: string;
  note?: string;
  grantedAt: string;
  grantedBy: string;
  isActive: boolean;
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) },
  });
}

async function verifyAdmin(req: NextRequest): Promise<{ ok: boolean; email: string }> {
  const auth = req.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return { ok: false, email: "" };
  const sb = getSupabaseAdmin();
  if (!sb) return { ok: false, email: "" };
  try {
    const { data, error } = await sb.auth.getUser(token);
    if (error || !data?.user?.email) return { ok: false, email: "" };
    return { ok: true, email: data.user.email };
  } catch {
    return { ok: false, email: "" };
  }
}

export function normalizePhone10(raw: string): string {
  const digits = String(raw || "").replace(/\D+/g, "");
  if (digits.length < 10) return "";
  return digits.slice(-10);
}

export function normalizeEmail(raw: string): string {
  return String(raw || "").trim().toLowerCase();
}

async function loadGrants(sb: any): Promise<DirectFreeGrant[]> {
  const { data } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", DIRECT_GRANTS_KEY)
    .maybeSingle();
  return Array.isArray(data?.state_value) ? (data.state_value as DirectFreeGrant[]) : [];
}

async function saveGrants(sb: any, grants: DirectFreeGrant[]): Promise<string | null> {
  const { error } = await sb.from("site_cms_state").upsert(
    {
      state_key: DIRECT_GRANTS_KEY,
      state_value: grants,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "state_key" }
  );
  return error ? error.message : null;
}

async function findMatchingUserIds(sb: any, email: string, phone10: string): Promise<string[]> {
  const matched = new Set<string>();
  try {
    for (let page = 1; page <= 5; page++) {
      const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 200 });
      if (error || !data?.users?.length) break;
      for (const u of data.users) {
        const uEmail = normalizeEmail(u.email || "");
        const uPhone1 = normalizePhone10(u.phone || "");
        const uPhone2 = normalizePhone10(u.user_metadata?.phone || u.user_metadata?.mobile || "");
        if (
          (email && uEmail && uEmail === email) ||
          (phone10 && (uPhone1 === phone10 || uPhone2 === phone10))
        ) {
          matched.add(u.id);
        }
      }
      if (data.users.length < 200) break;
    }
  } catch {}
  return Array.from(matched);
}

async function syncOrdersToUser(sb: any, userId: string, grantsToAdd: DirectFreeGrant[]) {
  if (!userId || grantsToAdd.length === 0) return;
  const rowKey = `student_sync:${userId}`;
  const { data: syncRow } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", rowKey)
    .maybeSingle();

  const existingVal =
    syncRow?.state_value && typeof syncRow.state_value === "object" ? syncRow.state_value : {};
  const prevOrders: any[] = Array.isArray(existingVal.orders) ? existingVal.orders : [];

  let nextOrders = [...prevOrders];
  for (const g of grantsToAdd) {
    const cloudOrder = {
      id: `ord-grant-${g.id}`,
      itemId: g.itemId,
      itemType: g.itemType,
      itemTitle: g.itemTitle,
      priceInr: 0,
      studentName: g.studentName || "Direct Free Access",
      studentContact: g.email || g.rawPhone || g.phone,
      utrNumber: g.paymentRef,
      status: "Approved",
      isApproved: true,
      submittedAt: g.grantedAt,
    };
    nextOrders = [cloudOrder, ...nextOrders.filter((o: any) => o?.itemId !== g.itemId)];
  }

  await sb.from("site_cms_state").upsert(
    {
      state_key: rowKey,
      state_value: {
        attempts: {},
        paused: {},
        savedQuestions: {},
        bookmarks: [],
        profile: {},
        ...existingVal,
        orders: nextOrders,
      },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "state_key" }
  );
}

async function removeGrantFromUser(sb: any, userId: string, grant: DirectFreeGrant) {
  if (!userId) return;
  const rowKey = `student_sync:${userId}`;
  const { data: syncRow } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", rowKey)
    .maybeSingle();

  const existingVal =
    syncRow?.state_value && typeof syncRow.state_value === "object" ? syncRow.state_value : null;
  if (!existingVal || !Array.isArray(existingVal.orders)) return;

  const nextOrders = existingVal.orders.filter(
    (o: any) => o?.utrNumber !== grant.paymentRef && o?.id !== `ord-grant-${grant.id}`
  );
  if (nextOrders.length === existingVal.orders.length) return;

  await sb.from("site_cms_state").upsert(
    {
      state_key: rowKey,
      state_value: { ...existingVal, orders: nextOrders },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "state_key" }
  );
}

export async function GET(req: NextRequest) {
  try {
    const admin = await verifyAdmin(req);
    if (!admin.ok) {
      return NextResponse.json({ error: "Unauthorized admin request" }, { status: 401 });
    }
    const sb = getSupabaseAdmin();
    if (!sb) return NextResponse.json({ error: "Database not configured" }, { status: 500 });
    const grants = await loadGrants(sb);
    return NextResponse.json({ ok: true, grants });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Failed to load direct grants" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await verifyAdmin(req);
    if (!admin.ok) {
      return NextResponse.json({ error: "Unauthorized admin request" }, { status: 401 });
    }
    const sb = getSupabaseAdmin();
    if (!sb) return NextResponse.json({ error: "Database not configured" }, { status: 500 });

    const body = await req.json();
    const action = String(body?.action || "grant");
    const grants = await loadGrants(sb);

    if (action === "grant") {
      const email = normalizeEmail(body?.email || "");
      const rawPhone = String(body?.phone || "").trim();
      const phone = normalizePhone10(rawPhone);
      const studentName = String(body?.studentName || "").trim() || email || rawPhone || "Student";
      const note = String(body?.note || "").trim();
      const items: Array<{ itemId: string; itemType: "test_series" | "batch"; itemTitle: string }> =
        Array.isArray(body?.items) ? body.items : [];

      if (!email && !phone) {
        return NextResponse.json(
          { error: "Please enter at least a valid Email ID or 10-digit Mobile Number." },
          { status: 400 }
        );
      }
      if (rawPhone && !phone) {
        return NextResponse.json(
          { error: "Please enter a valid 10-digit Mobile Number." },
          { status: 400 }
        );
      }
      if (items.length === 0) {
        return NextResponse.json(
          { error: "Please select at least one Test Series or Batch to grant access." },
          { status: 400 }
        );
      }

      const now = new Date().toISOString();
      const newGrants: DirectFreeGrant[] = [];

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const itemId = String(it?.itemId || "").trim();
        const itemType = it?.itemType === "batch" ? "batch" : "test_series";
        const itemTitle = String(it?.itemTitle || itemId).trim();
        if (!itemId) continue;

        const id = `gr-${Date.now().toString(36)}-${i}`;
        const paymentRef = `FREE_GRANT_${Date.now().toString(36).toUpperCase()}_${i + 1}`;
        const entry: DirectFreeGrant = {
          id,
          email,
          phone,
          rawPhone: rawPhone || phone,
          studentName,
          itemId,
          itemType,
          itemTitle,
          paymentRef,
          ...(note ? { note } : {}),
          grantedAt: now,
          grantedBy: admin.email,
          isActive: true,
        };
        newGrants.push(entry);

        // Record approved order in upi_orders so PDF downloads & Batch Telegram invites verify immediately
        try {
          await sb.from("upi_orders").insert({
            student_name: `${studentName} (Direct Free Access)`,
            student_contact: [email, phone].filter(Boolean).join(" / "),
            item_type: itemType,
            item_id: itemId,
            amount_inr: 0,
            utr_number: paymentRef,
            is_approved: true,
          });
        } catch {}
      }

      // Deduplicate: replace any older grant for the same user+itemId
      const filteredExisting = grants.filter((old) => {
        const sameItem = newGrants.some((ng) => ng.itemId === old.itemId);
        if (!sameItem) return true;
        const sameEmail = Boolean(email && old.email && old.email === email);
        const samePhone = Boolean(phone && old.phone && old.phone === phone);
        return !(sameEmail || samePhone);
      });

      const nextGrants = [...newGrants, ...filteredExisting].slice(0, 500);
      const saveErr = await saveGrants(sb, nextGrants);
      if (saveErr) {
        return NextResponse.json({ error: saveErr }, { status: 500 });
      }

      // Immediately sync into existing Supabase Auth user(s) if already registered
      const matchedUserIds = await findMatchingUserIds(sb, email, phone);
      for (const uid of matchedUserIds) {
        await syncOrdersToUser(sb, uid, newGrants);
      }

      return NextResponse.json({
        ok: true,
        grantedCount: newGrants.length,
        matchedExistingAccount: matchedUserIds.length > 0,
        grants: nextGrants,
      });
    }

    if (action === "revoke") {
      const id = String(body?.id || "").trim();
      const target = grants.find((g) => g.id === id);
      if (!target) {
        return NextResponse.json({ error: "Grant record not found." }, { status: 404 });
      }
      const nextGrants = grants.filter((g) => g.id !== id);
      const saveErr = await saveGrants(sb, nextGrants);
      if (saveErr) return NextResponse.json({ error: saveErr }, { status: 500 });

      try {
        await sb.from("upi_orders").delete().eq("utr_number", target.paymentRef);
      } catch {}

      const matchedUserIds = await findMatchingUserIds(sb, target.email, target.phone);
      for (const uid of matchedUserIds) {
        await removeGrantFromUser(sb, uid, target);
      }

      return NextResponse.json({ ok: true, grants: nextGrants });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Server error" }, { status: 500 });
  }
}
