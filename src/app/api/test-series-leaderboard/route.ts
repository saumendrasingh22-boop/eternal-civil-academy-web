import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const STATE_KEY = "test_leaderboard_v1";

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

async function loadTestEntries(slug: string): Promise<LeaderboardEntry[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", testRowKey(slug))
    .maybeSingle();
  if (Array.isArray(data?.state_value)) {
    return data.state_value as LeaderboardEntry[];
  }
  const legacy = await loadLegacyMap();
  return Array.isArray(legacy[slug]) ? legacy[slug] : [];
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
      if (typeof row?.state_key === "string" && Array.isArray(row?.state_value)) {
        rowMap.set(row.state_key, row.state_value as LeaderboardEntry[]);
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
      out[s] = Array.isArray(legacy[s]) ? legacy[s] : [];
    }
  }
  return out;
}

async function saveTestEntries(slug: string, list: LeaderboardEntry[]): Promise<string | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return "Supabase not configured";
  const { error } = await sb.from("site_cms_state").upsert(
    {
      state_key: testRowKey(slug),
      state_value: list,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "state_key" }
  );
  return error ? error.message : null;
}

function sortEntries(list: LeaderboardEntry[]): LeaderboardEntry[] {
  return list.slice().sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.timeTakenSec !== b.timeTakenSec) return a.timeTakenSec - b.timeTakenSec;
    return a.submittedAt.localeCompare(b.submittedAt);
  });
}

function buildResponse(list: LeaderboardEntry[], studentKey: string) {
  const sorted = sortEntries(list);
  const totalParticipants = sorted.length;
  const myIndex = studentKey ? sorted.findIndex((e) => e.studentKey === studentKey) : -1;
  const rank = myIndex >= 0 ? myIndex + 1 : null;
  const percentile =
    rank && totalParticipants > 0
      ? Number((((totalParticipants - rank + 1) / totalParticipants) * 100).toFixed(2))
      : null;

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const avgScore =
    totalParticipants > 0
      ? round2(sorted.reduce((a, e) => a + Number(e.score || 0), 0) / totalParticipants)
      : 0;
  const bestScore = totalParticipants > 0 ? round2(Number(sorted[0].score || 0)) : 0;

  const topper = totalParticipants > 0 ? sorted[0] : null;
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
          accuracy: round2(sorted.reduce((a, e) => a + Number(e.accuracy || 0), 0) / totalParticipants),
          correct: round2(sorted.reduce((a, e) => a + Number(e.correct || 0), 0) / totalParticipants),
          wrong: round2(sorted.reduce((a, e) => a + Number(e.wrong || 0), 0) / totalParticipants),
          attempted: round2(
            sorted.reduce((a, e) => a + Number(e.correct || 0) + Number(e.wrong || 0), 0) / totalParticipants
          ),
          timeTakenSec: Math.round(
            sorted.reduce((a, e) => a + Number(e.timeTakenSec || 0), 0) / totalParticipants
          ),
        }
      : null;

  // Compact sorted score list for live Marks-vs-Rank simulator
  const allScores = sorted.slice(0, 500).map((e) => round2(Number(e.score || 0)));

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
    top20: sorted.slice(0, 20).map((e, idx) => ({ ...e, rank: idx + 1 })),
    myEntry: myIndex >= 0 ? { ...sorted[myIndex], rank: myIndex + 1 } : null,
  };
}

export async function GET(req: NextRequest) {
  try {
    const mode = (req.nextUrl.searchParams.get("mode") || "test").trim();
    const studentKey = (req.nextUrl.searchParams.get("studentKey") || "").trim();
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
        return NextResponse.json({
          ok: true,
          totalRequired: 0,
          myTestsCompleted: 0,
          isSeriesCompletedByMe: false,
          rank: null,
          totalQualified: 0,
          percentile: null,
          top20: [],
          myEntry: null,
        });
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

      return NextResponse.json({
        ok: true,
        totalRequired,
        myTestsCompleted,
        isSeriesCompletedByMe,
        rank,
        totalQualified,
        percentile,
        top20: qualified.slice(0, 20).map((q, idx) => ({ ...q, rank: idx + 1 })),
        myEntry: myIdx >= 0 ? { ...qualified[myIdx], rank: myIdx + 1 } : null,
      });
    }

    const slug = (req.nextUrl.searchParams.get("slug") || "").trim();
    if (!slug) {
      return NextResponse.json({ ok: false, error: "slug required" }, { status: 400 });
    }
    const list = await loadTestEntries(slug);
    return NextResponse.json(buildResponse(list, studentKey));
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

    const list = await loadTestEntries(slug);
    const existingIdx = list.findIndex((e) => e.studentKey === studentKey);

    if (existingIdx >= 0) {
      // Preserve 1st-attempt official score/time, only allow updating display name if needed
      list[existingIdx] = {
        ...list[existingIdx],
        studentName,
      };
    } else {
      list.push({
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
      });
    }

    const trimmed = sortEntries(list).slice(0, 500);
    const err = await saveTestEntries(slug, trimmed);
    if (err) {
      return NextResponse.json({ ok: false, error: err }, { status: 500 });
    }
    return NextResponse.json(buildResponse(trimmed, studentKey));
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Server error" }, { status: 500 });
  }
}
