"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Sparkles,
  X,
  Bell,
  ArrowRight,
  Gift,
  Clock,
  GraduationCap,
  FileCheck2,
  Copy,
  Check,
} from "lucide-react";

// Auto-expires automatically at 2 January 2027, 11:59:59 PM IST
const OFFER_END_MS = new Date("2027-01-02T23:59:59+05:30").getTime();
const COUPON_CODE = "HELLO2027";

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

interface LoggedStudent {
  firstName: string;
}

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  color: string;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alpha: number;
  decay: number;
  size: number;
  color: string;
  twinkle: boolean;
}

interface FlashHalo {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color: string;
}

const FIREWORK_PALETTES = [
  ["#FDE68A", "#FBBF24", "#F59E0B", "#FFFBEB"], // Royal Gold
  ["#FDE047", "#FB7185", "#F43F5E", "#FFF1F2"], // Festive Rose-Gold
  ["#7DD3FC", "#38BDF8", "#FDE68A", "#FFFFFF"], // Sky Cyan & Gold
  ["#6EE7B7", "#34D399", "#FCD34D", "#ECFDF5"], // Emerald & Gold
  ["#E9D5FF", "#C084FC", "#FBBF24", "#FFFFFF"], // Violet & Champagne
];

function computeTimeLeft(nowMs: number): TimeLeft | null {
  const diff = OFFER_END_MS - nowMs;
  if (diff <= 0) return null;
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds };
}

function readLoggedInStudent(): LoggedStudent | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem("eca_student_profile_v1");
    if (!raw) return null;
    const p = JSON.parse(raw);
    const hasIdentity = Boolean(
      (typeof p?.email === "string" && p.email.trim()) ||
        (typeof p?.phone === "string" && p.phone.trim()) ||
        (typeof p?.studentCode === "string" && p.studentCode.trim()) ||
        (typeof p?.fullName === "string" && p.fullName.trim())
    );
    if (!hasIdentity) return null;
    const full = String(p?.fullName || "").trim();
    const first = full ? full.split(/\s+/)[0] : "Aspirant";
    return { firstName: first.slice(0, 22) };
  } catch {
    return null;
  }
}

export default function NewYearOfferShowcase() {
  const pathname = usePathname() || "/";
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const [timeLeft, setTimeLeft] = useState<TimeLeft | null>(null);
  const [popupOpen, setPopupOpen] = useState(false);
  const [stripDismissed, setStripDismissed] = useState(false);
  const [student, setStudent] = useState<LoggedStudent | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const isRestrictedRoute =
    pathname.startsWith("/test-series/live-cbt") ||
    pathname.startsWith("/daily-practice-test/live-cbt") ||
    pathname.startsWith("/admin");

  useEffect(() => {
    setMounted(true);
    const initial = computeTimeLeft(Date.now());
    setTimeLeft(initial);
    if (!initial) return;

    const refreshStudent = () => {
      const s = readLoggedInStudent();
      setStudent(s);
      if (s) {
        let notifClosed = false;
        try {
          notifClosed = window.sessionStorage.getItem("eca_ny2027_notif_closed_v1") === "1";
        } catch {}
        if (!notifClosed) setNotifOpen(true);
      }
    };

    refreshStudent();

    let popupClosed = false;
    let stripClosed = false;
    try {
      popupClosed = window.sessionStorage.getItem("eca_ny2027_popup_closed_v1") === "1";
      stripClosed = window.sessionStorage.getItem("eca_ny2027_strip_closed_v1") === "1";
    } catch {}
    if (stripClosed) setStripDismissed(true);

    let openTimer: number | null = null;
    if (!popupClosed) {
      openTimer = window.setTimeout(() => {
        setPopupOpen(true);
      }, 650);
    }

    const tick = window.setInterval(() => {
      const next = computeTimeLeft(Date.now());
      setTimeLeft(next);
      if (!next) {
        setPopupOpen(false);
        setNotifOpen(false);
      }
    }, 1000);

    window.addEventListener("storage", refreshStudent);
    window.addEventListener("focus", refreshStudent);
    window.addEventListener("eca-student-profile-updated", refreshStudent);

    return () => {
      if (openTimer) window.clearTimeout(openTimer);
      window.clearInterval(tick);
      window.removeEventListener("storage", refreshStudent);
      window.removeEventListener("focus", refreshStudent);
      window.removeEventListener("eca-student-profile-updated", refreshStudent);
    };
  }, []);

  // Lightweight GPU Canvas Sky-Fireworks Engine (runs ONLY while popup is open)
  useEffect(() => {
    if (!popupOpen) return;
    if (typeof window === "undefined") return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const rockets: Rocket[] = [];
    const sparks: Spark[] = [];
    const halos: FlashHalo[] = [];

    const explode = (x: number, y: number, paletteIdx?: number) => {
      const palette =
        FIREWORK_PALETTES[
          paletteIdx !== undefined ? paletteIdx % FIREWORK_PALETTES.length : Math.floor(Math.random() * FIREWORK_PALETTES.length)
        ];
      const count = width < 640 ? 44 : 62;

      halos.push({
        x,
        y,
        radius: 8,
        maxRadius: width < 640 ? 95 : 145,
        alpha: 0.45,
        color: palette[0],
      });

      // Outer chrysanthemum burst ring
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
        const speed = (width < 640 ? 2.4 : 3.2) + Math.random() * (width < 640 ? 3.2 : 4.4);
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          decay: 0.011 + Math.random() * 0.011,
          size: 1.8 + Math.random() * 1.9,
          color: palette[i % palette.length],
          twinkle: Math.random() > 0.45,
        });
      }

      // Inner bright core shimmer
      for (let i = 0; i < 18; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.8 + Math.random() * 2.1;
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          alpha: 1,
          decay: 0.018 + Math.random() * 0.012,
          size: 1.4 + Math.random() * 1.3,
          color: "#FFFBEB",
          twinkle: true,
        });
      }
    };

    const launchRocket = (preferredSide?: "left" | "right" | "top") => {
      let startX = width * (0.15 + Math.random() * 0.7);
      let targetY = height * (0.12 + Math.random() * 0.28);
      if (preferredSide === "left") {
        startX = width * (0.08 + Math.random() * 0.2);
        targetY = height * (0.14 + Math.random() * 0.28);
      } else if (preferredSide === "right") {
        startX = width * (0.72 + Math.random() * 0.2);
        targetY = height * (0.14 + Math.random() * 0.28);
      } else if (preferredSide === "top") {
        startX = width * (0.25 + Math.random() * 0.5);
        targetY = height * (0.08 + Math.random() * 0.14);
      }
      rockets.push({
        x: startX,
        y: height + 10,
        vx: (Math.random() - 0.5) * 1.2,
        vy: -(8.5 + Math.random() * 3.2),
        targetY,
        color: "#FDE68A",
      });
    };

    // Immediate opening grand sky bursts around the VIP card
    explode(width * 0.18, height * 0.22, 0);
    window.setTimeout(() => explode(width * 0.82, height * 0.2, 1), 220);
    window.setTimeout(() => explode(width * 0.5, height * 0.12, 2), 460);

    let rafId = 0;
    let lastLaunch = performance.now();
    const sides: Array<"left" | "right" | "top"> = ["left", "right", "top"];
    let sideIdx = 0;

    const animate = (now: number) => {
      // Soft trail fade so glowing arcs linger like real night-sky fireworks
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
      ctx.fillRect(0, 0, width, height);

      ctx.globalCompositeOperation = "lighter";

      if (now - lastLaunch > 950 && rockets.length < 4) {
        launchRocket(sides[sideIdx % sides.length]);
        sideIdx += 1;
        lastLaunch = now;
      }

      // Draw & update rising rockets
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.x += r.vx;
        r.y += r.vy;
        r.vy *= 0.985;

        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = r.color;
        ctx.fill();

        // Trailing ember
        sparks.push({
          x: r.x,
          y: r.y,
          vx: (Math.random() - 0.5) * 0.5,
          vy: 0.6 + Math.random() * 0.7,
          alpha: 0.7,
          decay: 0.045,
          size: 1.4,
          color: "#FBBF24",
          twinkle: false,
        });

        if (r.y <= r.targetY || r.vy > -1.8) {
          explode(r.x, r.y);
          rockets.splice(i, 1);
        }
      }

      // Draw & update burst flash halos
      for (let i = halos.length - 1; i >= 0; i--) {
        const h = halos[i];
        h.radius += (h.maxRadius - h.radius) * 0.14;
        h.alpha -= 0.025;
        if (h.alpha <= 0) {
          halos.splice(i, 1);
          continue;
        }
        const grad = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, h.radius);
        grad.addColorStop(0, `${h.color}66`);
        grad.addColorStop(0.5, `${h.color}22`);
        grad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.save();
        ctx.globalAlpha = h.alpha;
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Draw & update exploding sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        const prevX = s.x;
        const prevY = s.y;
        s.vx *= 0.962;
        s.vy = s.vy * 0.962 + 0.042;
        s.x += s.vx;
        s.y += s.vy;
        s.alpha -= s.decay;

        if (s.alpha <= 0) {
          sparks.splice(i, 1);
          continue;
        }

        const flicker = s.twinkle && Math.random() > 0.65 ? 0.5 : 1;
        ctx.save();
        ctx.globalAlpha = Math.max(0, s.alpha * flicker);
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();

        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, [popupOpen]);

  if (!mounted || !timeLeft || isRestrictedRoute) return null;

  const closePopup = () => {
    setPopupOpen(false);
    try {
      window.sessionStorage.setItem("eca_ny2027_popup_closed_v1", "1");
    } catch {}
  };

  const closeStrip = () => {
    setStripDismissed(true);
    try {
      window.sessionStorage.setItem("eca_ny2027_strip_closed_v1", "1");
    } catch {}
  };

  const closeNotif = () => {
    setNotifOpen(false);
    try {
      window.sessionStorage.setItem("eca_ny2027_notif_closed_v1", "1");
    } catch {}
  };

  const copyCoupon = () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(COUPON_CODE).catch(() => {});
      }
    } catch {}
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <>
      <style>{`
        @keyframes ecaTwinkle {
          0%, 100% { opacity: 0.35; transform: scale(0.85); }
          50% { opacity: 1; transform: scale(1.2); }
        }
        .eca-twinkle {
          animation: ecaTwinkle 2.2s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .eca-twinkle { animation: none !important; }
        }
      `}</style>

      {/* 1. Sleek Top Midnight-Gold New Year Ribbon */}
      {!stripDismissed && (
        <div className="relative overflow-hidden bg-gradient-to-r from-[#07122B] via-[#132552] to-[#07122B] text-white border-b border-amber-400/40 px-3 py-2">
          <span aria-hidden="true" className="pointer-events-none eca-twinkle absolute left-[5%] top-1.5 text-[10px] text-amber-300">✦</span>
          <span aria-hidden="true" className="pointer-events-none eca-twinkle absolute right-[16%] top-1 text-[10px] text-amber-300" style={{ animationDelay: "0.9s" }}>✦</span>

          <div className="relative z-10 max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 pr-6 text-center text-[11px] sm:text-xs font-semibold">
            <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-300 to-yellow-400 text-[#07122B] px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide shadow-sm">
              <Sparkles className="w-3 h-3" /> New Year 2027
            </span>
            <span className="text-amber-100">
              <strong className="text-amber-300 font-black">FLAT 50% OFF</strong> on all Batches &amp; Live Test Series — Valid till{" "}
              <strong className="text-white">2 Jan</strong>
            </span>
            <button
              type="button"
              onClick={copyCoupon}
              title="Click to copy coupon code"
              className="inline-flex items-center gap-1 rounded-md bg-white/10 hover:bg-white/20 border border-dashed border-amber-300/70 text-amber-200 px-2 py-0.5 text-[10px] sm:text-[11px] font-black tracking-wider transition"
            >
              <span>CODE: {COUPON_CODE}</span>
              {copied ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
            </button>
            <button
              type="button"
              onClick={() => setPopupOpen(true)}
              className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/50 text-amber-200 px-2.5 py-0.5 text-[11px] font-extrabold transition"
            >
              View Offer <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <button
            type="button"
            onClick={closeStrip}
            aria-label="Close New Year Strip"
            className="absolute right-2 top-1/2 -translate-y-1/2 z-10 p-1 rounded-full text-amber-200/75 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. VIP Golden Ticket New Year 2027 Popup Modal with Sky Fireworks */}
      {popupOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-eca-modal="true"
          aria-label="New Year 2027 Special 50% Off Offer"
          className="fixed inset-0 z-[10060] bg-[#040916]/80 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-hidden"
        >
          {/* Full-screen Luminous Sky Fireworks Canvas behind VIP Ticket */}
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0"
          />

          <div className="relative z-10 w-full max-w-md rounded-3xl p-[1.5px] bg-gradient-to-br from-amber-300 via-yellow-500/70 to-amber-200 shadow-[0_24px_70px_rgba(0,0,0,0.7)]">
            <div className="relative rounded-[22px] bg-gradient-to-b from-[#07122C]/95 via-[#0C1D44]/95 to-[#08132E]/95 text-white overflow-hidden">
              {/* Subtle festive radial glow */}
              <div className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-72 h-48 rounded-full bg-amber-400/20 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-20 right-0 w-56 h-40 rounded-full bg-yellow-300/10 blur-3xl" />

              {/* Ticket side notches for a unique VIP Pass look */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-0 top-[59%] -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[#040916] border-r border-amber-400/50"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-[59%] translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[#040916] border-l border-amber-400/50"
              />

              {/* Close button */}
              <button
                type="button"
                onClick={closePopup}
                aria-label="Close New Year Offer"
                className="absolute top-3.5 right-3.5 z-20 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-amber-100 transition"
              >
                <X className="w-4 h-4" />
              </button>

              {/* Top Section */}
              <div className="relative z-10 px-6 pt-6 pb-4 text-center">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-300/40 px-3 py-1 text-[10px] sm:text-[11px] font-extrabold uppercase tracking-widest text-amber-200">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  Happy New Year 2027 • VIP Pass
                </div>

                <p className="mt-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-slate-300">
                  Eternal Civil Academy
                </p>

                <div className="mt-1.5">
                  <span className="inline-block text-4xl sm:text-5xl font-black tracking-tight bg-gradient-to-r from-amber-200 via-yellow-300 to-amber-400 bg-clip-text text-transparent drop-shadow">
                    FLAT 50% OFF
                  </span>
                </div>

                <p className="mt-1.5 text-xs sm:text-sm font-bold text-amber-100">
                  On All Batches &amp; Live CBT Test Series
                </p>

                {/* Coupon Code Box */}
                <div className="mt-3.5 mx-auto max-w-[280px] rounded-xl bg-amber-400/10 border border-dashed border-amber-300/70 px-3 py-2 flex items-center justify-between gap-2">
                  <div className="text-left">
                    <div className="text-[9px] font-bold uppercase tracking-widest text-amber-200/80">
                      Coupon Code
                    </div>
                    <div className="text-base font-black tracking-[0.14em] text-amber-300 leading-tight">
                      {COUPON_CODE}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={copyCoupon}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-300 hover:bg-amber-200 text-[#07122B] px-2.5 py-1.5 text-[11px] font-black transition shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy
                      </>
                    )}
                  </button>
                </div>

                {/* Live Countdown Tiles */}
                <div className="mt-3.5 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300/90">
                  <Clock className="w-3.5 h-3.5" /> Offer Ends 2 Jan 2027 • 11:59 PM
                </div>
                <div className="mt-2 grid grid-cols-4 gap-2 max-w-[270px] mx-auto">
                  {[
                    { label: "Days", val: pad(timeLeft.days) },
                    { label: "Hrs", val: pad(timeLeft.hours) },
                    { label: "Min", val: pad(timeLeft.minutes) },
                    { label: "Sec", val: pad(timeLeft.seconds) },
                  ].map((t) => (
                    <div
                      key={t.label}
                      className="rounded-xl bg-white/10 border border-amber-300/25 py-2 px-1 text-center"
                    >
                      <div className="text-base sm:text-lg font-black text-amber-200 leading-none tabular-nums">
                        {t.val}
                      </div>
                      <div className="mt-1 text-[9px] font-bold uppercase tracking-wider text-slate-300">
                        {t.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Ticket Perforation Divider */}
              <div className="mx-5 border-t border-dashed border-amber-300/35" />

              {/* Bottom CTA Section */}
              <div className="relative z-10 px-6 pt-4 pb-6 space-y-2.5">
                <Link
                  href="/test-series"
                  onClick={closePopup}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-400 hover:from-amber-200 hover:to-yellow-300 text-[#07122B] text-xs sm:text-sm font-black py-3 px-4 shadow-lg transition"
                >
                  <FileCheck2 className="w-4 h-4" />
                  Explore Test Series (50% OFF)
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <Link
                  href="/batches"
                  onClick={closePopup}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/15 border border-amber-300/40 text-amber-100 text-xs sm:text-sm font-extrabold py-2.5 px-4 transition"
                >
                  <GraduationCap className="w-4 h-4 text-amber-300" />
                  Explore Live Batches (50% OFF)
                </Link>

                <p className="pt-1 text-center text-[10px] text-slate-300/85">
                  Apply code <strong className="text-amber-300">{COUPON_CODE}</strong> at checkout • Valid till 2 Jan 2027
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Exclusive Personalized Notification for Every Logged-in Student */}
      {student && !popupOpen && (
        <div className="fixed bottom-20 right-3 sm:bottom-6 sm:right-5 z-40 max-w-[315px] sm:max-w-xs">
          {notifOpen ? (
            <div className="rounded-2xl p-[1.5px] bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500 shadow-2xl">
              <div className="rounded-[15px] bg-[#0B1B3D] text-white p-3.5 relative">
                <button
                  type="button"
                  onClick={closeNotif}
                  aria-label="Dismiss Student Notification"
                  className="absolute top-2.5 right-2.5 p-1 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition"
                >
                  <X className="w-3.5 h-3.5" />
                </button>

                <div className="flex items-start gap-2.5 pr-5">
                  <div className="relative shrink-0 w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center text-amber-300">
                    <Gift className="w-4 h-4" />
                    <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#E60000] ring-2 ring-[#0B1B3D]" />
                  </div>
                  <div className="min-w-0">
                    <span className="inline-block text-[9px] font-black uppercase tracking-wider text-amber-300">
                      Student Notification • Valid till 2 Jan
                    </span>
                    <h4 className="text-xs sm:text-sm font-extrabold text-white leading-snug mt-0.5">
                      Happy New Year, {student.firstName}!
                    </h4>
                    <p className="text-[11px] text-slate-200/90 leading-relaxed mt-1">
                      Get <strong className="text-amber-300">50% OFF</strong> on all{" "}
                      <strong className="text-white">Batches &amp; Test Series</strong> till 2 Jan 2027.
                    </p>
                  </div>
                </div>

                {/* Inline Copyable Coupon Strip */}
                <button
                  type="button"
                  onClick={copyCoupon}
                  className="mt-2.5 w-full flex items-center justify-between rounded-lg bg-amber-400/10 hover:bg-amber-400/20 border border-dashed border-amber-300/60 px-2.5 py-1.5 text-[11px] transition"
                >
                  <span className="text-slate-200 font-semibold">
                    Code: <strong className="text-amber-300 font-black tracking-wider">{COUPON_CODE}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-black text-amber-200">
                    {copied ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-300" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> Copy
                      </>
                    )}
                  </span>
                </button>

                <div className="mt-2.5 flex items-center gap-2">
                  <Link
                    href="/test-series"
                    onClick={closeNotif}
                    className="flex-1 text-center rounded-lg bg-amber-400 hover:bg-amber-300 text-[#07122B] text-[11px] font-black py-1.5 px-2.5 transition"
                  >
                    Test Series
                  </Link>
                  <Link
                    href="/batches"
                    onClick={closeNotif}
                    className="flex-1 text-center rounded-lg bg-white/10 hover:bg-white/20 border border-amber-300/35 text-amber-100 text-[11px] font-extrabold py-1.5 px-2.5 transition"
                  >
                    Batches
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Open New Year 50% Off Student Notification"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0B1B3D] hover:bg-[#132957] text-amber-200 border border-amber-400/60 px-3 py-2 text-[11px] font-extrabold shadow-xl transition"
            >
              <span className="relative flex items-center justify-center">
                <Bell className="w-3.5 h-3.5 text-amber-300" />
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#E60000]" />
              </span>
              <span>50% OFF • {COUPON_CODE}</span>
            </button>
          )}
        </div>
      )}
    </>
  );
}
