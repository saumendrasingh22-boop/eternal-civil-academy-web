import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const MAX_PAYLOAD_BYTES = 260_000; // ~250 KB cap per student to protect Supabase free tier
const MAX_ACTIVE_DEVICES = 2; // Strictly allow at most 2 concurrent devices (e.g., 1 Mobile + 1 Laptop)

interface ActiveDeviceEntry {
  deviceId: string;
  label: string;
  lastSeen: string;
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

async function verifyStudentToken(req: NextRequest) {
  const authHeader = req.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return null;
  const sb = getSupabaseAdmin();
  if (!sb) return null;
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user?.id) return null;
  return { user: data.user, sb };
}

function normalizeDevices(raw: any): ActiveDeviceEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ActiveDeviceEntry[] = [];
  for (const item of raw) {
    const id = String(item?.deviceId || "").trim().slice(0, 80);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      deviceId: id,
      label: String(item?.label || "Device").trim().slice(0, 48),
      lastSeen: String(item?.lastSeen || new Date().toISOString()),
    });
  }
  return out.slice(-MAX_ACTIVE_DEVICES);
}

function upsertDeviceList(
  existing: ActiveDeviceEntry[],
  deviceId: string,
  deviceLabel: string
): ActiveDeviceEntry[] {
  const cleanId = deviceId.trim().slice(0, 80);
  if (!cleanId) return existing.slice(-MAX_ACTIVE_DEVICES);
  const filtered = existing.filter((d) => d.deviceId !== cleanId);
  filtered.push({
    deviceId: cleanId,
    label: (deviceLabel || "Device").trim().slice(0, 48),
    lastSeen: new Date().toISOString(),
  });
  return filtered.slice(-MAX_ACTIVE_DEVICES);
}

export async function GET(req: NextRequest) {
  try {
    const verified = await verifyStudentToken(req);
    if (!verified) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const url = new URL(req.url);
    const deviceId = (url.searchParams.get("deviceId") || "").trim().slice(0, 80);
    const deviceLabel = (url.searchParams.get("deviceLabel") || "Device").trim().slice(0, 48);
    const shouldRegister = url.searchParams.get("register") === "1";

    const rowKey = `student_sync:${verified.user.id}`;
    const { data: rowsData, error } = await verified.sb
      .from("site_cms_state")
      .select("state_key, state_value, updated_at")
      .in("state_key", [rowKey, "direct_free_grants_v1"]);

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    const rowsArr = Array.isArray(rowsData) ? rowsData : [];
    const data = rowsArr.find((r: any) => r.state_key === rowKey) || null;
    const grantsRow = rowsArr.find((r: any) => r.state_key === "direct_free_grants_v1") || null;
    const allDirectGrants: any[] = Array.isArray(grantsRow?.state_value) ? grantsRow.state_value : [];

    let existingVal = data?.state_value && typeof data.state_value === "object" ? { ...data.state_value } : null;

    // Auto-merge any admin-granted direct free access matching this student's email or 10-digit mobile
    try {
      const normEmail = (v: any) => String(v || "").trim().toLowerCase();
      const normPhone = (v: any) => {
        const d = String(v || "").replace(/\D+/g, "");
        return d.length >= 10 ? d.slice(-10) : "";
      };
      const userEmails = new Set(
        [normEmail(verified.user.email), normEmail(existingVal?.profile?.email)].filter(Boolean)
      );
      const userPhones = new Set(
        [
          normPhone(verified.user.phone),
          normPhone(verified.user.user_metadata?.phone),
          normPhone(verified.user.user_metadata?.mobile),
          normPhone(existingVal?.profile?.phone),
        ].filter(Boolean)
      );

      const matchedGrants = allDirectGrants.filter((g: any) => {
        if (!g || g.isActive === false || !g.itemId) return false;
        const gEmail = normEmail(g.email);
        const gPhone = normPhone(g.phone || g.rawPhone);
        return (gEmail && userEmails.has(gEmail)) || (gPhone && userPhones.has(gPhone));
      });

      const activeGrantRefs = new Set(matchedGrants.map((g: any) => String(g.paymentRef || "")));
      const prevOrders: any[] = Array.isArray(existingVal?.orders) ? existingVal.orders : [];
      let ordersChanged = false;

      // Drop any previously granted FREE_GRANT_ orders that were revoked by admin
      let nextOrders = prevOrders.filter((o: any) => {
        const ref = String(o?.utrNumber || "");
        if (ref.startsWith("FREE_GRANT_") && !activeGrantRefs.has(ref)) {
          ordersChanged = true;
          return false;
        }
        return true;
      });

      for (const g of matchedGrants) {
        const alreadyHas = nextOrders.some(
          (o: any) =>
            o?.utrNumber === g.paymentRef ||
            (o?.itemId === g.itemId &&
              (o?.isApproved === true || String(o?.status || "").toLowerCase() === "approved"))
        );
        if (!alreadyHas) {
          nextOrders = [
            {
              id: `ord-grant-${g.id}`,
              itemId: g.itemId,
              itemType: g.itemType || "test_series",
              itemTitle: g.itemTitle || g.itemId,
              priceInr: 0,
              studentName: g.studentName || "Direct Free Access",
              studentContact: g.email || g.rawPhone || g.phone || "",
              utrNumber: g.paymentRef,
              status: "Approved",
              isApproved: true,
              submittedAt: g.grantedAt || new Date().toISOString(),
            },
            ...nextOrders,
          ];
          ordersChanged = true;
        }
      }

      if (ordersChanged) {
        existingVal = {
          profile: {},
          attempts: {},
          paused: {},
          savedQuestions: {},
          bookmarks: [],
          ...(existingVal || {}),
          orders: nextOrders,
        };
        await verified.sb.from("site_cms_state").upsert(
          {
            state_key: rowKey,
            state_value: existingVal,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "state_key" }
        );
      }
    } catch {}
    let activeDevices = normalizeDevices(existingVal?.activeDevices);

    if (deviceId) {
      const isAlreadyActive = activeDevices.some((d) => d.deviceId === deviceId);

      if (shouldRegister) {
        // Explicit login/registration: add or refresh this device and evict oldest if > 2
        activeDevices = upsertDeviceList(activeDevices, deviceId, deviceLabel);
        const nextVal = {
          ...(existingVal || {
            profile: {},
            attempts: {},
            paused: {},
            savedQuestions: {},
            bookmarks: [],
            orders: [],
          }),
          activeDevices,
        };
        await verified.sb.from("site_cms_state").upsert(
          {
            state_key: rowKey,
            state_value: nextVal,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "state_key" }
        );
      } else if (!isAlreadyActive) {
        if (activeDevices.length >= MAX_ACTIVE_DEVICES) {
          // 2 newer devices have taken the slots — evict this older device
          return NextResponse.json(
            {
              ok: false,
              revoked: true,
              error: "DEVICE_LIMIT_EXCEEDED",
              maxDevices: MAX_ACTIVE_DEVICES,
              activeDevices,
            },
            { status: 403 }
          );
        }
        // Fewer than 2 devices registered (e.g. existing user before v92): register gracefully
        activeDevices = upsertDeviceList(activeDevices, deviceId, deviceLabel);
        if (existingVal) {
          await verified.sb.from("site_cms_state").upsert(
            {
              state_key: rowKey,
              state_value: { ...existingVal, activeDevices },
              updated_at: new Date().toISOString(),
            },
            { onConflict: "state_key" }
          );
        }
      }
    }

    return NextResponse.json({
      ok: true,
      revoked: false,
      userId: verified.user.id,
      email: verified.user.email || "",
      data: existingVal,
      activeDevices,
      maxDevices: MAX_ACTIVE_DEVICES,
      updatedAt: data?.updated_at || null,
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const verified = await verifyStudentToken(req);
    if (!verified) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const rawText = await req.text();
    if (rawText.length > MAX_PAYLOAD_BYTES) {
      return NextResponse.json({ ok: false, error: "Payload too large" }, { status: 413 });
    }

    const body = JSON.parse(rawText || "{}");
    const deviceId = String(body?.deviceId || "").trim().slice(0, 80);
    const deviceLabel = String(body?.deviceLabel || "Device").trim().slice(0, 48);
    const action = String(body?.action || "sync");

    const rowKey = `student_sync:${verified.user.id}`;
    const { data: existingRow } = await verified.sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", rowKey)
      .maybeSingle();

    const existingVal =
      existingRow?.state_value && typeof existingRow.state_value === "object" ? existingRow.state_value : null;
    let activeDevices = normalizeDevices(existingVal?.activeDevices);

    // Handle explicit device logout: immediately free up this device's slot
    if (action === "logout") {
      if (deviceId && existingVal) {
        activeDevices = activeDevices.filter((d) => d.deviceId !== deviceId);
        await verified.sb.from("site_cms_state").upsert(
          {
            state_key: rowKey,
            state_value: { ...existingVal, activeDevices },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "state_key" }
        );
      }
      return NextResponse.json({ ok: true, activeDevices });
    }

    // Handle revoking another device from Profile -> Active Devices (Max 2)
    if (action === "revoke_device") {
      const targetDeviceId = String(body?.targetDeviceId || "").trim().slice(0, 80);
      if (!targetDeviceId) {
        return NextResponse.json({ ok: false, error: "Missing targetDeviceId" }, { status: 400 });
      }
      if (existingVal) {
        activeDevices = activeDevices.filter((d) => d.deviceId !== targetDeviceId);
        await verified.sb.from("site_cms_state").upsert(
          {
            state_key: rowKey,
            state_value: { ...existingVal, activeDevices },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "state_key" }
        );
      }
      return NextResponse.json({ ok: true, activeDevices });
    }

    const payload = body?.data && typeof body.data === "object" ? body.data : null;
    if (!payload) {
      return NextResponse.json({ ok: false, error: "Invalid sync payload" }, { status: 400 });
    }

    // Enforce 2-device limit on POST as well
    if (deviceId) {
      const isAlreadyActive = activeDevices.some((d) => d.deviceId === deviceId);
      if (!isAlreadyActive && activeDevices.length >= MAX_ACTIVE_DEVICES && !body?.forceRegister) {
        return NextResponse.json(
          {
            ok: false,
            revoked: true,
            error: "DEVICE_LIMIT_EXCEEDED",
            maxDevices: MAX_ACTIVE_DEVICES,
            activeDevices,
          },
          { status: 403 }
        );
      }
      activeDevices = upsertDeviceList(activeDevices, deviceId, deviceLabel);
    }

    const safePayload = {
      profile: payload.profile && typeof payload.profile === "object" ? payload.profile : {},
      attempts: payload.attempts && typeof payload.attempts === "object" ? payload.attempts : {},
      paused: payload.paused && typeof payload.paused === "object" ? payload.paused : {},
      savedQuestions:
        payload.savedQuestions && typeof payload.savedQuestions === "object" ? payload.savedQuestions : {},
      bookmarks: Array.isArray(payload.bookmarks) ? payload.bookmarks.slice(0, 200) : [],
      orders: Array.isArray(payload.orders) ? payload.orders.slice(0, 100) : [],
      activeDevices,
      syncedAt: new Date().toISOString(),
    };

    const { error } = await verified.sb.from("site_cms_state").upsert(
      {
        state_key: rowKey,
        state_value: safePayload,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "state_key" }
    );

    if (error) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      revoked: false,
      activeDevices,
      maxDevices: MAX_ACTIVE_DEVICES,
      syncedAt: safePayload.syncedAt,
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Server error" }, { status: 500 });
  }
}
