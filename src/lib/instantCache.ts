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
 * Pre-warms a Smart Quiz JSON into sessionStorage via Vercel Edge CDN cache
 * right when a student opens a Test Series or hovers/touches Attempt / Resume / Solutions
 * so Live CBT renders at 0ms.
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
  fetch(`/api/smart-quizzes?slug=${encodeURIComponent(clean)}`)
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

/**
 * Silently pre-warms a prioritized list of quiz slugs in staggered idle slices
 * so opening a Test Series warms up the Paused test + top 2-3 unlocked tests
 * without ever blocking scrolling or UI responsiveness.
 */
export function prewarmSmartQuizBatch(slugs: string[], maxCount = 3): () => void {
  if (typeof window === "undefined" || !Array.isArray(slugs) || slugs.length === 0) {
    return () => {};
  }
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of slugs) {
    const clean = (raw || "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    unique.push(clean);
    if (unique.length >= maxCount) break;
  }
  if (unique.length === 0) return () => {};

  let cancelled = false;
  const timers: number[] = [];

  const runStaggered = () => {
    unique.forEach((slug, i) => {
      const tid = window.setTimeout(() => {
        if (!cancelled) prewarmSmartQuiz(slug);
      }, i * 260);
      timers.push(tid);
    });
  };

  const ric = (window as any).requestIdleCallback;
  let idleId: number | null = null;
  if (typeof ric === "function") {
    idleId = ric(() => {
      if (!cancelled) runStaggered();
    }, { timeout: 900 });
  } else {
    const tid = window.setTimeout(() => {
      if (!cancelled) runStaggered();
    }, 180);
    timers.push(tid);
  }

  return () => {
    cancelled = true;
    timers.forEach((t) => window.clearTimeout(t));
    if (idleId !== null && typeof (window as any).cancelIdleCallback === "function") {
      try {
        (window as any).cancelIdleCallback(idleId);
      } catch {}
    }
  };
}
