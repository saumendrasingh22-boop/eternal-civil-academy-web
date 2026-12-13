"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import HomeNcertQuizCard from "@/components/HomeNcertQuizCard";
import HomeCaQuizCard from "@/components/HomeCaQuizCard";
import {
  Newspaper,
  FileCheck2,
  BookOpen,
  History,
  MapPin,
  BookMarked,
  Landmark,
  Award,
  PenTool,
  ListChecks,
  GraduationCap,
  Calendar,
  ArrowRight,
  ChevronRight,
  FileDown,
  Lock,
  Play,
} from "lucide-react";
import { PREMIUM_BOOK_COVERS } from "@/lib/siteData";
import { loadBatches, DEFAULT_BATCHES, BatchItem } from "@/lib/batchesStore";
import { loadNoCodeCms, DEFAULT_NOCODE_CMS, DEFAULT_TEST_SERIES_EXAM_TABS, NoCodeCmsState } from "@/lib/noCodeCmsStore";
import type { TestSeriesProgram } from "@/lib/testSeriesProgramsTypes";
import DualPdfButton from "@/components/DualPdfButton";
import ExamCountdownBar from "@/components/ExamCountdownBar";

export default function HomePage() {
  const [liveCa, setLiveCa] = useState<any[]>([]);
  const [caLang] = useState<"en" | "hi">("hi");
  const [testSeriesPrograms, setTestSeriesPrograms] = useState<TestSeriesProgram[]>([]);
  const [testSeriesLoading, setTestSeriesLoading] = useState(true);
  const [selectedExamTag, setSelectedExamTag] = useState<string>("ALL");
  const [liveFlowIdx, setLiveFlowIdx] = useState(0);
  const [heroGraphicIdx, setHeroGraphicIdx] = useState(0);

  const heroGraphics = useMemo(
    () => [
      {
        src: "/hero/aspirant-circle.webp",
        alt: "UPSC & State PCS Aspirant",
        kicker: "START YOUR PREPARATION",
        tagline:
          "Start your UPSC & State PCS preparation with Eternal Civil Academy — structured daily practice, NCERT mastery, and trusted exam guidance under one roof.",
        caption: "Start Your Preparation",
      },
      {
        src: "/hero/smart-cbt-circle.webp",
        alt: "Eternal Civil Academy Live CBT Quiz on Laptop",
        kicker: "INDIA'S FINEST CBT PLATFORM",
        tagline:
          "Attempt UPSC & State PCS mock tests on India's best exam platform — real-time CBT timer, bilingual live quizzes, instant rank analysis, and detailed solutions.",
        caption: "Live CBT Platform",
      },
      {
        src: "/hero/aspirant-male-circle.webp",
        alt: "Indian Civil Services Aspirant Aiming for Top Rank",
        kicker: "AIM FOR TOP RANKS",
        tagline:
          "Prepare for top ranks with Eternal Civil Academy's expert guidance, high-yield daily quizzes, and premium-grade UPSC & State PCS test series.",
        caption: "Top Rank Guidance",
      },
    ],
    []
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setHeroGraphicIdx((prev) => (prev + 1) % 3);
    }, 5000);
    return () => window.clearInterval(id);
  }, []);
  const [liveFlowPaused, setLiveFlowPaused] = useState(false);

  useEffect(() => {
    fetch("/api/current-affairs?_t=" + Date.now(), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.articles) && d.articles.length > 0) setLiveCa(d.articles);
      })
      .catch(() => {});

    fetch("/api/test-series-programs?_t=" + Date.now(), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.programs)) {
          setTestSeriesPrograms(d.programs);
        }
      })
      .catch(() => {})
      .finally(() => setTestSeriesLoading(false));
  }, []);

  const [premiumBooks, setPremiumBooks] = useState(PREMIUM_BOOK_COVERS);
  useEffect(() => {
    const normalize = (arr: any[]) =>
      arr.map((b: any) => ({
        ...b,
        priceInr: Number(b?.priceInr || 0),
        isPaid: Number(b?.priceInr || 0) > 0,
      }));
    const loadBooks = () => {
      try {
        const raw = window.localStorage.getItem("eca_premium_books_v1");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setPremiumBooks(normalize(parsed));
        }
      } catch {}
    };
    loadBooks();
    fetch("/api/cms-state?key=premium_books&_t=" + Date.now(), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.synced && Array.isArray(d.value)) {
          const norm = normalize(d.value);
          setPremiumBooks(norm);
          try {
            window.localStorage.setItem("eca_premium_books_v1", JSON.stringify(norm));
          } catch {}
        }
      })
      .catch(() => {});
    window.addEventListener("eca-premium-books-updated", loadBooks);
    return () => window.removeEventListener("eca-premium-books-updated", loadBooks);
  }, []);

  const [batches, setBatches] = useState<BatchItem[]>(DEFAULT_BATCHES);
  const [cms, setCms] = useState<NoCodeCmsState>(DEFAULT_NOCODE_CMS);

  useEffect(() => {
    const syncBatches = () => setBatches(loadBatches());
    const syncCms = () => setCms(loadNoCodeCms());
    syncBatches();
    syncCms();
    window.addEventListener("eca-batches-updated", syncBatches);
    window.addEventListener("eca-nocode-cms-updated", syncCms);
    return () => {
      window.removeEventListener("eca-batches-updated", syncBatches);
      window.removeEventListener("eca-nocode-cms-updated", syncCms);
    };
  }, []);

  const examFilterTags = useMemo(() => {
    const configured =
      Array.isArray(cms.testSeriesExamTabs) && cms.testSeriesExamTabs.length > 0
        ? cms.testSeriesExamTabs
        : DEFAULT_TEST_SERIES_EXAM_TABS;
    const merged: string[] = [];
    const seen = new Set<string>();
    for (const t of configured) {
      const clean = String(t || "").trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        merged.push(clean);
      }
    }
    return merged;
  }, [cms.testSeriesExamTabs]);

  const filteredTestSeries = useMemo(() => {
    if (selectedExamTag === "ALL") return testSeriesPrograms;
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    const target = norm(selectedExamTag);
    return testSeriesPrograms.filter((p) => {
      const hay = norm(`${p.examTag || ""} ${p.titleEn || ""}`);
      if (!target) return true;
      if (target === "uppcs") return hay.includes("uppcs") || hay.includes("uppsc");
      if (target === "uppscroaro" || target === "roaro") return hay.includes("roaro");
      if (target === "ras") return hay.includes("ras") || hay.includes("rpsc");
      return hay.includes(target);
    });
  }, [testSeriesPrograms, selectedExamTag]);

  const liveFlowItems = useMemo(() => {
    const list: { badge: string; dotColor: string; label: string; href?: string; scrollToDash?: boolean }[] = [
      {
        badge: "FREE QUIZ",
        dotColor: "bg-emerald-500",
        label: "Daily Current Affairs MCQ (Free) — Attempt Today's Timed Quiz →",
        scrollToDash: true,
      },
      {
        badge: "FREE QUIZ",
        dotColor: "bg-[#FF9933]",
        label: "Daily 20 NCERT Quiz (Free) — 20 Min Full-Screen CBT Ready →",
        scrollToDash: true,
      },
      {
        badge: "FREE PDF",
        dotColor: "bg-sky-500",
        label: "Free Daily Current Affairs PDF — Download Bilingual Notes →",
        href: "/material?tab=daily-pdf",
      },
    ];

    if (liveCa.length > 0) {
      const latest = liveCa[0];
      const title = latest?.title || latest?.titleHi || latest?.title_hi;
      if (title) {
        list.push({
          badge: "TODAY CA",
          dotColor: "bg-[#E60000]",
          label: `Latest CA: ${title} →`,
          href: `/current-affairs/${latest.slug}?lang=${caLang}`,
        });
      }
    }

    if (testSeriesPrograms.length > 0) {
      const topSeries = testSeriesPrograms[0];
      if (topSeries?.titleEn) {
        list.push({
          badge: "LIVE CBT",
          dotColor: "bg-[#FF9933]",
          label: `Live Test Series: ${topSeries.titleEn} →`,
          href: "/test-series",
        });
      }
    }

    return list;
  }, [liveCa, caLang, testSeriesPrograms]);

  useEffect(() => {
    if (liveFlowPaused || liveFlowItems.length <= 1) return;
    const timer = setInterval(() => {
      setLiveFlowIdx((prev) => (prev + 1) % liveFlowItems.length);
    }, 3400);
    return () => clearInterval(timer);
  }, [liveFlowPaused, liveFlowItems.length]);

  const activeFlowItem = liveFlowItems[liveFlowIdx % liveFlowItems.length] || liveFlowItems[0];

  const scrollToDashboard = () => {
    const el = document.getElementById("home-dashboard");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const quickTiles = [
    { label: "Free Live Test Series", href: "/test-series", icon: FileCheck2, color: "bg-[#0B1B3D]" },
    { label: "Daily Current Affairs", href: "/current-affairs", icon: Newspaper, color: "bg-red-700" },
    { label: "Material", href: "/material", icon: BookOpen, color: "bg-amber-600" },
    { label: "New Batches", href: "/batches", icon: GraduationCap, color: "bg-[#E60000]" },
    { label: "PYQ", href: "/pyq", icon: History, color: "bg-emerald-700" },
    { label: "State Special", href: "/state-special", icon: MapPin, color: "bg-indigo-700" },
    { label: "Monthly Magazine", href: "/monthly-magazine", icon: BookMarked, color: "bg-rose-700" },
    { label: "Schemes", href: "/schemes", icon: Landmark, color: "bg-cyan-700" },
    { label: "Toppers' Copy", href: "/toppers-copy", icon: Award, color: "bg-purple-700" },
    { label: "Answer Evaluation", href: "/answer-evaluation", icon: PenTool, color: "bg-orange-600" },
    { label: "Syllabus", href: "/syllabus", icon: ListChecks, color: "bg-slate-800" },
    { label: "Student Hub", href: "/student-hub", icon: Award, color: "bg-[#E60000]" },
  ];

  const showTestSeriesSection = cms.homeSections.testSeriesShowcase !== false;

  return (
    <div className="bg-[#F8FAFC]">
      {/* 1. Clean White Diagonal-Line Hero with Circular Indian Aspirant (Zero Wasted Space, Saffron-Red-Navy-White) */}
      {cms.homeSections.coverHero && (
        <section
          id="eca-hero-section"
          className="bg-white border-b border-slate-200 overflow-hidden relative transition-colors duration-300"
          style={{
            backgroundImage:
              "repeating-linear-gradient(132deg, transparent 0px, transparent 118px, rgba(11, 27, 61, 0.045) 118px, rgba(11, 27, 61, 0.045) 120px)",
          }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
              {/* Left: 1-Line Laptop / 2-Line Mobile Headline + Pure English Copy + Side-by-Side Mobile Buttons */}
              <div className="lg:col-span-8 space-y-2.5">
                <h1 className="text-[17.5px] sm:text-2xl lg:text-[26px] xl:text-[29px] font-black text-[#0B1B3D] tracking-tight leading-[1.22] text-center lg:text-left mx-auto lg:mx-0 max-w-[360px] sm:max-w-none [text-wrap:balance]">
                  India&apos;s Smartest <span className="text-[#E60000]">Test Series &amp;</span>
                  <br className="sm:hidden" />{" "}
                  <span className="text-[#E60000]">Guidance</span> for{" "}
                  <span className="text-[#14347A]">UPSC &amp; State PCS</span> Exams.
                </h1>

                <p className="text-xs sm:text-[13px] text-slate-600 max-w-2xl leading-relaxed">
                  Daily Current Affairs MCQ, Daily 20 NCERT Quiz, Free Daily Current Affairs PDF, and much more related to UPSC &amp; State PCS exams &mdash; everything in one place on a trusted portal.
                </p>

                {/* Synchronized Flowing English Spotlight (Matches Active Right Visual) */}
                <div
                  key={heroGraphics[heroGraphicIdx].kicker}
                  className="eca-hero-graphic-in rounded-xl bg-slate-50/90 border border-slate-200 border-l-[3px] border-l-[#FF9933] px-3.5 py-2.5 max-w-2xl"
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#E60000]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#FF9933]" />
                    <span>{heroGraphics[heroGraphicIdx].kicker}</span>
                  </div>
                  <p className="mt-1 text-xs sm:text-[13px] font-bold text-[#0B1B3D] leading-snug">
                    {heroGraphics[heroGraphicIdx].tagline}
                  </p>
                </div>

                {/* Mobile Side-by-Side (~90% compact fit) | Desktop Clean Inline Row */}
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5 pt-0.5">
                  <Link
                    href="/test-series"
                    className="inline-flex items-center justify-center gap-1.5 sm:gap-2 bg-[#0B1B3D] hover:bg-[#E60000] text-white text-[11px] sm:text-sm font-extrabold px-2.5 sm:px-5 py-2 sm:py-2.5 rounded-xl shadow-sm transition whitespace-nowrap"
                  >
                    <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#FF9933] shrink-0" />
                    <span>Premium Test Series</span>
                    <span className="hidden sm:flex w-4 h-4 rounded-full bg-white/15 items-center justify-center shrink-0">
                      <ChevronRight className="w-3 h-3" />
                    </span>
                  </Link>

                  <Link
                    href="/material?tab=daily-pdf"
                    className="inline-flex items-center justify-center gap-1.5 sm:gap-2 bg-white hover:bg-[#FFF7ED] text-[#0B1B3D] border-2 border-[#0B1B3D]/25 hover:border-[#FF9933] text-[11px] sm:text-sm font-extrabold px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl transition whitespace-nowrap"
                  >
                    <span>Free Daily CA PDF</span>
                    <FileDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#E60000] shrink-0" />
                  </Link>
                </div>

                {/* Automatic Smooth Vertical Flowing LIVE Ticker (Rotates Free Quizzes, PDFs, Latest CA & Test Series) */}
                <div
                  onMouseEnter={() => setLiveFlowPaused(true)}
                  onMouseLeave={() => setLiveFlowPaused(false)}
                  className="pt-1"
                >
                  <div className="inline-flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 max-w-full sm:max-w-xl shadow-xs overflow-hidden">
                    <span className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9px] sm:text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                      </span>
                      <span>LIVE</span>
                    </span>

                    <div className="min-w-0 flex-1 overflow-hidden">
                      {activeFlowItem.href ? (
                        <Link
                          key={liveFlowIdx}
                          href={activeFlowItem.href}
                          className="eca-live-flow-item flex items-center gap-1.5 text-[11px] sm:text-xs font-extrabold text-[#0B1B3D] hover:text-[#E60000] transition truncate"
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${activeFlowItem.dotColor} shrink-0`} />
                          <span className="truncate">{activeFlowItem.label}</span>
                        </Link>
                      ) : (
                        <button
                          key={liveFlowIdx}
                          type="button"
                          onClick={scrollToDashboard}
                          className="eca-live-flow-item w-full flex items-center gap-1.5 text-[11px] sm:text-xs font-extrabold text-[#0B1B3D] hover:text-[#E60000] transition text-left truncate"
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${activeFlowItem.dotColor} shrink-0`} />
                          <span className="truncate">{activeFlowItem.label}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Right: Larger Right-Aligned Flowing Hero Showcase (Female Aspirant -> Live CBT Laptop -> Male Aspirant) */}
              <div className="lg:col-span-4 flex flex-col items-center justify-center lg:items-end lg:pl-4">
                <div className="relative w-48 sm:w-56 lg:w-[244px] lg:ml-auto lg:-mr-2 aspect-[5/6] flex items-center justify-center">
                  {/* Subtle Brand Halo Backdrop */}
                  <div className="absolute inset-x-2 bottom-2 top-4 rounded-full bg-gradient-to-tr from-[#FF9933]/15 via-[#14347A]/10 to-[#E60000]/15 border border-[#FF9933]/25 pointer-events-none" />
                  <img
                    key={heroGraphics[heroGraphicIdx].src}
                    src={heroGraphics[heroGraphicIdx].src}
                    width={244}
                    height={292}
                    decoding="async"
                    alt={heroGraphics[heroGraphicIdx].alt}
                    className="eca-hero-graphic-in relative z-10 w-full h-full object-contain block select-none drop-shadow-md"
                  />
                </div>
                {/* Minimal Tap-to-Switch Progress Dots */}
                <div className="flex items-center gap-1.5 mt-1.5 lg:mr-4" aria-label="Hero showcase switcher">
                  {heroGraphics.map((g, i) => (
                    <button
                      key={g.src}
                      type="button"
                      onClick={() => setHeroGraphicIdx(i)}
                      aria-label={g.caption}
                      className={`h-1.5 rounded-full transition-all duration-300 ${
                        heroGraphicIdx === i
                          ? "w-6 bg-[#E60000]"
                          : "w-1.5 bg-slate-300 hover:bg-[#0B1B3D]/50"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Optional Quick Access Icon Grid (Toggleable in Admin) */}
      {cms.homeSections.quickTiles && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-5 relative z-10">
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-12 gap-2.5">
              {quickTiles.map((tile) => {
                const Icon = tile.icon;
                return (
                  <Link
                    key={tile.label}
                    href={tile.href}
                    className="flex flex-col items-center justify-center p-2.5 rounded-xl border border-slate-100 hover:border-red-300 hover:bg-red-50/40 transition text-center group"
                  >
                    <div
                      className={`w-9 h-9 rounded-xl ${tile.color} text-white flex items-center justify-center shadow-sm group-hover:scale-105 transition`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-[11px] font-bold text-[#0B1B3D] mt-1.5 leading-tight">
                      {tile.label}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <ExamCountdownBar />

      {/* 2. Featured Test Series Showcase (Backend Synced via /api/test-series-programs — Replaces New Batches) */}
      {showTestSeriesSection && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-5">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-6 rounded-full bg-[#E60000]" />
              <h2 className="text-lg sm:text-xl font-black text-[#0B1B3D] tracking-tight">
                Featured Test Series
              </h2>
            </div>

            <Link
              href="/test-series"
              className="inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold text-[#E60000] hover:underline shrink-0"
            >
              <span>View All Test Series</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {/* Single-Line Compact Scrollable Exam Filter Strip (Managed from Admin Panel — Zero Extra Height) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-3">
            <button
              type="button"
              onClick={() => setSelectedExamTag("ALL")}
              className={`px-3 py-1 rounded-lg text-[11px] font-extrabold transition whitespace-nowrap shrink-0 ${
                selectedExamTag === "ALL"
                  ? "bg-[#0B1B3D] text-white shadow-xs"
                  : "bg-white text-slate-700 border border-slate-200 hover:border-[#0B1B3D]/40"
              }`}
            >
              All Exams
            </button>
            {examFilterTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedExamTag(tag)}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap shrink-0 ${
                  selectedExamTag === tag
                    ? "bg-[#E60000] text-white shadow-xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:border-[#0B1B3D]/40"
                }`}
              >
                {tag}
              </button>
            ))}
          </div>

          {testSeriesLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-xl border border-slate-200 p-4 h-40 animate-pulse flex flex-col justify-between"
                >
                  <div className="space-y-2.5">
                    <div className="h-4 w-24 bg-slate-200 rounded" />
                    <div className="h-5 w-3/4 bg-slate-200 rounded" />
                    <div className="h-3 w-full bg-slate-100 rounded" />
                  </div>
                  <div className="h-8 w-full bg-slate-100 rounded-lg" />
                </div>
              ))}
            </div>
          ) : filteredTestSeries.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {filteredTestSeries.slice(0, 6).map((program) => {
                const isPaid = Number(program.priceInr || 0) > 0;
                const totalTests =
                  program.totalPlannedTests ||
                  (Array.isArray(program.tests) ? program.tests.length : 0);
                const freeDemoCount = Array.isArray(program.tests)
                  ? program.tests.filter((t) => t.isDemoFree).length
                  : 0;
                return (
                  <div
                    key={program.id}
                    className={`bg-white rounded-xl border border-slate-200 border-t-2 ${
                      isPaid ? "border-t-[#0B1B3D]" : "border-t-[#E60000]"
                    } hover:shadow-md transition p-4 flex flex-col justify-between`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-[10px] font-extrabold bg-[#0B1B3D] text-white px-2.5 py-0.5 rounded">
                          {program.examTag || "TEST SERIES"}
                        </span>
                        {isPaid ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#9A3412] bg-[#FFF7ED] border border-[#FDBA74] px-2 py-0.5 rounded">
                            <Lock className="w-2.5 h-2.5 text-[#EA580C]" />
                            <span>Premium</span>
                          </span>
                        ) : (
                          <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                            FREE SERIES
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm font-extrabold text-[#0B1B3D] leading-snug line-clamp-2">
                        {program.titleEn}
                      </h3>

                      <p className="text-[11px] text-slate-600 mt-1.5 line-clamp-2">
                        {totalTests > 0 ? `${totalTests} Tests` : "Live Schedule"} &bull; Bilingual
                        (EN &amp; हिन्दी) &bull; CBT + PDF
                      </p>

                      {freeDemoCount > 0 && (
                        <span className="mt-2 inline-block text-[10px] font-bold text-[#0B1B3D] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                          {freeDemoCount} Free Demo {freeDemoCount === 1 ? "Test" : "Tests"}
                        </span>
                      )}
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <div>
                        {isPaid ? (
                          <>
                            {program.originalPriceInr &&
                              Number(program.originalPriceInr) > Number(program.priceInr) && (
                                <span className="text-[11px] font-semibold text-slate-400 line-through mr-1.5">
                                  ₹{program.originalPriceInr}
                                </span>
                              )}
                            <span className="text-base font-black text-[#0B1B3D]">
                              ₹{program.priceInr}
                            </span>
                          </>
                        ) : (
                          <span className="text-xs font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                            FREE
                          </span>
                        )}
                      </div>

                      <Link
                        href="/test-series"
                        className={`inline-flex items-center gap-1.5 text-white text-xs font-extrabold px-3.5 py-2 rounded-lg transition ${
                          isPaid
                            ? "bg-[#0B1B3D] hover:bg-[#E60000]"
                            : "bg-[#E60000] hover:bg-red-700"
                        }`}
                      >
                        {isPaid ? (
                          <>
                            <span>View Tests</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            <span>Start Free</span>
                            <Play className="w-3 h-3 fill-white" />
                          </>
                        )}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-slate-200 border-l-4 border-l-[#FF9933] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                  {selectedExamTag === "ALL"
                    ? "UPSC & State PCS Prelims CBT Test Series"
                    : `${selectedExamTag} Test Series — Launching Soon`}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Bilingual Full-Length &amp; Sectional Mock Tests with Instant Solutions &amp; PDFs.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {selectedExamTag !== "ALL" && (
                  <button
                    type="button"
                    onClick={() => setSelectedExamTag("ALL")}
                    className="bg-slate-100 hover:bg-slate-200 text-[#0B1B3D] text-xs font-extrabold px-3.5 py-2 rounded-lg transition"
                  >
                    Show All Exams
                  </button>
                )}
                <Link
                  href="/test-series"
                  className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs font-extrabold px-4 py-2 rounded-lg transition"
                >
                  <span>Open Test Series</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Optional New Batches Showcase (Off by default; Admin can enable from Home Page Sections ON/OFF) */}
      {cms.homeSections.newBatches && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-7">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-6 h-6 text-[#E60000]" />
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#0B1B3D]">
                New Batches
              </h2>
            </div>
            <Link
              href="/batches"
              className="text-xs sm:text-sm font-bold text-[#E60000] hover:underline"
            >
              View All Batches →
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {batches.slice(0, 4).map((batch) => (
              <Link
                key={batch.id}
                href={`/batches/${batch.slug}`}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md hover:border-[#E60000]/40 transition flex flex-col justify-between group"
              >
                <div>
                  <div className="relative h-32 bg-[#0B1B3D] overflow-hidden">
                    <img
                      src={batch.coverImage || "/covers/indian-polity.jpg"}
                      alt={batch.title}
                      className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#08132B] via-[#08132B]/30 to-transparent" />
                    <span className="absolute top-2.5 left-2.5 bg-[#E60000] text-white text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                      {batch.examTag}
                    </span>
                    <span className="absolute top-2.5 right-2.5 bg-amber-400 text-[#0B1B3D] text-[10px] font-extrabold px-2 py-0.5 rounded-full">
                      {batch.status}
                    </span>
                  </div>
                  <div className="p-4">
                    <h3 className="text-sm font-extrabold text-[#0B1B3D] group-hover:text-[#E60000] line-clamp-2 leading-snug">
                      {batch.title}
                    </h3>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-semibold mt-2">
                      <Calendar className="w-3.5 h-3.5 text-[#E60000]" />
                      <span>
                        {batch.startDate} • {batch.duration}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="px-4 pb-4 pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span
                    className={`text-sm font-extrabold ${
                      batch.isPaid ? "text-[#0B1B3D]" : "text-emerald-700"
                    }`}
                  >
                    {batch.isPaid ? `₹${batch.priceInr}` : "FREE"}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#E60000]">
                    Details <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* 3. Three-Column Institute Dashboard (Daily NCERT Quiz + Structured Current Affairs + Daily CA Quiz) */}
      {cms.homeSections.dashboardColumns && (
        <section id="home-dashboard" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-7 scroll-mt-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Column 1: Daily NCERT Quiz (4 cols) */}
            <HomeNcertQuizCard />

            {/* Column 2: Structured Daily Current Affairs (4 cols) */}
            <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col justify-between">
              <div>
                <div className="bg-[#E60000] text-white px-5 py-3.5 flex items-center justify-between">
                  <h2 className="font-bold text-sm uppercase tracking-wider">Daily Current Affairs</h2>
                  <Link href="/current-affairs" className="text-xs font-bold underline">
                    View All
                  </Link>
                </div>

                <div className="divide-y divide-slate-100">
                  {liveCa.length === 0 ? (
                    <div className="p-5 text-xs text-slate-500">
                      Loading latest Daily Current Affairs...
                    </div>
                  ) : (
                    liveCa.slice(0, 4).map((ca) => (
                      <div key={ca.id} className="p-4 hover:bg-slate-50 transition">
                        <div className="flex items-center gap-2 text-[11px] mb-1">
                          <span className="bg-red-50 text-[#E60000] font-bold px-2 py-0.5 rounded">
                            {ca.examRelevance}
                          </span>
                          <span className="text-slate-400 font-semibold">{ca.date}</span>
                        </div>
                        <Link href={`/current-affairs/${ca.slug}?lang=${caLang}`}>
                          <h3 className="text-sm font-bold text-[#0B1B3D] hover:text-[#E60000] leading-snug">
                            {caLang === "hi" ? ca.titleHi || ca.title_hi || ca.title : ca.title}
                          </h3>
                        </Link>
                        <div className="mt-2.5 flex items-center justify-between">
                          <Link
                            href={`/current-affairs/${ca.slug}?lang=${caLang}`}
                            className="text-xs font-bold text-[#0B1B3D] hover:text-[#E60000]"
                          >
                            Read Article →
                          </Link>
                          <DualPdfButton
                            title={ca.title}
                            englishUrl={ca.englishPdfUrl}
                            hindiUrl={ca.hindiPdfUrl}
                            compact
                          />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100">
                <Link
                  href="/schemes"
                  className="text-xs font-extrabold text-[#0B1B3D] hover:text-[#E60000] flex items-center justify-between"
                >
                  <span>Central &amp; State Schemes</span>
                  <span>→</span>
                </Link>
              </div>
            </div>

            {/* Column 3: Daily CA Quiz (4 cols) */}
            <HomeCaQuizCard />
          </div>
        </section>
      )}

      {/* 4. Material & Book Cover Visual Showcase */}
      {cms.homeSections.materialShowcase && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 pb-10">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#0B1B3D]">
                Material &amp; Premium Notes
              </h2>
            </div>
            <Link
              href="/material"
              className="text-xs sm:text-sm font-bold text-[#E60000] hover:underline"
            >
              View All →
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-6">
            {premiumBooks.map((book) => (
              <div
                key={book.id}
                className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition flex flex-col justify-between"
              >
                <div>
                  <div className="relative bg-slate-100 aspect-[3/4] overflow-hidden">
                    <img
                      src={book.coverImage}
                      alt={book.title}
                      className="w-full h-full object-cover hover:scale-105 transition duration-300"
                    />
                    <span
                      className={`absolute top-2.5 right-2.5 text-[10px] font-extrabold px-2.5 py-1 rounded-full shadow ${
                        book.isPaid
                          ? "bg-[#E60000] text-white"
                          : "bg-emerald-600 text-white"
                      }`}
                    >
                      {book.isPaid ? `₹${book.priceInr}` : "FREE"}
                    </span>
                  </div>

                  <div className="p-3.5">
                    <span className="text-[10px] font-bold text-slate-500 uppercase">
                      {book.subject} • {book.pages}
                    </span>
                    <h3 className="text-sm font-bold text-[#0B1B3D] mt-0.5 line-clamp-1">
                      {book.title}
                    </h3>
                  </div>
                </div>

                <div className="px-3.5 pb-3.5">
                  {book.isPaid ? (
                    <Link
                      href="/material?tab=premium-notes"
                      className="w-full inline-flex items-center justify-center bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs font-bold py-2 rounded-xl transition"
                    >
                      Unlock via UPI (₹{book.priceInr})
                    </Link>
                  ) : (
                    <DualPdfButton
                      title={book.title}
                      englishUrl={book.englishPdfUrl}
                      hindiUrl={book.hindiPdfUrl}
                      compact
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
