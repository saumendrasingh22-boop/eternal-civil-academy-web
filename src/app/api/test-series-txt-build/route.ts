import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { TestSeriesProgram } from "@/lib/testSeriesProgramsTypes";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

const PROGRAMS_KEY = "test_series_programs_v1";
const JOBS_KEY = "test_series_txt_jobs_v1";
const SMART_QUIZZES_KEY = "smart_quizzes_v1";

interface TxtBuildJob {
  jobId: string;
  programId: string;
  testId: string;
  isDemoFree: boolean;
  englishTxt: string;
  hindiTxt: string;
  cbtQuestions?: any[];
  linkedSmartQuizSlug?: string;
  hasFiveOptions?: boolean;
  oldPdfUrls?: string[];
  meta: {
    code: string;
    series_title: string;
    subject: string;
    titleEn: string;
    titleHi: string;
    series: string;
    time: string;
    marks: string;
    durationMinutes: number;
    positiveMarks?: number;
    negativeFraction?: string;
    negativeMarks?: number;
    testType?: string;
    priceInr?: number;
  };
  createdAt: string;
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false },
    global: { fetch: (u, o) => fetch(u, { ...o, cache: "no-store" }) },
  });
}

function isBotSecret(req: NextRequest): boolean {
  const auth = req.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  const secret = (process.env.BOT_API_SECRET || "").trim();
  return Boolean(secret && token && token === secret);
}

async function isAdminOrBot(req: NextRequest): Promise<boolean> {
  if (isBotSecret(req)) return true;
  const auth = req.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return false;
  const sb = getSupabaseAdmin();
  if (!sb) return false;
  try {
    const { data, error } = await sb.auth.getUser(token);
    return !error && Boolean(data?.user?.email);
  } catch {
    return false;
  }
}

async function loadState<T>(key: string, fallback: T): Promise<T> {
  const sb = getSupabaseAdmin();
  if (!sb) return fallback;
  const { data } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", key)
    .maybeSingle();
  return (data?.state_value as T) ?? fallback;
}

async function saveState(key: string, value: unknown): Promise<string | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return "Supabase not configured";
  const { error } = await sb.from("site_cms_state").upsert(
    { state_key: key, state_value: value, updated_at: new Date().toISOString() },
    { onConflict: "state_key" }
  );
  return error ? error.message : null;
}

function calcPosNeg(maxMarks: number, totalQuestions: number, negFraction: string) {
  const qCnt = Math.max(1, Number(totalQuestions) || 150);
  const pos = Number((maxMarks / qCnt).toFixed(4));
  const frac = (negFraction || "1/3").trim().toLowerCase();
  const neg =
    frac === "none" || frac === "0"
      ? 0
      : frac === "1/4"
      ? Number((pos / 4).toFixed(4))
      : Number((pos / 3).toFixed(4));
  return { pos, neg };
}

function detectFiveOptions(questions: any[]): boolean {
  if (!Array.isArray(questions) || questions.length === 0) return false;
  const sample = questions[0];
  return Boolean(sample?.optionsEn?.E || sample?.optionsHi?.E);
}

async function triggerGithubDittoWorkflow(jobId: string): Promise<{ triggered: boolean; note: string }> {
  const ghToken = (process.env.GITHUB_PAT || process.env.GITHUB_TOKEN || "").trim();
  const repo = (process.env.GITHUB_REPO || "saumendrasingh22-boop/eternal-civil-academy-web").trim();
  if (!ghToken) {
    return {
      triggered: false,
      note: "Queued cleanly. GitHub Actions will auto-pick it within ~5-10 min (add GITHUB_PAT on Vercel for instant 1-second trigger).",
    };
  }
  try {
    const res = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/test-series-ditto-pdf.yml/dispatches`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
          "User-Agent": "ECA-Web-Dispatcher/1.0",
        },
        body: JSON.stringify({ ref: "main", inputs: { job_id: jobId } }),
      }
    );
    if (res.ok || res.status === 204) {
      return {
        triggered: true,
        note: jobId
          ? "GitHub Actions triggered instantly! 3 Ditto PDFs + Live CBT will be ready in ~60-90 seconds."
          : "GitHub Actions triggered! All queued tests are rebuilding sequentially in one safe run.",
      };
    }
    const errText = await res.text();
    return {
      triggered: false,
      note: `Queued (GitHub dispatch returned ${res.status}: ${errText.slice(0, 80)}). Auto-schedule will still build it.`,
    };
  } catch (e: any) {
    return { triggered: false, note: `Queued (${e?.message || "dispatch fallback"}).` };
  }
}

export async function GET(req: NextRequest) {
  try {
    if (!isBotSecret(req)) {
      return NextResponse.json({ error: "Unauthorized worker request" }, { status: 401 });
    }
    const quizSlug = (req.nextUrl.searchParams.get("quizSlug") || "").trim();
    if (quizSlug) {
      const existingQuizzes = await loadState<any[]>(SMART_QUIZZES_KEY, []);
      const found = existingQuizzes.find((q) => String(q?.slug || "").trim() === quizSlug);
      return NextResponse.json({
        slug: quizSlug,
        questions: Array.isArray(found?.questions) ? found.questions : [],
      });
    }
    const jobId = (req.nextUrl.searchParams.get("jobId") || "").trim();
    const jobs = await loadState<TxtBuildJob[]>(JOBS_KEY, []);
    const filtered = jobId ? jobs.filter((j) => j.jobId === jobId) : jobs;
    return NextResponse.json({ jobs: filtered });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Failed to fetch jobs" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body?.action || "");

    if (action === "queue_build") {
      const ok = await isAdminOrBot(req);
      if (!ok) return NextResponse.json({ error: "Unauthorized admin request" }, { status: 401 });

      const programId = String(body?.programId || "").trim();
      const testId = String(body?.testId || "").trim();
      const englishTxt = String(body?.englishTxt || "");
      const hindiTxt = String(body?.hindiTxt || "");

      if (!programId || !testId) {
        return NextResponse.json({ error: "programId and testId are required" }, { status: 400 });
      }
      const cbtQuestions = Array.isArray(body?.cbtQuestions) ? body.cbtQuestions : undefined;
      if (!englishTxt.trim() && !hindiTxt.trim() && (!cbtQuestions || cbtQuestions.length === 0)) {
        return NextResponse.json({ error: "Please upload English .txt and Hindi .txt files" }, { status: 400 });
      }

      const jobId = `ditto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const meta = body?.meta || {};
      const newJob: TxtBuildJob = {
        jobId,
        programId,
        testId,
        isDemoFree: Boolean(body?.isDemoFree),
        englishTxt,
        hindiTxt,
        cbtQuestions,
        hasFiveOptions: Boolean(body?.hasFiveOptions),
        meta: {
          code: String(meta.code || "ECA-TEST").trim(),
          series_title: String(meta.series_title || "ETERNAL CIVIL ACADEMY TEST SERIES").trim(),
          subject: String(meta.subject || meta.titleEn || "General Studies").trim(),
          titleEn: String(meta.titleEn || meta.subject || "Test").trim(),
          titleHi: String(meta.titleHi || meta.titleEn || "टेस्ट").trim(),
          series: String(meta.series || "A").trim(),
          time: String(meta.time || "2 Hours").trim(),
          marks: String(meta.marks || "150").trim(),
          durationMinutes: Number(meta.durationMinutes) || 120,
          positiveMarks: meta.positiveMarks !== undefined ? Number(meta.positiveMarks) : undefined,
          negativeFraction: meta.negativeFraction ? String(meta.negativeFraction) : undefined,
          testType: meta.testType ? String(meta.testType) : undefined,
          negativeMarks: meta.negativeMarks !== undefined ? Number(meta.negativeMarks) : undefined,
          priceInr: Number(meta.priceInr) || 0,
        },
        createdAt: new Date().toISOString(),
      };

      const existingJobs = await loadState<TxtBuildJob[]>(JOBS_KEY, []);
      const nextJobs = [
        newJob,
        ...existingJobs.filter((j) => !(j.programId === programId && j.testId === testId)),
      ].slice(0, 60);
      const jErr = await saveState(JOBS_KEY, nextJobs);
      if (jErr) return NextResponse.json({ error: jErr }, { status: 500 });

      const programs = await loadState<TestSeriesProgram[]>(PROGRAMS_KEY, []);
      const nextPrograms = programs.map((p) => {
        if (p.id !== programId) return p;
        return {
          ...p,
          updatedAt: new Date().toISOString(),
          tests: (p.tests || []).map((t) =>
            t.id !== testId
              ? t
              : {
                  ...t,
                  storageMode: "github" as const,
                  testCode: newJob.meta.code,
                  bookletSeries: newJob.meta.series,
                  pdfBuildStatus: "queued" as const,
                  pdfBuildJobId: jobId,
                  pdfBuildMessage: "Queued for 100% Ditto PDF + Live CBT build on GitHub Actions...",
                }
          ),
        };
      });
      await saveState(PROGRAMS_KEY, nextPrograms);

      const dispatch = await triggerGithubDittoWorkflow(jobId);
      return NextResponse.json({
        ok: true,
        jobId,
        workflowTriggered: dispatch.triggered,
        message: dispatch.note,
      });
    }

    if (action === "rebuild_from_cbt") {
      const ok = await isAdminOrBot(req);
      if (!ok) return NextResponse.json({ error: "Unauthorized admin request" }, { status: 401 });

      const programId = String(body?.programId || "").trim();
      const testId = String(body?.testId || "").trim();
      const slug = String(body?.linkedSmartQuizSlug || "").trim();
      if (!programId || !testId || !slug) {
        return NextResponse.json({ error: "programId, testId, and linkedSmartQuizSlug are required" }, { status: 400 });
      }

      const [existingQuizzes, programs, existingJobs] = await Promise.all([
        loadState<any[]>(SMART_QUIZZES_KEY, []),
        loadState<TestSeriesProgram[]>(PROGRAMS_KEY, []),
        loadState<TxtBuildJob[]>(JOBS_KEY, []),
      ]);

      const foundQuiz = existingQuizzes.find((q) => q?.slug === slug);
      if (!foundQuiz || !Array.isArray(foundQuiz.questions) || foundQuiz.questions.length === 0) {
        return NextResponse.json(
          { error: "Saved questions not found for this test. Please upload .txt files once." },
          { status: 404 }
        );
      }

      const targetProgram = programs.find((p) => p.id === programId);
      const targetTest = targetProgram?.tests?.find((t) => t.id === testId);
      const oldPdfUrls = [
        targetTest?.questionPdfEnUrl,
        targetTest?.solutionPdfHiUrl,
        targetTest?.solutionPdfEnUrl,
      ].filter((u): u is string => Boolean(u && u.trim()));

      const meta = body?.meta || {};
      const marksNum = Number(meta.marks) || Number(targetTest?.maxMarks) || foundQuiz.questions.length;
      const negFraction = String(meta.negativeFraction || targetTest?.negativeFraction || "1/3");
      const { pos, neg } = calcPosNeg(marksNum, foundQuiz.questions.length, negFraction);

      // Immediately sync Live CBT positiveMarks & negativeMarks so students see correct scoring in 1 second
      const nextQuizzes = existingQuizzes.map((q) =>
        q?.slug === slug
          ? {
              ...q,
              titleEn: String(meta.titleEn || q.titleEn || ""),
              titleHi: String(meta.titleHi || meta.titleEn || q.titleHi || ""),
              durationMinutes: Number(meta.durationMinutes) || q.durationMinutes || 120,
              positiveMarks: pos,
              negativeMarks: neg,
            }
          : q
      );
      await saveState(SMART_QUIZZES_KEY, nextQuizzes);

      const jobId = `ditto-reb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const seriesTitle = String(meta.series_title || targetProgram?.titleEn || "ETERNAL CIVIL ACADEMY TEST SERIES").trim();

      const newJob: TxtBuildJob = {
        jobId,
        programId,
        testId,
        isDemoFree: Boolean(body?.isDemoFree ?? targetTest?.isDemoFree),
        englishTxt: "",
        hindiTxt: "",
        linkedSmartQuizSlug: slug,
        hasFiveOptions: detectFiveOptions(foundQuiz.questions),
        oldPdfUrls,
        meta: {
          code: String(meta.code || targetTest?.testCode || "ECA-TEST").trim(),
          series_title: seriesTitle,
          subject: String(meta.subject || meta.titleEn || targetTest?.titleEn || "General Studies").trim(),
          titleEn: String(meta.titleEn || meta.subject || targetTest?.titleEn || "Test").trim(),
          titleHi: String(meta.titleHi || meta.titleEn || targetTest?.titleEn || "Test").trim(),
          series: String(meta.series || targetTest?.bookletSeries || "A").trim(),
          time: String(meta.time || "2 Hours").trim(),
          marks: String(marksNum),
          durationMinutes: Number(meta.durationMinutes) || targetTest?.durationMinutes || 120,
          positiveMarks: pos,
          negativeFraction: negFraction,
          negativeMarks: neg,
          priceInr: Number(meta.priceInr ?? targetProgram?.priceInr) || 0,
        },
        createdAt: new Date().toISOString(),
      };

      const nextJobs = [
        newJob,
        ...existingJobs.filter((j) => !(j.programId === programId && j.testId === testId)),
      ].slice(0, 60);
      const jErr = await saveState(JOBS_KEY, nextJobs);
      if (jErr) return NextResponse.json({ error: jErr }, { status: 500 });

      const nextPrograms = programs.map((p) =>
        p.id !== programId
          ? p
          : {
              ...p,
              updatedAt: new Date().toISOString(),
              tests: (p.tests || []).map((t) =>
                t.id !== testId
                  ? t
                  : {
                      ...t,
                      titleEn: String(meta.titleEn || t.titleEn || "").trim(),
                      titleHi: String(meta.titleHi || meta.titleEn || t.titleHi || "").trim(),
                      syllabus: meta.syllabus !== undefined ? String(meta.syllabus).trim() : t.syllabus,
                      testCode: String(meta.code || t.testCode || "").trim(),
                      bookletSeries: String(meta.series || t.bookletSeries || "A").trim(),
                      durationMinutes: Number(meta.durationMinutes) || t.durationMinutes || 120,
                      isDemoFree: body?.isDemoFree !== undefined ? Boolean(body.isDemoFree) : t.isDemoFree,
                      scheduledAtIso: meta.scheduledAtIso ? String(meta.scheduledAtIso) : t.scheduledAtIso,
                      manualOverride: meta.manualOverride || t.manualOverride,
                      maxMarks: marksNum,
                      negativeFraction: negFraction as "1/3" | "1/4" | "none",
                      negativeMarks: neg,
                      pdfBuildStatus: "queued" as const,
                      pdfBuildJobId: jobId,
                      pdfBuildMessage: `Rebuilding 3 Ditto PDFs with Max Marks ${marksNum}...`,
                    }
              ),
            }
      );
      await saveState(PROGRAMS_KEY, nextPrograms);

      const dispatch = await triggerGithubDittoWorkflow(jobId);
      return NextResponse.json({
        ok: true,
        jobId,
        workflowTriggered: dispatch.triggered,
        message: dispatch.note,
      });
    }

    if (action === "bulk_update_marks_and_rebuild") {
      const ok = await isAdminOrBot(req);
      if (!ok) return NextResponse.json({ error: "Unauthorized admin request" }, { status: 401 });

      const programId = String(body?.programId || "").trim();
      const targetMaxMarks = Number(body?.targetMaxMarks);
      const targetTotalQuestions = Number(body?.targetTotalQuestions);
      const hasTargetQs = Number.isFinite(targetTotalQuestions) && targetTotalQuestions > 0;
      const negFraction = String(body?.negativeFraction || "1/3").trim() as "1/3" | "1/4" | "none";
      const onlyMismatched = body?.onlyMismatched !== false;

      if (!programId || !Number.isFinite(targetMaxMarks) || targetMaxMarks <= 0) {
        return NextResponse.json({ error: "Valid programId and targetMaxMarks are required" }, { status: 400 });
      }

      const [programs, existingQuizzes, existingJobs] = await Promise.all([
        loadState<TestSeriesProgram[]>(PROGRAMS_KEY, []),
        loadState<any[]>(SMART_QUIZZES_KEY, []),
        loadState<TxtBuildJob[]>(JOBS_KEY, []),
      ]);

      const prog = programs.find((p) => p.id === programId);
      if (!prog) {
        return NextResponse.json({ error: "Test series not found" }, { status: 404 });
      }

      const quizBySlug = new Map<string, any>();
      for (const q of existingQuizzes) {
        if (q?.slug) quizBySlug.set(String(q.slug), q);
      }

      const newQueuedJobs: TxtBuildJob[] = [];
      const updatedSlugScoring = new Map<string, { pos: number; neg: number }>();
      let updatedCount = 0;
      let queuedCount = 0;
      let skippedCount = 0;

      const updatedTests = (prog.tests || []).map((t) => {
        const curMarks = Number(t.maxMarks) || 150;
        const curFrac =
          t.negativeFraction ||
          (t.negativeMarks === 0 ? "none" : t.negativeMarks === 0.25 ? "1/4" : "1/3");

        const curQs = Number(t.totalQuestions) || 150;
        if (onlyMismatched && curMarks === targetMaxMarks && curFrac === negFraction && (!hasTargetQs || curQs === targetTotalQuestions)) {
          skippedCount += 1;
          return t;
        }

        updatedCount += 1;
        const slug = String(t.linkedSmartQuizSlug || "").trim();
        const foundQuiz = slug ? quizBySlug.get(slug) : undefined;
        const qCount = hasTargetQs
          ? targetTotalQuestions
          : (Array.isArray(foundQuiz?.questions) && foundQuiz.questions.length > 0
              ? foundQuiz.questions.length
              : Number(t.totalQuestions) || 150);

        const { pos, neg } = calcPosNeg(targetMaxMarks, qCount, negFraction);
        if (slug) {
          updatedSlugScoring.set(slug, { pos, neg });
        }

        if (foundQuiz && Array.isArray(foundQuiz.questions) && foundQuiz.questions.length > 0) {
          const jobId = `ditto-bulk-${Date.now()}-${t.testNumber}-${Math.random().toString(36).slice(2, 5)}`;
          const dur = Number(t.durationMinutes) || 120;
          const timeLabel = dur === 120 ? "2 Hours" : dur === 90 ? "1.5 Hours" : `${dur} Mins`;
          const oldPdfUrls = [t.questionPdfEnUrl, t.solutionPdfHiUrl, t.solutionPdfEnUrl].filter(
            (u): u is string => Boolean(u && u.trim())
          );

          newQueuedJobs.push({
            jobId,
            programId,
            testId: t.id,
            isDemoFree: Boolean(t.isDemoFree),
            englishTxt: "",
            hindiTxt: "",
            linkedSmartQuizSlug: slug,
            hasFiveOptions: detectFiveOptions(foundQuiz.questions),
            oldPdfUrls,
            meta: {
              code: (t.testCode || `${prog.examTag.replace(/\s+/g, "-")}-T${t.testNumber}`).trim(),
              series_title: (prog.titleEn || prog.titleHi || "ETERNAL CIVIL ACADEMY TEST SERIES").trim(),
              subject: (t.titleEn || t.syllabus || "General Studies").trim(),
              titleEn: (t.titleEn || `Test ${t.testNumber}`).trim(),
              titleHi: (t.titleEn || `Test ${t.testNumber}`).trim(),
              series: (t.bookletSeries || "A").trim(),
              time: timeLabel,
              marks: String(targetMaxMarks),
              durationMinutes: dur,
              positiveMarks: pos,
              negativeFraction: negFraction,
              negativeMarks: neg,
              testType:
                t.testType ||
                ((prog.sectionalTestsCount || 0) > 0 && (prog.fullLengthTestsCount || 0) === 0
                  ? "sectional"
                  : (prog.fullLengthTestsCount || 0) > 0 && (prog.sectionalTestsCount || 0) === 0
                    ? "full"
                    : (prog.sectionalTestsCount || 0) > 0 && (prog.fullLengthTestsCount || 0) > 0
                      ? (t.testNumber <= (prog.sectionalTestsCount || 0) ? "sectional" : "full")
                      : undefined),
              priceInr: Number(prog.priceInr) || 0,
            },
            createdAt: new Date().toISOString(),
          });
          queuedCount += 1;

          return {
            ...t,
            totalQuestions: qCount,
            maxMarks: targetMaxMarks,
            negativeFraction: negFraction,
            negativeMarks: neg,
            pdfBuildStatus: "queued" as const,
            pdfBuildJobId: jobId,
            pdfBuildMessage: `Queued in bulk rebuild (Max Marks ${targetMaxMarks}, ${negFraction} Negative)...`,
          };
        }

        return {
          ...t,
          totalQuestions: qCount,
          maxMarks: targetMaxMarks,
          negativeFraction: negFraction,
          negativeMarks: neg,
        };
      });

      if (updatedCount === 0) {
        return NextResponse.json({
          ok: true,
          updatedCount: 0,
          queuedCount: 0,
          skippedCount,
          workflowTriggered: false,
          message: `All ${skippedCount} tests already have Max Marks ${targetMaxMarks} (${negFraction}). Nothing to rebuild!`,
        });
      }

      // 1. Update Live CBT quizzes immediately
      if (updatedSlugScoring.size > 0) {
        const nextQuizzes = existingQuizzes.map((q) => {
          const patch = q?.slug ? updatedSlugScoring.get(String(q.slug)) : undefined;
          return patch ? { ...q, positiveMarks: patch.pos, negativeMarks: patch.neg } : q;
        });
        await saveState(SMART_QUIZZES_KEY, nextQuizzes);
      }

      // 2. Save updated program tests
      const nextPrograms = programs.map((p) =>
        p.id === programId ? { ...p, updatedAt: new Date().toISOString(), tests: updatedTests } : p
      );
      const pErr = await saveState(PROGRAMS_KEY, nextPrograms);
      if (pErr) return NextResponse.json({ error: pErr }, { status: 500 });

      // 3. Queue all rebuild jobs & trigger ONE single sequential GitHub Action run
      let workflowTriggered = false;
      let dispatchNote = "Live CBT updated immediately.";
      if (newQueuedJobs.length > 0) {
        const queuedTestIds = new Set(newQueuedJobs.map((j) => `${j.programId}::${j.testId}`));
        const keptOldJobs = existingJobs.filter((j) => !queuedTestIds.has(`${j.programId}::${j.testId}`));
        const nextJobs = [...newQueuedJobs, ...keptOldJobs].slice(0, 120);
        const jErr = await saveState(JOBS_KEY, nextJobs);
        if (jErr) return NextResponse.json({ error: jErr }, { status: 500 });

        const dispatch = await triggerGithubDittoWorkflow("");
        workflowTriggered = dispatch.triggered;
        dispatchNote = dispatch.note;
      }

      return NextResponse.json({
        ok: true,
        updatedCount,
        queuedCount,
        skippedCount,
        workflowTriggered,
        message: `Updated ${updatedCount} test(s) to ${targetMaxMarks} Marks (skipped ${skippedCount} already matching). Queued ${queuedCount} PDF rebuild(s). ${dispatchNote}`,
      });
    }

    if (action === "complete_job") {
      if (!isBotSecret(req)) {
        return NextResponse.json({ error: "Unauthorized worker request" }, { status: 401 });
      }
      const jobId = String(body?.jobId || "");
      const programId = String(body?.programId || "");
      const testId = String(body?.testId || "");
      const errorMessage = String(body?.errorMessage || "").trim();

      const existingJobs = await loadState<TxtBuildJob[]>(JOBS_KEY, []);
      await saveState(
        JOBS_KEY,
        existingJobs.filter((j) => j.jobId !== jobId)
      );

      let linkedSlug: string | undefined = undefined;
      if (!errorMessage && body?.cbtQuiz && body.cbtQuiz.slug) {
        const cbtQuiz = body.cbtQuiz;
        linkedSlug = String(cbtQuiz.slug);
        const existingQuizzes = await loadState<any[]>(SMART_QUIZZES_KEY, []);
        const nextQuizzes = [
          cbtQuiz,
          ...existingQuizzes.filter((q) => q?.slug !== linkedSlug && q?.id !== cbtQuiz.id),
        ];
        await saveState(SMART_QUIZZES_KEY, nextQuizzes);
      }

      const programs = await loadState<TestSeriesProgram[]>(PROGRAMS_KEY, []);
      const nextPrograms = programs.map((p) => {
        if (p.id !== programId) return p;
        return {
          ...p,
          updatedAt: new Date().toISOString(),
          tests: (p.tests || []).map((t) => {
            if (t.id !== testId) return t;
            if (errorMessage) {
              return {
                ...t,
                pdfBuildStatus: "error" as const,
                pdfBuildMessage: errorMessage,
              };
            }
            return {
              ...t,
              storageMode: "github" as const,
              questionPdfEnUrl: String(body?.questionPdfUrl || t.questionPdfEnUrl || ""),
              questionPdfHiUrl: undefined,
              solutionPdfHiUrl: String(body?.solutionPdfHiUrl || t.solutionPdfHiUrl || ""),
              solutionPdfEnUrl: String(body?.solutionPdfEnUrl || t.solutionPdfEnUrl || ""),
              totalQuestions: Number(body?.totalQuestions) || t.totalQuestions,
              linkedSmartQuizSlug: linkedSlug || t.linkedSmartQuizSlug,
              pdfBuildStatus: "ready" as const,
              pdfBuildMessage: `Ready: 3 Ditto PDFs (GitHub) + Live CBT (${Number(body?.totalQuestions) || 0} Qs)`,
            };
          }),
        };
      });
      const pErr = await saveState(PROGRAMS_KEY, nextPrograms);
      if (pErr) return NextResponse.json({ error: pErr }, { status: 500 });

      return NextResponse.json({ ok: true, linkedSlug });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Server error" }, { status: 500 });
  }
}
