"use client";

const MEMORY_QUIZ_CACHE_MAX = 16;
const MEMORY_HEAD_CACHE_MAX = 32;
const memoryQuizCache = new Map<string, any>();
const memoryHeadCache = new Map<string, any>();
const inFlightQuizPromises = new Map<string, Promise<any | null>>();
const inFlightHeadPromises = new Map<string, Promise<{ quiz: any | null; isPartial: boolean }>>();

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
    totalQuestions: quiz?.totalQuestions,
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

function setMemoryHead(slug: string, quiz: any): void {
  const key = normalizeSlug(slug);
  if (!key || !quiz || !Array.isArray(quiz.questions) || quiz.questions.length === 0) return;
  if (memoryHeadCache.has(key)) {
    memoryHeadCache.delete(key);
  }
  memoryHeadCache.set(key, quiz);
  while (memoryHeadCache.size > MEMORY_HEAD_CACHE_MAX) {
    const oldest = memoryHeadCache.keys().next().value;
    if (!oldest) break;
    memoryHeadCache.delete(oldest);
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
 * 0ms synchronous lookup for a FULL cached Smart Quiz:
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
 * 0ms synchronous lookup for a prewarmed 10-question Head slice (~15 KB).
 * Allows Live CBT to open at literal 0ms with ZERO loading screen while Q.11..N load silently!
 */
export function readCachedSmartQuizHead(slug: string): any | null {
  if (typeof window === "undefined") return null;
  const clean = (slug || "").trim();
  if (!clean) return null;
  const hit = memoryHeadCache.get(normalizeSlug(clean));
  return hit && Array.isArray(hit.questions) && hit.questions.length > 0 ? hit : null;
}

/**
 * Fetches a FULL Smart Quiz with full deduplication:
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
 * so a brand-new test opens in ~100ms (or 0ms if prewarmed into memoryHeadCache!),
 * then the caller triggers fetchSmartQuizFast(slug) sequentially to load the remaining questions silently.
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

  const headCached = readCachedSmartQuizHead(clean);
  if (headCached) {
    return Promise.resolve({ quiz: headCached, isPartial: Boolean(headCached.isPartial) });
  }

  const memKey = normalizeSlug(clean);
  const existingHead = inFlightHeadPromises.get(memKey);
  if (existingHead) return existingHead;

  const headReq = fetch(`/api/smart-quizzes?slug=${encodeURIComponent(clean)}&limit=${limit}&lite=1`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      const matched = d?.quiz || null;
      if (!matched) return { quiz: null, isPartial: false };
      const isPartial = Boolean(matched.isPartial);
      if (Array.isArray(matched.questions) && matched.questions.length > 0) {
        if (isPartial) {
          setMemoryHead(clean, matched);
        } else {
          writeCachedSmartQuiz(clean, matched);
        }
      }
      return { quiz: matched, isPartial };
    })
    .catch(() => ({ quiz: null, isPartial: false }))
    .finally(() => {
      inFlightHeadPromises.delete(memKey);
    });

  // If full quiz is already in-flight, race so whichever arrives first wins immediately!
  const existingFull = inFlightQuizPromises.get(memKey);
  const finalPromise = existingFull
    ? Promise.race([
        headReq,
        existingFull.then((fullQuiz) =>
          fullQuiz ? { quiz: fullQuiz, isPartial: false } : headReq
        ),
      ])
    : headReq;

  inFlightHeadPromises.set(memKey, finalPromise);
  return finalPromise;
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
 * Pre-warms a Smart Quiz right when a student hovers/touches Attempt / Resume / Solutions:
 * Fires the tiny ~15 KB 10-question Head FIRST (ready in ~100ms for 0ms instant open)
 * AND warms the full quiz right behind it!
 */
export function prewarmSmartQuiz(slug: string): void {
  if (typeof window === "undefined") return;
  const clean = (slug || "").trim();
  if (!clean) return;
  if (readCachedSmartQuiz(clean)) return;
  if (!readCachedSmartQuizHead(clean)) {
    void fetchSmartQuizHeadFast(clean, 10).then(({ isPartial }) => {
      if (isPartial) void fetchSmartQuizFast(clean);
    });
  } else {
    void fetchSmartQuizFast(clean);
  }
}

/**
 * Silently pre-warms the tiny ~15 KB 10-question Head of the top prioritized tests
 * as soon as a Test Series opens so clicking ANY visible test renders at literal 0ms!
 */
export function prewarmSmartQuizBatch(slugs: string[], maxCount = 8): () => void {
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

  // Fire top 2 tiny 15 KB heads immediately (0ms delay), stagger the rest gently
  unique.forEach((slug, i) => {
    const delay = i < 2 ? 0 : (i - 1) * 120;
    const tid = window.setTimeout(() => {
      if (cancelled) return;
      if (!readCachedSmartQuiz(slug) && !readCachedSmartQuizHead(slug)) {
        void fetchSmartQuizHeadFast(slug, 10);
      }
    }, delay);
    timers.push(tid);
  });

  return () => {
    cancelled = true;
    timers.forEach((t) => window.clearTimeout(t));
  };
}
