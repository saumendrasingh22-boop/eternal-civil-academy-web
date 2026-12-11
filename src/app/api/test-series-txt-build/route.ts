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
  hasFiveOptions?: boolean;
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
    negativeMarks?: number;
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
        note: "GitHub Actions triggered instantly! 3 Ditto PDFs + Live CBT will be ready in ~60-90 seconds.",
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
          negativeMarks: meta.negativeMarks !== undefined ? Number(meta.negativeMarks) : undefined,
          priceInr: Number(meta.priceInr) || 0,
        },
        createdAt: new Date().toISOString(),
      };

      const existingJobs = await loadState<TxtBuildJob[]>(JOBS_KEY, []);
      const nextJobs = [
        newJob,
        ...existingJobs.filter((j) => !(j.programId === programId && j.testId === testId)),
      ].slice(0, 15);
      const jErr = await saveState(JOBS_KEY, nextJobs);
      if (jErr) return NextResponse.json({ error: jErr }, { status: 500 });

      // Update test status in test_series_programs_v1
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

      const existingQuizzes = await loadState<any[]>(SMART_QUIZZES_KEY, []);
      const foundQuiz = existingQuizzes.find((q) => q?.slug === slug);
      if (!foundQuiz || !Array.isArray(foundQuiz.questions) || foundQuiz.questions.length === 0) {
        return NextResponse.json({ error: "Saved questions not found for this test. Please upload .txt files." }, { status: 404 });
      }

      const jobId = `ditto-reb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const meta = body?.meta || {};
      const seriesTitle = String(meta.series_title || "ETERNAL CIVIL ACADEMY TEST SERIES").trim();
      const isBpsc = /bpsc/i.test(seriesTitle) || /bpsc/i.test(String(meta.code || ""));

      const newJob: TxtBuildJob = {
        jobId,
        programId,
        testId,
        isDemoFree: Boolean(body?.isDemoFree),
        englishTxt: "",
        hindiTxt: "",
        cbtQuestions: foundQuiz.questions,
        hasFiveOptions: isBpsc,
        meta: {
          code: String(meta.code || "ECA-TEST").trim(),
          series_title: seriesTitle,
          subject: String(meta.subject || meta.titleEn || "General Studies").trim(),
          titleEn: String(meta.titleEn || meta.subject || "Test").trim(),
          titleHi: String(meta.titleEn || meta.subject || "Test").trim(),
          series: String(meta.series || "A").trim(),
          time: String(meta.time || "2 Hours").trim(),
          marks: String(meta.marks || String(foundQuiz.questions.length)).trim(),
          durationMinutes: Number(meta.durationMinutes) || 120,
          negativeMarks: meta.negativeMarks !== undefined ? Number(meta.negativeMarks) : undefined,
          priceInr: Number(meta.priceInr) || 0,
        },
        createdAt: new Date().toISOString(),
      };

      const existingJobs = await loadState<TxtBuildJob[]>(JOBS_KEY, []);
      const nextJobs = [
        newJob,
        ...existingJobs.filter((j) => !(j.programId === programId && j.testId === testId)),
      ].slice(0, 15);
      const jErr = await saveState(JOBS_KEY, nextJobs);
      if (jErr) return NextResponse.json({ error: jErr }, { status: 500 });

      const programs = await loadState<TestSeriesProgram[]>(PROGRAMS_KEY, []);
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
                      pdfBuildStatus: "queued" as const,
                      pdfBuildJobId: jobId,
                      pdfBuildMessage: "Rebuilding 3 Ditto PDFs with updated Title / Subject / Code / Marks...",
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

    if (action === "complete_job") {
      if (!isBotSecret(req)) {
        return NextResponse.json({ error: "Unauthorized worker request" }, { status: 401 });
      }
      const jobId = String(body?.jobId || "");
      const programId = String(body?.programId || "");
      const testId = String(body?.testId || "");
      const errorMessage = String(body?.errorMessage || "").trim();

      // Remove completed job from queue so raw .txt doesn't occupy DB space
      const existingJobs = await loadState<TxtBuildJob[]>(JOBS_KEY, []);
      await saveState(
        JOBS_KEY,
        existingJobs.filter((j) => j.jobId !== jobId)
      );

      // Save Live CBT quiz if provided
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

      // Update Test Series Program entry with the 3 GitHub Release PDF URLs + CBT link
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
