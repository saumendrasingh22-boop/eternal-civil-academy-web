import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  DEFAULT_CUTOFF_EXAMS,
  predictExamCutoffs,
  evaluateCandidate,
  type CutoffExamConfig,
  type CutoffSubmission,
  type CutoffCategory,
  type CutoffSubCategory,
} from "@/lib/cutoffPredictorEngine";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const EXAMS_STATE_KEY = "cutoff_predictor_exams_v1";
const SUBMISSIONS_PREFIX = "cutoff_submissions_";
const MAX_SUBMISSIONS_PER_EXAM = 3000;

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) },
  });
}

async function verifyAdminRequest(req: NextRequest): Promise<boolean> {
  const auth = req.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return false;
  const botSecret = (process.env.BOT_API_SECRET || "").trim();
  if (botSecret && token === botSecret) return true;
  const sb = getSupabaseAdmin();
  if (!sb) return false;
  try {
    const { data, error } = await sb.auth.getUser(token);
    return !error && Boolean(data?.user?.email);
  } catch {
    return false;
  }
}

function sanitizeSlug(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}

async function loadMergedExams(sb: ReturnType<typeof getSupabaseAdmin>): Promise<CutoffExamConfig[]> {
  const customMap = new Map<string, CutoffExamConfig>();
  if (sb) {
    const { data } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", EXAMS_STATE_KEY)
      .maybeSingle();
    if (Array.isArray(data?.state_value)) {
      for (const item of data.state_value) {
        if (item && typeof item.slug === "string" && item.slug.trim()) {
          customMap.set(item.slug, item as CutoffExamConfig);
        }
      }
    }
  }

  const merged: CutoffExamConfig[] = [];
  const seen = new Set<string>();

  // Default exams first (with any admin overrides applied)
  for (const def of DEFAULT_CUTOFF_EXAMS) {
    const override = customMap.get(def.slug);
    merged.push(override ? { ...def, ...override, isDefault: true } : def);
    seen.add(def.slug);
  }

  // Admin-added custom exams
  customMap.forEach((item, slug) => {
    if (!seen.has(slug)) {
      merged.push({ ...item, isDefault: false });
    }
  });

  return merged;
}

async function loadSubmissions(
  sb: ReturnType<typeof getSupabaseAdmin>,
  examSlug: string
): Promise<CutoffSubmission[]> {
  if (!sb) return [];
  const key = `${SUBMISSIONS_PREFIX}${sanitizeSlug(examSlug)}`;
  const { data } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", key)
    .maybeSingle();
  return Array.isArray(data?.state_value) ? (data.state_value as CutoffSubmission[]) : [];
}

async function saveStateKey(
  sb: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  key: string,
  value: unknown
) {
  const { error } = await sb.from("site_cms_state").upsert(
    {
      state_key: key,
      state_value: value,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "state_key" }
  );
  if (error) throw new Error(error.message);
}

export async function GET(req: NextRequest) {
  try {
    const sb = getSupabaseAdmin();
    const { searchParams } = new URL(req.url);
    const requestedSlug = sanitizeSlug(searchParams.get("exam") || "");
    const wantsAdmin = searchParams.get("admin") === "1";
    const isAdmin = wantsAdmin ? await verifyAdminRequest(req) : false;

    if (wantsAdmin && !isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const allExams = await loadMergedExams(sb);
    const visibleExams = isAdmin ? allExams : allExams.filter((e) => e.active !== false);

    if (visibleExams.length === 0) {
      return NextResponse.json({ exams: [], selectedExam: null, prediction: null });
    }

    const selectedExam =
      visibleExams.find((e) => e.slug === requestedSlug) || visibleExams[0];

    const submissions = await loadSubmissions(sb, selectedExam.slug);
    const prediction = predictExamCutoffs(selectedExam, submissions);

    // Fetch lightweight counts for all visible exams in parallel
    const examSummaries = await Promise.all(
      visibleExams.map(async (ex) => {
        const subs =
          ex.slug === selectedExam.slug
            ? submissions
            : await loadSubmissions(sb, ex.slug);
        return {
          ...ex,
          submissionCount: subs.length,
        };
      })
    );

    return NextResponse.json({
      exams: examSummaries,
      selectedExam,
      prediction,
      ...(isAdmin ? { submissions: [...submissions].reverse() } : {}),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load cut-off predictor";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json({ error: "Database not configured" }, { status: 503 });
    }

    const body = await req.json();
    const examSlug = sanitizeSlug(body?.examSlug || "");
    const name = String(body?.name || "").trim().slice(0, 60);
    const category = String(body?.category || "").toUpperCase() as CutoffCategory;
    const subCategory = String(body?.subCategory || "NONE").toUpperCase() as CutoffSubCategory;
    const marks = Number(body?.marks);
    const rawPhone = String(body?.phone || "").replace(/\D/g, "").slice(-10);
    const difficultyRating =
      body?.difficultyRating !== undefined && body?.difficultyRating !== null && body?.difficultyRating !== ""
        ? Number(body.difficultyRating)
        : undefined;
    const rightCount =
      body?.rightCount !== undefined && body?.rightCount !== "" ? Number(body.rightCount) : undefined;
    const wrongCount =
      body?.wrongCount !== undefined && body?.wrongCount !== "" ? Number(body.wrongCount) : undefined;

    if (!examSlug) {
      return NextResponse.json({ error: "Please select an exam." }, { status: 400 });
    }
    if (name.length < 2) {
      return NextResponse.json({ error: "Please enter your full name (min 2 characters)." }, { status: 400 });
    }
    if (!["GEN", "EWS", "OBC", "SC", "ST"].includes(category)) {
      return NextResponse.json({ error: "Please select a valid category (GEN/EWS/OBC/SC/ST)." }, { status: 400 });
    }
    if (!["NONE", "FEMALE", "PWBD", "EX_SERVICEMAN"].includes(subCategory)) {
      return NextResponse.json({ error: "Invalid sub-category." }, { status: 400 });
    }

    const allExams = await loadMergedExams(sb);
    const exam = allExams.find((e) => e.slug === examSlug && e.active !== false);
    if (!exam) {
      return NextResponse.json({ error: "Selected exam is not active." }, { status: 404 });
    }

    if (!Number.isFinite(marks) || marks < 0 || marks > exam.maxMarks) {
      return NextResponse.json(
        { error: `Marks must be between 0 and ${exam.maxMarks}.` },
        { status: 400 }
      );
    }

    const existing = await loadSubmissions(sb, exam.slug);
    const normName = name.toLowerCase().replace(/\s+/g, " ");
    const duplicate = existing.find((s) => {
      const samePhone = rawPhone.length === 10 && s.phone === rawPhone;
      const sameNameMarks =
        s.name.toLowerCase().replace(/\s+/g, " ") === normName &&
        Math.abs(s.marks - marks) < 0.01 &&
        s.category === category;
      return samePhone || sameNameMarks;
    });

    let updatedList = existing;
    let submissionId = duplicate?.id || `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (duplicate) {
      // Update candidate's existing record rather than duplicating spam
      updatedList = existing.map((s) =>
        s.id === duplicate.id
          ? {
              ...s,
              name,
              category,
              subCategory,
              marks: Math.round(marks * 100) / 100,
              phone: rawPhone.length === 10 ? rawPhone : s.phone,
              difficultyRating:
                difficultyRating && difficultyRating >= 1 && difficultyRating <= 5
                  ? difficultyRating
                  : s.difficultyRating,
              rightCount: Number.isFinite(rightCount) ? rightCount : s.rightCount,
              wrongCount: Number.isFinite(wrongCount) ? wrongCount : s.wrongCount,
              submittedAt: new Date().toISOString(),
            }
          : s
      );
    } else {
      const newEntry: CutoffSubmission = {
        id: submissionId,
        examSlug: exam.slug,
        name,
        category,
        subCategory,
        marks: Math.round(marks * 100) / 100,
        ...(rawPhone.length === 10 ? { phone: rawPhone } : {}),
        ...(difficultyRating && difficultyRating >= 1 && difficultyRating <= 5
          ? { difficultyRating }
          : {}),
        ...(Number.isFinite(rightCount) ? { rightCount } : {}),
        ...(Number.isFinite(wrongCount) ? { wrongCount } : {}),
        submittedAt: new Date().toISOString(),
      };
      updatedList = [...existing, newEntry].slice(-MAX_SUBMISSIONS_PER_EXAM);
    }

    await saveStateKey(sb, `${SUBMISSIONS_PREFIX}${exam.slug}`, updatedList);

    const prediction = predictExamCutoffs(exam, updatedList);
    const verdict = evaluateCandidate(marks, category, subCategory, prediction, updatedList);

    return NextResponse.json({
      ok: true,
      updatedExisting: Boolean(duplicate),
      submissionId,
      prediction,
      verdict,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save submission";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminRequest(req);
    if (!isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json({ error: "Database not configured" }, { status: 503 });
    }

    const body = await req.json();
    const rawName = String(body?.name || "").trim();
    if (rawName.length < 3) {
      return NextResponse.json({ error: "Exam name is required (min 3 characters)." }, { status: 400 });
    }

    const slug = sanitizeSlug(body?.slug || rawName);
    if (!slug) {
      return NextResponse.json({ error: "Invalid exam slug." }, { status: 400 });
    }

    const { data } = await sb
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", EXAMS_STATE_KEY)
      .maybeSingle();

    const storedList: CutoffExamConfig[] = Array.isArray(data?.state_value)
      ? (data.state_value as CutoffExamConfig[])
      : [];

    const isDefault = DEFAULT_CUTOFF_EXAMS.some((d) => d.slug === slug);
    const nowIso = new Date().toISOString();

    const cleanHistory = Array.isArray(body?.historicalCutoffs)
      ? body.historicalCutoffs
          .filter((h: Record<string, unknown>) => Number(h?.year) > 2000 && Number(h?.gen) > 0)
          .map((h: Record<string, unknown>) => ({
            year: Number(h.year),
            ...(Number(h.vacancies) > 0 ? { vacancies: Number(h.vacancies) } : {}),
            gen: Number(h.gen),
            ...(Number(h.ews) > 0 ? { ews: Number(h.ews) } : {}),
            ...(Number(h.obc) > 0 ? { obc: Number(h.obc) } : {}),
            ...(Number(h.sc) > 0 ? { sc: Number(h.sc) } : {}),
            ...(Number(h.st) > 0 ? { st: Number(h.st) } : {}),
            ...(Number(h.female) > 0 ? { female: Number(h.female) } : {}),
          }))
      : [];

    const newConfig: CutoffExamConfig = {
      slug,
      name: rawName,
      shortName: String(body?.shortName || rawName).trim().slice(0, 48),
      examYear: Number(body?.examYear) || new Date().getFullYear(),
      conductingBody: String(body?.conductingBody || "Commission").trim().slice(0, 32),
      maxMarks: Math.max(20, Number(body?.maxMarks) || 200),
      totalQuestions: Math.max(10, Number(body?.totalQuestions) || 100),
      marksPerQuestion: Number(body?.marksPerQuestion) > 0 ? Number(body.marksPerQuestion) : 2,
      negativeMarksPerWrong:
        Number(body?.negativeMarksPerWrong) >= 0 ? Number(body.negativeMarksPerWrong) : 0.6667,
      currentVacancies: Math.max(1, Number(body?.currentVacancies) || 100),
      prevYearVacancies: Math.max(1, Number(body?.prevYearVacancies) || 100),
      expertDifficulty: Math.max(1, Math.min(5, Number(body?.expertDifficulty) || 3)),
      active: body?.active !== false,
      isDefault,
      notes: String(body?.notes || "").trim().slice(0, 260),
      historicalCutoffs: cleanHistory,
      createdAt: String(body?.createdAt || nowIso),
      updatedAt: nowIso,
    };

    const nextList = [
      ...storedList.filter((e) => e.slug !== slug),
      newConfig,
    ];

    await saveStateKey(sb, EXAMS_STATE_KEY, nextList);
    return NextResponse.json({ ok: true, exam: newConfig });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to save exam";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const isAdmin = await verifyAdminRequest(req);
    if (!isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const sb = getSupabaseAdmin();
    if (!sb) {
      return NextResponse.json({ error: "Database not configured" }, { status: 503 });
    }

    const { searchParams } = new URL(req.url);
    const examSlug = sanitizeSlug(searchParams.get("exam") || "");
    const submissionId = String(searchParams.get("submissionId") || "").trim();
    const deleteExam = searchParams.get("deleteExam") === "1";

    if (!examSlug) {
      return NextResponse.json({ error: "exam parameter required" }, { status: 400 });
    }

    if (deleteExam) {
      const isDefault = DEFAULT_CUTOFF_EXAMS.some((d) => d.slug === examSlug);
      if (isDefault) {
        return NextResponse.json(
          { error: "Default exams cannot be permanently deleted; you can set them Inactive instead." },
          { status: 400 }
        );
      }
      const { data } = await sb
        .from("site_cms_state")
        .select("state_value")
        .eq("state_key", EXAMS_STATE_KEY)
        .maybeSingle();
      const storedList: CutoffExamConfig[] = Array.isArray(data?.state_value)
        ? (data.state_value as CutoffExamConfig[])
        : [];
      await saveStateKey(
        sb,
        EXAMS_STATE_KEY,
        storedList.filter((e) => e.slug !== examSlug)
      );
      return NextResponse.json({ ok: true, deletedExam: examSlug });
    }

    if (!submissionId) {
      return NextResponse.json({ error: "submissionId required" }, { status: 400 });
    }

    const existing = await loadSubmissions(sb, examSlug);
    const filtered = existing.filter((s) => s.id !== submissionId);
    await saveStateKey(sb, `${SUBMISSIONS_PREFIX}${examSlug}`, filtered);
    return NextResponse.json({ ok: true, remaining: filtered.length });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Delete failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
