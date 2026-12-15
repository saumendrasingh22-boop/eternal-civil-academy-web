"use client";

const prewarmingSlugs = new Set<string>();

export function readInstantCache<T>(key: string, maxAgeMs = 24 * 60 * 60 * 1000): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !("data" in parsed)) return null;
    if (typeof parsed.ts === "number" && maxAgeMs > 0 && Date.now() - parsed.ts > maxAgeMs) {
      return null;
    }
    return parsed.data as T;
  } catch {
    return null;
  }
}

export function writeInstantCache<T>(key: string, data: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // Ignore storage quota / private-mode errors safely
  }
}

/**
 * Pre-warms a Smart Quiz JSON into sessionStorage right when a student touches/hovers
 * Attempt Live Test / Resume Test / Solutions so Live CBT renders at 0ms.
 */
export function prewarmSmartQuiz(slug: string): void {
  if (typeof window === "undefined") return;
  const clean = (slug || "").trim();
  if (!clean || prewarmingSlugs.has(clean)) return;
  const cacheKey = `eca_cbt_quiz_cache_v1_${clean}`;
  try {
    if (window.sessionStorage.getItem(cacheKey)) return;
  } catch {}

  prewarmingSlugs.add(clean);
  fetch(`/api/smart-quizzes?slug=${encodeURIComponent(clean)}`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      const matched =
        d?.quiz ||
        (Array.isArray(d?.quizzes)
          ? d.quizzes.find((q: any) => (q?.slug || "").toLowerCase() === clean.toLowerCase())
          : null);
      if (matched && Array.isArray(matched.questions) && matched.questions.length > 0) {
        try {
          window.sessionStorage.setItem(cacheKey, JSON.stringify(matched));
        } catch {}
      }
    })
    .catch(() => {})
    .finally(() => {
      prewarmingSlugs.delete(clean);
    });
}
