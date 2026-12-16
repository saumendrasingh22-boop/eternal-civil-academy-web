"use client";

const MEMORY_QUIZ_CACHE_MAX = 16;
const memoryQuizCache = new Map<string, any>();
const inFlightQuizPromises = new Map<string, Promise<any | null>>();

function normalizeSlug(slug: string): string {
  return (slug || "").trim().toLowerCase();
}

function compactQuizForStorage(quiz: any) {
  return {
    slug: quiz?.slug,
    titleEn: quiz?.titleEn,
    titleHi: quiz?.titleHi,
    durationMinutes: quiz?.durationMinutes,
    languageMode: quiz?.languageMode,
    commissionOrExam: quiz?.commissionOrExam,
    maxMarks: quiz?.maxMarks,
    positiveMarks: quiz?.positiveMarks,
    negativeMarks: quiz?.negativeMarks,
    negativeFraction: quiz?.negativeFraction,
    questionPdfEnUrl: quiz?.questionPdfEnUrl,
    questionPdfHiUrl: quiz?.questionPdfHiUrl,
    solutionPdfEnUrl: quiz?.solutionPdfEnUrl,
    solutionPdfHiUrl: quiz?.solutionPdfHiUrl,
    pdfUrls: quiz?.pdfUrls,
    questions: quiz?.questions,
  };
}

function setMemoryQuiz(slug: string, quiz: any): void {
  const key = normalizeSlug(slug);
  if (!key || !quiz || !Array.isArray(quiz.questions) || quiz.questions.length === 0) return;
  if (memoryQuizCache.has(key)) {
    memoryQuizCache.delete(key);
  }
  memoryQuizCache.set(key, quiz);
  while (memoryQuizCache.size > MEMORY_QUIZ_CACHE_MAX) {
    const oldest = memoryQuizCache.keys().next().value;
    if (!oldest) break;
    memoryQuizCache.delete(oldest);
  }
}

export function writeCachedSmartQuiz(slug: string, quiz: any): void {
  if (typeof window === "undefined") return;
  const clean = (slug || "").trim();
  if (!clean || !quiz || !Array.isArray(quiz.questions) || quiz.questions.length === 0) return;
  const compact = compactQuizForStorage(quiz);
  setMemoryQuiz(clean, compact);

  const cacheKey = `eca_cbt_quiz_cache_v1_${clean}`;
  const serialized = JSON.stringify(compact);
  try {
    window.sessionStorage.setItem(cacheKey, serialized);
  } catch {
    // Evict older quiz caches from sessionStorage on QuotaExceededError and retry once
    try {
      const quizKeys: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (k && k.startsWith("eca_cbt_quiz_cache_v1_") && k !== cacheKey) {
          quizKeys.push(k);
        }
      }
      for (const oldKey of quizKeys) {
        window.sessionStorage.removeItem(oldKey);
        try {
          window.sessionStorage.setItem(cacheKey, serialized);
          return;
        } catch {}
      }
    } catch {}
  }
}

/**
 * 0ms synchronous lookup for a cached Smart Quiz:
 * 1) In-memory JS Map (instant, zero JSON.parse, survives Next.js Link navigation)
 * 2) sessionStorage fallback (survives full browser refresh)
 */
export function readCachedSmartQuiz(slug: string): any | null {
  if (typeof window === "undefined") return null;
  const clean = (slug || "").trim();
  if (!clean) return null;

  const memKey = normalizeSlug(clean);
  const memHit = memoryQuizCache.get(memKey);
  if (memHit && Array.isArray(memHit.questions) && memHit.questions.length > 0) {
    return memHit;
  }

  try {
    const raw = window.sessionStorage.getItem(`eca_cbt_quiz_cache_v1_${clean}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
        setMemoryQuiz(clean, parsed);
        return parsed;
      }
    }
  } catch {}

  return null;
}

/**
 * Fetches a Smart Quiz with full deduplication:
 * - Returns immediately if already in memory cache
 * - Reuses any in-flight prefetch promise (zero duplicate network requests!)
 * - Populates both memory cache and LRU sessionStorage on completion
 */
export function fetchSmartQuizFast(slug: string): Promise<any | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const clean = (slug || "").trim();
  if (!clean) return Promise.resolve(null);

  const cached = readCachedSmartQuiz(clean);
  if (cached) return Promise.resolve(cached);

  const memKey = normalizeSlug(clean);
  const existingPromise = inFlightQuizPromises.get(memKey);
  if (existingPromise) return existingPromise;

  const p = fetch(`/api/smart-quizzes?slug=${encodeURIComponent(clean)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      const matched =
        d?.quiz ||
        (Array.isArray(d?.quizzes)
          ? d.quizzes.find((q: any) => normalizeSlug(q?.slug || "") === memKey)
          : null);
      if (matched && Array.isArray(matched.questions) && matched.questions.length > 0) {
        writeCachedSmartQuiz(clean, matched);
        return readCachedSmartQuiz(clean) || matched;
      }
      return matched || null;
    })
    .catch(() => null)
    .finally(() => {
      inFlightQuizPromises.delete(memKey);
    });

  inFlightQuizPromises.set(memKey, p);
  return p;
}

/**
 * Stage 1 Progressive Loader: fetches ONLY the first N questions (~15 KB, lite mode without heavy explanations)
 * so a brand-new test opens in ~100ms, then the caller triggers fetchSmartQuizFast(slug) sequentially
 * to load the remaining questions silently in the background.
 * If the full quiz is already cached in memory/sessionStorage, returns it at 0ms with isPartial: false.
 */
export function fetchSmartQuizHeadFast(
  slug: string,
  limit = 10
): Promise<{ quiz: any | null; isPartial: boolean }> {
  if (typeof window === "undefined") return Promise.resolve({ quiz: null, isPartial: false });
  const clean = (slug || "").trim();
  if (!clean) return Promise.resolve({ quiz: null, isPartial: false });

  const fullCached = readCachedSmartQuiz(clean);
  if (fullCached) {
    return Promise.resolve({ quiz: fullCached, isPartial: false });
  }

  return fetch(`/api/smart-quizzes?slug=${encodeURIComponent(clean)}&limit=${limit}&lite=1`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      const matched = d?.quiz || null;
      if (!matched) return { quiz: null, isPartial: false };
      const isPartial = Boolean(matched.isPartial);
      if (!isPartial && Array.isArray(matched.questions) && matched.questions.length > 0) {
        writeCachedSmartQuiz(clean, matched);
      }
      return { quiz: matched, isPartial };
    })
    .catch(() => ({ quiz: null, isPartial: false }));
}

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
 * Pre-warms a Smart Quiz JSON into memory + sessionStorage via Vercel Edge CDN cache
 * right when a student opens a Test Series or hovers/touches Attempt / Resume / Solutions
 * so Live CBT renders at 0ms.
 */
export function prewarmSmartQuiz(slug: string): void {
  if (typeof window === "undefined") return;
  const clean = (slug || "").trim();
  if (!clean) return;
  if (readCachedSmartQuiz(clean)) return;
  void fetchSmartQuizFast(clean);
}

/**
 * Silently pre-warms a prioritized list of quiz slugs in staggered idle slices
 * so opening a Test Series warms up the Paused test + top unlocked tests
 * without ever blocking scrolling or UI responsiveness.
 */
export function prewarmSmartQuizBatch(slugs: string[], maxCount = 5): () => void {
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
      }, i * 180);
      timers.push(tid);
    });
  };

  const ric = (window as any).requestIdleCallback;
  let idleId: number | null = null;
  if (typeof ric === "function") {
    idleId = ric(() => {
      if (!cancelled) runStaggered();
    }, { timeout: 600 });
  } else {
    const tid = window.setTimeout(() => {
      if (!cancelled) runStaggered();
    }, 120);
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
