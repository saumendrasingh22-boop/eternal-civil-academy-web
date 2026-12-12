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

async function loadMap(): Promise<LeaderboardMap> {
  const sb = getSupabaseAdmin();
  if (!sb) return {};
  const { data } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", STATE_KEY)
    .maybeSingle();
  return data?.state_value && typeof data.state_value === "object"
    ? (data.state_value as LeaderboardMap)
    : {};
}

async function saveMap(map: LeaderboardMap): Promise<string | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return "Supabase not configured";
  const { error } = await sb.from("site_cms_state").upsert(
    {
      state_key: STATE_KEY,
      state_value: map,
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
      ? Number((((totalParticipants - rank + 1) / totalParticipants) * 100).toFixed(1))
      : null;

  return {
    ok: true,
    rank,
    totalParticipants,
    percentile,
    top20: sorted.slice(0, 20).map((e, idx) => ({ ...e, rank: idx + 1 })),
    myEntry: myIndex >= 0 ? { ...sorted[myIndex], rank: myIndex + 1 } : null,
  };
}

export async function GET(req: NextRequest) {
  try {
    const mode = (req.nextUrl.searchParams.get("mode") || "test").trim();
    const studentKey = (req.nextUrl.searchParams.get("studentKey") || "").trim();
    const map = await loadMap();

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
    const list = Array.isArray(map[slug]) ? map[slug] : [];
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

    const score = Number(Number(body?.score || 0).toFixed(2));
    const maxMarks = Math.max(1, Number(Number(body?.maxMarks || 100).toFixed(2)));
    const correct = Math.max(0, Math.round(Number(body?.correct || 0)));
    const wrong = Math.max(0, Math.round(Number(body?.wrong || 0)));
    const skipped = Math.max(0, Math.round(Number(body?.skipped || 0)));
    const accuracy = Math.min(100, Math.max(0, Math.round(Number(body?.accuracy || 0))));
    const timeTakenSec = Math.max(1, Math.round(Number(body?.timeTakenSec || 1)));

    const map = await loadMap();
    const list = Array.isArray(map[slug]) ? map[slug] : [];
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

    const trimmed = sortEntries(list).slice(0, 200);
    map[slug] = trimmed;
    const err = await saveMap(map);
    if (err) {
      return NextResponse.json({ ok: false, error: err }, { status: 500 });
    }
    return NextResponse.json(buildResponse(trimmed, studentKey));
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || "Server error" }, { status: 500 });
  }
}
