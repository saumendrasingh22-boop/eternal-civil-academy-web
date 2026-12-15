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

export interface StudentCloudPayload {
  profile: StudentProfileMeta;
  attempts: Record<string, any>;
  paused: Record<string, any>;
  savedQuestions: Record<string, any>;
  bookmarks: any[];
  orders: any[];
  syncedAt?: string;
}

const KEYS = {
  profile: "eca_student_profile_v1",
  attempts: "eca_cbt_attempts_v1",
  paused: "eca_cbt_paused_v1",
  savedQuestions: "eca_saved_questions_v1",
  bookmarks: "eca_saved_bookmarks_v1",
  orders: "eca_upi_payment_orders_v3",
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

  // Also persist edited fullName into Supabase Auth metadata so Google's old default name never overrides it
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

function mergePaused(localObj: Record<string, any>, cloudObj: Record<string, any>) {
  const out: Record<string, any> = { ...cloudObj };
  for (const [slug, lRec] of Object.entries(localObj || {})) {
    const cRec = out[slug];
    if (!cRec) {
      out[slug] = lRec;
    } else {
      const lTs = Date.parse(lRec?.pausedAt || "") || 0;
      const cTs = Date.parse(cRec?.pausedAt || "") || 0;
      out[slug] = lTs >= cTs ? lRec : cRec;
    }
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
 * Pulls student cloud state on login, smart-merges with local device data using
 * updatedAt timestamps (so newer edits & photo removals ALWAYS win), updates localStorage,
 * broadcasts real-time updates, and pushes the merged result.
 */
export async function pullAndMergeStudentCloud(
  accessToken: string,
  authMeta?: { id?: string; email?: string; fullName?: string; avatarUrl?: string }
): Promise<StudentCloudPayload | null> {
  if (typeof window === "undefined" || !accessToken) return null;
  try {
    const res = await fetch("/api/student-sync", {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    const json = res.ok ? await res.json() : null;
    const cloud: Partial<StudentCloudPayload> = json?.data || {};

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
      fullName:
        primary.fullName ||
        secondary.fullName ||
        authMeta?.fullName ||
        (authMeta?.email ? authMeta.email.split("@")[0] : ""),
      avatarUrl: authMeta?.avatarUrl || primary.avatarUrl || secondary.avatarUrl || "",
      // Respect explicit photo removal ("") when the newer record cleared customAvatarDataUrl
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

    const merged: StudentCloudPayload = {
      profile: mergedProfile,
      attempts: mergeAttempts(localSnap.attempts, cloud.attempts || {}),
      paused: mergePaused(localSnap.paused, cloud.paused || {}),
      savedQuestions: mergeSavedQuestions(localSnap.savedQuestions, cloud.savedQuestions || {}),
      bookmarks: mergeBookmarks(localSnap.bookmarks, cloud.bookmarks || []),
      orders: mergeOrders(localSnap.orders, cloud.orders || []),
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
    await fetch("/api/student-sync", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ data: merged }),
    }).catch(() => {});

    return merged;
  } catch {
    return null;
  }
}

let pushTimer: number | null = null;

/**
 * On-demand cloud push (called on Test Submit, Test Pause, Payment Unlock, Photo Upload, or Profile Save).
 * Returns { ok, error } when immediate=true so UI can confirm real cloud sync.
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
        body: JSON.stringify({ data: snapshot }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        return { ok: false, error: j?.error || `Sync error (${res.status})` };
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
