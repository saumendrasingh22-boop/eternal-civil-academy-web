import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const STATE_KEY = "test_leaderboard_v1";
const MAX_STORED_ENTRIES = 30;

export interface LeaderboardEntry {
  studentKey: string;
  studentName: string;
  score: number;
  maxMarks: number;
  correct: number;
  wrong: number;
  skipped: number;
  accuracy: number;
  timeTakenSec: number;
  submittedAt: string;
}

/**
 * Compact per-test leaderboard storage (v2):
 * Stores ONLY the Top 30 students (~4-5 KB max forever) plus lightweight running
 * totals for accurate participant count and average stats.
 * Students outside Top 30 are never stored in Supabase; their own `myEntry` is
 * returned directly in the response when they submit/view their scorecard.
 */
interface CompactLeaderboardStore {
  v: 2;
  top30: LeaderboardEntry[];
  totalParticipants: number;
  sumScore: number;
  sumAccuracy: number;
  sumCorrect: number;
  sumWrong: number;
  sumAttempted: number;
  sumTimeSec: number;
}

type LeaderboardMap = Record<string, LeaderboardEntry[]>;

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) },
  });
}

const TEST_ROW_PREFIX = "test_leaderboard_t:";

function testRowKey(slug: string): string {
  return `${TEST_ROW_PREFIX}${slug}`;
}

function compareEntries(a: LeaderboardEntry, b: LeaderboardEntry): number {
  if (b.score !== a.score) return b.score - a.score;
  if (a.timeTakenSec !== b.timeTakenSec) return a.timeTakenSec - b.timeTakenSec;
  return String(a.submittedAt || "").localeCompare(String(b.submittedAt || ""));
}

function sortEntries(list: LeaderboardEntry[]): LeaderboardEntry[] {
  return list.slice().sort(compareEntries);
}

function emptyStore(): CompactLeaderboardStore {
  return {
    v: 2,
    top30: [],
    totalParticipants: 0,
    sumScore: 0,
    sumAccuracy: 0,
    sumCorrect: 0,
    sumWrong: 0,
    sumAttempted: 0,
    sumTimeSec: 0,
  };
}

function normalizeStore(raw: unknown): { store: CompactLeaderboardStore; wasLegacy: boolean } {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const obj = raw as Partial<CompactLeaderboardStore>;
    if (obj.v === 2 && Array.isArray(obj.top30)) {
      const top30 = sortEntries(obj.top30).slice(0, MAX_STORED_ENTRIES);
      const totalParticipants = Math.max(top30.length, Math.round(Number(obj.totalParticipants) || 0));
      return {
        store: {
          v: 2,
          top30,
          totalParticipants,
          sumScore: Number(obj.sumScore) || 0,
          sumAccuracy: Number(obj.sumAccuracy) || 0,
          sumCorrect: Number(obj.sumCorrect) || 0,
          sumWrong: Number(obj.sumWrong) || 0,
          sumAttempted: Number(obj.sumAttempted) || 0,
          sumTimeSec: Number(obj.sumTimeSec) || 0,
        },
        wasLegacy: false,
      };
    }
  }

  if (Array.isArray(raw)) {
    const entries = raw as LeaderboardEntry[];
    const sorted = sortEntries(entries);
    const totalParticipants = sorted.length;
    let sumScore = 0;
    let sumAccuracy = 0;
    let sumCorrect = 0;
    let sumWrong = 0;
    let sumAttempted = 0;
    let sumTimeSec = 0;
    for (const e of sorted) {
      sumScore += Number(e.score || 0);
      sumAccuracy += Number(e.accuracy || 0);
      const c = Number(e.correct || 0);
      const w = Number(e.wrong || 0);
      sumCorrect += c;
      sumWrong += w;
      sumAttempted += c + w;
      sumTimeSec += Number(e.timeTakenSec || 0);
    }
    return {
      store: {
        v: 2,
        top30: sorted.slice(0, MAX_STORED_ENTRIES),
        totalParticipants,
        sumScore,
        sumAccuracy,
        sumCorrect,
        sumWrong,
        sumAttempted,
        sumTimeSec,
      },
      wasLegacy: true,
    };
  }

  return { store: emptyStore(), wasLegacy: false };
}

function extractTopEntries(raw: unknown): LeaderboardEntry[] {
  return normalizeStore(raw).store.top30;
}

let _legacyCache: { data: LeaderboardMap; expiresAt: number } | null = null;

async function loadLegacyMap(): Promise<LeaderboardMap> {
  const now = Date.now();
  if (_legacyCache && _legacyCache.expiresAt > now) {
    return _legacyCache.data;
  }
  const sb = getSupabaseAdmin();
  if (!sb) return {};
  try {
    const queryPromise = sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", STATE_KEY)
      .maybeSingle()
      .then(({ data }) =>
        data?.state_value && typeof data.state_value === "object"
          ? (data.state_value as LeaderboardMap)
          : {}
      );
    const timeoutPromise = new Promise<LeaderboardMap>((resolve) =>
      setTimeout(() => resolve({}), 2500)
    );
    const result = await Promise.race([queryPromise, timeoutPromise]);
    _legacyCache = { data: result, expiresAt: now + 5 * 60 * 1000 };
    return result;
  } catch {
    return {};
  }
}

async function loadTestStore(slug: string): Promise<{ store: CompactLeaderboardStore; wasLegacy: boolean }> {
  const sb = getSupabaseAdmin();
  if (!sb) return { store: emptyStore(), wasLegacy: false };
  const { data } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", testRowKey(slug))
    .maybeSingle();
  if (data?.state_value !== undefined && data?.state_value !== null) {
    return normalizeStore(data.state_value);
  }
  const legacy = await loadLegacyMap();
  if (Array.isArray(legacy[slug])) {
    return normalizeStore(legacy[slug]);
  }
  return { store: emptyStore(), wasLegacy: false };
}

async function loadEntriesForSlugs(slugs: string[]): Promise<LeaderboardMap> {
  const sb = getSupabaseAdmin();
  if (!sb || slugs.length === 0) return {};
  const keys = slugs.map((s) => testRowKey(s));
  const { data } = await sb
    .from("site_cms_state")
    .select("state_key, state_value")
    .in("state_key", keys);
  const out: LeaderboardMap = {};
  const missing: string[] = [];
  const rowMap = new Map<string, LeaderboardEntry[]>();
  if (Array.isArray(data)) {
    for (const row of data) {
      if (typeof row?.state_key === "string" && row?.state_value !== undefined && row?.state_value !== null) {
        rowMap.set(row.state_key, extractTopEntries(row.state_value));
      }
    }
  }
  for (const s of slugs) {
    const found = rowMap.get(testRowKey(s));
    if (found) out[s] = found;
    else missing.push(s);
  }
  if (missing.length > 0) {
    const legacy = await loadLegacyMap();
    for (const s of missing) {
      out[s] = Array.isArray(legacy[s]) ? sortEntries(legacy[s]).slice(0, MAX_STORED_ENTRIES) : [];
    }
  }
  return out;
}

async function saveTestStore(slug: string, store: CompactLeaderboardStore): Promise<string | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return "Supabase not configured";
  const compact: CompactLeaderboardStore = {
    ...store,
    v: 2,
    top30: sortEntries(store.top30).slice(0, MAX_STORED_ENTRIES),
  };
  const { error } = await sb.from("site_cms_state").upsert(
    {
      state_key: testRowKey(slug),
      state_value: compact,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "state_key" }
  );
  return error ? error.message : null;
}

function buildResponse(
  store: CompactLeaderboardStore,
  studentKey: string,
  submittedEntry?: LeaderboardEntry | null
) {
  const sorted = sortEntries(store.top30).slice(0, MAX_STORED_ENTRIES);
  const totalParticipants = Math.max(sorted.length, store.totalParticipants);
  const myIndex = studentKey ? sorted.findIndex((e) => e.studentKey === studentKey) : -1;

  let rank: number | null = null;
  let myEntry: (LeaderboardEntry & { rank: number }) | null = null;

  if (myIndex >= 0) {
    rank = myIndex + 1;
    myEntry = { ...sorted[myIndex], rank };
  } else if (submittedEntry) {
    const minRank = Math.min(totalParticipants, MAX_STORED_ENTRIES + 1);
    const remainingPool = Math.max(0, totalParticipants - MAX_STORED_ENTRIES);
    if (remainingPool <= 1 || sorted.length < MAX_STORED_ENTRIES) {
      rank = Math.max(minRank, totalParticipants);
    } else {
      const cutoffScore = Number(sorted[sorted.length - 1]?.score || 0);
      const floorScore = Math.min(0, Number(submittedEntry.score || 0));
      const span = Math.max(1, cutoffScore - floorScore);
      const ratio = Math.max(0, Math.min(1, (cutoffScore - Number(submittedEntry.score || 0)) / span));
      rank = Math.min(
        totalParticipants,
        Math.max(MAX_STORED_ENTRIES + 1, MAX_STORED_ENTRIES + 1 + Math.round(ratio * (remainingPool - 1)))
      );
    }
    myEntry = { ...submittedEntry, rank };
  }

  const percentile =
    rank && totalParticipants > 0
      ? Number((((totalParticipants - rank + 1) / totalParticipants) * 100).toFixed(2))
      : null;

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const avgScore =
    totalParticipants > 0 ? round2(store.sumScore / totalParticipants) : 0;
  const bestScore = sorted.length > 0 ? round2(Number(sorted[0].score || 0)) : 0;

  const topper = sorted.length > 0 ? sorted[0] : null;
  const topperStats = topper
    ? {
        score: round2(Number(topper.score || 0)),
        accuracy: round2(Number(topper.accuracy || 0)),
        correct: Number(topper.correct || 0),
        wrong: Number(topper.wrong || 0),
        attempted: Number(topper.correct || 0) + Number(topper.wrong || 0),
        timeTakenSec: Number(topper.timeTakenSec || 0),
      }
    : null;

  const avgStats =
    totalParticipants > 0
      ? {
          score: avgScore,
          accuracy: round2(store.sumAccuracy / totalParticipants),
          correct: round2(store.sumCorrect / totalParticipants),
          wrong: round2(store.sumWrong / totalParticipants),
          attempted: round2(store.sumAttempted / totalParticipants),
          timeTakenSec: Math.round(store.sumTimeSec / totalParticipants),
        }
      : null;

  // Compact Top 30 score list for Marks-vs-Rank simulator (plus current student if outside Top 30)
  const allScores = sorted.map((e) => round2(Number(e.score || 0)));
  if (myEntry && myIndex < 0) {
    allScores.push(round2(Number(myEntry.score || 0)));
  }

  return {
    ok: true,
    rank,
    totalParticipants,
    percentile,
    avgScore,
    bestScore,
    topperStats,
    avgStats,
    allScores,
    top20: sorted.map((e, idx) => ({ ...e, rank: idx + 1 })),
    myEntry,
  };
}

export async function GET(req: NextRequest) {
  try {
    const mode = (req.nextUrl.searchParams.get("mode") || "test").trim();
    const studentKey = (req.nextUrl.searchParams.get("studentKey") || "").trim();
    const cdnHeaders = {
      "Cache-Control": "public, max-age=15, s-maxage=30, stale-while-revalidate=60",
    };

    // Overall Test Series Rank mode (only students who completed ALL required tests qualify!)
    if (mode === "series") {
      const slugsRaw = (req.nextUrl.searchParams.get("slugs") || "").trim();
      const slugs = slugsRaw
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      const totalRequired = Math.max(
        slugs.length,
        Math.round(Number(req.nextUrl.searchParams.get("totalRequired") || slugs.length) || 0)
      );

      if (slugs.length === 0 || totalRequired === 0) {
        return NextResponse.json(
          {
            ok: true,
            totalRequired: 0,
            myTestsCompleted: 0,
            isSeriesCompletedByMe: false,
            rank: null,
            totalQualified: 0,
            percentile: null,
            top20: [],
            myEntry: null,
          },
          { headers: cdnHeaders }
        );
      }

      const agg: Record<
        string,
        {
          studentKey: string;
          studentName: string;
          testsCompleted: number;
          totalScore: number;
          totalMaxMarks: number;
          totalTimeSec: number;
          accSum: number;
          lastSubmittedAt: string;
        }
      > = {};

      const map = await loadEntriesForSlugs(slugs);
      for (const s of slugs) {
        const entries = Array.isArray(map[s]) ? map[s] : [];
        for (const e of entries) {
          if (!agg[e.studentKey]) {
            agg[e.studentKey] = {
              studentKey: e.studentKey,
              studentName: e.studentName,
              testsCompleted: 0,
              totalScore: 0,
              totalMaxMarks: 0,
              totalTimeSec: 0,
              accSum: 0,
              lastSubmittedAt: e.submittedAt || "",
            };
          }
          const rec = agg[e.studentKey];
          rec.studentName = e.studentName || rec.studentName;
          rec.testsCompleted += 1;
          rec.totalScore = Number((rec.totalScore + Number(e.score || 0)).toFixed(2));
          rec.totalMaxMarks = Number((rec.totalMaxMarks + Number(e.maxMarks || 0)).toFixed(2));
          rec.totalTimeSec += Number(e.timeTakenSec || 0);
          rec.accSum += Number(e.accuracy || 0);
          if ((e.submittedAt || "") > rec.lastSubmittedAt) {
            rec.lastSubmittedAt = e.submittedAt || "";
          }
        }
      }

      const myRaw = studentKey ? agg[studentKey] : null;
      const myTestsCompleted = myRaw ? myRaw.testsCompleted : 0;
      const isSeriesCompletedByMe = myTestsCompleted >= totalRequired;

      // Only students who completed ALL tests of this Test Series qualify for Final Overall Series Rank
      const qualified = Object.values(agg)
        .filter((r) => r.testsCompleted >= totalRequired)
        .map((r) => ({
          studentKey: r.studentKey,
          studentName: r.studentName,
          testsCompleted: r.testsCompleted,
          score: r.totalScore,
          maxMarks: r.totalMaxMarks,
          timeTakenSec: r.totalTimeSec,
          accuracy: r.testsCompleted > 0 ? Math.round(r.accSum / r.testsCompleted) : 0,
          submittedAt: r.lastSubmittedAt,
        }))
        .sort((a, b) => {
          if (b.score !== a.score) return b.score - a.score;
          if (a.timeTakenSec !== b.timeTakenSec) return a.timeTakenSec - b.timeTakenSec;
          return a.submittedAt.localeCompare(b.submittedAt);
        });

      const totalQualified = qualified.length;
      const myIdx = studentKey ? qualified.findIndex((q) => q.studentKey === studentKey) : -1;
      const rank = myIdx >= 0 ? myIdx + 1 : null;
      const percentile =
        rank && totalQualified > 0
          ? Number((((totalQualified - rank + 1) / totalQualified) * 100).toFixed(1))
          : null;

      return NextResponse.json(
        {
          ok: true,
          totalRequired,
          myTestsCompleted,
          isSeriesCompletedByMe,
          rank,
          totalQualified,
          percentile,
          top20: qualified.slice(0, MAX_STORED_ENTRIES).map((q, idx) => ({ ...q, rank: idx + 1 })),
          myEntry: myIdx >= 0 ? { ...qualified[myIdx], rank: myIdx + 1 } : null,
        },
        { headers: cdnHeaders }
      );
    }

    const slug = (req.nextUrl.searchParams.get("slug") || "").trim();
    if (!slug) {
      return NextResponse.json({ ok: false, error: "slug required" }, { status: 400 });
    }
    const { store } = await loadTestStore(slug);
    return NextResponse.json(buildResponse(store, studentKey), { headers: cdnHeaders });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const slug = String(body?.slug || "").trim();
    const studentKey = String(body?.studentKey || "").trim();
    const studentName = String(body?.studentName || "").trim().slice(0, 60);
    const alreadySubmitted = Boolean(body?.alreadySubmitted);

    if (!slug || !studentKey || !studentName) {
      return NextResponse.json(
        { ok: false, error: "slug, studentKey, and studentName are required" },
        { status: 400 }
      );
    }

    const maxMarks = Math.min(1000, Math.max(1, Number(Number(body?.maxMarks || 100).toFixed(2))));
    const rawScore = Number(body?.score || 0);
    if (!Number.isFinite(rawScore) || rawScore > maxMarks + 0.01 || rawScore < -maxMarks) {
      return NextResponse.json({ ok: false, error: "Invalid score bounds" }, { status: 400 });
    }
    const score = Number(rawScore.toFixed(2));
    const correct = Math.min(500, Math.max(0, Math.round(Number(body?.correct || 0))));
    const wrong = Math.min(500, Math.max(0, Math.round(Number(body?.wrong || 0))));
    const skipped = Math.min(500, Math.max(0, Math.round(Number(body?.skipped || 0))));
    const accuracy = Math.min(100, Math.max(0, Math.round(Number(body?.accuracy || 0))));
    const timeTakenSec = Math.min(36000, Math.max(1, Math.round(Number(body?.timeTakenSec || 1))));

    const candidateEntry: LeaderboardEntry = {
      studentKey,
      studentName,
      score,
      maxMarks,
      correct,
      wrong,
      skipped,
      accuracy,
      timeTakenSec,
      submittedAt: new Date().toISOString(),
    };

    const { store, wasLegacy } = await loadTestStore(slug);
    let needsSave = wasLegacy;

    const existingIdx = store.top30.findIndex((e) => e.studentKey === studentKey);

    if (existingIdx >= 0) {
      // Preserve 1st-attempt official score/time, only allow updating display name if needed
      if (store.top30[existingIdx].studentName !== studentName) {
        store.top30[existingIdx] = {
          ...store.top30[existingIdx],
          studentName,
        };
        needsSave = true;
      }
    } else if (!alreadySubmitted) {
      // New participant: update lightweight running counters
      store.totalParticipants += 1;
      store.sumScore += score;
      store.sumAccuracy += accuracy;
      store.sumCorrect += correct;
      store.sumWrong += wrong;
      store.sumAttempted += correct + wrong;
      store.sumTimeSec += timeTakenSec;
      needsSave = true;

      // Only store full student record in Supabase if they make the Top 30
      const qualifiesForTop30 =
        store.top30.length < MAX_STORED_ENTRIES ||
        compareEntries(candidateEntry, store.top30[store.top30.length - 1]) < 0;

      if (qualifiesForTop30) {
        store.top30 = sortEntries([...store.top30, candidateEntry]).slice(0, MAX_STORED_ENTRIES);
      }
    }

    if (needsSave) {
      const err = await saveTestStore(slug, store);
      if (err) {
        return NextResponse.json({ ok: false, error: err }, { status: 500 });
      }
    }

    return NextResponse.json(buildResponse(store, studentKey, candidateEntry));
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Server error" }, { status: 500 });
  }
}
