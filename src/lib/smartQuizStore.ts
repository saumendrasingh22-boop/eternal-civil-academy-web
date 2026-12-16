import type { SupabaseClient } from "@supabase/supabase-js";

export const LEGACY_SMART_QUIZZES_KEY = "smart_quizzes_v1";
export const QUIZ_ITEM_PREFIX = "smart_quiz_q:";

export function quizItemKey(slug: string): string {
  return `${QUIZ_ITEM_PREFIX}${slug.trim()}`;
}

/**
 * Loads a single quiz by slug.
 * Fast path: reads dedicated ~200 KB row `smart_quiz_q:<slug>` (~50-100ms).
 * Fallback: checks legacy `smart_quizzes_v1` array for older quizzes and
 * immediately auto-shards the matched quiz into `smart_quiz_q:<slug>` in the
 * background so every subsequent read hits the fast path permanently!
 */
export async function loadQuizBySlug(sb: SupabaseClient, slug: string): Promise<any | null> {
  const clean = String(slug || "").trim();
  if (!clean) return null;

  const { data: sharded } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", quizItemKey(clean))
    .maybeSingle();

  if (sharded?.state_value && typeof sharded.state_value === "object") {
    return sharded.state_value;
  }

  // Fallback to legacy monolithic row
  const { data: legacy } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", LEGACY_SMART_QUIZZES_KEY)
    .maybeSingle();

  const arr: any[] = Array.isArray(legacy?.state_value) ? legacy.state_value : [];
  const found =
    arr.find((q) => String(q?.slug || "").trim() === clean || String(q?.id || "").trim() === clean) || null;

  // Self-healing auto-sharding: migrate this legacy quiz to its dedicated tiny row
  // so future loads never have to download the 8+ MB monolithic legacy row again.
  if (found && typeof found === "object") {
    void saveSingleQuiz(sb, found).catch(() => {});
  }

  return found;
}

/**
 * Batch-loads multiple quizzes by slug.
 * Reads all dedicated `smart_quiz_q:<slug>` rows in ONE query,
 * and falls back to legacy `smart_quizzes_v1` only for any missing slugs.
 */
export async function loadQuizzesBySlugs(sb: SupabaseClient, slugs: string[]): Promise<Map<string, any>> {
  const result = new Map<string, any>();
  const unique = Array.from(new Set(slugs.map((s) => String(s || "").trim()).filter(Boolean)));
  if (unique.length === 0) return result;

  const keys = unique.map(quizItemKey);
  const { data: rows } = await sb
    .from("site_cms_state")
    .select("state_key, state_value")
    .in("state_key", keys);

  if (Array.isArray(rows)) {
    for (const row of rows) {
      const val = row?.state_value;
      const slug = String(val?.slug || "").trim() || String(row?.state_key || "").slice(QUIZ_ITEM_PREFIX.length);
      if (slug && val && typeof val === "object") {
        result.set(slug, val);
      }
    }
  }

  const missing = unique.filter((s) => !result.has(s));
  if (missing.length > 0) {
    const { data: legacy } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", LEGACY_SMART_QUIZZES_KEY)
      .maybeSingle();
    const arr: any[] = Array.isArray(legacy?.state_value) ? legacy.state_value : [];
    const missingSet = new Set(missing);
    for (const q of arr) {
      const s = String(q?.slug || "").trim();
      if (s && missingSet.has(s) && !result.has(s)) {
        result.set(s, q);
        void saveSingleQuiz(sb, q).catch(() => {});
      }
    }
  }

  return result;
}

/**
 * Saves a single quiz into its own dedicated `smart_quiz_q:<slug>` row (~200-300 KB).
 * Never rewrites the monolithic `smart_quizzes_v1` row, eliminating 8+ MB timeouts.
 */
export async function saveSingleQuiz(sb: SupabaseClient, quiz: any): Promise<string | null> {
  const slug = String(quiz?.slug || quiz?.id || "").trim();
  if (!slug) return "Quiz slug is required";

  const { error } = await sb.from("site_cms_state").upsert(
    {
      state_key: quizItemKey(slug),
      state_value: quiz,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "state_key" }
  );
  return error ? error.message : null;
}

/**
 * Loads all quizzes across both sharded `smart_quiz_q:*` rows and legacy `smart_quizzes_v1`,
 * deduplicating by slug (preferring the newer sharded row).
 */
export async function loadAllMergedQuizzes(sb: SupabaseClient): Promise<any[]> {
  const [shardedRes, legacyRes] = await Promise.all([
    sb
      .from("site_cms_state")
      .select("state_key, state_value")
      .like("state_key", `${QUIZ_ITEM_PREFIX}%`),
    sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", LEGACY_SMART_QUIZZES_KEY)
      .maybeSingle(),
  ]);

  const bySlug = new Map<string, any>();

  // Load legacy first
  const legacyArr: any[] = Array.isArray(legacyRes.data?.state_value) ? legacyRes.data.state_value : [];
  for (const q of legacyArr) {
    const k = String(q?.slug || q?.id || "").trim();
    if (k) bySlug.set(k, q);
  }

  // Override / add sharded (always fresher)
  if (Array.isArray(shardedRes.data)) {
    for (const row of shardedRes.data) {
      const q = row?.state_value;
      const k = String(q?.slug || q?.id || "").trim();
      if (k && q && typeof q === "object") {
        bySlug.set(k, q);
      }
    }
  }

  return Array.from(bySlug.values()).sort((a, b) =>
    String(b?.createdAt || "").localeCompare(String(a?.createdAt || ""))
  );
}
