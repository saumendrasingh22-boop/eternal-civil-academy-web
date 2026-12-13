"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight, FileDown, Lock } from "lucide-react";

type LiveFlowItem = {
  badge: string;
  dotColor: string;
  label: string;
  href?: string;
  scrollToDash?: boolean;
};

interface CinematicHeroShowcaseProps {
  activeFlowItem: LiveFlowItem;
  liveFlowIdx: number;
  setLiveFlowPaused: (paused: boolean) => void;
  scrollToDashboard: () => void;
}

const HERO_SCENES = [
  {
    duration: 3600,
    pill: "1. Aspirant",
    kicker: "START YOUR PREPARATION",
    copy: "Begin your UPSC & UPPCS journey with Eternal Civil Academy's expert mentorship.",
    sub: "Structured study roadmap, Daily Current Affairs & live bilingual quizzes.",
    type: "aspirant" as const,
    shot: "",
  },
  {
    duration: 4200,
    pill: "2. Laptop Wide",
    kicker: "INDIA'S BEST CBT PLATFORM",
    copy: "Open Eternal Civil Academy on laptop or mobile — clean, fast exam dashboard.",
    sub: "Explore Paid Test Series, Free Live Mock Tests & NCERT resources.",
    type: "wide" as const,
    shot: "WIDE SHOT • WEBSITE OPEN",
  },
  {
    duration: 4200,
    pill: "3. UPPCS 2027 Zoom",
    kicker: "UPPCS PRELIMS TEST SERIES 2027",
    copy: "Zoom directly into 15 Sectional + 10 Full Length Bilingual CBT Tests.",
    sub: "Includes Free Demo Test, All-India Rank & downloadable Solution PDFs.",
    type: "closeup" as const,
    shot: "CLOSE-UP • UPPCS PRELIMS 2027",
  },
  {
    duration: 6200,
    pill: "4. Buy Test Series",
    kicker: "AIM FOR TOP RANK • 1-CLICK ENROLL",
    copy: "Buy UPPCS Prelims Test Series 2027 in seconds with instant UPI auto-unlock.",
    sub: "Zero waiting — unlock all scheduled tests immediately after ₹499 payment.",
    type: "buy" as const,
    shot: "LIVE BUY • INSTANT UNLOCK",
  },
];

export default function CinematicHeroShowcase({
  activeFlowItem,
  liveFlowIdx,
  setLiveFlowPaused,
  scrollToDashboard,
}: CinematicHeroShowcaseProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [progressPct, setProgressPct] = useState(0);
  const [buyPhase, setBuyPhase] = useState<
    "idle" | "move-buy" | "click-buy" | "modal-open" | "move-pay" | "click-pay" | "unlocked"
  >("idle");
  const [rippleKey, setRippleKey] = useState(0);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const [artScale, setArtScale] = useState(1);
  const [artLeft, setArtLeft] = useState(0);

  // Proportional ResizeObserver scaler: guarantees 100% zero clipping on any screen width
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || 640;
      const s = Math.min(w / 640, 1);
      setArtScale(s);
      setArtLeft(Math.max(0, (w - 640 * s) / 2));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  // Auto-advancing smooth timeline loop
  useEffect(() => {
    let rafId = 0;
    let stageStart = performance.now();
    const dur = HERO_SCENES[activeIdx].duration;

    const step = (now: number) => {
      const elapsed = now - stageStart;
      const pct = ((activeIdx + Math.min(elapsed / dur, 1)) / HERO_SCENES.length) * 100;
      setProgressPct(pct);
      if (elapsed >= dur) {
        setActiveIdx((prev) => (prev + 1) % HERO_SCENES.length);
        return;
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeIdx]);

  // Choreographed Live Buy Sequence for Scene 4
  useEffect(() => {
    if (HERO_SCENES[activeIdx].type !== "buy") {
      setBuyPhase("idle");
      return;
    }
    setBuyPhase("idle");
    const t1 = window.setTimeout(() => setBuyPhase("move-buy"), 180);
    const t2 = window.setTimeout(() => {
      setBuyPhase("click-buy");
      setRippleKey((k) => k + 1);
    }, 1080);
    const t3 = window.setTimeout(() => setBuyPhase("modal-open"), 1380);
    const t4 = window.setTimeout(() => setBuyPhase("move-pay"), 2050);
    const t5 = window.setTimeout(() => {
      setBuyPhase("click-pay");
      setRippleKey((k) => k + 1);
    }, 3000);
    const t6 = window.setTimeout(() => setBuyPhase("unlocked"), 3400);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
      window.clearTimeout(t5);
      window.clearTimeout(t6);
    };
  }, [activeIdx]);

  const scene = HERO_SCENES[activeIdx];
  const isLaptop = scene.type !== "aspirant";
  const isWide = scene.type === "wide";
  const isCloseupOrBuy = scene.type === "closeup" || scene.type === "buy";
  const isModalOpen =
    buyPhase === "modal-open" ||
    buyPhase === "move-pay" ||
    buyPhase === "click-pay" ||
    buyPhase === "unlocked";

  const cursorPos = (() => {
    if (scene.type !== "buy" || buyPhase === "unlocked") {
      return { left: 420, top: 95, opacity: 0 };
    }
    if (buyPhase === "idle") return { left: 420, top: 95, opacity: 1 };
    if (buyPhase === "move-buy" || buyPhase === "click-buy" || buyPhase === "modal-open") {
      return { left: 195, top: 276, opacity: 1 };
    }
    return { left: 260, top: 244, opacity: 1 };
  })();

  return (
    <section
      id="eca-hero-section"
      className="bg-white border-b border-slate-200 overflow-hidden relative transition-colors duration-300"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 55% 65% at 75% 48%, rgba(20, 52, 122, 0.065), transparent 70%), radial-gradient(ellipse 40% 50% at 15% 85%, rgba(255, 153, 51, 0.06), transparent 65%), repeating-linear-gradient(132deg, transparent 0px, transparent 118px, rgba(11, 27, 61, 0.035) 118px, rgba(11, 27, 61, 0.035) 120px)",
      }}
    >
      <style>{`
        @keyframes ecaWipeReveal {
          0% { clip-path: inset(0 100% 0 0); opacity: 0.2; transform: translateX(-10px); }
          100% { clip-path: inset(0 0% 0 0); opacity: 1; transform: translateX(0); }
        }
        @keyframes ecaWipeBeam {
          0% { left: 0%; opacity: 0; }
          12% { opacity: 1; }
          88% { opacity: 1; }
          100% { left: 100%; opacity: 0; }
        }
        @keyframes ecaFloatSoft {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-7px); }
        }
        @keyframes ecaWaveHit {
          0% { transform: scale(0.2); opacity: 1; }
          100% { transform: scale(2.4); opacity: 0; }
        }
        .eca-wipe-1 { animation: ecaWipeReveal 0.78s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .eca-wipe-2 { animation: ecaWipeReveal 0.88s cubic-bezier(0.22, 1, 0.36, 1) 0.08s both; }
        .eca-wipe-3 { animation: ecaWipeReveal 0.92s cubic-bezier(0.22, 1, 0.36, 1) 0.14s both; }
        .eca-wipe-beam { animation: ecaWipeBeam 0.82s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .eca-float-soft { animation: ecaFloatSoft 4.6s ease-in-out infinite; }
        .eca-wave-hit { animation: ecaWaveHit 0.55s ease-out forwards; }
      `}</style>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-center">
          {/* LEFT COLUMN (5 cols on lg): Balanced 2-Line Headline + Wipe Editorial Copy + Real CTAs + Live Ticker */}
          <div className="lg:col-span-5 space-y-3.5">
            <h1 className="w-full font-black text-[#0B1B3D] tracking-tight leading-[1.18] text-center lg:text-left">
              <span className="block text-[clamp(15px,4.35vw,22px)] xl:text-[24px] whitespace-nowrap">
                India&apos;s Smartest{" "}
                <span className="text-[#E60000]">Test Series &amp; Guidance</span>
              </span>
              <span className="block mt-0.5 whitespace-nowrap">
                <span className="text-[clamp(15px,4.35vw,21px)] xl:text-[23px]">for </span>
                <span className="text-[clamp(18.5px,5.35vw,26px)] xl:text-[29px] text-[#14347A]">
                  UPSC &amp; State PCS Exams.
                </span>
              </span>
            </h1>

            {/* Pure Editorial Left-to-Right WIPE Text Reveal */}
            <div
              key={activeIdx}
              className="relative pl-3.5 py-1 border-l-[3.5px] border-l-[#FF9933] min-h-[76px] flex flex-col justify-center overflow-hidden"
            >
              <div
                className="eca-wipe-beam absolute top-0 bottom-0 w-1 pointer-events-none"
                style={{
                  background: "linear-gradient(180deg, transparent, #FF9933 35%, #E60000 65%, transparent)",
                  boxShadow: "0 0 16px 3px rgba(255, 153, 51, 0.6)",
                }}
              />
              <div className="eca-wipe-1 text-[10.5px] font-black uppercase tracking-[0.09em] text-[#E60000]">
                {scene.kicker}
              </div>
              <p className="eca-wipe-2 mt-1 text-[13px] sm:text-[14px] font-extrabold text-[#0B1B3D] leading-snug">
                {scene.copy}
              </p>
              <p className="eca-wipe-3 mt-0.5 text-[11.5px] font-semibold text-slate-600 leading-snug">
                {scene.sub}
              </p>
            </div>

            {/* Real Website CTAs */}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5 pt-0.5">
              <Link
                href="/test-series"
                className="inline-flex items-center justify-center gap-1.5 sm:gap-2 bg-[#0B1B3D] hover:bg-[#E60000] text-white text-[11px] sm:text-[13px] font-extrabold px-2.5 sm:px-5 py-2 sm:py-2.5 rounded-xl shadow-sm transition whitespace-nowrap"
              >
                <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#FF9933] shrink-0" />
                <span>Premium Test Series</span>
                <span className="hidden sm:flex w-4 h-4 rounded-full bg-white/15 items-center justify-center shrink-0">
                  <ChevronRight className="w-3 h-3" />
                </span>
              </Link>

              <Link
                href="/material?tab=daily-pdf"
                className="inline-flex items-center justify-center gap-1.5 sm:gap-2 bg-white hover:bg-[#FFF7ED] text-[#0B1B3D] border-2 border-[#0B1B3D]/25 hover:border-[#FF9933] text-[11px] sm:text-[13px] font-extrabold px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-xl transition whitespace-nowrap"
              >
                <span>Free Daily CA PDF</span>
                <FileDown className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#E60000] shrink-0" />
              </Link>
            </div>

            {/* Progress Bar + 4 Interactive Scene Pills */}
            <div className="space-y-2 pt-0.5">
              <div className="w-full h-[5px] bg-slate-200/90 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${progressPct}%`,
                    background: "linear-gradient(90deg, #FF9933, #E60000)",
                  }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {HERO_SCENES.map((s, idx) => (
                  <button
                    key={s.pill}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border transition ${
                      activeIdx === idx
                        ? "bg-[#E60000] text-white border-[#E60000] shadow-xs"
                        : "bg-white text-slate-700 border-slate-200 hover:border-[#0B1B3D]"
                    }`}
                  >
                    {s.pill}
                  </button>
                ))}
              </div>
            </div>

            {/* Automatic Smooth Vertical Flowing LIVE Ticker */}
            <div
              onMouseEnter={() => setLiveFlowPaused(true)}
              onMouseLeave={() => setLiveFlowPaused(false)}
              className="pt-0.5"
            >
              <div className="inline-flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 max-w-full shadow-xs overflow-hidden">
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

          {/* RIGHT COLUMN (7 cols on lg): Zero-Clipping Auto-Scaled 640x430 Studio Artboard */}
          <div className="lg:col-span-7">
            <div
              ref={hostRef}
              className="w-full relative"
              style={{ height: `${Math.round(430 * artScale)}px` }}
            >
              <div
                style={{
                  width: 640,
                  height: 430,
                  position: "absolute",
                  top: 0,
                  left: artLeft,
                  transformOrigin: "top left",
                  transform: `scale(${artScale})`,
                }}
              >
                {/* SCENE 1: First Female Aspirant Photo */}
                <div
                  className="absolute inset-0 flex items-center justify-center transition-all duration-700"
                  style={{
                    opacity: isLaptop ? 0 : 1,
                    transform: isLaptop ? "scale(0.92) translateY(14px)" : "scale(1) translateY(0)",
                    pointerEvents: isLaptop ? "none" : "auto",
                  }}
                >
                  <div
                    className="absolute rounded-full"
                    style={{
                      width: 340,
                      height: 340,
                      background:
                        "radial-gradient(circle, rgba(255,153,51,0.22) 0%, rgba(20,52,122,0.14) 52%, transparent 72%)",
                      filter: "blur(18px)",
                    }}
                  />
                  <div
                    className="eca-float-soft relative rounded-full"
                    style={{
                      width: 324,
                      height: 324,
                      padding: 6,
                      background: "linear-gradient(135deg, #0B1B3D 0%, #14347A 45%, #FF9933 100%)",
                      boxShadow: "0 28px 60px -15px rgba(11, 27, 61, 0.32)",
                    }}
                  >
                    <div className="w-full h-full rounded-full overflow-hidden bg-white border-4 border-white">
                      <img
                        src="/hero/aspirant-circle.webp"
                        alt="UPSC & UPPCS Aspirant"
                        width={312}
                        height={312}
                        decoding="async"
                        className="w-full h-full object-cover object-top select-none"
                      />
                    </div>
                  </div>

                  <div
                    className="absolute bg-white/95 text-[#0B1B3D] rounded-[14px] px-3.5 py-2 flex items-center gap-2.5 border border-slate-200/80"
                    style={{
                      left: 24,
                      top: 50,
                      boxShadow: "0 14px 32px -8px rgba(11, 27, 61, 0.22)",
                    }}
                  >
                    <div className="w-7 h-7 rounded-lg bg-blue-50 text-[#0B1B3D] flex items-center justify-center text-sm shrink-0">
                      🎯
                    </div>
                    <div>
                      <div className="text-[11px] font-extrabold text-[#0B1B3D] leading-tight">
                        UPPCS &amp; UPSC 2027
                      </div>
                      <div className="text-[9.5px] font-semibold text-slate-500">
                        Structured Prelims Prep
                      </div>
                    </div>
                  </div>

                  <div
                    className="absolute bg-white/95 text-[#0B1B3D] rounded-[14px] px-3.5 py-2 flex items-center gap-2.5 border border-slate-200/80"
                    style={{
                      right: 20,
                      bottom: 46,
                      boxShadow: "0 14px 32px -8px rgba(11, 27, 61, 0.22)",
                    }}
                  >
                    <div className="w-7 h-7 rounded-lg bg-red-50 text-[#E60000] flex items-center justify-center text-sm shrink-0">
                      ⚡
                    </div>
                    <div>
                      <div className="text-[11px] font-extrabold text-[#0B1B3D] leading-tight">
                        Live Bilingual CBT
                      </div>
                      <div className="text-[9.5px] font-semibold text-slate-500">
                        English &amp; हिन्दी Mode
                      </div>
                    </div>
                  </div>
                </div>

                {/* SCENES 2, 3, 4: Photorealistic MacBook Pro Studio Rig */}
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center transition-all duration-700"
                  style={{
                    perspective: 1400,
                    opacity: isLaptop ? 1 : 0,
                    transform: isLaptop ? "scale(1) translateY(0)" : "scale(0.92) translateY(18px)",
                    pointerEvents: isLaptop ? "auto" : "none",
                  }}
                >
                  <div
                    style={{
                      width: 560,
                      transformStyle: "preserve-3d",
                      transition: "transform 1.05s cubic-bezier(0.16, 1, 0.3, 1)",
                      transform: isWide
                        ? "translateY(4px) scale(0.91) rotateX(6deg) rotateY(-8deg)"
                        : "translateY(0px) scale(1) rotateX(0deg) rotateY(0deg)",
                    }}
                  >
                    {/* Shot Camera Label */}
                    <div className="flex justify-end mb-2 pr-1">
                      <span
                        className="inline-flex items-center gap-2 bg-[#0B1B3D] text-white text-[10.5px] font-extrabold uppercase tracking-[0.08em] px-3.5 py-1 rounded-full"
                        style={{
                          boxShadow: "0 8px 20px rgba(11, 27, 61, 0.25)",
                          border: "1px solid rgba(255, 153, 51, 0.45)",
                        }}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-[#FF9933]" />
                        <span>{scene.shot || "WIDE SHOT • WEBSITE OPEN"}</span>
                      </span>
                    </div>

                    {/* MacBook Lid */}
                    <div
                      className="relative mx-auto"
                      style={{
                        width: 540,
                        background: "linear-gradient(160deg, #2A354D 0%, #101829 45%, #070B14 100%)",
                        borderRadius: "18px 18px 6px 6px",
                        padding: "11px 11px 12px 11px",
                        border: "1.5px solid rgba(203, 213, 225, 0.3)",
                        boxShadow:
                          "0 30px 60px -16px rgba(11, 27, 61, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.25)",
                      }}
                    >
                      {/* Camera Notch */}
                      <div
                        className="absolute flex items-center justify-center z-30"
                        style={{
                          top: 11,
                          left: "50%",
                          transform: "translateX(-50%)",
                          width: 64,
                          height: 11,
                          background: "#070B14",
                          borderRadius: "0 0 8px 8px",
                        }}
                      >
                        <div className="w-1 h-1 rounded-full bg-slate-700" />
                      </div>

                      {/* Fixed 516x326 Pixel Display — ZERO Clipping! */}
                      <Link
                        href="/test-series"
                        aria-label="Open UPPCS Prelims Test Series 2027"
                        className="block relative overflow-hidden bg-[#F8FAFC]"
                        style={{
                          width: 516,
                          height: 326,
                          borderRadius: 9,
                          border: "1px solid #020617",
                        }}
                      >
                        {/* Screen Glass Sheen */}
                        <div
                          className="absolute inset-0 pointer-events-none z-40"
                          style={{
                            background:
                              "linear-gradient(125deg, rgba(255,255,255,0.12) 0%, transparent 36%, transparent 100%)",
                          }}
                        />

                        {/* LAYER 1: Wide Establishing Shot of Exact Eternal Civil Academy Website */}
                        <div
                          className="absolute inset-0 transition-all duration-700"
                          style={{
                            width: 516,
                            height: 326,
                            opacity: isWide ? 1 : 0,
                            transform: isWide ? "scale(1)" : "scale(1.07)",
                            zIndex: isWide ? 10 : 5,
                            pointerEvents: isWide ? "auto" : "none",
                          }}
                        >
                          <div
                            className="flex items-center justify-between px-2.5 text-slate-300 font-semibold"
                            style={{ height: 22, background: "#0F172A", fontSize: 8.5 }}
                          >
                            <div className="flex gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#FF5F56]" />
                              <span className="w-1.5 h-1.5 rounded-full bg-[#FFBD2E]" />
                              <span className="w-1.5 h-1.5 rounded-full bg-[#27C93F]" />
                            </div>
                            <div className="bg-slate-800 px-3 py-0.5 rounded-full text-slate-100 text-[8px]">
                              🔒 www.eternalcivilacademy.com/test-series
                            </div>
                            <div className="text-emerald-400 font-extrabold">● LIVE</div>
                          </div>

                          <div
                            className="flex items-center justify-between px-3 text-white"
                            style={{
                              height: 30,
                              background: "#0B1B3D",
                              borderBottom: "2px solid #E60000",
                            }}
                          >
                            <div className="flex items-center gap-1.5">
                              <img
                                src="/logo.jpg"
                                alt="ECA"
                                className="h-[17px] w-auto bg-white rounded-[3px] p-[1px]"
                              />
                              <span className="text-[9.5px] font-extrabold tracking-wide">
                                ETERNAL CIVIL ACADEMY
                              </span>
                            </div>
                            <div className="flex gap-3 text-[8.5px] font-bold text-slate-200">
                              <span>Home</span>
                              <span>Daily CA</span>
                              <span className="text-[#FF9933] border-b border-[#FF9933]">
                                Test Series
                              </span>
                              <span>Material</span>
                              <span>Batch</span>
                            </div>
                          </div>

                          <div
                            className="flex flex-col justify-between px-3 py-2.5 bg-[#F4F7FC]"
                            style={{ height: 274 }}
                          >
                            <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                              <div>
                                <div className="text-[13px] font-extrabold text-[#0B1B3D]">
                                  Test Series
                                </div>
                                <div className="text-[8.5px] font-semibold text-slate-500">
                                  Bilingual Exam-Level CBT &bull; English &amp; हिन्दी
                                </div>
                              </div>
                              <div className="flex gap-1 bg-white p-[3px] rounded-[7px] border border-slate-200 text-[8px] font-extrabold">
                                <span className="bg-[#E60000] text-white px-2 py-0.5 rounded-[5px]">
                                  Paid Test Series
                                </span>
                                <span className="text-slate-600 px-2 py-0.5">Free Live Tests</span>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2.5 my-auto">
                              <div
                                className="bg-white rounded-[10px] p-2.5 flex flex-col justify-between"
                                style={{
                                  border: "1.5px solid rgba(230,0,0,0.45)",
                                  height: 172,
                                }}
                              >
                                <div>
                                  <div className="flex justify-between items-center mb-1.5">
                                    <div className="flex gap-1">
                                      <span className="bg-[#0B1B3D] text-white text-[7.5px] font-extrabold px-1.5 py-0.5 rounded">
                                        UPPCS 2027
                                      </span>
                                      <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[7px] font-extrabold px-1 py-0.5 rounded">
                                        1 Free Demo
                                      </span>
                                    </div>
                                    <span className="text-[11.5px] font-extrabold text-[#E60000]">
                                      ₹499
                                    </span>
                                  </div>
                                  <div className="text-[10.5px] font-extrabold text-[#0B1B3D] leading-snug mb-1.5">
                                    UPPCS Prelims Test Series 2027
                                  </div>
                                  <div className="text-[8px] text-slate-600 font-semibold leading-relaxed">
                                    <div>
                                      <span className="text-[#E60000]">✓</span> 15 Sectional + 10 Full Length Tests
                                    </div>
                                    <div>
                                      <span className="text-emerald-600">✓</span> Bilingual (English &amp; हिन्दी) PDFs
                                    </div>
                                    <div>
                                      <span className="text-emerald-600">✓</span> All-India Rank &amp; UP Special
                                    </div>
                                  </div>
                                </div>
                                <div className="flex gap-1.5 pt-1.5 border-t border-slate-100">
                                  <span className="flex-1 text-center bg-[#E60000] text-white text-[8.5px] font-extrabold py-1 rounded-md">
                                    Buy Now &rarr;
                                  </span>
                                  <span className="bg-amber-50 text-amber-900 border border-amber-200 text-[8px] font-extrabold px-2 py-1 rounded-md">
                                    Schedule
                                  </span>
                                </div>
                              </div>

                              <div
                                className="bg-white rounded-[10px] border border-slate-200 p-2.5 flex flex-col justify-between"
                                style={{ height: 172 }}
                              >
                                <div>
                                  <div className="flex justify-between items-center mb-1.5">
                                    <div className="flex gap-1">
                                      <span className="bg-[#0B1B3D] text-white text-[7.5px] font-extrabold px-1.5 py-0.5 rounded">
                                        UPSC CSE
                                      </span>
                                      <span className="bg-slate-100 text-slate-700 text-[7px] font-extrabold px-1 py-0.5 rounded">
                                        30 Tests
                                      </span>
                                    </div>
                                    <span className="text-[11.5px] font-extrabold text-[#E60000]">
                                      ₹799
                                    </span>
                                  </div>
                                  <div className="text-[10.5px] font-extrabold text-[#0B1B3D] leading-snug mb-1.5">
                                    UPSC CSE Prelims Test Series 2027
                                  </div>
                                  <div className="text-[8px] text-slate-600 font-semibold leading-relaxed">
                                    <div>
                                      <span className="text-[#E60000]">✓</span> 20 Sectional + 10 Full Length Tests
                                    </div>
                                    <div>
                                      <span className="text-emerald-600">✓</span> NCERT + Current Affairs Integrated
                                    </div>
                                    <div>
                                      <span className="text-emerald-600">✓</span> Detailed Model Solutions PDF
                                    </div>
                                  </div>
                                </div>
                                <div className="flex gap-1.5 pt-1.5 border-t border-slate-100">
                                  <span className="flex-1 text-center bg-[#0B1B3D] text-white text-[8.5px] font-extrabold py-1 rounded-md">
                                    View Tests &rarr;
                                  </span>
                                  <span className="bg-amber-50 text-amber-900 border border-amber-200 text-[8px] font-extrabold px-2 py-1 rounded-md">
                                    Schedule
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex justify-between text-[8px] font-bold text-slate-500 border-t border-slate-200 pt-1.5">
                              <span>✓ Instant Auto-Unlock</span>
                              <span>✓ Bilingual CBT Interface</span>
                              <span>✓ Free Demo Test Included</span>
                            </div>
                          </div>
                        </div>

                        {/* LAYER 2: Ultra-Crisp, 100% Unclipped Close-Up of UPPCS Prelims Test Series 2027 */}
                        <div
                          className="absolute inset-0 flex flex-col transition-all duration-700"
                          style={{
                            width: 516,
                            height: 326,
                            background: "linear-gradient(155deg, #F1F5FB 0%, #E7EEF9 100%)",
                            opacity: isCloseupOrBuy ? 1 : 0,
                            transform: isCloseupOrBuy ? "scale(1)" : "scale(0.93)",
                            zIndex: isCloseupOrBuy ? 10 : 5,
                            pointerEvents: isCloseupOrBuy ? "auto" : "none",
                          }}
                        >
                          <div
                            className="flex items-center justify-between px-3.5 text-white shrink-0"
                            style={{
                              height: 30,
                              background: "#0B1B3D",
                              borderBottom: "2.5px solid #E60000",
                            }}
                          >
                            <div className="flex items-center gap-1.5">
                              <img
                                src="/logo.jpg"
                                alt="ECA"
                                className="h-[17px] w-auto bg-white rounded-[3px] p-[1px]"
                              />
                              <span className="text-[9.5px] font-extrabold tracking-wide">
                                ETERNAL CIVIL ACADEMY
                              </span>
                            </div>
                            <span className="text-[8.5px] font-extrabold text-[#FF9933] bg-white/10 px-2.5 py-0.5 rounded-full">
                              Paid Test Series &bull; Featured
                            </span>
                          </div>

                          <div className="flex-1 px-4 py-3 flex items-center justify-center">
                            <div
                              className="w-full h-full bg-white rounded-[14px] overflow-hidden flex flex-col justify-between"
                              style={{
                                border: "1.5px solid rgba(11, 27, 61, 0.14)",
                                boxShadow: "0 16px 36px -10px rgba(11, 27, 61, 0.18)",
                              }}
                            >
                              <div
                                className="px-4 py-2.5 text-white flex items-center justify-between"
                                style={{
                                  background:
                                    "linear-gradient(110deg, #0B1B3D 0%, #14347A 60%, #0B1B3D 100%)",
                                  borderBottom: "3px solid #FF9933",
                                }}
                              >
                                <div className="flex items-center gap-1.5">
                                  <span className="bg-[#E60000] text-white text-[9px] font-extrabold px-2.5 py-0.5 rounded-full">
                                    UPPCS 2027
                                  </span>
                                  <span className="bg-white/15 text-amber-200 text-[9px] font-bold px-2.5 py-0.5 rounded-full">
                                    25 Scheduled Tests
                                  </span>
                                  <span className="bg-emerald-500/25 text-emerald-200 border border-emerald-400/45 text-[9px] font-bold px-2.5 py-0.5 rounded-full">
                                    1 Free Demo
                                  </span>
                                </div>
                                <div className="flex items-baseline gap-1.5">
                                  <span className="text-[11px] text-slate-300 line-through font-bold">
                                    ₹999
                                  </span>
                                  <span className="text-[20px] font-extrabold text-[#FF9933] leading-none">
                                    ₹499
                                  </span>
                                </div>
                              </div>

                              <div className="flex-1 px-4 py-3 flex flex-col justify-between">
                                <div>
                                  <div className="text-[18px] font-extrabold text-[#0B1B3D] tracking-tight leading-tight">
                                    UPPCS Prelims Test Series 2027
                                  </div>
                                  <div className="text-[10.5px] font-semibold text-slate-500 mt-0.5">
                                    GS Paper-I + CSAT Complete CBT Program &bull; Bilingual (English &amp; हिन्दी)
                                  </div>
                                </div>

                                <div className="flex flex-col gap-1.5 text-[11px]">
                                  <div className="flex items-center gap-2 font-extrabold text-[#0B1B3D]">
                                    <span className="text-[#E60000]">✓</span>
                                    <span>15 Sectional Tests + 10 Full Length Tests (Bilingual)</span>
                                  </div>
                                  <div className="flex items-center gap-2 font-semibold text-slate-700">
                                    <span className="text-emerald-600">✓</span>
                                    <span>Instant All-India Rank, Explanations &amp; Revision PDF</span>
                                  </div>
                                  <div className="flex items-center gap-2 font-semibold text-slate-700">
                                    <span className="text-emerald-600">✓</span>
                                    <span>UP Special + Current Affairs 2026&ndash;27 Integrated</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2.5 pt-2.5 border-t border-slate-200">
                                  <span
                                    className="flex-1 text-center bg-[#E60000] text-white rounded-[10px] py-2.5 px-3.5 text-[12.5px] font-extrabold transition-transform duration-150"
                                    style={{
                                      boxShadow: "0 8px 20px rgba(230,0,0,0.32)",
                                      transform:
                                        buyPhase === "click-buy" ? "scale(0.95)" : "scale(1)",
                                    }}
                                  >
                                    Buy Now &amp; Unlock &mdash; ₹499 &rarr;
                                  </span>
                                  <span className="bg-amber-50 text-amber-900 border border-amber-200 rounded-[10px] py-2.5 px-3.5 text-[11px] font-extrabold">
                                    📅 Schedule
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* LIVE BUY CHECKOUT OVERLAY (Centered, Unclipped) */}
                        <div
                          className="absolute inset-0 z-25 flex items-center justify-center transition-opacity duration-300"
                          style={{
                            background: "rgba(11, 27, 61, 0.58)",
                            backdropFilter: "blur(3px)",
                            opacity: isModalOpen ? 1 : 0,
                            pointerEvents: isModalOpen ? "auto" : "none",
                          }}
                        >
                          <div
                            className="bg-white rounded-[14px] overflow-hidden transition-transform duration-400"
                            style={{
                              width: 344,
                              boxShadow: "0 24px 50px rgba(0, 0, 0, 0.38)",
                              transform: isModalOpen
                                ? "translateY(0) scale(1)"
                                : "translateY(16px) scale(0.94)",
                            }}
                          >
                            <div
                              className="bg-[#0B1B3D] text-white px-3.5 py-2.5 flex items-center justify-between"
                              style={{ borderBottom: "2.5px solid #FF9933" }}
                            >
                              <div className="flex items-center gap-2">
                                <img
                                  src="/logo.jpg"
                                  alt="ECA"
                                  className="h-5 w-auto bg-white rounded p-[1.5px]"
                                />
                                <div>
                                  <div className="text-[10px] font-extrabold leading-tight">
                                    ETERNAL CIVIL ACADEMY
                                  </div>
                                  <div className="text-[8.5px] text-amber-200 font-semibold">
                                    Razorpay Instant Auto-Unlock
                                  </div>
                                </div>
                              </div>
                              <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/45 text-[8.5px] font-extrabold px-2 py-0.5 rounded-md">
                                🔒 UPI
                              </span>
                            </div>

                            {buyPhase !== "unlocked" ? (
                              <div className="p-3.5 flex flex-col gap-2.5">
                                <div className="bg-slate-50 border border-slate-200 rounded-[10px] px-3 py-2.5 flex items-center justify-between gap-2">
                                  <div>
                                    <div className="text-[11.5px] font-extrabold text-[#0B1B3D]">
                                      UPPCS Prelims Test Series 2027
                                    </div>
                                    <div className="text-[9px] font-semibold text-slate-500 mt-0.5">
                                      25 Bilingual CBT Tests + Solution PDFs
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <div className="text-[16px] font-extrabold text-[#E60000] leading-none">
                                      ₹499
                                    </div>
                                    <div className="text-[8px] font-extrabold text-emerald-600 mt-0.5">
                                      50% OFF
                                    </div>
                                  </div>
                                </div>

                                <div className="grid grid-cols-4 gap-1.5 text-center text-[9px] font-extrabold">
                                  <div className="py-1.5 rounded-[7px] border-2 border-[#0B1B3D] bg-blue-50 text-[#0B1B3D]">
                                    GPay
                                  </div>
                                  <div className="py-1.5 rounded-[7px] border border-slate-200 text-slate-600">
                                    PhonePe
                                  </div>
                                  <div className="py-1.5 rounded-[7px] border border-slate-200 text-slate-600">
                                    Paytm
                                  </div>
                                  <div className="py-1.5 rounded-[7px] border border-slate-200 text-slate-600">
                                    UPI ID
                                  </div>
                                </div>

                                <span
                                  className="w-full text-center bg-[#E60000] text-white rounded-[9px] py-2.5 text-[11.5px] font-extrabold transition-transform duration-150"
                                  style={{
                                    boxShadow: "0 8px 18px rgba(230,0,0,0.28)",
                                    transform:
                                      buyPhase === "click-pay" ? "scale(0.95)" : "scale(1)",
                                  }}
                                >
                                  Pay ₹499 Securely &amp; Unlock &rarr;
                                </span>
                              </div>
                            ) : (
                              <div className="px-4 py-4 text-center">
                                <div className="w-11 h-11 mx-auto mb-2 rounded-full bg-emerald-100 text-emerald-600 text-[22px] font-extrabold flex items-center justify-center">
                                  ✓
                                </div>
                                <div className="text-[14px] font-extrabold text-[#0B1B3D]">
                                  Test Series Unlocked!
                                </div>
                                <div className="text-[10.5px] font-semibold text-slate-600 mt-1 mb-3 leading-snug">
                                  <strong className="text-[#0B1B3D]">
                                    UPPCS Prelims Test Series 2027
                                  </strong>{" "}
                                  is now live in your account.
                                </div>
                                <span className="inline-block bg-[#0B1B3D] text-[#FF9933] text-[10.5px] font-extrabold px-4 py-1.5 rounded-lg">
                                  Start Test 1 Now &rarr;
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Animated Studio Pointer Cursor */}
                        <div
                          className="absolute pointer-events-none z-50"
                          style={{
                            left: cursorPos.left,
                            top: cursorPos.top,
                            opacity: cursorPos.opacity,
                            transition:
                              "left 0.72s cubic-bezier(0.16, 1, 0.3, 1), top 0.72s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.25s ease",
                            filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.35))",
                          }}
                        >
                          {rippleKey > 0 && (
                            <div
                              key={rippleKey}
                              className="eca-wave-hit absolute rounded-full"
                              style={{
                                width: 28,
                                height: 28,
                                border: "3px solid #FF9933",
                                top: -9,
                                left: -9,
                              }}
                            />
                          )}
                          <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                            <path
                              d="M5 3L19.5 12.2L12.2 13.8L9.2 21L5 3Z"
                              fill="#0B1B3D"
                              stroke="#FFFFFF"
                              strokeWidth="2"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </div>
                      </Link>
                    </div>

                    {/* MacBook Aluminum Base */}
                    <div
                      className="relative mx-auto"
                      style={{
                        width: 560,
                        height: 14,
                        background:
                          "linear-gradient(180deg, #E2E8F0 0%, #CBD5E1 48%, #94A3B8 85%, #64748B 100%)",
                        borderRadius: "2px 2px 16px 16px",
                        boxShadow: "0 18px 34px -8px rgba(11, 27, 61, 0.34)",
                      }}
                    >
                      <div
                        className="absolute top-0 left-1/2 -translate-x-1/2"
                        style={{
                          width: 72,
                          height: 5,
                          background: "linear-gradient(180deg, #94A3B8, #64748B)",
                          borderRadius: "0 0 8px 8px",
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
