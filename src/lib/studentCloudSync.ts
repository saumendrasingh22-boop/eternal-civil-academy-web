"use client";

import { getSupabaseBrowserClient } from "@/lib/supabaseBrowser";

export interface StudentProfileMeta {
  fullName?: string;
  email?: string;
  phone?: string;
  targetExam?: string;
  preferredLang?: "en" | "hi";
  avatarUrl?: string;
  customAvatarDataUrl?: string;
  studentCode?: string;
  updatedAt?: number;
}

export interface ActiveDeviceInfo {
  deviceId: string;
  label: string;
  lastSeen: string;
}

export interface StudentCloudPayload {
  profile: StudentProfileMeta;
  attempts: Record<string, any>;
  paused: Record<string, any>;
  savedQuestions: Record<string, any>;
  bookmarks: any[];
  orders: any[];
  activeDevices?: ActiveDeviceInfo[];
  syncedAt?: string;
}

const KEYS = {
  profile: "eca_student_profile_v1",
  attempts: "eca_cbt_attempts_v1",
  paused: "eca_cbt_paused_v1",
  savedQuestions: "eca_saved_questions_v1",
  bookmarks: "eca_saved_bookmarks_v1",
  orders: "eca_upi_payment_orders_v3",
  deviceId: "eca_device_id_v1",
  activeDeviceCount: "eca_active_device_count_v1",
};

const CHANNEL_NAME = "eca_student_profile_rt_v1";

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, val: any): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
}

/**
 * Persistent unique ID for this browser/device (used to enforce 2-device concurrent login limit).
 */
export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "server";
  try {
    const existing = window.localStorage.getItem(KEYS.deviceId);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(KEYS.deviceId, generated);
    return generated;
  } catch {
    return `dev_tmp_${Date.now().toString(36)}`;
  }
}

export function getDeviceLabel(): string {
  if (typeof navigator === "undefined") return "Web Browser";
  const ua = navigator.userAgent || "";
  if (/Android/i.test(ua)) return "Android Mobile";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Windows/i.test(ua)) return "Windows PC";
  if (/Macintosh|Mac OS/i.test(ua)) return "Mac";
  if (/Linux/i.test(ua)) return "Linux";
  return "Web Browser";
}

export function getCachedActiveDeviceCount(): number {
  if (typeof window === "undefined") return 1;
  try {
    const n = Number(window.localStorage.getItem(KEYS.activeDeviceCount) || 1);
    return Number.isFinite(n) && n >= 1 ? Math.min(2, n) : 1;
  } catch {
    return 1;
  }
}

function setCachedActiveDeviceCount(devices?: ActiveDeviceInfo[]) {
  if (typeof window === "undefined" || !Array.isArray(devices)) return;
  try {
    window.localStorage.setItem(KEYS.activeDeviceCount, String(Math.max(1, Math.min(2, devices.length))));
  } catch {}
}

/**
 * Signs out ONLY this evicted device locally (scope: 'local') so the 2 newer active devices stay logged in,
 * and notifies UI components to show a clear message.
 */
/**
 * Clears user-scoped localStorage data on logout/eviction so a subsequent user
 * on the same browser never inherits paid unlocks, scores, paused tests, or profile data.
 */
function clearLocalStudentSessionData() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEYS.profile);
    window.localStorage.removeItem(KEYS.attempts);
    window.localStorage.removeItem(KEYS.paused);
    window.localStorage.removeItem(KEYS.savedQuestions);
    window.localStorage.removeItem(KEYS.bookmarks);
    window.localStorage.removeItem(KEYS.orders);
    window.localStorage.removeItem(KEYS.activeDeviceCount);
    window.sessionStorage.removeItem("eca_cloud_pulled_uid_v2");
  } catch {}
  try {
    window.dispatchEvent(new Event("eca-upi-orders-updated"));
    broadcastProfileUpdate({});
  } catch {}
}

async function handleDeviceRevokedLocally() {
  if (typeof window === "undefined") return;
  try {
    const sb = getSupabaseBrowserClient();
    if (sb) {
      await sb.auth.signOut({ scope: "local" });
    }
  } catch {}
  clearLocalStudentSessionData();
  window.dispatchEvent(new Event("eca-device-revoked"));
}

/**
 * Unregisters this device on server before local logout so its slot is freed immediately.
 */
export async function logoutCurrentDeviceOnly(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const sb = getSupabaseBrowserClient();
    if (!sb) return;
    const { data } = await sb.auth.getSession();
    const token = data?.session?.access_token;
    if (token) {
      await fetch("/api/student-sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: "logout",
          deviceId: getOrCreateDeviceId(),
          deviceLabel: getDeviceLabel(),
        }),
      }).catch(() => {});
    }
    await sb.auth.signOut({ scope: "local" });
  } catch {}
  clearLocalStudentSessionData();
}

let lastVerifyTs = 0;

/**
 * Lightweight session check (throttled to 45s) called on tab focus to verify this device
 * hasn't been evicted by a 3rd device login.
 */
export async function verifyDeviceSession(force = false): Promise<boolean> {
  if (typeof window === "undefined") return true;
  const now = Date.now();
  if (!force && now - lastVerifyTs < 45_000) return true;
  lastVerifyTs = now;

  try {
    const sb = getSupabaseBrowserClient();
    if (!sb) return true;
    const { data } = await sb.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return true;

    const deviceId = getOrCreateDeviceId();
    const deviceLabel = getDeviceLabel();
    const res = await fetch(
      `/api/student-sync?deviceId=${encodeURIComponent(deviceId)}&deviceLabel=${encodeURIComponent(deviceLabel)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }
    );
    const json = await res.json().catch(() => null);
    if (res.status === 403 && json?.revoked) {
      await handleDeviceRevokedLocally();
      return false;
    }
    if (json?.activeDevices) {
      setCachedActiveDeviceCount(json.activeDevices);
    }
    return true;
  } catch {
    return true;
  }
}

function broadcastProfileUpdate(profile: StudentProfileMeta) {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent("eca-student-sync-updated", { detail: { profile } }));
  } catch {
    window.dispatchEvent(new Event("eca-student-sync-updated"));
  }
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage({ type: "profile-updated", profile });
      ch.close();
    }
  } catch {}
}

/**
 * Subscribe to real-time student profile/sync updates across all components and open tabs.
 */
export function subscribeStudentSyncUpdates(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onEvent = () => callback();
  const onStorage = (e: StorageEvent) => {
    if (!e.key || Object.values(KEYS).includes(e.key)) {
      callback();
    }
  };
  window.addEventListener("eca-student-sync-updated", onEvent);
  window.addEventListener("storage", onStorage);

  let ch: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      ch = new BroadcastChannel(CHANNEL_NAME);
      ch.onmessage = () => callback();
    }
  } catch {}

  return () => {
    window.removeEventListener("eca-student-sync-updated", onEvent);
    window.removeEventListener("storage", onStorage);
    try {
      ch?.close();
    } catch {}
  };
}

/**
 * Generates a deterministic Testbook-style short Student ID (e.g., ECA-482910)
 * from the Supabase user UUID so it stays identical on every device.
 */
export function formatStudentId(rawId?: string | null): string {
  const s = String(rawId || "").trim();
  if (!s) return "";
  let hash = 2166136261;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = (Math.abs(hash) % 900000) + 100000;
  return `ECA-${num}`;
}

/**
 * Center-crops and compresses any uploaded photo to a 144x144 JPEG Data URL (~4-6 KB)
 * so it loads instantaneously and syncs cleanly to Supabase Cloud at zero cost.
 */
export function compressAvatarFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("Please select an image file (JPG, PNG, or WebP)."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected photo."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid or unsupported image format."));
      img.onload = () => {
        try {
          const size = 144;
          const canvas = document.createElement("canvas");
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Browser canvas not supported."));
            return;
          }
          const minSide = Math.min(img.width, img.height);
          const sx = Math.floor((img.width - minSide) / 2);
          const sy = Math.floor((img.height - minSide) / 2);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, size, size);
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
          resolve(dataUrl);
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses the avatar to a 144x144 JPEG and uploads it to Supabase Storage
 * (eca-public-media/student-avatars/<userId>.jpg) so the database only stores a
 * tiny ~100-byte URL instead of a Base64 blob. Gracefully falls back to the
 * compressed Data URL if the user is offline/unauthenticated or storage fails.
 */
export async function uploadStudentAvatarToCloud(file: File): Promise<string> {
  const dataUrl = await compressAvatarFile(file);
  try {
    const sb = getSupabaseBrowserClient();
    if (!sb) return dataUrl;
    const { data } = await sb.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return dataUrl;

    const res = await fetch("/api/student-avatar", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ dataUrl }),
    });
    if (!res.ok) return dataUrl;
    const json = await res.json().catch(() => null);
    if (json?.ok && typeof json.url === "string" && json.url.startsWith("http")) {
      return json.url;
    }
    return dataUrl;
  } catch {
    return dataUrl;
  }
}

/**
 * Deletes the student's uploaded avatar file from Supabase Storage (best-effort)
 * so removed photos leave zero orphan files behind.
 */
export async function deleteStudentAvatarFromCloud(): Promise<void> {
  try {
    const sb = getSupabaseBrowserClient();
    if (!sb) return;
    const { data } = await sb.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return;

    await fetch("/api/student-avatar", {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    // Non-fatal
  }
}

/**
 * Saves a profile patch immediately with a fresh updatedAt timestamp, broadcasts real-time
 * update to Navbar/Profile/tabs, updates Supabase auth full_name if changed, and pushes to cloud.
 */
export function saveStudentProfilePatch(patch: Partial<StudentProfileMeta>): StudentProfileMeta {
  const current = readJson<StudentProfileMeta>(KEYS.profile, {});
  const next: StudentProfileMeta = {
    ...current,
    ...patch,
    updatedAt: Date.now(),
  };
  writeJson(KEYS.profile, next);
  broadcastProfileUpdate(next);

  if (typeof patch.fullName === "string" && patch.fullName.trim()) {
    try {
      const sb = getSupabaseBrowserClient();
      if (sb) {
        sb.auth.getSession().then(({ data }) => {
          if (data?.session?.user) {
            sb.auth.updateUser({ data: { full_name: patch.fullName!.trim() } }).catch(() => {});
          }
        });
      }
    } catch {}
  }

  void pushStudentCloudNow(true);
  return next;
}

export function readLocalStudentSnapshot(): StudentCloudPayload {
  return {
    profile: readJson<StudentProfileMeta>(KEYS.profile, {}),
    attempts: readJson<Record<string, any>>(KEYS.attempts, {}),
    paused: readJson<Record<string, any>>(KEYS.paused, {}),
    savedQuestions: readJson<Record<string, any>>(KEYS.savedQuestions, {}),
    bookmarks: readJson<any[]>(KEYS.bookmarks, []),
    orders: readJson<any[]>(KEYS.orders, []),
  };
}

function mergeAttempts(localObj: Record<string, any>, cloudObj: Record<string, any>) {
  const out: Record<string, any> = { ...cloudObj };
  for (const [slug, lRec] of Object.entries(localObj || {})) {
    const cRec = out[slug];
    if (!cRec) {
      out[slug] = lRec;
    } else {
      const lCount = Number(lRec?.attempts || 0);
      const cCount = Number(cRec?.attempts || 0);
      out[slug] = lCount >= cCount ? { ...cRec, ...lRec } : { ...lRec, ...cRec };
    }
  }
  return out;
}

function mergePaused(
  localObj: Record<string, any>,
  cloudObj: Record<string, any>,
  mergedAttempts?: Record<string, any>
) {
  const recTs = (r: any): number =>
    Math.max(
      Date.parse(r?._clearedAt || "") || 0,
      Date.parse(r?.pausedAt || "") || 0,
      Number(r?.savedAt || 0)
    );

  const slugs = new Set<string>([
    ...Object.keys(cloudObj || {}),
    ...Object.keys(localObj || {}),
  ]);
  const out: Record<string, any> = {};

  for (const slug of Array.from(slugs)) {
    const lRec = localObj?.[slug];
    const cRec = cloudObj?.[slug];
    let winner: any = null;
    if (lRec && cRec) {
      winner = recTs(lRec) >= recTs(cRec) ? lRec : cRec;
    } else {
      winner = lRec || cRec;
    }
    if (!winner) continue;

    // Respect explicit clear tombstone so submitted/reset tests NEVER resurrect from cloud
    if (winner._clearedAt) {
      out[slug] = { _clearedAt: winner._clearedAt };
      continue;
    }

    // If this test was already submitted AFTER it was paused, drop the stale paused state
    const att = mergedAttempts?.[slug];
    const attTs = Date.parse(att?.lastAttemptedAt || att?.updatedAt || "") || 0;
    const pzTs = recTs(winner);
    if (attTs > 0 && pzTs > 0 && attTs >= pzTs) {
      out[slug] = { _clearedAt: new Date(attTs).toISOString() };
      continue;
    }

    out[slug] = winner;
  }
  return out;
}

function mergeSavedQuestions(localObj: Record<string, any>, cloudObj: Record<string, any>) {
  const out: Record<string, any> = { ...cloudObj };
  for (const [slug, lMap] of Object.entries(localObj || {})) {
    out[slug] = { ...(out[slug] || {}), ...(lMap || {}) };
  }
  return out;
}

function mergeOrders(localArr: any[], cloudArr: any[]) {
  const map = new Map<string, any>();
  for (const o of [...(Array.isArray(cloudArr) ? cloudArr : []), ...(Array.isArray(localArr) ? localArr : [])]) {
    const k = String(o?.id || `${o?.itemId || ""}:${o?.utrNumber || ""}`);
    if (!k) continue;
    const prev = map.get(k);
    if (!prev || o?.status === "Approved") {
      map.set(k, o);
    }
  }
  return Array.from(map.values());
}

function mergeBookmarks(localArr: any[], cloudArr: any[]) {
  const map = new Map<string, any>();
  for (const b of [...(Array.isArray(cloudArr) ? cloudArr : []), ...(Array.isArray(localArr) ? localArr : [])]) {
    const k = String(b?.id || b?.url || b?.title || JSON.stringify(b));
    map.set(k, b);
  }
  return Array.from(map.values()).slice(0, 200);
}

/**
 * Pulls student cloud state on login, registers/validates this device under the 2-device limit,
 * smart-merges with local device data using updatedAt timestamps, broadcasts real-time updates,
 * and pushes the merged result.
 */
export async function pullAndMergeStudentCloud(
  accessToken: string,
  authMeta?: { id?: string; email?: string; fullName?: string; avatarUrl?: string; registerDevice?: boolean }
): Promise<StudentCloudPayload | null> {
  if (typeof window === "undefined" || !accessToken) return null;
  try {
    const deviceId = getOrCreateDeviceId();
    const deviceLabel = getDeviceLabel();
    const regFlag = authMeta?.registerDevice ? "&register=1" : "";

    const res = await fetch(
      `/api/student-sync?deviceId=${encodeURIComponent(deviceId)}&deviceLabel=${encodeURIComponent(deviceLabel)}${regFlag}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }
    );
    const json = await res.json().catch(() => null);

    if (res.status === 403 && json?.revoked) {
      await handleDeviceRevokedLocally();
      return null;
    }

    if (json?.activeDevices) {
      setCachedActiveDeviceCount(json.activeDevices);
    }

    const cloud: Partial<StudentCloudPayload> = res.ok && json?.data ? json.data : {};

    // Re-read local snapshot AFTER fetch completes so edits made during fetch are never clobbered
    const localSnap = readLocalStudentSnapshot();
    const localP = localSnap.profile || {};
    const cloudP = cloud.profile || {};

    const localTs = Number(localP.updatedAt || 0);
    const cloudTs = Number(cloudP.updatedAt || 0);
    const localIsNewer = localTs > cloudTs;

    const primary = localIsNewer ? localP : cloudP;
    const secondary = localIsNewer ? cloudP : localP;

    const mergedProfile: StudentProfileMeta = {
      ...secondary,
      ...primary,
      email: authMeta?.email || primary.email || secondary.email || "",
      fullName: (() => {
        const cleanName = (v?: string) => {
          const t = String(v || "").trim();
          if (!t || /^(owner|super\s*admin(\s*\(owner\))?|admin|user|student)$/i.test(t)) return "";
          return t;
        };
        return cleanName(primary.fullName) || cleanName(secondary.fullName) || cleanName(authMeta?.fullName) || "";
      })(),
      avatarUrl: authMeta?.avatarUrl || primary.avatarUrl || secondary.avatarUrl || "",
      customAvatarDataUrl:
        typeof primary.customAvatarDataUrl === "string"
          ? primary.customAvatarDataUrl
          : typeof secondary.customAvatarDataUrl === "string"
          ? secondary.customAvatarDataUrl
          : "",
      studentCode:
        formatStudentId(authMeta?.id) ||
        primary.studentCode ||
        secondary.studentCode ||
        "",
      updatedAt: Math.max(localTs, cloudTs) || Date.now(),
    };

    const mergedAttempts = mergeAttempts(localSnap.attempts, cloud.attempts || {});
    const merged: StudentCloudPayload = {
      profile: mergedProfile,
      attempts: mergedAttempts,
      paused: mergePaused(localSnap.paused, cloud.paused || {}, mergedAttempts),
      savedQuestions: mergeSavedQuestions(localSnap.savedQuestions, cloud.savedQuestions || {}),
      bookmarks: mergeBookmarks(localSnap.bookmarks, cloud.bookmarks || []),
      orders: mergeOrders(localSnap.orders, cloud.orders || []),
      activeDevices: json?.activeDevices || cloud.activeDevices,
    };

    writeJson(KEYS.profile, merged.profile);
    writeJson(KEYS.attempts, merged.attempts);
    writeJson(KEYS.paused, merged.paused);
    writeJson(KEYS.savedQuestions, merged.savedQuestions);
    writeJson(KEYS.bookmarks, merged.bookmarks);
    writeJson(KEYS.orders, merged.orders);

    window.dispatchEvent(new Event("eca-upi-orders-updated"));
    broadcastProfileUpdate(merged.profile);

    // Push merged state back to cloud
    const postRes = await fetch("/api/student-sync", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        data: merged,
        deviceId,
        deviceLabel,
        forceRegister: Boolean(authMeta?.registerDevice),
      }),
    }).catch(() => null);

    if (postRes) {
      const postJson = await postRes.json().catch(() => null);
      if (postJson?.activeDevices) {
        setCachedActiveDeviceCount(postJson.activeDevices);
      }
    }

    return merged;
  } catch {
    return null;
  }
}

let pushTimer: number | null = null;

/**
 * On-demand cloud push (called on Test Submit, Test Pause, Payment Unlock, Photo Upload, or Profile Save).
 * Returns { ok, error } and auto-signs out locally if this device was evicted by a 3rd device login.
 */
export function pushStudentCloudNow(immediate = false): Promise<{ ok: boolean; error?: string }> {
  if (typeof window === "undefined") return Promise.resolve({ ok: false, error: "Client only" });

  const run = async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const sb = getSupabaseBrowserClient();
      if (!sb) return { ok: false, error: "Local mode" };
      const { data } = await sb.auth.getSession();
      const token = data?.session?.access_token;
      if (!token) return { ok: false, error: "Not logged in" };
      const snapshot = readLocalStudentSnapshot();
      const res = await fetch("/api/student-sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          data: snapshot,
          deviceId: getOrCreateDeviceId(),
          deviceLabel: getDeviceLabel(),
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.status === 403 && j?.revoked) {
        await handleDeviceRevokedLocally();
        return { ok: false, error: "Logged out: 2-device limit reached." };
      }
      if (!res.ok) {
        return { ok: false, error: j?.error || `Sync error (${res.status})` };
      }
      if (j?.activeDevices) {
        setCachedActiveDeviceCount(j.activeDevices);
      }
      return { ok: true };
    } catch (e: any) {
      return { ok: false, error: e?.message || "Network error" };
    }
  };

  if (pushTimer) {
    window.clearTimeout(pushTimer);
    pushTimer = null;
  }
  if (immediate) {
    return run();
  }
  return new Promise((resolve) => {
    pushTimer = window.setTimeout(() => {
      pushTimer = null;
      void run().then(resolve);
    }, 600);
  });
}


/**
 * Fetches the live list of active devices (max 2) for the logged-in student.
 */
export async function fetchActiveDevices(): Promise<ActiveDeviceInfo[]> {
  if (typeof window === "undefined") return [];
  try {
    const sb = getSupabaseBrowserClient();
    if (!sb) return [];
    const { data } = await sb.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return [];
    const deviceId = getOrCreateDeviceId();
    const deviceLabel = getDeviceLabel();
    const res = await fetch(
      `/api/student-sync?deviceId=${encodeURIComponent(deviceId)}&deviceLabel=${encodeURIComponent(deviceLabel)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }
    );
    const json = await res.json().catch(() => null);
    if (res.status === 403 && json?.revoked) {
      await handleDeviceRevokedLocally();
      return [];
    }
    if (Array.isArray(json?.activeDevices)) {
      setCachedActiveDeviceCount(json.activeDevices);
      return json.activeDevices;
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Revokes another logged-in device from the student's 2-device list immediately.
 */
export async function revokeOtherDevice(
  targetDeviceId: string
): Promise<{ ok: boolean; activeDevices?: ActiveDeviceInfo[]; error?: string }> {
  if (typeof window === "undefined") return { ok: false, error: "Client only" };
  try {
    const sb = getSupabaseBrowserClient();
    if (!sb) return { ok: false, error: "Auth unavailable" };
    const { data } = await sb.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return { ok: false, error: "Not logged in" };
    const res = await fetch("/api/student-sync", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: "revoke_device",
        deviceId: getOrCreateDeviceId(),
        deviceLabel: getDeviceLabel(),
        targetDeviceId,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: json?.error || "Could not remove device" };
    }
    if (Array.isArray(json?.activeDevices)) {
      setCachedActiveDeviceCount(json.activeDevices);
    }
    return { ok: true, activeDevices: json?.activeDevices || [] };
  } catch (e: any) {
    return { ok: false, error: e?.message || "Network error" };
  }
}

/**
 * Removes a single saved/bookmarked question locally and syncs to cloud.
 */
export function removeSavedQuestionLocal(slugKey: string, qId: string | number): void {
  if (typeof window === "undefined") return;
  try {
    const all = readJson<Record<string, Record<string, any>>>(KEYS.savedQuestions, {});
    if (all[slugKey] && typeof all[slugKey] === "object") {
      delete all[slugKey][String(qId)];
      if (Object.keys(all[slugKey]).length === 0) {
        delete all[slugKey];
      }
      writeJson(KEYS.savedQuestions, all);
      broadcastProfileUpdate(readJson<StudentProfileMeta>(KEYS.profile, {}));
      void pushStudentCloudNow();
    }
  } catch {}
}
