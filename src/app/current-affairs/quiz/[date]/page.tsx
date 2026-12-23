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
  FileText,
  PlayCircle,
} from "lucide-react";

export const revalidate = 86400;

interface DailyCaQuizMeta {
  id: string;
  date: string;
  title: string;
  totalQuestions?: number;
  jsonUrl: string;
  englishPdfUrl?: string;
  hindiPdfUrl?: string;
}

interface DailyCaQuestion {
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

interface DailyCaPayload {
  date?: string;
  title?: string;
  questions?: DailyCaQuestion[];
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

function isValidDateSlug(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function formatDateLabel(iso: string): string {
  try {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return iso;
  }
}

function stripStars(text: string): string {
  return String(text || "").replace(/\*\*([^*]+?)\*\*/g, "$1").replace(/\*\*/g, "").trim();
}

function renderFormattedText(text: string): React.ReactNode {
  const s = String(text || "");
  if (!s) return null;
  const parts = s.split(/(\*\*[^*]+?\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[#0B1B3D]">
          {part.slice(2, -2).replace(/\*\*/g, "")}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part.replace(/\*\*/g, "")}</React.Fragment>;
  });
}

async function fetchAllCaQuizzesMeta(): Promise<DailyCaQuizMeta[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  try {
    const supabase = createClient(url, key);
    const { data } = await supabase
      .from("site_cms_state")
      .select("state_value")
      .eq("state_key", "daily_ca_quizzes")
      .maybeSingle();
    const arr = Array.isArray(data?.state_value) ? (data.state_value as DailyCaQuizMeta[]) : [];
    return arr
      .filter((t) => t && isValidDateSlug(String(t.date || "")))
      .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  } catch {
    return [];
  }
}

async function fetchCaQuizPayload(jsonUrl: string): Promise<DailyCaPayload | null> {
  if (!jsonUrl) return null;
  try {
    const parsed = new URL(jsonUrl);
    if (parsed.protocol !== "https:" || !isAllowedHost(parsed.hostname)) return null;
    const res = await fetch(jsonUrl, { next: { revalidate: 86400 } });
    if (!res.ok) return null;
    const data = (await res.json()) as DailyCaPayload;
    if (!data || !Array.isArray(data.questions)) return null;
    return data;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: { date: string };
}): Promise<Metadata> {
  const dateParam = decodeURIComponent(String(params.date || "")).trim();
  if (!isValidDateSlug(dateParam)) {
    return { title: "Daily Current Affairs Quiz | Eternal Civil Academy" };
  }
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");
  const all = await fetchAllCaQuizzesMeta();
  const meta = all.find((t) => t.date === dateParam);
  const label = formatDateLabel(dateParam);
  const count = meta?.totalQuestions || 10;
  const title = `Current Affairs Quiz ${label} (${count} UPSC & PCS MCQs with Solutions) | Eternal Civil Academy`;
  const description = `Practice ${count} daily bilingual (English & Hindi) Current Affairs MCQs for ${label} with detailed explanations and free PDF download for UPSC, UPPCS, BPSC & State PCS Prelims.`;
  const canonical = `${siteUrl}/current-affairs/quiz/${dateParam}`;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      type: "article",
    },
  };
}

export default async function DailyCaQuizSeoPage({
  params,
}: {
  params: { date: string };
}) {
  const dateParam = decodeURIComponent(String(params.date || "")).trim();
  if (!isValidDateSlug(dateParam)) {
    notFound();
  }

  const all = await fetchAllCaQuizzesMeta();
  const idx = all.findIndex((t) => t.date === dateParam);
  if (idx === -1) {
    notFound();
  }

  const meta = all[idx];
  const newerQuiz = idx > 0 ? all[idx - 1] : null;
  const olderQuiz = idx < all.length - 1 ? all[idx + 1] : null;
  const payload = await fetchCaQuizPayload(meta.jsonUrl);
  const questions = Array.isArray(payload?.questions) ? payload.questions : [];

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");
  const label = formatDateLabel(meta.date);
  const canonicalUrl = `${siteUrl}/current-affairs/quiz/${meta.date}`;

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: questions.slice(0, 10).map((q, qIdx) => {
      const qText = stripStars(q.questionEn || q.questionHi || `Question ${qIdx + 1}`);
      const ansKey = q.correct || "A";
      const ansText = stripStars(
        (q.optionsEn && q.optionsEn[ansKey]) || (q.optionsHi && q.optionsHi[ansKey]) || ""
      );
      const expText = stripStars(q.explanationEn || q.explanationHi || "");
      return {
        "@type": "Question",
        name: `Q${qIdx + 1}. ${qText}`,
        acceptedAnswer: {
          "@type": "Answer",
          text: `Correct Answer: (${ansKey}) ${ansText}. ${expText}`.trim(),
        },
      };
    }),
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: siteUrl },
      { "@type": "ListItem", position: 2, name: "Current Affairs", item: `${siteUrl}/current-affairs` },
      { "@type": "ListItem", position: 3, name: `CA Quiz — ${label}`, item: canonicalUrl },
    ],
  };

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      {questions.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
        />
      )}

      <div className="mb-5">
        <Link
          href="/current-affairs"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1B3D] hover:text-[#E60000]"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Daily Current Affairs
        </Link>
      </div>

      <header className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 shadow-xs mb-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold mb-2.5">
          <span className="inline-flex items-center gap-1 bg-red-50 text-[#E60000] px-2.5 py-1 rounded-full">
            <Calendar className="w-3.5 h-3.5" /> {label}
          </span>
          <span className="bg-blue-50 text-[#0B1B3D] px-2.5 py-1 rounded-full">
            {questions.length || meta.totalQuestions || 10} Bilingual MCQs (English &amp; हिन्दी)
          </span>
        </div>

        <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B1B3D] leading-snug">
          {meta.title || `Daily Current Affairs Quiz — ${label}`}
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed">
          Complete UPSC, UPPCS, BPSC &amp; RO/ARO Prelims Current Affairs MCQs with verified answers and detailed bilingual explanations.
        </p>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 bg-[#E60000] hover:bg-red-700 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
          >
            <PlayCircle className="w-4 h-4" /> Attempt Live CA Quiz
          </Link>
          {meta.englishPdfUrl && (
            <a
              href={meta.englishPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-bold px-3.5 py-2.5 rounded-xl transition"
            >
              <Download className="w-3.5 h-3.5" /> English PDF
            </a>
          )}
          {meta.hindiPdfUrl && (
            <a
              href={meta.hindiPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-bold px-3.5 py-2.5 rounded-xl transition"
            >
              <Download className="w-3.5 h-3.5" /> Hindi PDF
            </a>
          )}
          <Link
            href="/daily-current-affairs-pdf"
            className="inline-flex items-center gap-1.5 border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold px-3.5 py-2.5 rounded-xl transition"
          >
            <FileText className="w-3.5 h-3.5 text-[#E60000]" /> Daily CA Notes PDF
          </Link>
        </div>
      </header>

      {questions.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-600">
          Questions for this date are temporarily unavailable. Please try{" "}
          <Link href="/current-affairs" className="text-[#E60000] font-bold underline">
            Daily Current Affairs
          </Link>
          .
        </div>
      ) : (
        <section className="space-y-5">
          {questions.map((q, qIdx) => {
            const ans = q.correct || "A";
            return (
              <article
                key={q.id || qIdx}
                className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold bg-[#0B1B3D] text-white px-2.5 py-1 rounded-lg">
                    Q.{qIdx + 1}
                  </span>
                  {q.subject && (
                    <span className="text-[11px] font-bold bg-slate-100 text-slate-700 px-2.5 py-1 rounded-full">
                      {q.subject}
                    </span>
                  )}
                </div>

                {q.questionEn && (
                  <div className="text-sm sm:text-base font-normal text-slate-900 leading-relaxed whitespace-pre-line">
                    {renderFormattedText(q.questionEn)}
                  </div>
                )}
                {q.questionHi && (
                  <div className="text-sm sm:text-base font-normal text-slate-800 leading-relaxed whitespace-pre-line border-t border-slate-100 pt-2.5">
                    {renderFormattedText(q.questionHi)}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(["A", "B", "C", "D"] as const).map((opt) => {
                    const isCorrect = opt === ans;
                    const enOpt = q.optionsEn?.[opt] || "";
                    const hiOpt = q.optionsHi?.[opt] || "";
                    return (
                      <div
                        key={opt}
                        className={`rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
                          isCorrect
                            ? "bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold"
                            : "bg-slate-50/70 border-slate-200 text-slate-700"
                        }`}
                      >
                        <span className="font-extrabold mr-1.5">({opt})</span>
                        <span>{enOpt}</span>
                        {hiOpt && hiOpt !== enOpt && (
                          <span className="block text-slate-600 mt-0.5 pl-6">{hiOpt}</span>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Correct Answer: ({ans})
                  </div>
                  {q.explanationEn && (
                    <p className="text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                      {renderFormattedText(q.explanationEn)}
                    </p>
                  )}
                  {q.explanationHi && (
                    <p className="text-xs sm:text-sm text-slate-800 leading-relaxed whitespace-pre-line border-t border-amber-200/70 pt-2">
                      {renderFormattedText(q.explanationHi)}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Cross-linking to Previous / Next Day CA Quiz + Free NCERT Quiz */}
      <nav className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
        {olderQuiz ? (
          <Link
            href={`/current-affairs/quiz/${olderQuiz.date}`}
            className="bg-white hover:border-[#0B1B3D] border border-slate-200 rounded-xl p-4 flex items-center gap-3 transition"
          >
            <ArrowLeft className="w-4 h-4 text-[#0B1B3D] shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-slate-500 uppercase">Previous Day CA Quiz</div>
              <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate">
                {formatDateLabel(olderQuiz.date)}
              </div>
            </div>
          </Link>
        ) : (
          <div />
        )}
        {newerQuiz ? (
          <Link
            href={`/current-affairs/quiz/${newerQuiz.date}`}
            className="bg-white hover:border-[#0B1B3D] border border-slate-200 rounded-xl p-4 flex items-center justify-end gap-3 text-right transition"
          >
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-slate-500 uppercase">Next Day CA Quiz</div>
              <div className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] truncate">
                {formatDateLabel(newerQuiz.date)}
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[#0B1B3D] shrink-0" />
          </Link>
        ) : (
          <Link
            href="/daily-practice-test"
            className="bg-[#0B1B3D] hover:bg-[#142c5c] text-white rounded-xl p-4 flex items-center justify-end gap-3 text-right transition"
          >
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-slate-300 uppercase">Keep Practicing</div>
              <div className="text-xs sm:text-sm font-extrabold truncate inline-flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5" /> Free Daily NCERT Quiz
              </div>
            </div>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </Link>
        )}
      </nav>
    </main>
  );
}
