import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { SmartQuizItem } from "@/lib/smartQuizzesTypes";
import { loadAllMergedQuizzes, loadQuizBySlug, saveSingleQuiz, quizItemKey } from "@/lib/smartQuizStore";
import type { BilingualCbtQuestion } from "@/lib/siteData";

export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";
export const preferredRegion = "bom1";

const STATE_KEY = "smart_quizzes_v1";
const QUIZ_META_INDEX_KEY = "smart_quizzes_meta_index_v1";
const QUIZ_CACHE_TTL_MS = 3 * 60 * 1000; // 3-minute warm server cache per quiz slug
const QUIZ_META_LIST_TTL_MS = 10 * 60 * 1000; // 10-minute warm server cache for lightweight metadata index
const _quizSlugCache = new Map<string, { expiresAt: number; quiz: SmartQuizItem }>();
let _quizMetaListCache: { expiresAt: number; list: any[] } | null = null;

const META_LIST_CDN_HEADERS = {
  "Cache-Control": "public, max-age=120, s-maxage=900, stale-while-revalidate=7200",
  "CDN-Cache-Control": "public, s-maxage=900, stale-while-revalidate=7200",
  "Vercel-CDN-Cache-Control": "public, s-maxage=900, stale-while-revalidate=7200",
};

function toMetaOnly(q: any) {
  return {
    ...q,
    questionCount: Array.isArray(q?.questions) ? q.questions.length : Number(q?.questionCount || 0),
    questions: [],
  };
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
    if (error || !data?.user?.email) return false;
    return true;
  } catch {
    return false;
  }
}

async function loadAllQuizzes(): Promise<SmartQuizItem[]> {
  const sb = getSupabaseAdmin();
  if (!sb) return [];
  const { data } = await sb
    .from("site_cms_state")
    .select("state_value")
    .eq("state_key", STATE_KEY)
    .maybeSingle();
  return Array.isArray(data?.state_value) ? (data.state_value as SmartQuizItem[]) : [];
}

async function saveAllQuizzes(items: SmartQuizItem[]): Promise<string | null> {
  const sb = getSupabaseAdmin();
  if (!sb) return "Supabase not configured";
  const { error } = await sb.from("site_cms_state").upsert(
    { state_key: STATE_KEY, state_value: items, updated_at: new Date().toISOString() },
    { onConflict: "state_key" }
  );
  return error ? error.message : null;
}

async function callLlmJson(prompt: string): Promise<any | null> {
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (geminiKey) {
    for (const model of ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash", "gemini-flash-latest"]) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
            }),
          }
        );
        if (res.ok) {
          const data = await res.json();
          const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
          if (txt) return JSON.parse(txt.replace(/^```json\s*|\s*```$/g, "").trim());
        }
      } catch {}
    }
  }

  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  if (groqKey) {
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${groqKey}`,
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          temperature: 0.1,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: "You are an expert UPSC/UPPSC bilingual translator. Always return strict valid JSON." },
            { role: "user", content: prompt },
          ],
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const txt = data?.choices?.[0]?.message?.content || "";
        if (txt) return JSON.parse(txt);
      }
    } catch {}
  }

  return null;
}


async function triggerSmartQuizPdfWorkflow(quizSlug: string): Promise<boolean> {
  const ghToken = (process.env.GITHUB_PAT || process.env.GITHUB_TOKEN || "").trim();
  const repo = (process.env.GITHUB_REPO || "saumendrasingh22-boop/eternal-civil-academy-web").trim();
  if (!ghToken) return false;
  try {
    const res = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/smart-quiz-pdf.yml/dispatches`,
      {
        method: "POST",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${ghToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ref: "main", inputs: { quiz_slug: quizSlug || "" } }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const target = searchParams.get("target");
    const slug = searchParams.get("slug");
    const sb = getSupabaseAdmin();
    if (slug) {
      const cleanSlug = slug.trim().toLowerCase();
      const bypassCache = Boolean(searchParams.get("_t"));
      const limitParam = Math.max(0, Math.min(500, Number(searchParams.get("limit") || 0) || 0));
      const liteMode = searchParams.get("lite") === "1";

      const shapeQuizPayload = (quizObj: any) => {
        if (!quizObj || typeof quizObj !== "object") return quizObj;
        const allQs = Array.isArray(quizObj.questions) ? quizObj.questions : [];
        if (limitParam > 0 && allQs.length > limitParam) {
          const headQs = allQs.slice(0, limitParam).map((q: any) =>
            liteMode ? { ...q, explanationEn: "", explanationHi: "" } : q
          );
          return {
            ...quizObj,
            questions: headQs,
            totalQuestions: allQs.length,
            isPartial: true,
          };
        }
        return {
          ...quizObj,
          totalQuestions: allQs.length,
          isPartial: false,
        };
      };

      if (!bypassCache) {
        const hit = _quizSlugCache.get(cleanSlug);
        if (hit && hit.expiresAt > Date.now()) {
          return NextResponse.json(
            { quiz: shapeQuizPayload(hit.quiz) },
            { headers: {
  "Cache-Control": "public, max-age=60, s-maxage=600, stale-while-revalidate=86400",
  "CDN-Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400",
  "Vercel-CDN-Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400"
} }
          );
        }
      }
      const found = sb ? await loadQuizBySlug(sb, slug) : null;
      if (found) {
        _quizSlugCache.set(cleanSlug, { expiresAt: Date.now() + QUIZ_CACHE_TTL_MS, quiz: found });
      }
      return NextResponse.json(
        { quiz: shapeQuizPayload(found) },
        {
          headers:
            bypassCache || !found
              ? { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" }
              : {
  "Cache-Control": "public, max-age=60, s-maxage=600, stale-while-revalidate=86400",
  "CDN-Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400",
  "Vercel-CDN-Cache-Control": "public, s-maxage=600, stale-while-revalidate=86400"
},
        }
      );
    }

    const includeFull = searchParams.get("full") === "1" || searchParams.get("includeQuestions") === "1";
    const bypassCache = Boolean(searchParams.get("_t"));

    // Fast 0-egress path for public listing (SmartQuizzesFeed): uses RAM + tiny ~5KB metadata index + Edge CDN
    if (!includeFull && !bypassCache) {
      if (_quizMetaListCache && _quizMetaListCache.expiresAt > Date.now()) {
        const list = target
          ? _quizMetaListCache.list.filter((q) => q.targetSection === target)
          : _quizMetaListCache.list;
        return NextResponse.json({ quizzes: list }, { headers: META_LIST_CDN_HEADERS });
      }

      if (sb) {
        try {
          const { data: idxRow } = await sb
            .from("site_cms_state")
            .select("state_value")
            .eq("state_key", QUIZ_META_INDEX_KEY)
            .maybeSingle();
          if (Array.isArray(idxRow?.state_value)) {
            _quizMetaListCache = {
              expiresAt: Date.now() + QUIZ_META_LIST_TTL_MS,
              list: idxRow.state_value,
            };
            const list = target
              ? idxRow.state_value.filter((q: any) => q.targetSection === target)
              : idxRow.state_value;
            return NextResponse.json({ quizzes: list }, { headers: META_LIST_CDN_HEADERS });
          }
        } catch {}
      }
    }

    const all = sb ? await loadAllMergedQuizzes(sb) : [];
    const metaList = all.map(toMetaOnly);
    _quizMetaListCache = {
      expiresAt: Date.now() + QUIZ_META_LIST_TTL_MS,
      list: metaList,
    };

    // Persist tiny ~5KB metadata index in background so future cold starts never download 10+ MB quiz bodies
    if (sb) {
      void sb
        .from("site_cms_state")
        .upsert(
          {
            state_key: QUIZ_META_INDEX_KEY,
            state_value: metaList,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "state_key" }
        )
        .then(() => {}, () => {});
    }

    const filtered = target ? (includeFull ? all : metaList).filter((q) => q.targetSection === target) : includeFull ? all : metaList;
    return NextResponse.json(
      { quizzes: filtered },
      {
        headers:
          includeFull || bypassCache
            ? { "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0" }
            : META_LIST_CDN_HEADERS,
      }
    );
  } catch (err: any) {
    return NextResponse.json({ quizzes: [], error: err?.message || "Failed to load" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  _quizSlugCache.clear();
  _quizMetaListCache = null;
  try {
    const sbClear = getSupabaseAdmin();
    if (sbClear) {
      void sbClear.from("site_cms_state").delete().eq("state_key", QUIZ_META_INDEX_KEY).then(() => {}, () => {});
    }
  } catch {}
  const authorized = await verifyAdminRequest(req);
  if (!authorized) {
    return NextResponse.json({ ok: false, error: "Admin login required" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const action = String(body?.action || "");

    if (action === "translate") {
      const sourceLang: "hi" | "en" = body?.sourceLang === "en" ? "en" : "hi";
      const targetLang = sourceLang === "hi" ? "English" : "pure standard Devanagari Hindi (UPSC/UPPSC exam style, zero Urdu/Arabic script)";
      const batch: BilingualCbtQuestion[] = Array.isArray(body?.questions) ? body.questions : [];
      const titleText = String(body?.title || "").trim();

      const payload = batch.map((q) => ({
        id: q.id,
        question: sourceLang === "hi" ? q.questionHi : q.questionEn,
        options: sourceLang === "hi" ? q.optionsHi : q.optionsEn,
        explanation: sourceLang === "hi" ? q.explanationHi : q.explanationEn,
      }));

      const prompt = `Translate the following UPSC/State PCS quiz items accurately into ${targetLang}.
Preserve exact numbering, line breaks (\\n), dates, figures, proper nouns, and ★ [PYQ] tags.
Return STRICT JSON of shape:
{
  "translatedTitle": "...",
  "items": [
    { "id": 1, "question": "...", "options": { "A": "...", "B": "...", "C": "...", "D": "..." }, "explanation": "..." }
  ]
}
Title to translate: ${JSON.stringify(titleText)}
Items: ${JSON.stringify(payload)}`;

      const translated = await callLlmJson(prompt);
      if (!translated || !Array.isArray(translated.items)) {
        return NextResponse.json({ ok: false, error: "Translation service busy, keeping original text as fallback", items: batch });
      }

      const byId = new Map<number, any>();
      for (const it of translated.items) byId.set(Number(it.id), it);

      const merged = batch.map((q) => {
        const tr = byId.get(q.id);
        if (!tr) return q;
        if (sourceLang === "hi") {
          return {
            ...q,
            questionEn: String(tr.question || q.questionEn),
            optionsEn: {
              A: String(tr.options?.A || q.optionsEn.A),
              B: String(tr.options?.B || q.optionsEn.B),
              C: String(tr.options?.C || q.optionsEn.C),
              D: String(tr.options?.D || q.optionsEn.D),
              ...(q.optionsHi?.E || q.optionsEn?.E
                ? { E: String(tr.options?.E || q.optionsEn?.E || q.optionsHi?.E || "Not Attempted") }
                : {}),
            },
            explanationEn: String(tr.explanation || q.explanationEn),
          };
        }
        return {
          ...q,
          questionHi: String(tr.question || q.questionHi),
          optionsHi: {
            A: String(tr.options?.A || q.optionsHi.A),
            B: String(tr.options?.B || q.optionsHi.B),
            C: String(tr.options?.C || q.optionsHi.C),
            D: String(tr.options?.D || q.optionsHi.D),
            ...(q.optionsEn?.E || q.optionsHi?.E
              ? { E: String(tr.options?.E || q.optionsHi?.E || q.optionsEn?.E || "प्रयास नहीं किया") }
              : {}),
          },
          explanationHi: String(tr.explanation || q.explanationHi),
        };
      });

      return NextResponse.json({
        ok: true,
        translatedTitle: String(translated.translatedTitle || titleText),
        items: merged,
      });
    }

    if (action === "save") {
      const quiz = body?.quiz as SmartQuizItem;
      if (!quiz || !quiz.id || !Array.isArray(quiz.questions) || quiz.questions.length === 0) {
        return NextResponse.json({ ok: false, error: "Invalid quiz payload" }, { status: 400 });
      }
      const sb = getSupabaseAdmin();
      if (!sb) return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 500 });
      const err = await saveSingleQuiz(sb, quiz);
      if (err) return NextResponse.json({ ok: false, error: err }, { status: 500 });
      const pdfTriggered = await triggerSmartQuizPdfWorkflow(quiz.slug);
      return NextResponse.json({ ok: true, quiz, pdfTriggered });
    }

    if (action === "rebuild_pdfs") {
      const slug = String(body?.slug || "");
      const ok = await triggerSmartQuizPdfWorkflow(slug);
      return NextResponse.json({ ok, triggered: ok });
    }

    if (action === "sync_bilingual_pdfs") {
      const slug = String(body?.slug || "").trim();
      if (!slug) return NextResponse.json({ error: "Missing slug" }, { status: 400 });
      const sb = getSupabaseAdmin();
      if (!sb) return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
      const cur = await loadQuizBySlug(sb, slug);
      if (!cur) return NextResponse.json({ error: "Quiz not found" }, { status: 404 });
      const updatedQuiz = {
        ...cur,
        titleEn: typeof body?.titleEn === "string" && body.titleEn.trim() ? body.titleEn.trim() : cur.titleEn,
        titleHi: typeof body?.titleHi === "string" && body.titleHi.trim() ? body.titleHi.trim() : cur.titleHi,
        questions: Array.isArray(body?.questions) && body.questions.length ? body.questions : cur.questions,
        pdfUrls: body?.pdfUrls && typeof body.pdfUrls === "object" ? body.pdfUrls : cur.pdfUrls,
      };
      const err = await saveSingleQuiz(sb, updatedQuiz);
      if (err) return NextResponse.json({ error: err }, { status: 500 });
      return NextResponse.json({ ok: true, slug });
    }

    if (action === "delete") {
      const id = String(body?.id || "");
      const slugToDel = String(body?.slug || "").trim();
      const sb = getSupabaseAdmin();
      if (sb && slugToDel) {
        await sb.from("site_cms_state").delete().eq("state_key", quizItemKey(slugToDel));
      }
      const existing = await loadAllQuizzes();
      const target = existing.find((x) => x.id === id);
      if (sb && target?.slug) {
        await sb.from("site_cms_state").delete().eq("state_key", quizItemKey(target.slug));
      }
      const next = existing.filter((x) => x.id !== id);
      if (next.length !== existing.length) {
        const err = await saveAllQuizzes(next);
        if (err) return NextResponse.json({ ok: false, error: err }, { status: 500 });
      }
      return NextResponse.json({ ok: true, total: next.length });
    }

    return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || "Server error" }, { status: 500 });
  }
}
