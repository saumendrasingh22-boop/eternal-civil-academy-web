import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Download,
  PlayCircle,
} from "lucide-react";

export const revalidate = 86400;

interface DailyTestMeta {
  id: string;
  slug?: string;
  date: string;
  title: string;
  subject?: string;
  subSubject?: string;
  phase?: string;
  totalQuestions: number;
  jsonUrl: string;
  englishPdfUrl?: string;
  hindiPdfUrl?: string;
}

interface DailyQuestion {
  id: number;
  subject?: string;
  questionEn?: string;
  questionHi?: string;
  optionsEn?: { A?: string; B?: string; C?: string; D?: string };
  optionsHi?: { A?: string; B?: string; C?: string; D?: string };
  correct?: "A" | "B" | "C" | "D";
  explanationEn?: string;
  explanationHi?: string;
}

interface DailyTestPayload {
  date?: string;
  title?: string;
  questions?: DailyQuestion[];
}

const ALLOWED_HOSTS = [
  "github.com",
  "objects.githubusercontent.com",
  "raw.githubusercontent.com",
  "release-assets.githubusercontent.com",
  "eternalcivilacademy.com",
  "www.eternalcivilacademy.com",
];

function isAllowedHost(host: string): boolean {
  const h = host.toLowerCase();
  return (
    ALLOWED_HOSTS.includes(h) ||
    h.endsWith(".githubusercontent.com") ||
    h.endsWith(".supabase.co")
  );
}

function isValidTestKey(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]{2,120}$/i.test(value);
}

function getTestKey(t: DailyTestMeta): string {
  const s = String(t.slug || "").trim();
  return s || String(t.date || "").trim();
}

function formatDateLabel(iso: string): string {
  try {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return iso;
  }
}

async function fetchAllDailyTestsMeta(): Promise<DailyTestMeta[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  try {
    const supabase = createClient(url, key);
    const { data } = await supabase
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", "daily_practice_tests")
      .maybeSingle();
    const raw = Array.isArray(data?.state_value) ? (data.state_value as DailyTestMeta[]) : [];
    return raw
      .filter((t) => t && isValidTestKey(getTestKey(t)))
      .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  } catch {
    return [];
  }
}

async function fetchQuestionsPayload(jsonUrl: string): Promise<DailyQuestion[]> {
  if (!jsonUrl) return [];
  let parsed: URL;
  try {
    parsed = new URL(jsonUrl);
  } catch {
    return [];
  }
  if (parsed.protocol !== "https:" || !isAllowedHost(parsed.hostname)) {
    return [];
  }
  try {
    const res = await fetch(parsed.toString(), {
      redirect: "follow",
      next: { revalidate: 86400 },
      headers: { "User-Agent": "Mozilla/5.0 (ECA-Daily-Test-Reader)" },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as DailyTestPayload;
    return Array.isArray(data?.questions) ? data.questions : [];
  } catch {
    return [];
  }
}

export async function generateMetadata({
  params,
}: {
  params: { date: string };
}): Promise<Metadata> {
  const keyParam = decodeURIComponent(params.date || "").trim();
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com"
  ).replace(/\/$/, "");

  if (!isValidTestKey(keyParam)) {
    return {
      title: "Daily NCERT Quiz | Eternal Civil Academy",
      robots: { index: false, follow: false },
    };
  }

  const allTests = await fetchAllDailyTestsMeta();
  const meta = allTests.find((t) => getTestKey(t) === keyParam || t.date === keyParam);
  if (!meta) {
    return {
      title: "Daily NCERT Quiz Not Found | Eternal Civil Academy",
      robots: { index: false, follow: false },
    };
  }

  const testKey = getTestKey(meta);
  const dateLabel = formatDateLabel(meta.date);
  const count = meta.totalQuestions || 20;
  const subLabel = meta.subject ? ` | ${meta.subject}` : "";
  const pageTitle = `${meta.title} (${dateLabel})${subLabel} — Questions & Explanations | Eternal Civil Academy`;
  const pageDesc = `Read all ${count} ${meta.phase || "Daily NCERT"} Quiz questions for ${dateLabel} with English & Hindi options, correct answers, detailed explanations, live CBT test, and free bilingual PDF for UPSC & State PCS.`;
  const canonicalUrl = `${siteUrl}/test-series/free-ncert/${encodeURIComponent(testKey)}`;

  return {
    title: pageTitle,
    description: pageDesc,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title: pageTitle,
      description: pageDesc,
      url: canonicalUrl,
      type: "article",
      images: ["/logo.jpg"],
    },
    twitter: {
      card: "summary_large_image",
      title: pageTitle,
      description: pageDesc,
      images: ["/logo.jpg"],
    },
  };
}

const OPTION_KEYS: Array<"A" | "B" | "C" | "D"> = ["A", "B", "C", "D"];

function stripStars(text: string): string {
  return String(text || "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\n)\s*\*\s+/g, "$1• ")
    .replace(/\*/g, "");
}

function renderFormattedText(text: string): React.ReactNode {
  const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
  return lines.map((rawLine, lineIdx) => {
    const cleanedLine = rawLine.replace(/^\s*\*\s+/, "• ");
    const parts = cleanedLine.split(/(\*\*[^*]+\*\*)/g);
    return (
      <React.Fragment key={lineIdx}>
        {lineIdx > 0 && <br />}
        {parts.map((part, pIdx) => {
          if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return (
              <strong key={pIdx} className="font-extrabold text-slate-900">
                {part.slice(2, -2)}
              </strong>
            );
          }
          return <React.Fragment key={pIdx}>{part.replace(/\*/g, "")}</React.Fragment>;
        })}
      </React.Fragment>
    );
  });
}

export default async function DailyNcertSolutionsPage({
  params,
}: {
  params: { date: string };
}) {
  const keyParam = decodeURIComponent(params.date || "").trim();
  if (!isValidTestKey(keyParam)) {
    notFound();
  }

  const allTests = await fetchAllDailyTestsMeta();
  const currentIdx = allTests.findIndex((t) => getTestKey(t) === keyParam || t.date === keyParam);
  if (currentIdx === -1) {
    notFound();
  }

  const meta = allTests[currentIdx];
  const testKey = getTestKey(meta);
  const newerTest = currentIdx > 0 ? allTests[currentIdx - 1] : null;
  const olderTest = currentIdx < allTests.length - 1 ? allTests[currentIdx + 1] : null;
  const questions = await fetchQuestionsPayload(meta.jsonUrl);
  const dateLabel = formatDateLabel(meta.date);
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com"
  ).replace(/\/$/, "");

  const uniqueSubjects = Array.from(
    new Set(
      questions
        .map((q) => String(q.subject || "").trim())
        .filter(Boolean)
    )
  ).slice(0, 8);

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: questions.slice(0, 25).map((q, idx) => {
      const qText = [q.questionEn, q.questionHi].filter(Boolean).join(" / ");
      const corr = q.correct || "";
      const corrEn = corr && q.optionsEn ? q.optionsEn[corr] : "";
      const corrHi = corr && q.optionsHi ? q.optionsHi[corr] : "";
      const ansParts = [
        corr ? `Correct Answer: (${corr}) ${[corrEn, corrHi].filter(Boolean).join(" / ")}` : "",
        q.explanationEn || "",
        q.explanationHi || "",
      ].filter(Boolean);
      return {
        "@type": "Question",
        name: stripStars(`Q${idx + 1}. ${qText}`).slice(0, 500),
        acceptedAnswer: {
          "@type": "Answer",
          text: stripStars(ansParts.join("\n\n")).slice(0, 2000),
        },
      };
    }),
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: siteUrl },
      { "@type": "ListItem", position: 2, name: "Test Series", item: `${siteUrl}/test-series` },
      {
        "@type": "ListItem",
        position: 3,
        name: `${meta.title} (${dateLabel})`,
        item: `${siteUrl}/test-series/free-ncert/${encodeURIComponent(testKey)}`,
      },
    ],
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 min-h-[85vh]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbSchema).replace(/</g, "\\u003c"),
        }}
      />
      {questions.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(faqSchema).replace(/</g, "\\u003c"),
          }}
        />
      )}

      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500 mb-4"
      >
        <Link href="/" className="hover:text-[#0B1B3D] transition">
          Home
        </Link>
        <span>/</span>
        <Link href="/test-series" className="hover:text-[#0B1B3D] transition">
          Test Series
        </Link>
        <span>/</span>
        <span className="text-[#0B1B3D] font-bold">
          {meta.subject ? `${meta.subject} (${dateLabel})` : `Daily NCERT Quiz (${dateLabel})`}
        </span>
      </nav>

      <header className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm mb-6">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span className="inline-flex items-center gap-1.5 bg-blue-50 text-[#0B1B3D] text-xs font-extrabold px-3 py-1 rounded-lg">
            <Calendar className="w-3.5 h-3.5 text-[#E60000]" /> {dateLabel}
          </span>
          {meta.subject && (
            <span className="bg-[#0B1B3D] text-white text-xs font-extrabold px-3 py-1 rounded-lg">
              {meta.subSubject ? `${meta.subject} • ${meta.subSubject}` : meta.subject}
            </span>
          )}
          {meta.phase && (
            <span className="bg-amber-50 text-amber-800 border border-amber-200 text-xs font-extrabold px-3 py-1 rounded-lg">
              {meta.phase}
            </span>
          )}
          <span className="inline-flex items-center gap-1 bg-red-50 text-[#E60000] text-xs font-extrabold px-3 py-1 rounded-lg">
            <BookOpen className="w-3.5 h-3.5" /> {questions.length || meta.totalQuestions || 20} Questions &amp; Explanations
          </span>
          <span className="bg-slate-100 text-slate-700 text-xs font-bold px-3 py-1 rounded-lg">
            English &amp; हिन्दी
          </span>
        </div>

        <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B1B3D] leading-snug">
          {meta.title} — Questions &amp; Detailed Explanations
        </h1>

        <p className="text-xs sm:text-sm text-slate-600 mt-2">
          UPSC CSE &amp; State PCS Daily Live Practice Questions for {dateLabel} with bilingual options, verified answers, and detailed explanations.
        </p>

        {uniqueSubjects.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-3">
            {uniqueSubjects.map((sub) => (
              <span
                key={sub}
                className="text-[11px] font-bold bg-slate-50 border border-slate-200 text-slate-700 px-2.5 py-0.5 rounded-full"
              >
                {sub}
              </span>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2.5 mt-5 pt-4 border-t border-slate-100">
          <Link
            href={`/daily-practice-test/live-cbt?dailyTest=${encodeURIComponent(testKey)}`}
            className="inline-flex items-center justify-center gap-1.5 bg-[#0B1B3D] hover:bg-slate-800 text-white text-xs sm:text-sm font-extrabold py-2.5 px-4 rounded-xl transition"
          >
            <PlayCircle className="w-4 h-4" /> Start Live Test (CBT)
          </Link>
          {meta.englishPdfUrl && (
            <a
              href={`/api/download-pdf?url=${encodeURIComponent(meta.englishPdfUrl)}`}
              download
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-extrabold py-2.5 px-3.5 rounded-xl transition"
            >
              <Download className="w-3.5 h-3.5" /> English PDF
            </a>
          )}
          {meta.hindiPdfUrl && (
            <a
              href={`/api/download-pdf?url=${encodeURIComponent(meta.hindiPdfUrl)}`}
              download
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 bg-red-50 hover:bg-red-100 text-[#E60000] text-xs font-extrabold py-2.5 px-3.5 rounded-xl transition"
            >
              <Download className="w-3.5 h-3.5" /> Hindi PDF
            </a>
          )}
        </div>
      </header>

      {questions.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center shadow-sm">
          <p className="text-sm font-bold text-slate-700">
            Questions are currently loading from archive. You can attempt the live test or download the bilingual PDF above.
          </p>
          <Link
            href={`/daily-practice-test/live-cbt?dailyTest=${encodeURIComponent(testKey)}`}
            className="mt-4 inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-5 py-2.5 rounded-xl transition"
          >
            <PlayCircle className="w-4 h-4" /> Open Live Test
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {questions.map((q, idx) => {
            const correctKey = q.correct;
            return (
              <article
                key={q.id ?? idx}
                id={`q-${idx + 1}`}
                className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <span className="inline-flex items-center justify-center bg-[#0B1B3D] text-white text-xs font-extrabold px-2.5 py-1 rounded-lg">
                    Q{idx + 1}
                  </span>
                  {q.subject && (
                    <span className="text-[11px] font-extrabold text-[#E60000] bg-red-50 px-2.5 py-1 rounded-full">
                      {q.subject}
                    </span>
                  )}
                </div>

                {q.questionEn && (
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-relaxed whitespace-pre-line">
                    {renderFormattedText(q.questionEn)}
                  </h2>
                )}
                {q.questionHi && (
                  <p className="text-sm sm:text-base font-semibold text-slate-700 leading-relaxed whitespace-pre-line mt-2 pt-2 border-t border-slate-100">
                    {renderFormattedText(q.questionHi)}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-4">
                  {OPTION_KEYS.map((key) => {
                    const enOpt = q.optionsEn?.[key];
                    const hiOpt = q.optionsHi?.[key];
                    if (!enOpt && !hiOpt) return null;
                    const isCorrect = correctKey === key;
                    return (
                      <div
                        key={key}
                        className={`rounded-xl border p-3 text-xs sm:text-sm ${
                          isCorrect
                            ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                            : "bg-slate-50 border-slate-200 text-slate-800"
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <span
                            className={`shrink-0 inline-flex items-center justify-center w-5 h-5 rounded-md text-[11px] font-extrabold ${
                              isCorrect
                                ? "bg-emerald-600 text-white"
                                : "bg-white border border-slate-300 text-slate-700"
                            }`}
                          >
                            {key}
                          </span>
                          <div className="space-y-0.5 leading-snug">
                            {enOpt && <div className="font-semibold">{renderFormattedText(enOpt)}</div>}
                            {hiOpt && <div className="text-slate-600">{renderFormattedText(hiOpt)}</div>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {(correctKey || q.explanationEn || q.explanationHi) && (
                  <div className="mt-4 rounded-xl bg-blue-50/70 border border-blue-200/80 p-4">
                    <div className="flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-emerald-800 mb-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        Correct Answer: Option ({correctKey || "—"})
                      </span>
                    </div>
                    {q.explanationEn && (
                      <div className="text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                        {renderFormattedText(q.explanationEn)}
                      </div>
                    )}
                    {q.explanationHi && (
                      <div className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line mt-2.5 pt-2.5 border-t border-blue-200/70">
                        {renderFormattedText(q.explanationHi)}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <div className="mt-8 bg-[#0B1B3D] text-white rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold">
            Want to test your speed with Real Exam Timer &amp; Rank?
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 mt-1">
            Attempt this Daily Quiz in interactive CBT mode or explore full UPSC &amp; State PCS Test Series.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            href={`/daily-practice-test/live-cbt?dailyTest=${encodeURIComponent(testKey)}`}
            className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
          >
            <PlayCircle className="w-4 h-4" /> Start Live Test
          </Link>
          <Link
            href="/test-series"
            className="inline-flex items-center gap-1.5 bg-white text-[#0B1B3D] hover:bg-slate-100 text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
          >
            Explore Test Series →
          </Link>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        {olderTest ? (
          <Link
            href={`/test-series/free-ncert/${encodeURIComponent(getTestKey(olderTest))}`}
            className="inline-flex items-center gap-1.5 bg-white border border-slate-200 hover:border-[#0B1B3D] text-[#0B1B3D] text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Previous: {olderTest.subject || formatDateLabel(olderTest.date)}
          </Link>
        ) : (
          <span />
        )}
        {newerTest ? (
          <Link
            href={`/test-series/free-ncert/${encodeURIComponent(getTestKey(newerTest))}`}
            className="inline-flex items-center gap-1.5 bg-white border border-slate-200 hover:border-[#0B1B3D] text-[#0B1B3D] text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
          >
            Next: {newerTest.subject || formatDateLabel(newerTest.date)} <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        ) : (
          <span />
        )}
      </div>
    </div>
  );
}
