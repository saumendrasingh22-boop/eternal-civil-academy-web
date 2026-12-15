"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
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
    duration: 3400,
    kicker: "START YOUR PREPARATION",
    copy: "Begin your UPSC & UPPCS journey with Eternal Civil Academy's expert mentorship.",
    sub: "Structured study roadmap, Daily Current Affairs & live bilingual quizzes.",
    type: "aspirant" as const,
    shot: "",
  },
  {
    duration: 3600,
    kicker: "INDIA'S BEST CBT PLATFORM",
    copy: "Open Eternal Civil Academy on laptop or mobile — clean, fast exam dashboard.",
    sub: "Explore Paid Test Series, Free Live Mock Tests & NCERT resources.",
    type: "wide" as const,
    shot: "WIDE SHOT • WEBSITE OPEN",
  },
  {
    duration: 3600,
    kicker: "UPPCS PRELIMS TEST SERIES 2027",
    copy: "Zoom directly into 15 Sectional + 10 Full Length Bilingual CBT Tests.",
    sub: "Includes Free Demo Test, All-India Rank & downloadable Solution PDFs.",
    type: "closeup" as const,
    shot: "CLOSE-UP • UPPCS PRELIMS 2027",
  },
  {
    duration: 7800,
    kicker: "AIM FOR TOP RANK • INSTANT ACCESS",
    copy: "Buy UPPCS Prelims Test Series 2027 in 1 click and start your tests immediately.",
    sub: "Instant UPI auto-unlock — all 25 bilingual tests open right inside your dashboard.",
    type: "buy" as const,
    shot: "LIVE BUY • TESTS UNLOCKED",
  },
];

type BuyPhase =
  | "idle"
  | "move-buy"
  | "click-buy"
  | "modal-open"
  | "move-pay"
  | "click-pay"
  | "unlocked"
  | "tests-open";

export default function CinematicHeroShowcase({
  activeFlowItem,
  liveFlowIdx,
  setLiveFlowPaused,
  scrollToDashboard,
}: CinematicHeroShowcaseProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [buyPhase, setBuyPhase] = useState<BuyPhase>("idle");
  const [rippleKey, setRippleKey] = useState(0);

  // Proportional ResizeObserver for 640x430 Artboard (Zero Clipping, Zero Initial Mobile Jump)
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [artScale, setArtScale] = useState(1);
  const [artLeft, setArtLeft] = useState(0);
  const [artMeasured, setArtMeasured] = useState(false);

  // Exact Equal-Width Headline Fitter (Line 1 === Line 2 to the exact pixel on every mobile & laptop)
  const h1BoxRef = useRef<HTMLHeadingElement | null>(null);
  const line1Ref = useRef<HTMLSpanElement | null>(null);
  const line2Ref = useRef<HTMLSpanElement | null>(null);
  const [line1Px, setLine1Px] = useState<number | null>(null);
  const [line2Px, setLine2Px] = useState<number | null>(null);

  useLayoutEffect(() => {
    const box = h1BoxRef.current;
    const l1 = line1Ref.current;
    const l2 = line2Ref.current;
    if (!box || !l1 || !l2) return;

    const fitLines = () => {
      const boxW = box.clientWidth;
      if (boxW < 120) return;
      const isDesktop = window.innerWidth >= 1024;
      // On mobile fill 99% of container (tight, equal left/right margins); on desktop cap cleanly
      const targetW = isDesktop ? Math.min(boxW * 0.99, 510) : boxW * 0.99;

      // Measure at fixed 20px base to compute exact proportional width ratio
      const prev1 = l1.style.fontSize;
      const prev2 = l2.style.fontSize;
      l1.style.fontSize = "20px";
      l2.style.fontSize = "20px";
      const w1 = l1.getBoundingClientRect().width;
      const w2 = l2.getBoundingClientRect().width;
      l1.style.fontSize = prev1;
      l2.style.fontSize = prev2;

      if (w1 > 0 && w2 > 0) {
        const s1 = Math.max(12.5, Math.min(26, (targetW / w1) * 20));
        const s2 = Math.max(15, Math.min(34, (targetW / w2) * 20));
        setLine1Px(Number(s1.toFixed(2)));
        setLine2Px(Number(s2.toFixed(2)));
      }
    };

    fitLines();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(fitLines).catch(() => {});
    }
    const ro = new ResizeObserver(fitLines);
    ro.observe(box);
    window.addEventListener("resize", fitLines);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fitLines);
    };
  }, []);

  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || 640;
      const s = Math.min(w / 640, 1);
      setArtScale(s);
      setArtLeft(Math.max(0, (w - 640 * s) / 2));
      setArtMeasured(true);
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

  // Automatic 4-Stage Loop
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setActiveIdx((prev) => (prev + 1) % HERO_SCENES.length);
    }, HERO_SCENES[activeIdx].duration);
    return () => window.clearTimeout(timer);
  }, [activeIdx]);

  // Choreographed Buy -> Green Tick -> Tests Open Sequence in Stage 4
  useEffect(() => {
    if (HERO_SCENES[activeIdx].type !== "buy") {
      setBuyPhase("idle");
      return;
    }
    setBuyPhase("idle");
    const t1 = window.setTimeout(() => setBuyPhase("move-buy"), 160);
    const t2 = window.setTimeout(() => {
      setBuyPhase("click-buy");
      setRippleKey((k) => k + 1);
    }, 1020);
    const t3 = window.setTimeout(() => setBuyPhase("modal-open"), 1300);
    const t4 = window.setTimeout(() => setBuyPhase("move-pay"), 1950);
    const t5 = window.setTimeout(() => {
      setBuyPhase("click-pay");
      setRippleKey((k) => k + 1);
    }, 2850);
    const t6 = window.setTimeout(() => setBuyPhase("unlocked"), 3200);
    const t7 = window.setTimeout(() => setBuyPhase("tests-open"), 4650);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
      window.clearTimeout(t5);
      window.clearTimeout(t6);
      window.clearTimeout(t7);
    };
  }, [activeIdx]);

  const scene = HERO_SCENES[activeIdx];
  const isLaptop = scene.type !== "aspirant";
  const isWide = scene.type === "wide";
  const isTestsOpen = scene.type === "buy" && buyPhase === "tests-open";
  const isCloseupCardVisible =
    (scene.type === "closeup" || scene.type === "buy") && !isTestsOpen;
  const isModalOpen =
    scene.type === "buy" &&
    (buyPhase === "modal-open" ||
      buyPhase === "move-pay" ||
      buyPhase === "click-pay" ||
      buyPhase === "unlocked");

  const cursorPos = (() => {
    if (scene.type !== "buy" || buyPhase === "unlocked" || buyPhase === "tests-open") {
      return { left: 420, top: 95, opacity: 0 };
    }
    if (buyPhase === "idle") return { left: 420, top: 95, opacity: 1 };
    if (buyPhase === "move-buy" || buyPhase === "click-buy" || buyPhase === "modal-open") {
      return { left: 195, top: 276, opacity: 1 };
    }
    return { left: 260, top: 244, opacity: 1 };
  })();

  const activeShotLabel =
    isTestsOpen
      ? "TESTS UNLOCKED • READY TO ATTEMPT"
      : buyPhase === "unlocked"
      ? "PAYMENT VERIFIED • UNLOCKING..."
      : scene.shot || "WIDE SHOT • WEBSITE OPEN";

  return (
    <section
      id="eca-hero-section"
      className="bg-white border-b border-slate-200 overflow-hidden relative transition-colors duration-300"
      style={{
        backgroundImage:
          "repeating-linear-gradient(132deg, transparent 0px, transparent 118px, rgba(11, 27, 61, 0.04) 118px, rgba(11, 27, 61, 0.04) 120px)",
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
          50% { transform: translateY(-6px); }
        }
        @keyframes ecaWaveHit {
          0% { transform: scale(0.2); opacity: 1; }
          100% { transform: scale(2.4); opacity: 0; }
        }
        @keyframes ecaRowPop {
          0% { opacity: 0; transform: translateY(8px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        .eca-wipe-1 { animation: ecaWipeReveal 0.78s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .eca-wipe-2 { animation: ecaWipeReveal 0.88s cubic-bezier(0.22, 1, 0.36, 1) 0.08s both; }
        .eca-wipe-3 { animation: ecaWipeReveal 0.92s cubic-bezier(0.22, 1, 0.36, 1) 0.14s both; }
        .eca-wipe-beam { animation: ecaWipeBeam 0.82s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .eca-float-soft { animation: ecaFloatSoft 4.6s ease-in-out infinite; }
        .eca-wave-hit { animation: ecaWaveHit 0.55s ease-out forwards; }
        .eca-row-pop-1 { animation: ecaRowPop 0.42s cubic-bezier(0.16, 1, 0.3, 1) 0.05s both; }
        .eca-row-pop-2 { animation: ecaRowPop 0.42s cubic-bezier(0.16, 1, 0.3, 1) 0.16s both; }
        .eca-row-pop-3 { animation: ecaRowPop 0.42s cubic-bezier(0.16, 1, 0.3, 1) 0.27s both; }

        /* Dedicated Light Mode Hero Text Palette */
        .eca-hero-h1-base { color: #0B1B3D; }
        .eca-hero-h1-accent { color: #E60000; }
        .eca-hero-h1-exam { color: #14347A; }
        .eca-hero-wipe-kicker { color: #E60000; }
        .eca-hero-wipe-copy { color: #0B1B3D; }
        .eca-hero-wipe-sub { color: #475569; }
        .eca-hero-wipe-bar { border-left-color: #FF9933; }

        /* Dedicated High-Contrast Dark Mode Hero Text Palette (html.eca-dark) */
        html.eca-dark .eca-hero-h1-base { color: #F8FAFC !important; }
        html.eca-dark .eca-hero-h1-accent { color: #FF9933 !important; }
        html.eca-dark .eca-hero-h1-exam { color: #60A5FA !important; }
        html.eca-dark .eca-hero-wipe-kicker { color: #FF9933 !important; }
        html.eca-dark .eca-hero-wipe-copy { color: #F8FAFC !important; }
        html.eca-dark .eca-hero-wipe-sub { color: #CBD5E1 !important; }
        html.eca-dark .eca-hero-wipe-bar { border-left-color: #FF9933 !important; }
      `}</style>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-center">
          {/* LEFT COLUMN (5 cols on lg): Exact Equal-Width 2-Line Headline + Wipe Editorial Copy + Real CTAs + Live Ticker */}
          <div className="lg:col-span-5 space-y-3.5">
            <h1
              ref={h1BoxRef}
              className="w-full font-black tracking-tight leading-[1.18] flex flex-col items-center lg:items-start"
            >
              <span
                ref={line1Ref}
                className="eca-hero-h1-base block whitespace-nowrap"
                style={{
                  fontSize: line1Px ? `${line1Px}px` : "clamp(14.5px, 4.45vw, 24px)",
                }}
              >
                India&apos;s Smartest{" "}
                <span className="eca-hero-h1-accent">Test Series &amp; Guidance</span>
              </span>
              <span
                ref={line2Ref}
                className="eca-hero-h1-base block whitespace-nowrap mt-0.5"
                style={{
                  fontSize: line2Px ? `${line2Px}px` : "clamp(19.5px, 6.05vw, 31px)",
                }}
              >
                for <span className="eca-hero-h1-exam">UPSC &amp; State PCS Exams.</span>
              </span>
            </h1>

            {/* Pure Editorial Left-to-Right WIPE Text Reveal (Dedicated Light & Dark Colors) */}
            <div
              key={activeIdx}
              className="eca-hero-wipe-bar relative pl-3.5 py-1 border-l-[3.5px] min-h-[76px] flex flex-col justify-center overflow-hidden"
            >
              <div
                className="eca-wipe-beam absolute top-0 bottom-0 w-1 pointer-events-none"
                style={{
                  background: "linear-gradient(180deg, transparent, #FF9933 35%, #E60000 65%, transparent)",
                  boxShadow: "0 0 16px 3px rgba(255, 153, 51, 0.6)",
                }}
              />
              <div className="eca-wipe-1 eca-hero-wipe-kicker text-[10.5px] font-black uppercase tracking-[0.09em]">
                {scene.kicker}
              </div>
              <p className="eca-wipe-2 eca-hero-wipe-copy mt-1 text-[13px] sm:text-[14px] font-extrabold leading-snug">
                {scene.copy}
              </p>
              <p className="eca-wipe-3 eca-hero-wipe-sub mt-0.5 text-[11.5px] font-semibold leading-snug">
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

          {/* RIGHT COLUMN (7 cols on lg): Zero-Clipping Auto-Scaled 640x430 Studio Artboard (Zero CLS / Zero Mobile Jump) */}
          <div className="lg:col-span-7">
            <div
              ref={hostRef}
              className="w-full max-w-[640px] mx-auto relative overflow-hidden"
              style={{
                aspectRatio: "640 / 430",
              }}
            >
              {/* Pre-hydration exact-size responsive frame so the aspirant photo NEVER flashes giant in bottom-right on mobile */}
              {!artMeasured && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <img
                    src="/hero/aspirant-circle.webp"
                    alt="UPSC & UPPCS Aspirant"
                    width={330}
                    height={400}
                    loading="eager"
                    fetchPriority="high"
                    className="block select-none object-contain h-[91.16%] w-auto"
                    style={{
                      filter: "drop-shadow(0 18px 28px rgba(11, 27, 61, 0.22))",
                    }}
                  />
                </div>
              )}
              <div
                style={{
                  width: 640,
                  height: 430,
                  position: "absolute",
                  top: 0,
                  left: artLeft,
                  transformOrigin: "top left",
                  transform: `scale(${artScale})`,
                  visibility: artMeasured ? "visible" : "hidden",
                }}
              >
                {/* SCENE 1: Clean, Original Single Female Aspirant Photo (NO Double Circle, NO Extra Background) */}
                <div
                  className="absolute inset-0 flex items-center justify-center transition-all duration-700"
                  style={{
                    opacity: isLaptop ? 0 : 1,
                    transform: isLaptop ? "scale(0.92) translateY(14px)" : "scale(1) translateY(0)",
                    pointerEvents: isLaptop ? "none" : "auto",
                  }}
                >
                  <img
                    src="/hero/aspirant-circle.webp"
                    alt="UPSC & UPPCS Aspirant"
                    width={330}
                    height={400}
                    decoding="async"
                    className="eca-float-soft block select-none object-contain"
                    style={{
                      height: 392,
                      width: "auto",
                      filter: "drop-shadow(0 18px 28px rgba(11, 27, 61, 0.22))",
                    }}
                  />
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
                        className="inline-flex items-center gap-2 text-[10.5px] font-extrabold uppercase tracking-[0.08em] px-3.5 py-1 rounded-full"
                        style={{
                          background: "#0B1B3D",
                          color: "#FFFFFF",
                          boxShadow: "0 8px 20px rgba(11, 27, 61, 0.25)",
                          border: "1px solid rgba(255, 153, 51, 0.5)",
                        }}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ background: isTestsOpen ? "#34D399" : "#FF9933" }}
                        />
                        <span>{activeShotLabel}</span>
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
                        <div className="w-1 h-1 rounded-full" style={{ background: "#334155" }} />
                      </div>

                      {/* Fixed 516x326 Pixel Display (Inline Light Colors So Dark Mode Never Breaks Mini-Screen!) */}
                      <Link
                        href="/test-series"
                        aria-label="Open UPPCS Prelims Test Series 2027"
                        className="block relative overflow-hidden"
                        style={{
                          width: 516,
                          height: 326,
                          borderRadius: 9,
                          background: "#F8FAFC",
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
                            className="flex items-center justify-between px-2.5 font-semibold"
                            style={{ height: 22, background: "#0F172A", color: "#CBD5E1", fontSize: 8.5 }}
                          >
                            <div className="flex gap-1">
                              <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#FF5F56" }} />
                              <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#FFBD2E" }} />
                              <span className="w-1.5 h-1.5 rounded-full" style={{ background: "#27C93F" }} />
                            </div>
                            <div
                              className="px-3 py-0.5 rounded-full text-[8px]"
                              style={{ background: "#1E293B", color: "#F1F5F9" }}
                            >
                              🔒 www.eternalcivilacademy.com/test-series
                            </div>
                            <div style={{ color: "#4ADE80", fontWeight: 800 }}>● LIVE</div>
                          </div>

                          <div
                            className="flex items-center justify-between px-3"
                            style={{
                              height: 30,
                              background: "#0B1B3D",
                              color: "#FFFFFF",
                              borderBottom: "2px solid #E60000",
                            }}
                          >
                            <div className="flex items-center gap-1.5">
                              <img
                                src="/logo.jpg"
                                alt="ECA"
                                style={{ height: 17, width: "auto", background: "#FFFFFF", borderRadius: 3, padding: 1 }}
                              />
                              <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: "0.03em", color: "#FFFFFF" }}>
                                ETERNAL CIVIL ACADEMY
                              </span>
                            </div>
                            <div className="flex gap-3" style={{ fontSize: 8.5, fontWeight: 700, color: "#E2E8F0" }}>
                              <span>Home</span>
                              <span>Daily CA</span>
                              <span style={{ color: "#FF9933", borderBottom: "1.5px solid #FF9933" }}>
                                Test Series
                              </span>
                              <span>Material</span>
                              <span>Batch</span>
                            </div>
                          </div>

                          <div
                            className="flex flex-col justify-between px-3 py-2.5"
                            style={{ height: 274, background: "#F4F7FC" }}
                          >
                            <div
                              className="flex items-center justify-between pb-1.5"
                              style={{ borderBottom: "1px solid #E2E8F0" }}
                            >
                              <div>
                                <div style={{ fontSize: 13, fontWeight: 800, color: "#0B1B3D" }}>
                                  Test Series
                                </div>
                                <div style={{ fontSize: 8.5, fontWeight: 600, color: "#64748B" }}>
                                  Bilingual Exam-Level CBT &bull; English &amp; हिन्दी
                                </div>
                              </div>
                              <div
                                className="flex gap-1 p-[3px] rounded-[7px]"
                                style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", fontSize: 8, fontWeight: 800 }}
                              >
                                <span style={{ background: "#E60000", color: "#FFFFFF", padding: "3px 9px", borderRadius: 5 }}>
                                  Paid Test Series
                                </span>
                                <span style={{ color: "#475569", padding: "3px 9px" }}>Free Live Tests</span>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2.5 my-auto">
                              <div
                                className="rounded-[10px] p-2.5 flex flex-col justify-between"
                                style={{
                                  background: "#FFFFFF",
                                  border: "1.5px solid rgba(230,0,0,0.45)",
                                  height: 172,
                                }}
                              >
                                <div>
                                  <div className="flex justify-between items-center mb-1.5">
                                    <div className="flex gap-1">
                                      <span style={{ background: "#0B1B3D", color: "#FFFFFF", fontSize: 7.5, fontWeight: 800, padding: "2px 6px", borderRadius: 4 }}>
                                        UPPCS 2027
                                      </span>
                                      <span style={{ background: "#ECFDF5", color: "#047857", border: "1px solid #A7F3D0", fontSize: 7, fontWeight: 800, padding: "2px 5px", borderRadius: 4 }}>
                                        1 Free Demo
                                      </span>
                                    </div>
                                    <span style={{ fontSize: 11.5, fontWeight: 800, color: "#E60000" }}>₹499</span>
                                  </div>
                                  <div style={{ fontSize: 10.5, fontWeight: 800, color: "#0B1B3D", lineHeight: 1.3, marginBottom: 6 }}>
                                    UPPCS Prelims Test Series 2027
                                  </div>
                                  <div style={{ fontSize: 8, color: "#475569", fontWeight: 600, lineHeight: 1.55 }}>
                                    <div><span style={{ color: "#E60000" }}>✓</span> 15 Sectional + 10 Full Length Tests</div>
                                    <div><span style={{ color: "#059669" }}>✓</span> Bilingual (English &amp; हिन्दी) PDFs</div>
                                    <div><span style={{ color: "#059669" }}>✓</span> All-India Rank &amp; UP Special</div>
                                  </div>
                                </div>
                                <div className="flex gap-1.5 pt-1.5" style={{ borderTop: "1px solid #F1F5F9" }}>
                                  <span style={{ flex: 1, textAlign: "center", background: "#E60000", color: "#FFFFFF", fontSize: 8.5, fontWeight: 800, padding: "5px 0", borderRadius: 6 }}>
                                    Buy Now &rarr;
                                  </span>
                                  <span style={{ background: "#FFFBEB", color: "#92400E", border: "1px solid #FDE68A", fontSize: 8, fontWeight: 800, padding: "5px 7px", borderRadius: 6 }}>
                                    Schedule
                                  </span>
                                </div>
                              </div>

                              <div
                                className="rounded-[10px] p-2.5 flex flex-col justify-between"
                                style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", height: 172 }}
                              >
                                <div>
                                  <div className="flex justify-between items-center mb-1.5">
                                    <div className="flex gap-1">
                                      <span style={{ background: "#0B1B3D", color: "#FFFFFF", fontSize: 7.5, fontWeight: 800, padding: "2px 6px", borderRadius: 4 }}>
                                        UPSC CSE
                                      </span>
                                      <span style={{ background: "#F1F5F9", color: "#334155", fontSize: 7, fontWeight: 800, padding: "2px 5px", borderRadius: 4 }}>
                                        30 Tests
                                      </span>
                                    </div>
                                    <span style={{ fontSize: 11.5, fontWeight: 800, color: "#E60000" }}>₹799</span>
                                  </div>
                                  <div style={{ fontSize: 10.5, fontWeight: 800, color: "#0B1B3D", lineHeight: 1.3, marginBottom: 6 }}>
                                    UPSC CSE Prelims Test Series 2027
                                  </div>
                                  <div style={{ fontSize: 8, color: "#475569", fontWeight: 600, lineHeight: 1.55 }}>
                                    <div><span style={{ color: "#E60000" }}>✓</span> 20 Sectional + 10 Full Length Tests</div>
                                    <div><span style={{ color: "#059669" }}>✓</span> NCERT + Current Affairs Integrated</div>
                                    <div><span style={{ color: "#059669" }}>✓</span> Detailed Model Solutions PDF</div>
                                  </div>
                                </div>
                                <div className="flex gap-1.5 pt-1.5" style={{ borderTop: "1px solid #F1F5F9" }}>
                                  <span style={{ flex: 1, textAlign: "center", background: "#0B1B3D", color: "#FFFFFF", fontSize: 8.5, fontWeight: 800, padding: "5px 0", borderRadius: 6 }}>
                                    View Tests &rarr;
                                  </span>
                                  <span style={{ background: "#FFFBEB", color: "#92400E", border: "1px solid #FDE68A", fontSize: 8, fontWeight: 800, padding: "5px 7px", borderRadius: 6 }}>
                                    Schedule
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div
                              className="flex justify-between pt-1.5"
                              style={{ fontSize: 8, fontWeight: 700, color: "#64748B", borderTop: "1px solid #E2E8F0" }}
                            >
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
                            opacity: isCloseupCardVisible ? 1 : 0,
                            transform: isCloseupCardVisible ? "scale(1)" : "scale(0.93)",
                            zIndex: isCloseupCardVisible ? 10 : 5,
                            pointerEvents: isCloseupCardVisible ? "auto" : "none",
                          }}
                        >
                          <div
                            className="flex items-center justify-between px-3.5 shrink-0"
                            style={{
                              height: 30,
                              background: "#0B1B3D",
                              color: "#FFFFFF",
                              borderBottom: "2.5px solid #E60000",
                            }}
                          >
                            <div className="flex items-center gap-1.5">
                              <img
                                src="/logo.jpg"
                                alt="ECA"
                                style={{ height: 17, width: "auto", background: "#FFFFFF", borderRadius: 3, padding: 1 }}
                              />
                              <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: "0.03em", color: "#FFFFFF" }}>
                                ETERNAL CIVIL ACADEMY
                              </span>
                            </div>
                            <span
                              style={{
                                fontSize: 8.5,
                                fontWeight: 800,
                                color: "#FF9933",
                                background: "rgba(255,255,255,0.12)",
                                padding: "3px 9px",
                                borderRadius: 999,
                              }}
                            >
                              Paid Test Series &bull; Featured
                            </span>
                          </div>

                          <div className="flex-1 px-4 py-3 flex items-center justify-center">
                            <div
                              className="w-full h-full rounded-[14px] overflow-hidden flex flex-col justify-between"
                              style={{
                                background: "#FFFFFF",
                                border: "1.5px solid rgba(11, 27, 61, 0.14)",
                                boxShadow: "0 16px 36px -10px rgba(11, 27, 61, 0.18)",
                              }}
                            >
                              <div
                                className="px-4 py-2.5 flex items-center justify-between"
                                style={{
                                  background:
                                    "linear-gradient(110deg, #0B1B3D 0%, #14347A 60%, #0B1B3D 100%)",
                                  color: "#FFFFFF",
                                  borderBottom: "3px solid #FF9933",
                                }}
                              >
                                <div className="flex items-center gap-1.5">
                                  <span style={{ background: "#E60000", color: "#FFFFFF", fontSize: 9, fontWeight: 800, padding: "3px 9px", borderRadius: 999 }}>
                                    UPPCS 2027
                                  </span>
                                  <span style={{ background: "rgba(255,255,255,0.16)", color: "#FDE68A", fontSize: 9, fontWeight: 700, padding: "3px 9px", borderRadius: 999 }}>
                                    25 Scheduled Tests
                                  </span>
                                  <span style={{ background: "rgba(16,185,129,0.25)", color: "#A7F3D0", border: "1px solid rgba(52,211,153,0.45)", fontSize: 9, fontWeight: 700, padding: "3px 9px", borderRadius: 999 }}>
                                    1 Free Demo
                                  </span>
                                </div>
                                <div className="flex items-baseline gap-1.5">
                                  <span style={{ fontSize: 11, color: "#CBD5E1", textDecoration: "line-through", fontWeight: 700 }}>
                                    ₹999
                                  </span>
                                  <span style={{ fontSize: 20, fontWeight: 800, color: "#FF9933", lineHeight: 1 }}>
                                    ₹499
                                  </span>
                                </div>
                              </div>

                              <div className="flex-1 px-4 py-3 flex flex-col justify-between">
                                <div>
                                  <div style={{ fontSize: 18, fontWeight: 800, color: "#0B1B3D", letterSpacing: "-0.015em", lineHeight: 1.2 }}>
                                    UPPCS Prelims Test Series 2027
                                  </div>
                                  <div style={{ fontSize: 10.5, fontWeight: 600, color: "#64748B", marginTop: 3 }}>
                                    GS Paper-I + CSAT Complete CBT Program &bull; Bilingual (English &amp; हिन्दी)
                                  </div>
                                </div>

                                <div className="flex flex-col gap-1.5" style={{ fontSize: 11 }}>
                                  <div className="flex items-center gap-2" style={{ fontWeight: 800, color: "#0B1B3D" }}>
                                    <span style={{ color: "#E60000" }}>✓</span>
                                    <span>15 Sectional Tests + 10 Full Length Tests (Bilingual)</span>
                                  </div>
                                  <div className="flex items-center gap-2" style={{ fontWeight: 600, color: "#334155" }}>
                                    <span style={{ color: "#059669" }}>✓</span>
                                    <span>Instant All-India Rank, Explanations &amp; Revision PDF</span>
                                  </div>
                                  <div className="flex items-center gap-2" style={{ fontWeight: 600, color: "#334155" }}>
                                    <span style={{ color: "#059669" }}>✓</span>
                                    <span>UP Special + Current Affairs 2026&ndash;27 Integrated</span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2.5 pt-2.5" style={{ borderTop: "1px solid #E2E8F0" }}>
                                  <span
                                    className="flex-1 text-center rounded-[10px] py-2.5 px-3.5 transition-transform duration-150"
                                    style={{
                                      background: "#E60000",
                                      color: "#FFFFFF",
                                      fontSize: 12.5,
                                      fontWeight: 800,
                                      boxShadow: "0 8px 20px rgba(230,0,0,0.32)",
                                      transform:
                                        buyPhase === "click-buy" ? "scale(0.95)" : "scale(1)",
                                    }}
                                  >
                                    Buy Now &amp; Unlock &mdash; ₹499 &rarr;
                                  </span>
                                  <span
                                    className="rounded-[10px] py-2.5 px-3.5"
                                    style={{
                                      background: "#FFFBEB",
                                      color: "#92400E",
                                      border: "1px solid #FDE68A",
                                      fontSize: 11,
                                      fontWeight: 800,
                                    }}
                                  >
                                    📅 Schedule
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* LAYER 3 (NEW!): AFTER GREEN TICK -> ACTUAL UNLOCKED TESTS OPENING LIVE! */}
                        <div
                          className="absolute inset-0 flex flex-col transition-all duration-500"
                          style={{
                            width: 516,
                            height: 326,
                            background: "#F4F7FC",
                            opacity: isTestsOpen ? 1 : 0,
                            transform: isTestsOpen ? "scale(1)" : "scale(0.96)",
                            zIndex: isTestsOpen ? 18 : 4,
                            pointerEvents: isTestsOpen ? "auto" : "none",
                          }}
                        >
                          {/* Unlocked Series Header Bar */}
                          <div
                            className="px-3.5 py-2.5 flex items-center justify-between shrink-0"
                            style={{
                              background: "linear-gradient(110deg, #0B1B3D 0%, #14347A 65%, #0B1B3D 100%)",
                              color: "#FFFFFF",
                              borderBottom: "3px solid #10B981",
                            }}
                          >
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span
                                  style={{
                                    background: "#10B981",
                                    color: "#FFFFFF",
                                    fontSize: 8,
                                    fontWeight: 900,
                                    padding: "2px 7px",
                                    borderRadius: 999,
                                  }}
                                >
                                  ✓ UNLOCKED
                                </span>
                                <span style={{ fontSize: 8.5, fontWeight: 700, color: "#A7F3D0" }}>
                                  All 25 Tests Active Now
                                </span>
                              </div>
                              <div style={{ fontSize: 13.5, fontWeight: 800, color: "#FFFFFF", marginTop: 2 }}>
                                UPPCS Prelims Test Series 2027
                              </div>
                            </div>
                            <span
                              style={{
                                background: "rgba(255,153,51,0.18)",
                                color: "#FF9933",
                                border: "1px solid rgba(255,153,51,0.45)",
                                fontSize: 8.5,
                                fontWeight: 800,
                                padding: "4px 9px",
                                borderRadius: 8,
                              }}
                            >
                              Bilingual CBT
                            </span>
                          </div>

                          {/* Live Unlocked Tests List */}
                          <div className="flex-1 p-3 flex flex-col justify-between gap-2">
                            {/* Test 1 */}
                            <div
                              className={isTestsOpen ? "eca-row-pop-1" : ""}
                              style={{
                                background: "#FFFFFF",
                                border: "1.5px solid #10B981",
                                borderRadius: 10,
                                padding: "9px 12px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                boxShadow: "0 4px 12px rgba(16,185,129,0.12)",
                              }}
                            >
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span style={{ background: "#0B1B3D", color: "#FFFFFF", fontSize: 7.5, fontWeight: 800, padding: "2px 6px", borderRadius: 4 }}>
                                    TEST 01
                                  </span>
                                  <span style={{ color: "#059669", fontSize: 8, fontWeight: 800 }}>
                                    ● LIVE NOW
                                  </span>
                                </div>
                                <div style={{ fontSize: 11, fontWeight: 800, color: "#0B1B3D", marginTop: 3 }}>
                                  GS Paper-I: Indian Polity &amp; Constitution
                                </div>
                                <div style={{ fontSize: 8.5, fontWeight: 600, color: "#64748B", marginTop: 1 }}>
                                  150 MCQs &bull; 120 Mins &bull; English &amp; हिन्दी + Solution PDF
                                </div>
                              </div>
                              <span
                                style={{
                                  background: "#16A34A",
                                  color: "#FFFFFF",
                                  fontSize: 9.5,
                                  fontWeight: 800,
                                  padding: "7px 12px",
                                  borderRadius: 8,
                                  flexShrink: 0,
                                }}
                              >
                                Start Test &rarr;
                              </span>
                            </div>

                            {/* Test 2 */}
                            <div
                              className={isTestsOpen ? "eca-row-pop-2" : ""}
                              style={{
                                background: "#FFFFFF",
                                border: "1px solid #E2E8F0",
                                borderRadius: 10,
                                padding: "8px 12px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                              }}
                            >
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span style={{ background: "#14347A", color: "#FFFFFF", fontSize: 7.5, fontWeight: 800, padding: "2px 6px", borderRadius: 4 }}>
                                    TEST 02
                                  </span>
                                  <span style={{ color: "#059669", fontSize: 8, fontWeight: 800 }}>
                                    ✓ UNLOCKED
                                  </span>
                                </div>
                                <div style={{ fontSize: 11, fontWeight: 800, color: "#0B1B3D", marginTop: 2 }}>
                                  GS Paper-I: Modern History &amp; UP Special
                                </div>
                                <div style={{ fontSize: 8.5, fontWeight: 600, color: "#64748B" }}>
                                  150 MCQs &bull; 120 Mins &bull; Detailed Explanation PDF
                                </div>
                              </div>
                              <span
                                style={{
                                  background: "#0B1B3D",
                                  color: "#FFFFFF",
                                  fontSize: 9.5,
                                  fontWeight: 800,
                                  padding: "7px 12px",
                                  borderRadius: 8,
                                  flexShrink: 0,
                                }}
                              >
                                Start Test &rarr;
                              </span>
                            </div>

                            {/* Test 3 */}
                            <div
                              className={isTestsOpen ? "eca-row-pop-3" : ""}
                              style={{
                                background: "#FFFFFF",
                                border: "1px solid #E2E8F0",
                                borderRadius: 10,
                                padding: "8px 12px",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                              }}
                            >
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span style={{ background: "#14347A", color: "#FFFFFF", fontSize: 7.5, fontWeight: 800, padding: "2px 6px", borderRadius: 4 }}>
                                    TEST 03
                                  </span>
                                  <span style={{ color: "#059669", fontSize: 8, fontWeight: 800 }}>
                                    ✓ UNLOCKED
                                  </span>
                                </div>
                                <div style={{ fontSize: 11, fontWeight: 800, color: "#0B1B3D", marginTop: 2 }}>
                                  GS Paper-I: Geography &amp; Environment
                                </div>
                                <div style={{ fontSize: 8.5, fontWeight: 600, color: "#64748B" }}>
                                  150 MCQs &bull; 120 Mins &bull; All-India Rank Report
                                </div>
                              </div>
                              <span
                                style={{
                                  background: "#0B1B3D",
                                  color: "#FFFFFF",
                                  fontSize: 9.5,
                                  fontWeight: 800,
                                  padding: "7px 12px",
                                  borderRadius: 8,
                                  flexShrink: 0,
                                }}
                              >
                                Start Test &rarr;
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* LIVE BUY CHECKOUT OVERLAY (Centered, Unclipped, Inline Light Colors) */}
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
                            className="rounded-[14px] overflow-hidden transition-transform duration-400"
                            style={{
                              width: 344,
                              background: "#FFFFFF",
                              boxShadow: "0 24px 50px rgba(0, 0, 0, 0.38)",
                              transform: isModalOpen
                                ? "translateY(0) scale(1)"
                                : "translateY(16px) scale(0.94)",
                            }}
                          >
                            <div
                              className="px-3.5 py-2.5 flex items-center justify-between"
                              style={{
                                background: "#0B1B3D",
                                color: "#FFFFFF",
                                borderBottom: "2.5px solid #FF9933",
                              }}
                            >
                              <div className="flex items-center gap-2">
                                <img
                                  src="/logo.jpg"
                                  alt="ECA"
                                  style={{ height: 20, width: "auto", background: "#FFFFFF", borderRadius: 4, padding: 1.5 }}
                                />
                                <div>
                                  <div style={{ fontSize: 10, fontWeight: 800, lineHeight: 1.1, color: "#FFFFFF" }}>
                                    ETERNAL CIVIL ACADEMY
                                  </div>
                                  <div style={{ fontSize: 8.5, color: "#FDE68A", fontWeight: 600 }}>
                                    Razorpay Instant Auto-Unlock
                                  </div>
                                </div>
                              </div>
                              <span
                                style={{
                                  background: "rgba(16,185,129,0.22)",
                                  color: "#6EE7B7",
                                  border: "1px solid rgba(52,211,153,0.45)",
                                  fontSize: 8.5,
                                  fontWeight: 800,
                                  padding: "2px 7px",
                                  borderRadius: 6,
                                }}
                              >
                                🔒 UPI
                              </span>
                            </div>

                            {buyPhase !== "unlocked" ? (
                              <div className="p-3.5 flex flex-col gap-2.5">
                                <div
                                  className="rounded-[10px] px-3 py-2.5 flex items-center justify-between gap-2"
                                  style={{ background: "#F8FAFC", border: "1px solid #E2E8F0" }}
                                >
                                  <div>
                                    <div style={{ fontSize: 11.5, fontWeight: 800, color: "#0B1B3D" }}>
                                      UPPCS Prelims Test Series 2027
                                    </div>
                                    <div style={{ fontSize: 9, fontWeight: 600, color: "#64748B", marginTop: 2 }}>
                                      25 Bilingual CBT Tests + Solution PDFs
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <div style={{ fontSize: 16, fontWeight: 800, color: "#E60000", lineHeight: 1 }}>
                                      ₹499
                                    </div>
                                    <div style={{ fontSize: 8, fontWeight: 800, color: "#059669", marginTop: 2 }}>
                                      50% OFF
                                    </div>
                                  </div>
                                </div>

                                <div className="grid grid-cols-4 gap-1.5 text-center" style={{ fontSize: 9, fontWeight: 800 }}>
                                  <div style={{ padding: "6px 0", borderRadius: 7, border: "2px solid #0B1B3D", background: "#EFF6FF", color: "#0B1B3D" }}>
                                    GPay
                                  </div>
                                  <div style={{ padding: "6px 0", borderRadius: 7, border: "1px solid #E2E8F0", color: "#475569" }}>
                                    PhonePe
                                  </div>
                                  <div style={{ padding: "6px 0", borderRadius: 7, border: "1px solid #E2E8F0", color: "#475569" }}>
                                    Paytm
                                  </div>
                                  <div style={{ padding: "6px 0", borderRadius: 7, border: "1px solid #E2E8F0", color: "#475569" }}>
                                    UPI ID
                                  </div>
                                </div>

                                <span
                                  className="w-full text-center rounded-[9px] py-2.5 transition-transform duration-150"
                                  style={{
                                    background: "#E60000",
                                    color: "#FFFFFF",
                                    fontSize: 11.5,
                                    fontWeight: 800,
                                    boxShadow: "0 8px 18px rgba(230,0,0,0.28)",
                                    transform:
                                      buyPhase === "click-pay" ? "scale(0.95)" : "scale(1)",
                                  }}
                                >
                                  Pay ₹499 Securely &amp; Unlock &rarr;
                                </span>
                              </div>
                            ) : (
                              <div className="px-4 py-5 text-center">
                                <div
                                  className="w-12 h-12 mx-auto mb-2.5 rounded-full flex items-center justify-center"
                                  style={{ background: "#DCFCE7", color: "#16A34A", fontSize: 26, fontWeight: 900 }}
                                >
                                  ✓
                                </div>
                                <div style={{ fontSize: 15, fontWeight: 800, color: "#0B1B3D" }}>
                                  Payment Successful!
                                </div>
                                <div style={{ fontSize: 10.5, fontWeight: 600, color: "#475569", marginTop: 4 }}>
                                  Opening <strong style={{ color: "#0B1B3D" }}>UPPCS Prelims Test Series 2027</strong>...
                                </div>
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
