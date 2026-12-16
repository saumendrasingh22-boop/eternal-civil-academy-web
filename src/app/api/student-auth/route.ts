import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const PHONE_INDEX_KEY = "student_phone_index_v1";

interface PhoneIndexEntry {
  userId: string;
  email: string;
  fullName: string;
  phone: string;
  updatedAt: string;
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

function cleanPhone10(raw: unknown): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}

function encodeFourDigitPin(pin4: string): string {
  // Supabase Auth enforces >=6 char passwords; student only ever types 4 digits.
  return `ECA_PIN_${pin4}_v1`;
}

async function loadPhoneIndex(sb: any): Promise<Record<string, PhoneIndexEntry>> {
  const { data } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", PHONE_INDEX_KEY)
    .maybeSingle();
  return data?.state_value && typeof data.state_value === "object" && !Array.isArray(data.state_value)
    ? (data.state_value as Record<string, PhoneIndexEntry>)
    : {};
}

async function savePhoneIndex(sb: any, map: Record<string, PhoneIndexEntry>) {
  await sb.from("site_cms_state").upsert(
    {
      state_key: PHONE_INDEX_KEY,
      state_value: map,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "state_key" }
  );
}

async function verifyBearerUser(req: NextRequest, sb: any) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user?.id) return null;
  return data.user;
}

async function upsertStudentSyncProfile(
  sb: any,
  userId: string,
  patch: { fullName?: string; email?: string; phone?: string; pinConfigured?: boolean }
) {
  const rowKey = `student_sync:${userId}`;
  const { data } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", rowKey)
    .maybeSingle();
  const existing = data?.state_value && typeof data.state_value === "object" ? data.state_value : {};
  const existingProfile = existing.profile && typeof existing.profile === "object" ? existing.profile : {};
  const nextVal = {
    attempts: {},
    paused: {},
    savedQuestions: {},
    bookmarks: [],
    orders: [],
    ...existing,
    profile: {
      ...existingProfile,
      ...(patch.fullName ? { fullName: patch.fullName } : {}),
      ...(patch.email ? { email: patch.email } : {}),
      ...(patch.phone ? { phone: patch.phone } : {}),
      ...(patch.pinConfigured !== undefined ? { pinConfigured: patch.pinConfigured } : {}),
      updatedAt: Date.now(),
    },
  };
  await sb.from("site_cms_state").upsert(
    { state_key: rowKey, state_value: nextVal, updated_at: new Date().toISOString() },
    { onConflict: "state_key" }
  );
}

export async function POST(req: NextRequest) {
  try {
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
    }

    const body = await req.json();
    const action = String(body?.action || "").trim();

    // 1. Resolve 10-digit mobile number -> email for PIN login
    if (action === "resolve_phone") {
      const phone = cleanPhone10(body?.phone);
      const pin = String(body?.pin || "").trim();
      if (!/^[6-9]\d{9}$/.test(phone)) {
        return NextResponse.json({ ok: false, error: "Please enter a valid 10-digit mobile number." }, { status: 400 });
      }
      if (!/^\d{4}$/.test(pin)) {
        return NextResponse.json({ ok: false, error: "Please enter your 4-digit PIN." }, { status: 400 });
      }
      const index = await loadPhoneIndex(sb);
      const entry = index[phone];
      if (!entry?.email) {
        return NextResponse.json(
          { ok: false, error: "No account found with this mobile number. Please Register or use Google Login." },
          { status: 404 }
        );
      }
      return NextResponse.json({
        ok: true,
        email: entry.email,
        encodedPassword: encodeFourDigitPin(pin),
      });
    }

    // 2. Register new student with Name + 10-digit Mobile + Mandatory Email + 4-Digit PIN
    if (action === "register") {
      const fullName = String(body?.fullName || "").trim().slice(0, 80);
      const phone = cleanPhone10(body?.phone);
      const email = String(body?.email || "").trim().toLowerCase();
      const pin = String(body?.pin || "").trim();
      const confirmPin = String(body?.confirmPin || "").trim();

      if (fullName.length < 2) {
        return NextResponse.json({ ok: false, error: "Please enter your full name." }, { status: 400 });
      }
      if (!/^[6-9]\d{9}$/.test(phone)) {
        return NextResponse.json({ ok: false, error: "Please enter a valid 10-digit mobile number." }, { status: 400 });
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return NextResponse.json(
          { ok: false, error: "Valid Email ID is mandatory (used for Forgot PIN recovery)." },
          { status: 400 }
        );
      }
      if (!/^\d{4}$/.test(pin)) {
        return NextResponse.json({ ok: false, error: "New PIN must be exactly 4 digits." }, { status: 400 });
      }
      if (pin !== confirmPin) {
        return NextResponse.json({ ok: false, error: "New PIN and Confirm PIN do not match." }, { status: 400 });
      }

      const index = await loadPhoneIndex(sb);
      if (index[phone]) {
        return NextResponse.json(
          { ok: false, error: "This mobile number is already registered. Please Login or use Forgot PIN." },
          { status: 409 }
        );
      }

      const encodedPassword = encodeFourDigitPin(pin);
      const { data: created, error: createErr } = await sb.auth.admin.createUser({
        email,
        password: encodedPassword,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          phone,
          pin_configured: true,
        },
      });

      if (createErr || !created?.user?.id) {
        const msg = String(createErr?.message || "Could not create account.");
        if (/already|exists|registered/i.test(msg)) {
          return NextResponse.json(
            {
              ok: false,
              error: "This Email is already registered. Please Login with Google or use Forgot PIN.",
            },
            { status: 409 }
          );
        }
        return NextResponse.json({ ok: false, error: msg }, { status: 400 });
      }

      index[phone] = {
        userId: created.user.id,
        email,
        fullName,
        phone,
        updatedAt: new Date().toISOString(),
      };
      await savePhoneIndex(sb, index);
      await upsertStudentSyncProfile(sb, created.user.id, {
        fullName,
        email,
        phone,
        pinConfigured: true,
      });

      return NextResponse.json({
        ok: true,
        email,
        encodedPassword,
        userId: created.user.id,
      });
    }

    // 3. Complete Google / Email profile with 10-digit Mobile + 4-Digit PIN (links to exact same user!)
    if (action === "complete_profile_pin") {
      const user = await verifyBearerUser(req, sb);
      if (!user) {
        return NextResponse.json({ ok: false, error: "Please login first." }, { status: 401 });
      }
      const phone = cleanPhone10(body?.phone);
      const pin = String(body?.pin || "").trim();
      const confirmPin = String(body?.confirmPin || "").trim();
      const fullName = String(body?.fullName || user.user_metadata?.full_name || user.user_metadata?.name || "").trim();

      if (!/^[6-9]\d{9}$/.test(phone)) {
        return NextResponse.json({ ok: false, error: "Please enter a valid 10-digit mobile number." }, { status: 400 });
      }
      if (!/^\d{4}$/.test(pin)) {
        return NextResponse.json({ ok: false, error: "New PIN must be exactly 4 digits." }, { status: 400 });
      }
      if (pin !== confirmPin) {
        return NextResponse.json({ ok: false, error: "New PIN and Confirm PIN do not match." }, { status: 400 });
      }

      const index = await loadPhoneIndex(sb);
      const existingHolder = index[phone];
      if (existingHolder && existingHolder.userId !== user.id) {
        return NextResponse.json(
          { ok: false, error: "This mobile number is already linked to another account." },
          { status: 409 }
        );
      }

      const encodedPassword = encodeFourDigitPin(pin);
      const { error: upErr } = await sb.auth.admin.updateUserById(user.id, {
        password: encodedPassword,
        user_metadata: {
          ...(user.user_metadata || {}),
          ...(fullName ? { full_name: fullName } : {}),
          phone,
          pin_configured: true,
        },
      });
      if (upErr) {
        return NextResponse.json({ ok: false, error: upErr.message }, { status: 500 });
      }

      index[phone] = {
        userId: user.id,
        email: (user.email || "").toLowerCase(),
        fullName: fullName || "Student",
        phone,
        updatedAt: new Date().toISOString(),
      };
      await savePhoneIndex(sb, index);
      await upsertStudentSyncProfile(sb, user.id, {
        fullName: fullName || undefined,
        email: (user.email || "").toLowerCase(),
        phone,
        pinConfigured: true,
      });

      return NextResponse.json({ ok: true, phone, pinConfigured: true, email: (user.email || "").toLowerCase(), encodedPassword });
    }

    // 4. Forgot PIN -> Resolve phone/email and send reset email
    if (action === "forgot_pin") {
      const identifier = String(body?.identifier || "").trim();
      const origin = String(body?.origin || "https://www.eternalcivilacademy.com").replace(/\/$/, "");
      let targetEmail = "";

      if (identifier.includes("@")) {
        targetEmail = identifier.toLowerCase();
      } else {
        const phone = cleanPhone10(identifier);
        if (!/^[6-9]\d{9}$/.test(phone)) {
          return NextResponse.json(
            { ok: false, error: "Enter your registered 10-digit Mobile Number or Email ID." },
            { status: 400 }
          );
        }
        const index = await loadPhoneIndex(sb);
        targetEmail = index[phone]?.email || "";
      }

      if (!targetEmail) {
        return NextResponse.json(
          { ok: false, error: "Account not found. Contact Academy Support on WhatsApp if needed." },
          { status: 404 }
        );
      }

      const { error } = await sb.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: `${origin}/profile?resetPin=1`,
      });
      if (error) {
        return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
      }
      return NextResponse.json({
        ok: true,
        maskedEmail: targetEmail.replace(/^(.{2})(.*)(@.*)$/, (_, a, b, c) => `${a}${"*".repeat(Math.min(5, b.length))}${c}`),
      });
    }

    // 5. Reset PIN directly after email recovery session
    if (action === "reset_pin_authenticated") {
      const user = await verifyBearerUser(req, sb);
      if (!user) {
        return NextResponse.json({ ok: false, error: "Session expired. Open the reset link again." }, { status: 401 });
      }
      const pin = String(body?.pin || "").trim();
      const confirmPin = String(body?.confirmPin || "").trim();
      if (!/^\d{4}$/.test(pin) || pin !== confirmPin) {
        return NextResponse.json({ ok: false, error: "Both New PIN and Confirm PIN must be matching 4 digits." }, { status: 400 });
      }
      const encodedPassword = encodeFourDigitPin(pin);
      const { error } = await sb.auth.admin.updateUserById(user.id, {
        password: encodedPassword,
        user_metadata: { ...(user.user_metadata || {}), pin_configured: true },
      });
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      await upsertStudentSyncProfile(sb, user.id, { pinConfigured: true });
      return NextResponse.json({ ok: true });
    }

    // --- ADMIN SUPPORT DESK ACTIONS ---
    const adminUser = await verifyBearerUser(req, sb);
    const botSecret = (process.env.BOT_API_SECRET || "").trim();
    const rawToken = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
    const isAdmin = Boolean(adminUser?.email) || (Boolean(botSecret) && rawToken === botSecret);
    if (!isAdmin) {
      return NextResponse.json({ ok: false, error: "Admin authorization required" }, { status: 401 });
    }

    if (action === "admin_list_students") {
      // Fetch all registered Supabase Auth users (paginated safely up to 10,000)
      const allAuthUsers: any[] = [];
      for (let page = 1; page <= 10; page++) {
        const { data: listData, error: listErr } = await sb.auth.admin.listUsers({
          page,
          perPage: 1000,
        });
        if (listErr) {
          return NextResponse.json({ ok: false, error: listErr.message }, { status: 500 });
        }
        const batch = Array.isArray(listData?.users) ? listData.users : [];
        allAuthUsers.push(...batch);
        if (batch.length < 1000) break;
      }

      // Fetch student_sync rows + phone index in parallel
      const [{ data: syncRows }, phoneIndex] = await Promise.all([
        sb
          .from("site_cms_state")
          .select("state_key, state_value, updated_at")
          .like("state_key", "student_sync:%"),
        loadPhoneIndex(sb),
      ]);

      const syncByUid = new Map<string, { val: any; updatedAt: string }>();
      for (const r of syncRows || []) {
        const key = String(r?.state_key || "");
        if (!key.startsWith("student_sync:")) continue;
        const uid = key.slice("student_sync:".length);
        syncByUid.set(uid, {
          val: r?.state_value && typeof r.state_value === "object" ? r.state_value : {},
          updatedAt: String(r?.updated_at || ""),
        });
      }

      const phoneByUid = new Map<string, PhoneIndexEntry>();
      for (const entry of Object.values(phoneIndex || {})) {
        if (entry?.userId) phoneByUid.set(entry.userId, entry);
      }

      const nowMs = Date.now();
      const dayMs = 24 * 60 * 60 * 1000;
      let paidCount = 0;
      let freeCount = 0;
      let todayCount = 0;

      const students = allAuthUsers.map((u: any) => {
        const uid = String(u.id || "");
        const syncEntry = syncByUid.get(uid);
        const syncVal = syncEntry?.val || {};
        const phoneEntry = phoneByUid.get(uid);
        const meta = u.user_metadata || {};
        const appMeta = u.app_metadata || {};

        const email = String(u.email || syncVal?.profile?.email || phoneEntry?.email || "").trim();
        const fullName = String(
          syncVal?.profile?.fullName ||
            meta.full_name ||
            meta.name ||
            phoneEntry?.fullName ||
            (email ? email.split("@")[0] : "Student")
        ).trim();
        const phone = cleanPhone10(
          syncVal?.profile?.phone || meta.phone || phoneEntry?.phone || ""
        );
        const orders = Array.isArray(syncVal.orders) ? syncVal.orders : [];
        const isPaid = orders.length > 0;
        const providers: string[] = Array.isArray(appMeta.providers)
          ? appMeta.providers
          : appMeta.provider
          ? [String(appMeta.provider)]
          : [];
        const loginMethod = providers.includes("google") ? "Google" : "Mobile + PIN";
        const createdAt = String(u.created_at || "");
        const lastSignInAt = String(u.last_sign_in_at || syncEntry?.updatedAt || createdAt);

        if (isPaid) paidCount++;
        else freeCount++;

        const createdMs = createdAt ? Date.parse(createdAt) : 0;
        if (createdMs && nowMs - createdMs <= dayMs) {
          todayCount++;
        }

        return {
          userId: uid,
          fullName,
          email,
          phone,
          loginMethod,
          createdAt,
          lastSignInAt,
          isPaid,
          orders,
        };
      });

      // Sort newest registrations first
      students.sort((a, b) => {
        const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
        const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
        return tb - ta;
      });

      return NextResponse.json({
        ok: true,
        stats: {
          total: students.length,
          paid: paidCount,
          free: freeCount,
          today: todayCount,
        },
        students,
      });
    }

    if (action === "admin_lookup") {
      const q = String(body?.query || "").trim().toLowerCase();
      if (!q) return NextResponse.json({ ok: false, error: "Enter mobile number or email" }, { status: 400 });

      const index = await loadPhoneIndex(sb);
      const cleanQ = cleanPhone10(q);
      let matchedEntry: PhoneIndexEntry | null = index[cleanQ] || null;

      if (!matchedEntry) {
        for (const entry of Object.values(index)) {
          if (entry.email.toLowerCase() === q) {
            matchedEntry = entry;
            break;
          }
        }
      }

      let userId = matchedEntry?.userId || "";
      let email = matchedEntry?.email || (q.includes("@") ? q : "");
      let fullName = matchedEntry?.fullName || "";
      let phone = matchedEntry?.phone || "";

      if (!userId && email) {
        const { data: listData } = await sb.auth.admin.listUsers({ perPage: 200 });
        const foundUser = (listData?.users || []).find((u: any) => (u.email || "").toLowerCase() === email);
        if (foundUser) {
          userId = foundUser.id;
          fullName = foundUser.user_metadata?.full_name || foundUser.user_metadata?.name || fullName;
          phone = foundUser.user_metadata?.phone || phone;
        }
      }

      if (!userId) {
        return NextResponse.json({ ok: false, error: "No student found for that mobile or email." }, { status: 404 });
      }

      const { data: syncRow } = await sb
        .from("site_cms_state")
        .select("state_value")
        .eq("state_key", `student_sync:${userId}`)
        .maybeSingle();

      const syncVal = syncRow?.state_value || {};
      const orders = Array.isArray(syncVal.orders) ? syncVal.orders : [];

      return NextResponse.json({
        ok: true,
        student: {
          userId,
          fullName: syncVal?.profile?.fullName || fullName || "Student",
          email: syncVal?.profile?.email || email,
          phone: syncVal?.profile?.phone || phone,
          orders,
        },
      });
    }

    if (action === "admin_reset_pin") {
      const userId = String(body?.userId || "").trim();
      const newPin = String(body?.newPin || "").trim();
      if (!userId || !/^\d{4}$/.test(newPin)) {
        return NextResponse.json({ ok: false, error: "Valid userId and 4-digit PIN required." }, { status: 400 });
      }
      const { error } = await sb.auth.admin.updateUserById(userId, {
        password: encodeFourDigitPin(newPin),
      });
      if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
      await upsertStudentSyncProfile(sb, userId, { pinConfigured: true });
      return NextResponse.json({ ok: true });
    }

    if (action === "admin_manual_unlock") {
      const userId = String(body?.userId || "").trim();
      const itemId = String(body?.itemId || "").trim();
      const itemTitle = String(body?.itemTitle || itemId).trim();
      const itemType = String(body?.itemType || "test_series").trim();
      const priceInr = Number(body?.priceInr) || 0;
      if (!userId || !itemId) {
        return NextResponse.json({ ok: false, error: "userId and itemId required" }, { status: 400 });
      }

      const rowKey = `student_sync:${userId}`;
      const { data: row } = await sb.from("site_cms_state").select("state_value").eq("state_key", rowKey).maybeSingle();
      const val = row?.state_value && typeof row.state_value === "object" ? row.state_value : {};
      const prevOrders = Array.isArray(val.orders) ? val.orders : [];
      const newOrder = {
        id: `ord-admin-${Date.now()}`,
        itemId,
        itemType,
        itemTitle,
        priceInr,
        studentName: val?.profile?.fullName || "Admin Unlocked",
        studentContact: val?.profile?.phone || val?.profile?.email || "Support Desk",
        utrNumber: `ADMIN_UNLOCK_${Date.now().toString().slice(-6)}`,
        status: "Approved",
        isApproved: true,
        submittedAt: new Date().toISOString(),
      };
      const nextOrders = [newOrder, ...prevOrders.filter((o: any) => o?.itemId !== itemId)];
      await sb.from("site_cms_state").upsert(
        { state_key: rowKey, state_value: { ...val, orders: nextOrders }, updated_at: new Date().toISOString() },
        { onConflict: "state_key" }
      );
      return NextResponse.json({ ok: true, orders: nextOrders });
    }

    return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Server error" }, { status: 500 });
  }
}
