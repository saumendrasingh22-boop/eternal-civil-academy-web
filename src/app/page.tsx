"use client";

import React, { useState, useEffect } from "react";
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
  Zap,
  BookOpenCheck,
  FileDown,
  Lock,
  Play,
} from "lucide-react";
import { PREMIUM_BOOK_COVERS } from "@/lib/siteData";
import { loadBatches, DEFAULT_BATCHES, BatchItem } from "@/lib/batchesStore";
import { loadNoCodeCms, DEFAULT_NOCODE_CMS, NoCodeCmsState } from "@/lib/noCodeCmsStore";
import type { TestSeriesProgram } from "@/lib/testSeriesProgramsTypes";
import DualPdfButton from "@/components/DualPdfButton";
import ExamCountdownBar from "@/components/ExamCountdownBar";

export default function HomePage() {
  const [liveCa, setLiveCa] = useState<any[]>([]);
  const [caLang] = useState<"en" | "hi">("hi");
  const [testSeriesPrograms, setTestSeriesPrograms] = useState<TestSeriesProgram[]>([]);
  const [testSeriesLoading, setTestSeriesLoading] = useState(true);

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
    <div>
      {/* 1. Compact Panoramic Premium Hero Banner (Bhawan + Aspirants, Zero Bloat) */}
      {cms.homeSections.coverHero && (
        <section className="bg-[#071127] text-white relative overflow-hidden border-b border-slate-200">
          <div className="relative max-w-7xl mx-auto">
            <img
              src="/hero/civil-services-bhawan.jpg"
              alt="Civil Services Commission Bhawan"
              className="absolute inset-0 w-full h-full object-cover object-center opacity-90"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#071127] via-[#0B1B3D]/88 to-[#071127]/20" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#071127]/85 via-transparent to-[#071127]/25" />

            <div className="relative px-4 sm:px-6 lg:px-8 py-7 sm:py-9">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
                {/* Left: Institutional Exam Pill + 4 Compact Action Chips */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-md border border-white/15 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide text-amber-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>UPSC CSE &bull; UPPSC PCS &bull; BPSC &bull; RO/ARO</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-xl">
                    <button
                      type="button"
                      onClick={scrollToDashboard}
                      className="group flex items-center justify-between gap-2.5 bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 hover:border-white/35 rounded-xl px-3.5 py-2.5 text-left transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Zap className="w-4 h-4 text-amber-300 shrink-0" />
                        <span className="text-xs font-bold text-white truncate">
                          Daily Current Affairs MCQ
                        </span>
                      </div>
                      <span className="text-[9px] font-extrabold uppercase bg-emerald-400/20 text-emerald-300 border border-emerald-400/30 px-1.5 py-0.5 rounded shrink-0">
                        Free
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={scrollToDashboard}
                      className="group flex items-center justify-between gap-2.5 bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 hover:border-white/35 rounded-xl px-3.5 py-2.5 text-left transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <BookOpenCheck className="w-4 h-4 text-sky-300 shrink-0" />
                        <span className="text-xs font-bold text-white truncate">
                          Daily 20 NCERT Quiz
                        </span>
                      </div>
                      <span className="text-[9px] font-extrabold uppercase bg-emerald-400/20 text-emerald-300 border border-emerald-400/30 px-1.5 py-0.5 rounded shrink-0">
                        Free
                      </span>
                    </button>

                    <Link
                      href="/material?tab=daily-pdf"
                      className="group flex items-center justify-between gap-2.5 bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 hover:border-white/35 rounded-xl px-3.5 py-2.5 text-left transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileDown className="w-4 h-4 text-emerald-300 shrink-0" />
                        <span className="text-xs font-bold text-white truncate">
                          Free Daily Current Affairs PDF
                        </span>
                      </div>
                      <span className="text-[9px] font-extrabold uppercase bg-white/15 text-white px-1.5 py-0.5 rounded shrink-0">
                        PDF
                      </span>
                    </Link>

                    <Link
                      href="/test-series"
                      className="group flex items-center justify-between gap-2.5 bg-gradient-to-r from-amber-400 to-amber-300 hover:from-amber-300 hover:to-amber-200 text-[#071127] rounded-xl px-3.5 py-2.5 text-left shadow-lg transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Lock className="w-4 h-4 text-[#071127] shrink-0" />
                        <span className="text-xs font-black truncate">
                          Premium Test Series
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-black shrink-0">
                        <span>PRO</span>
                        <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition" />
                      </span>
                    </Link>
                  </div>
                </div>

                {/* Right: Sleek Floating Aspirant Portraits Frame */}
                <div className="lg:col-span-5 flex items-end justify-start lg:justify-end gap-3">
                  <div className="flex items-center gap-2.5 bg-[#071127]/75 backdrop-blur-md border border-white/20 rounded-2xl p-2 shadow-2xl">
                    <div className="w-16 h-14 sm:w-20 sm:h-16 rounded-xl overflow-hidden ring-1 ring-white/25 shrink-0">
                      <img
                        src="/hero/aspirant-female.jpg"
                        alt="Aspirant attempting online mock test"
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                    <div className="w-16 h-14 sm:w-20 sm:h-16 rounded-xl overflow-hidden ring-1 ring-white/25 shrink-0">
                      <img
                        src="/hero/aspirant-male.jpg"
                        alt="Aspirant practicing daily exam tests"
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                    <div className="pr-2 pl-0.5 hidden sm:block">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                        Live CBT Portal
                      </div>
                      <div className="text-xs font-bold text-white leading-snug">
                        Bilingual Prep
                        <br />
                        <span className="text-slate-300 font-medium text-[11px]">
                          Hindi &amp; English
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 2. Quick Access Icon Grid (Toggleable in Admin) */}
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

      {/* 2B. Featured Test Series Showcase (Backend Synced via /api/test-series-programs — Replaces New Batches) */}
      {showTestSeriesSection && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-7">
          <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[10px] font-extrabold text-[#E60000] uppercase tracking-widest">
                <span className="w-1.5 h-1.5 rounded-full bg-[#E60000]" />
                <span>Live Exam Portal</span>
              </div>
              <h2 className="text-lg sm:text-2xl font-black text-[#0B1B3D] tracking-tight mt-0.5">
                Featured Test Series
              </h2>
            </div>
            <Link
              href="/test-series"
              className="inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold text-[#0B1B3D] hover:text-[#E60000] transition"
            >
              <span>View All Test Series</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {testSeriesLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-2xl border border-slate-200 p-4 h-40 animate-pulse flex flex-col justify-between"
                >
                  <div className="space-y-2.5">
                    <div className="h-4 w-24 bg-slate-200 rounded" />
                    <div className="h-5 w-3/4 bg-slate-200 rounded" />
                    <div className="h-3 w-full bg-slate-100 rounded" />
                  </div>
                  <div className="h-8 w-full bg-slate-100 rounded-xl" />
                </div>
              ))}
            </div>
          ) : testSeriesPrograms.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {testSeriesPrograms.slice(0, 6).map((program) => {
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
                    className="bg-white rounded-2xl border border-slate-200/90 hover:border-[#0B1B3D]/40 shadow-xs hover:shadow-md transition p-4 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-[#0B1B3D] text-white px-2.5 py-0.5 rounded-md">
                          {program.examTag || "TEST SERIES"}
                        </span>
                        {isPaid ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                            <Lock className="w-2.5 h-2.5" />
                            <span>Premium</span>
                          </span>
                        ) : (
                          <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                            FREE SERIES
                          </span>
                        )}
                      </div>

                      <h3 className="text-sm font-extrabold text-[#0B1B3D] leading-snug line-clamp-2">
                        {program.titleEn}
                      </h3>

                      <p className="text-[11px] text-slate-500 mt-1.5 line-clamp-2">
                        {totalTests > 0 ? `${totalTests} Tests` : "Live Schedule"} &bull; Bilingual
                        (EN &amp; हिन्दी) &bull; CBT + PDF
                        {freeDemoCount > 0 ? ` • ${freeDemoCount} Free Demo` : ""}
                      </p>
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
                        className={`inline-flex items-center gap-1.5 text-white text-xs font-extrabold px-3.5 py-2 rounded-xl transition ${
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
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                  UPSC &amp; UPPSC Prelims CBT Test Series
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Bilingual Full-Length &amp; Sectional Mock Tests with Instant Solutions &amp; PDFs.
                </p>
              </div>
              <Link
                href="/test-series"
                className="inline-flex items-center gap-1.5 bg-[#0B1B3D] hover:bg-[#E60000] text-white text-xs font-extrabold px-4 py-2.5 rounded-xl transition"
              >
                <span>Open Test Series Portal</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}
        </section>
      )}

      {/* Optional New Batches Showcase (Off by default; Admin can enable from Home Page Sections ON/OFF) */}
      {cms.homeSections.newBatches && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8">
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
        <section id="home-dashboard" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 scroll-mt-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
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

      {/* 4. Material & Book Cover Visual Showcase (User Uploaded Covers) */}
      {cms.homeSections.materialShowcase && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-10">
          <div className="flex items-center justify-between mb-5">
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
