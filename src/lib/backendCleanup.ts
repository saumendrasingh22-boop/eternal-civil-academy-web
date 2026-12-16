import type { SupabaseClient } from "@supabase/supabase-js";
import { QUIZ_ITEM_PREFIX, LEGACY_SMART_QUIZZES_KEY } from "@/lib/smartQuizStore";

const PRIVATE_BUCKET = "eca-private-pdfs";
const PUBLIC_BUCKET = "eca-public-media";
const RELEASE_TAG = "PDFs";
const LEADERBOARD_ROW_PREFIX = "test_leaderboard_t:";
const LEGACY_LEADERBOARD_KEY = "test_leaderboard_v1";
const QUESTION_REPORTS_KEY = "question_reports_v1";

export interface CleanupSummary {
  quizzesRemoved: number;
  leaderboardsRemoved: number;
  reportsRemoved: number;
  assetsRemoved: number;
}

function normUrl(u?: string | null): string {
  return String(u || "").trim();
}

/**
 * Deletes orphaned uploaded files (banners, PDFs, media) from:
 * 1. GitHub Releases (tag: PDFs)
 * 2. Supabase Public Storage (eca-public-media)
 * 3. Supabase Private Storage (eca-private-pdfs)
 * Never deletes any URL that appears in `stillInUseUrls`.
 */
export async function deleteOrphanedAssets(
  sb: SupabaseClient | null,
  candidateUrls: Array<string | undefined | null>,
  stillInUseUrls: Set<string>
): Promise<number> {
  const uniqueOrphans = Array.from(
    new Set(
      candidateUrls
        .map(normUrl)
        .filter((u) => u && !stillInUseUrls.has(u))
    )
  );
  if (uniqueOrphans.length === 0) return 0;

  let removedCount = 0;
  const ghAssetNames = new Set<string>();
  const publicPaths: string[] = [];
  const privatePaths: string[] = [];

  for (const url of uniqueOrphans) {
    // 1. GitHub Release asset URL: https://github.com/<owner>/<repo>/releases/download/<tag>/<assetName>
    const ghMatch = url.match(/https?:\/\/github\.com\/[^/]+\/[^/]+\/releases\/download\/[^/]+\/([^?#]+)/i);
    if (ghMatch && ghMatch[1]) {
      try {
        ghAssetNames.add(decodeURIComponent(ghMatch[1]));
      } catch {
        ghAssetNames.add(ghMatch[1]);
      }
      continue;
    }

    // 2. Supabase Public Storage URL: .../storage/v1/object/public/eca-public-media/<path>
    const pubMarker = `/storage/v1/object/public/${PUBLIC_BUCKET}/`;
    const pubIdx = url.indexOf(pubMarker);
    if (pubIdx !== -1) {
      const rel = url.slice(pubIdx + pubMarker.length).split("?")[0];
      if (rel) {
        try {
          publicPaths.push(decodeURIComponent(rel));
        } catch {
          publicPaths.push(rel);
        }
      }
      continue;
    }

    // 3. Supabase Private Storage path: private:<path> or .../eca-private-pdfs/<path>
    if (url.startsWith("private:")) {
      const rel = url.slice("private:".length).trim();
      if (rel) privatePaths.push(rel);
      continue;
    }
    const privMarker = `/${PRIVATE_BUCKET}/`;
    const privIdx = url.indexOf(privMarker);
    if (privIdx !== -1) {
      const rel = url.slice(privIdx + privMarker.length).split("?")[0];
      if (rel) {
        try {
          privatePaths.push(decodeURIComponent(rel));
        } catch {
          privatePaths.push(rel);
        }
      }
    }
  }

  const tasks: Array<Promise<void>> = [];

  // Delete from GitHub Releases
  if (ghAssetNames.size > 0) {
    tasks.push(
      (async () => {
        const ghToken = (process.env.GITHUB_PAT || process.env.GITHUB_TOKEN || "").trim();
        const repo = (process.env.GITHUB_REPO || "saumendrasingh22-boop/eternal-civil-academy-web").trim();
        if (!ghToken) return;
        const headers = {
          Authorization: `Bearer ${ghToken}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "ECA-Web-Cleaner/1.0",
        };
        const relRes = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${RELEASE_TAG}`, {
          headers,
          cache: "no-store",
        });
        if (!relRes.ok) return;
        const rel = await relRes.json();
        const assets: Array<{ id: number; name: string }> = Array.isArray(rel?.assets) ? rel.assets : [];
        const toDelete = assets.filter((a) => ghAssetNames.has(a.name));
        await Promise.allSettled(
          toDelete.map(async (a) => {
            const delRes = await fetch(`https://api.github.com/repos/${repo}/releases/assets/${a.id}`, {
              method: "DELETE",
              headers,
            });
            if (delRes.ok || delRes.status === 204) removedCount += 1;
          })
        );
      })()
    );
  }

  // Delete from Supabase Public Storage
  if (sb && publicPaths.length > 0) {
    tasks.push(
      (async () => {
        const { error } = await sb.storage.from(PUBLIC_BUCKET).remove(publicPaths);
        if (!error) removedCount += publicPaths.length;
      })()
    );
  }

  // Delete from Supabase Private Storage
  if (sb && privatePaths.length > 0) {
    tasks.push(
      (async () => {
        const { error } = await sb.storage.from(PRIVATE_BUCKET).remove(privatePaths);
        if (!error) removedCount += privatePaths.length;
      })()
    );
  }

  await Promise.allSettled(tasks);
  return removedCount;
}

/**
 * Permanently removes all Supabase backend rows associated with deleted tests:
 * - Sharded quiz question rows: `smart_quiz_q:<slug>`
 * - Sharded leaderboard rows: `test_leaderboard_t:<slug>`
 * - Any matching entries inside legacy `smart_quizzes_v1`, `test_leaderboard_v1`, and `question_reports_v1`
 */
export async function purgeDeletedTestsData(
  sb: SupabaseClient | null,
  candidateSlugs: Array<string | undefined | null>,
  stillInUseSlugs: Set<string>
): Promise<{ quizzesRemoved: number; leaderboardsRemoved: number; reportsRemoved: number }> {
  const out = { quizzesRemoved: 0, leaderboardsRemoved: 0, reportsRemoved: 0 };
  if (!sb) return out;

  const uniqueSlugs = Array.from(
    new Set(
      candidateSlugs
        .map((s) => String(s || "").trim())
        .filter((s) => s && !stillInUseSlugs.has(s))
    )
  );
  if (uniqueSlugs.length === 0) return out;

  const slugSet = new Set(uniqueSlugs);
  const quizKeys = uniqueSlugs.map((s) => `${QUIZ_ITEM_PREFIX}${s}`);
  const lbKeys = uniqueSlugs.map((s) => `${LEADERBOARD_ROW_PREFIX}${s}`);

  await Promise.allSettled([
    // 1. Delete sharded quiz rows (`smart_quiz_q:<slug>`)
    (async () => {
      const { error } = await sb.from("site_cms_state").delete().in("state_key", quizKeys);
      if (!error) out.quizzesRemoved += quizKeys.length;
    })(),

    // 2. Delete sharded leaderboard rows (`test_leaderboard_t:<slug>`)
    (async () => {
      const { error } = await sb.from("site_cms_state").delete().in("state_key", lbKeys);
      if (!error) out.leaderboardsRemoved += lbKeys.length;
    })(),

    // 3. Clean question reports for deleted tests
    (async () => {
      const { data } = await sb
        .from("site_cms_state")
        .select("state_value")
        .eq("state_key", QUESTION_REPORTS_KEY)
        .maybeSingle();
      if (Array.isArray(data?.state_value)) {
        const before = data.state_value.length;
        const filtered = data.state_value.filter((r: any) => !slugSet.has(String(r?.slug || "").trim()));
        if (filtered.length !== before) {
          await sb.from("site_cms_state").upsert(
            { state_key: QUESTION_REPORTS_KEY, state_value: filtered, updated_at: new Date().toISOString() },
            { onConflict: "state_key" }
          );
          out.reportsRemoved += before - filtered.length;
        }
      }
    })(),

    // 4. Clean legacy monolithic `smart_quizzes_v1` if any of these slugs exist there
    (async () => {
      const { data } = await sb
        .from("site_cms_state")
        .select("state_value")
        .eq("state_key", LEGACY_SMART_QUIZZES_KEY)
        .maybeSingle();
      if (Array.isArray(data?.state_value)) {
        const before = data.state_value.length;
        const filtered = data.state_value.filter(
          (q: any) => !slugSet.has(String(q?.slug || "").trim()) && !slugSet.has(String(q?.id || "").trim())
        );
        if (filtered.length !== before) {
          await sb.from("site_cms_state").upsert(
            { state_key: LEGACY_SMART_QUIZZES_KEY, state_value: filtered, updated_at: new Date().toISOString() },
            { onConflict: "state_key" }
          );
        }
      }
    })(),

    // 5. Clean legacy monolithic `test_leaderboard_v1` if any of these slugs exist there
    (async () => {
      const { data } = await sb
        .from("site_cms_state")
        .select("state_value")
        .eq("state_key", LEGACY_LEADERBOARD_KEY)
        .maybeSingle();
      if (data?.state_value && typeof data.state_value === "object" && !Array.isArray(data.state_value)) {
        const map = { ...(data.state_value as Record<string, any>) };
        let changed = false;
        for (const s of uniqueSlugs) {
          if (s in map) {
            delete map[s];
            changed = true;
          }
        }
        if (changed) {
          await sb.from("site_cms_state").upsert(
            { state_key: LEGACY_LEADERBOARD_KEY, state_value: map, updated_at: new Date().toISOString() },
            { onConflict: "state_key" }
          );
        }
      }
    })(),
  ]);

  return out;
}

/** Collect all asset URLs referenced inside a TestSeriesProgram */
export function collectProgramAssetUrls(prog: any): string[] {
  if (!prog) return [];
  const urls: string[] = [];
  if (prog.bannerUrl) urls.push(String(prog.bannerUrl));
  if (prog.schedulePdfUrl) urls.push(String(prog.schedulePdfUrl));
  for (const t of prog.tests || []) {
    if (t?.questionPdfEnUrl) urls.push(String(t.questionPdfEnUrl));
    if (t?.questionPdfHiUrl) urls.push(String(t.questionPdfHiUrl));
    if (t?.solutionPdfEnUrl) urls.push(String(t.solutionPdfEnUrl));
    if (t?.solutionPdfHiUrl) urls.push(String(t.solutionPdfHiUrl));
  }
  return urls.map(normUrl).filter(Boolean);
}

/** Collect all linked smartQuizSlugs inside a TestSeriesProgram */
export function collectProgramQuizSlugs(prog: any): string[] {
  if (!prog) return [];
  const slugs: string[] = [];
  for (const t of prog.tests || []) {
    if (t?.linkedSmartQuizSlug) slugs.push(String(t.linkedSmartQuizSlug).trim());
  }
  return slugs.filter(Boolean);
}

/** Collect all asset URLs referenced inside a BatchItem */
export function collectBatchAssetUrls(batch: any): string[] {
  if (!batch) return [];
  const urls: string[] = [];
  if (batch.coverImage) urls.push(String(batch.coverImage));
  if (batch.syllabusPdfUrl) urls.push(String(batch.syllabusPdfUrl));
  for (const m of batch.modules || []) {
    if (m?.pdfUrl) urls.push(String(m.pdfUrl));
    if (m?.notesPdfUrl) urls.push(String(m.notesPdfUrl));
    if (m?.fileUrl) urls.push(String(m.fileUrl));
    if (m?.thumbnailUrl) urls.push(String(m.thumbnailUrl));
  }
  return urls.map(normUrl).filter(Boolean);
}
