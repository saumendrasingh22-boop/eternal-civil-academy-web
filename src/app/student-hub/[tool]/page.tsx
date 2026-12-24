import React from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpen, FileText, GraduationCap, HelpCircle } from "lucide-react";
import { STUDENT_HUB_TOOLS, getToolBySlug, type StudentToolMeta } from "@/lib/studentHubCatalog";
import ToolRenderer from "@/components/student-hub/ToolRenderer";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");

interface ToolFaqItem {
  q: string;
  a: string;
}

function getToolFaqs(tool: StudentToolMeta): ToolFaqItem[] {
  const customFaqs: Record<string, ToolFaqItem[]> = {
    "cut-off-predictor": [
      {
        q: "How does Eternal Civil Academy's AI Cut-Off Predictor calculate category-wise cut-offs? (कट-ऑफ़ कैसे प्रेडिक्ट होती है?)",
        a: "It blends multi-year official commission cut-offs (General, EWS, OBC, SC, ST, Female), vacancy elasticity, expert + student paper difficulty ratings, and live student score submissions filtered through Tukey IQR outlier removal to block fake scores.",
      },
      {
        q: "Is my mobile number mandatory or shared publicly? (क्या मोबाइल नंबर ज़रूरी है?)",
        a: "No. Mobile number is completely optional and strictly private—it is never displayed publicly on the website.",
      },
      {
        q: "Which exams are supported in the Live Cut-Off Predictor?",
        a: "UPSC CSE Prelims, UPPSC PCS Prelims, UPPSC RO/ARO, BPSC CCE Prelims, MPPSC Prelims, plus any newly added Central or State exam activated by Eternal Civil Academy.",
      },
    ],
    "salary-calculator": [
      {
        q: "How is IAS, IPS & State PCS in-hand salary calculated under 7th CPC? (7th CPC सैलरी कैसे निकाली जाती है?)",
        a: "Monthly Gross Salary combines Basic Pay (Pay Level 10–18), Dearness Allowance (DA %), House Rent Allowance (HRA for X/Y/Z cities), and Transport Allowance (TA). Net In-Hand Salary is calculated after NPS (10% of Basic + DA) and standard deductions.",
      },
      {
        q: "Does this calculator work for Central Govt, UPPSC SDM, DSP, and RO/ARO posts?",
        a: "Yes. You can select IAS, IPS, SDM, DSP, RO/ARO, or any 7th Pay Commission Central/State Government Pay Level and adjust DA % and city class (X, Y, Z) to get exact monthly gross and in-hand figures.",
      },
      {
        q: "Is the Eternal Civil Academy 7th CPC Salary Calculator free to use?",
        a: "Yes, this salary calculator is 100% free with no login required, and works smoothly on both mobile and desktop.",
      },
    ],
    "pyq-trend-analyzer": [
      {
        q: "How does the UPSC & State PCS PYQ Trend Analyzer help in Prelims preparation?",
        a: "It shows year-wise (2018–2025) subject weightage across Polity, Economy, Geography, History, Environment, Science, and Current Affairs so you can focus revision time on high-yield subjects first.",
      },
      {
        q: "Which exams are covered in this PYQ Analyzer? (कौन-कौन सी परीक्षाएं शामिल हैं?)",
        a: "The analyzer covers UPSC CSE Prelims along with major State PCS exams like UPPSC PCS and BPSC Prelims subject trends.",
      },
      {
        q: "Can I pair PYQ trend analysis with daily NCERT and Current Affairs practice?",
        a: "Yes. After identifying high-weightage subjects here, you can directly practice free daily NCERT Topic Tests and Bilingual Current Affairs Quizzes on Eternal Civil Academy.",
      },
    ],
    "cut-off-calculator": [
      {
        q: "How accurate is the UPSC & State PCS Cut-Off Calculator?",
        a: "It compares your Prelims score against recent category-wise official cut-off trends (General, EWS, OBC, SC, ST) to indicate whether your score falls in the Safe, Borderline, or Needs-Improvement zone.",
      },
      {
        q: "Does it support UPPSC, BPSC, RPSC, and MPPSC Prelims cut-offs?",
        a: "Yes, you can check safe score benchmarks for UPSC CSE as well as major State PCS Prelims exams.",
      },
      {
        q: "Is registration required to check my cut-off status?",
        a: "No login or fee is required—enter your score and category to get instant results.",
      },
    ],
    "exam-marks-calculator": [
      {
        q: "How does negative marking calculation work for UPSC & State PCS Prelims?",
        a: "Enter total attempted, correct, and wrong answers along with your exam's marking scheme (such as +2 / -0.66 for 1/3rd negative marking) to get instant net marks, marks lost in negatives, and accuracy percentage.",
      },
      {
        q: "Can I also verify CSAT 33% qualifying status? (क्या CSAT क्वालीफाइंग भी चेक कर सकते हैं?)",
        a: "Yes, the calculator helps you check both GS Paper-I net score and CSAT qualifying marks in seconds.",
      },
      {
        q: "Is this Exam Marks Calculator free on mobile?",
        a: "Yes, it is completely free, lightweight, and works instantly on any phone or desktop browser.",
      },
    ],
    "age-eligibility-calculator": [
      {
        q: "How do I check my UPSC IAS or State PCS age eligibility and remaining attempts?",
        a: "Enter your Date of Birth, select your category (General, OBC, SC/ST, EWS, PwBD) and target exam year to instantly see your exact age on the official cut-off date, applicable age relaxation, and remaining attempts.",
      },
      {
        q: "Does it cover UPPSC, BPSC, and RPSC age limits as well?",
        a: "Yes, you can verify age eligibility across UPSC CSE and major State PCS examinations.",
      },
      {
        q: "Is my Date of Birth saved anywhere?",
        a: "No, all calculations run privately inside your browser with zero data stored on any server.",
      },
    ],
    "omr-sheet-generator-checker": [
      {
        q: "Can I download printable blank UPSC/PCS OMR sheets in PDF?",
        a: "Yes, you can generate and print clean 50, 100, or 150-question Eternal Civil Academy OMR sheets for offline mock test practice.",
      },
      {
        q: "How does the Digital OMR Sheet Checker calculate my score?",
        a: "Mark your bubbles digitally, enter the official answer key, and the checker computes your right answers, wrong answers, negative marking deduction, and final score automatically.",
      },
      {
        q: "Is the OMR Generator & Checker completely free?",
        a: "Yes, both the printable OMR sheet generator and the online digital checker are 100% free for all aspirants.",
      },
    ],
  };

  if (customFaqs[tool.slug]) return customFaqs[tool.slug];

  return [
    {
      q: `What is the ${tool.title} on Eternal Civil Academy? (${tool.shortTitle} क्या है?)`,
      a: `${tool.description} It is built specifically for UPSC CSE, UPPSC PCS, BPSC, and other Indian competitive exam aspirants.`,
    },
    {
      q: `How do I use ${tool.shortTitle} effectively for UPSC & State PCS preparation?`,
      a: `Open the tool above, enter your exam inputs or preferences, and review the instant analysis. For best results, combine it with our daily free NCERT Topic Quizzes and Bilingual Current Affairs.`,
    },
    {
      q: `Is ${tool.shortTitle} completely free to use on mobile and desktop?`,
      a: `Yes, all 14 utilities in the Eternal Civil Academy Student Hub are 100% free, fast-loading, and require no paid subscription.`,
    },
  ];
}

export function generateStaticParams() {
  return STUDENT_HUB_TOOLS.map((t) => ({ tool: t.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: { tool: string };
}): Promise<Metadata> {
  const tool = getToolBySlug(params.tool);
  if (!tool) return { title: "Student Hub | ETERNAL CIVIL ACADEMY" };

  const url = `${siteUrl}/student-hub/${tool.slug}`;
  const ogImage = `${siteUrl}/logo.jpg`;

  return {
    title: tool.seoTitle,
    description: tool.seoDescription,
    keywords: tool.keywords,
    alternates: { canonical: url },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    openGraph: {
      type: "website",
      url,
      title: tool.seoTitle,
      description: tool.seoDescription,
      siteName: "ETERNAL CIVIL ACADEMY",
      images: [{ url: ogImage, alt: tool.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: tool.seoTitle,
      description: tool.seoDescription,
      images: [ogImage],
    },
  };
}

export default function StudentToolDetailPage({ params }: { params: { tool: string } }) {
  const tool = getToolBySlug(params.tool);
  if (!tool) notFound();

  const toolUrl = `${siteUrl}/student-hub/${tool.slug}`;
  const relatedTools = STUDENT_HUB_TOOLS.filter((t) => t.slug !== tool.slug).slice(0, 4);
  const faqs = getToolFaqs(tool);

  const webAppSchema = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: tool.title,
    description: tool.seoDescription,
    applicationCategory: "EducationalApplication",
    operatingSystem: "Any",
    inLanguage: ["en", "hi"],
    featureList: tool.keywords.join(", "),
    offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
    publisher: { "@type": "Organization", name: "ETERNAL CIVIL ACADEMY", url: siteUrl },
    url: toolUrl,
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: siteUrl },
      { "@type": "ListItem", position: 2, name: "Student Hub", item: `${siteUrl}/student-hub` },
      { "@type": "ListItem", position: 3, name: tool.shortTitle, item: toolUrl },
    ],
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(webAppSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />

      <Link
        href="/student-hub"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1B3D] hover:text-[#E60000] mb-4"
      >
        <ArrowLeft className="w-4 h-4" /> Back to Student Hub (All {STUDENT_HUB_TOOLS.length} Tools)
      </Link>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 text-xs mb-2">
          <span className="bg-[#E60000] text-white font-extrabold px-2.5 py-0.5 rounded uppercase">
            {tool.badge}
          </span>
          <span className="bg-slate-100 text-[#0B1B3D] font-bold px-2.5 py-0.5 rounded">
            {tool.category}
          </span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0B1B3D]">{tool.title}</h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1 mb-6">{tool.description}</p>

        <ToolRenderer slug={tool.slug} />
      </div>

      {/* Bilingual Guide & FAQs (Matches FAQPage JSON-LD for Google Rich Results) */}
      <section className="mt-8 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <HelpCircle className="w-4 h-4 text-[#E60000] shrink-0" />
          <h2 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
            {tool.shortTitle} — FAQs &amp; Quick Guide (सामान्य प्रश्न)
          </h2>
        </div>

        <div className="space-y-3">
          {faqs.map((item, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 sm:p-4"
            >
              <h3 className="text-xs sm:text-sm font-extrabold text-[#0B1B3D]">
                {idx + 1}. {item.q}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Internal SEO Cross-Link Strip: Daily Practice & Study Resources */}
      <section className="mt-6 bg-slate-50 rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h2 className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] uppercase tracking-wider mb-3">
          Continue Your UPSC &amp; State PCS Preparation (दैनिक अभ्यास)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Link
            href="/daily-practice-test"
            className="p-3.5 rounded-xl bg-white border border-slate-200 hover:border-[#E60000] transition flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <BookOpen className="w-4 h-4 text-[#E60000] shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0B1B3D] truncate">Free Daily NCERT &amp; CA Quiz</p>
                <p className="text-[11px] text-slate-500 truncate">Topic-wise bilingual CBT practice</p>
              </div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-[#E60000] shrink-0" />
          </Link>

          <Link
            href="/daily-current-affairs-pdf"
            className="p-3.5 rounded-xl bg-white border border-slate-200 hover:border-[#E60000] transition flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-4 h-4 text-[#E60000] shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0B1B3D] truncate">Daily Current Affairs PDF</p>
                <p className="text-[11px] text-slate-500 truncate">Free Hindi &amp; English magazine</p>
              </div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-[#E60000] shrink-0" />
          </Link>

          <Link
            href="/test-series"
            className="p-3.5 rounded-xl bg-white border border-slate-200 hover:border-[#E60000] transition flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <GraduationCap className="w-4 h-4 text-[#E60000] shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[#0B1B3D] truncate">UPSC &amp; UPPSC Test Series</p>
                <p className="text-[11px] text-slate-500 truncate">Full-length mocks &amp; rank analysis</p>
              </div>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-[#E60000] shrink-0" />
          </Link>
        </div>
      </section>

      {/* Internal SEO Linking: More Free Student Tools */}
      <div className="mt-6 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <h2 className="text-sm font-extrabold text-[#0B1B3D] uppercase tracking-wider mb-3">
          More Free Tools in Student Hub
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {relatedTools.map((rt) => (
            <Link
              key={rt.slug}
              href={`/student-hub/${rt.slug}`}
              className="p-3 rounded-xl border border-slate-200 hover:border-[#E60000] hover:bg-red-50/30 transition flex items-center justify-between gap-2 text-xs font-extrabold text-[#0B1B3D]"
            >
              <span>{rt.shortTitle}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#E60000] shrink-0" />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
