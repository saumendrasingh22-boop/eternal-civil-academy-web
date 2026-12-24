"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calculator,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Printer,
  TrendingUp,
  IndianRupee,
  Calendar,
  BookOpen,
} from "lucide-react";

/* ============================================================================
 * 1. EXPERT 7TH CPC PAY MATRIX SALARY & PAY-SLIP CALCULATOR
 * ============================================================================ */

interface PayLevelSpec {
  level: number;
  label: string;
  posts: string;
  basePay: number;
  taTier: "HIGH" | "MID" | "LOW"; // 7200 / 3600 / 1350 in X cities
  cghs: number;
}

const PAY_LEVELS: PayLevelSpec[] = [
  { level: 10, label: "Level 10 (₹56,100)", posts: "IAS / IPS / IFS (Entry), UPPSC SDM, DSP, BPSC SDM", basePay: 56100, taTier: "HIGH", cghs: 650 },
  { level: 11, label: "Level 11 (₹67,700)", posts: "Senior Time Scale (IAS/IPS after 4 yrs), Senior PCS", basePay: 67700, taTier: "HIGH", cghs: 650 },
  { level: 12, label: "Level 12 (₹78,800)", posts: "Junior Administrative Grade (ADM / SP / Deputy Secy)", basePay: 78800, taTier: "HIGH", cghs: 1000 },
  { level: 13, label: "Level 13 (₹1,23,100)", posts: "Selection Grade (DM / SSP / Director)", basePay: 123100, taTier: "HIGH", cghs: 1000 },
  { level: 14, label: "Level 14 (₹1,44,200)", posts: "Super Time Scale (Joint Secretary / IG)", basePay: 144200, taTier: "HIGH", cghs: 1000 },
  { level: 8, label: "Level 8 (₹47,600)", posts: "UPPSC RO (Samiksha Adhikari), AAO, BDO (State)", basePay: 47600, taTier: "MID", cghs: 650 },
  { level: 7, label: "Level 7 (₹44,900)", posts: "UPPSC ARO, Naib Tehsildar, SSC CGL ASO / Inspector", basePay: 44900, taTier: "MID", cghs: 650 },
  { level: 6, label: "Level 6 (₹35,400)", posts: "Sub-Inspector (SI), Junior Engineer, Divisional Accountant", basePay: 35400, taTier: "MID", cghs: 450 },
  { level: 5, label: "Level 5 (₹29,200)", posts: "Auditor, Accountant, Senior Clerk", basePay: 29200, taTier: "MID", cghs: 250 },
  { level: 4, label: "Level 4 (₹25,500)", posts: "Tax Assistant, Junior Assistant, UDC", basePay: 25500, taTier: "MID", cghs: 250 },
];

function computeCellPay(basePay: number, cell: number): number {
  let pay = basePay;
  for (let i = 1; i < cell; i++) {
    pay = Math.round((pay * 1.03) / 100) * 100;
  }
  return pay;
}

/** FY 2025-26 / 2026-27 New Tax Regime Monthly TDS Approximation (with ₹75,000 standard deduction & ₹12L rebate) */
function estimateMonthlyIncomeTax(annualGross: number): number {
  const taxable = Math.max(0, annualGross - 75000);
  if (taxable <= 1200000) return 0; // Section 87A rebate up to ₹12L taxable income
  let tax = 0;
  if (taxable > 400000) tax += Math.min(taxable - 400000, 400000) * 0.05;
  if (taxable > 800000) tax += Math.min(taxable - 800000, 400000) * 0.1;
  if (taxable > 1200000) tax += Math.min(taxable - 1200000, 400000) * 0.15;
  if (taxable > 1600000) tax += Math.min(taxable - 1600000, 400000) * 0.2;
  if (taxable > 2000000) tax += Math.min(taxable - 2000000, 400000) * 0.25;
  if (taxable > 2400000) tax += (taxable - 2400000) * 0.3;
  // Marginal relief check near 12L
  const excessOver12L = taxable - 1200000;
  if (tax > excessOver12L) tax = excessOver12L;
  const totalWithCess = tax * 1.04;
  return Math.round(totalWithCess / 12);
}

const formatINR = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export function ExpertSalaryCalculatorTool() {
  const [levelNum, setLevelNum] = useState<number>(10);
  const [cellNum, setCellNum] = useState<number>(1);
  const [daPct, setDaPct] = useState<number>(55);
  const [cityClass, setCityClass] = useState<"X" | "Y" | "Z">("X");
  const [includeTax, setIncludeTax] = useState<boolean>(true);
  const [govtQuarter, setGovtQuarter] = useState<boolean>(false);

  const spec = PAY_LEVELS.find((l) => l.level === levelNum) || PAY_LEVELS[0];

  const calc = useMemo(() => {
    const basicPay = computeCellPay(spec.basePay, cellNum);
    const da = Math.round((basicPay * daPct) / 100);

    // 7th CPC rule: HRA auto-revises to 30%/20%/10% once DA crosses 50%
    const hraRate =
      daPct >= 50
        ? cityClass === "X" ? 30 : cityClass === "Y" ? 20 : 10
        : cityClass === "X" ? 27 : cityClass === "Y" ? 18 : 9;
    const hra = govtQuarter ? 0 : Math.round((basicPay * hraRate) / 100);

    const taBase =
      spec.taTier === "HIGH"
        ? cityClass === "X" ? 7200 : 3600
        : spec.taTier === "MID"
          ? cityClass === "X" ? 3600 : 1800
          : cityClass === "X" ? 1350 : 900;
    const daOnTa = Math.round((taBase * daPct) / 100);
    const taTotal = taBase + daOnTa;

    const gross = basicPay + da + hra + taTotal;

    // Deductions
    const npsEmployee = Math.round((basicPay + da) * 0.1);
    const npsGovt = Math.round((basicPay + da) * 0.14);
    const cghs = spec.cghs;
    const cgegis = spec.level >= 10 ? 120 : spec.level >= 6 ? 60 : 30;
    const monthlyTax = includeTax ? estimateMonthlyIncomeTax(gross * 12) : 0;

    const totalDeductions = npsEmployee + cghs + cgegis + monthlyTax;
    const inHand = Math.max(0, gross - totalDeductions);
    const annualCtc = (gross + npsGovt) * 12;

    return {
      basicPay,
      da,
      hraRate,
      hra,
      taBase,
      daOnTa,
      taTotal,
      gross,
      npsEmployee,
      npsGovt,
      cghs,
      cgegis,
      monthlyTax,
      totalDeductions,
      inHand,
      annualCtc,
    };
  }, [spec, cellNum, daPct, cityClass, includeTax, govtQuarter]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
          <h2 className="text-sm font-extrabold text-[#0B1B3D] uppercase tracking-wider flex items-center gap-2">
            <IndianRupee className="w-4 h-4 text-[#E60000]" />
            7th CPC Pay Matrix Parameters
          </h2>

          <div>
            <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">
              Pay Level &amp; Officer Post
            </label>
            <select
              value={levelNum}
              onChange={(e) => setLevelNum(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs sm:text-sm font-bold text-[#0B1B3D]"
            >
              {PAY_LEVELS.map((l) => (
                <option key={l.level} value={l.level}>
                  {l.label} — {l.posts.split(",")[0]}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-600 mt-1">{spec.posts}</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">
                Pay Cell (Year of Service)
              </label>
              <select
                value={cellNum}
                onChange={(e) => setCellNum(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs sm:text-sm font-bold text-[#0B1B3D]"
              >
                {Array.from({ length: 15 }, (_, i) => i + 1).map((c) => (
                  <option key={c} value={c}>
                    Cell {c} ({c === 1 ? "Entry" : `+${c - 1} yrs`})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">
                Dearness Allowance (DA %)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={daPct}
                onChange={(e) => setDaPct(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-extrabold text-[#0B1B3D]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1.5">
              Posting City Class (HRA Tier)
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "X", label: "Class X", sub: "Metro (Delhi/Mumbai)" },
                  { id: "Y", label: "Class Y", sub: "Lucknow/Patna/Jaipur" },
                  { id: "Z", label: "Class Z", sub: "District / Rural" },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCityClass(c.id)}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    cityClass === c.id
                      ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                      : "bg-white text-slate-700 border-slate-200 hover:border-slate-400"
                  }`}
                >
                  <div className="text-xs font-extrabold">{c.label}</div>
                  <div className="text-[10px] opacity-80 truncate">{c.sub}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center gap-2 text-xs font-bold text-[#0B1B3D] cursor-pointer">
              <input
                type="checkbox"
                checked={includeTax}
                onChange={(e) => setIncludeTax(e.target.checked)}
                className="rounded"
              />
              Deduct Estimated Monthly Income Tax (New Regime)
            </label>
            <label className="flex items-center gap-2 text-xs font-bold text-[#0B1B3D] cursor-pointer">
              <input
                type="checkbox"
                checked={govtQuarter}
                onChange={(e) => setGovtQuarter(e.target.checked)}
                className="rounded"
              />
              Availing Govt Bungalow / Quarter (HRA = ₹0)
            </label>
          </div>
        </div>

        {/* Official Pay-Slip Card */}
        <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="bg-[#0B1B3D] text-white p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                7th CPC Official Salary Estimate • Level {spec.level} (Cell {cellNum})
              </div>
              <div className="text-2xl sm:text-3xl font-extrabold mt-1">
                {formatINR(calc.inHand)}{" "}
                <span className="text-xs sm:text-sm font-semibold text-slate-300">/ month In-Hand</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold border border-white/15"
            >
              <Printer className="w-3.5 h-3.5" /> Print Pay-Slip
            </button>
          </div>

          <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-slate-50 text-center">
            <div className="p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Monthly Gross</div>
              <div className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                {formatINR(calc.gross)}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Deductions</div>
              <div className="text-sm sm:text-base font-extrabold text-rose-700">
                -{formatINR(calc.totalDeductions)}
              </div>
            </div>
            <div className="p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Annual CTC (+14% NPS)</div>
              <div className="text-sm sm:text-base font-extrabold text-emerald-700">
                {formatINR(calc.annualCtc)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-xs">
            {/* Earnings */}
            <div className="p-4 space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                Earnings (मासिक भत्ते)
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Basic Pay (Pay Matrix)</span>
                <span className="font-bold text-[#0B1B3D]">{formatINR(calc.basicPay)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Dearness Allowance ({daPct}%)</span>
                <span className="font-bold text-[#0B1B3D]">{formatINR(calc.da)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">
                  HRA ({govtQuarter ? "Govt Quarter" : `${calc.hraRate}% Class ${cityClass}`})
                </span>
                <span className="font-bold text-[#0B1B3D]">{formatINR(calc.hra)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">TA ({formatINR(calc.taBase)} + DA on TA)</span>
                <span className="font-bold text-[#0B1B3D]">{formatINR(calc.taTotal)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 font-extrabold text-[#0B1B3D]">
                <span>Total Gross Salary</span>
                <span>{formatINR(calc.gross)}</span>
              </div>
            </div>

            {/* Deductions */}
            <div className="p-4 space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-rose-700">
                Deductions &amp; Pension (कटौती)
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">NPS Employee (10% Basic+DA)</span>
                <span className="font-bold text-rose-700">-{formatINR(calc.npsEmployee)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">CGHS Medical Subscription</span>
                <span className="font-bold text-rose-700">-{formatINR(calc.cghs)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">CGEGIS Insurance</span>
                <span className="font-bold text-rose-700">-{formatINR(calc.cgegis)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Est. Income Tax (New Regime)</span>
                <span className="font-bold text-rose-700">-{formatINR(calc.monthlyTax)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 font-extrabold text-emerald-700">
                <span>Govt NPS Contribution (14% Extra)</span>
                <span>+{formatINR(calc.npsGovt)}/mo</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. EXPERT PRELIMS MARKS, ACCURACY & CSAT ANALYZER
 * ============================================================================ */

interface ExamMarkingPreset {
  id: string;
  label: string;
  totalQs: number;
  maxMarks: number;
  plus: number;
  minus: number;
  hasCsat: boolean;
  csatQs?: number;
  csatPlus?: number;
  csatMinus?: number;
  csatPassMarks?: number;
  cutoffSlug: string;
}

const MARKING_PRESETS: ExamMarkingPreset[] = [
  { id: "upsc", label: "UPSC CSE Prelims (100 Qs • +2 / -0.667)", totalQs: 100, maxMarks: 200, plus: 2, minus: 2 / 3, hasCsat: true, csatQs: 80, csatPlus: 2.5, csatMinus: 2.5 / 3, csatPassMarks: 66.67, cutoffSlug: "upsc-cse-prelims-2026" },
  { id: "uppsc", label: "UPPSC PCS Prelims (150 Qs • +1.333 / -0.444)", totalQs: 150, maxMarks: 200, plus: 4 / 3, minus: 4 / 9, hasCsat: true, csatQs: 100, csatPlus: 2, csatMinus: 2 / 3, csatPassMarks: 66, cutoffSlug: "uppsc-pcs-prelims-2026" },
  { id: "roaro", label: "UPPSC RO/ARO Prelims (200 Qs • +1 / -0.333)", totalQs: 200, maxMarks: 200, plus: 1, minus: 1 / 3, hasCsat: false, cutoffSlug: "uppsc-ro-aro-prelims-2026" },
  { id: "bpsc", label: "BPSC CCE Prelims (150 Qs • +1 / -0.333)", totalQs: 150, maxMarks: 150, plus: 1, minus: 1 / 3, hasCsat: false, cutoffSlug: "bpsc-71st-prelims" },
  { id: "mppsc", label: "MPPSC Prelims (100 Qs • +2 / No Negative)", totalQs: 100, maxMarks: 200, plus: 2, minus: 0, hasCsat: false, cutoffSlug: "mppsc-prelims-2026" },
];

export function ExpertMarksCalculatorTool() {
  const [presetId, setPresetId] = useState<string>("upsc");
  const [right, setRight] = useState<number>(58);
  const [wrong, setWrong] = useState<number>(24);
  const [csatRight, setCsatRight] = useState<number>(36);
  const [csatWrong, setCsatWrong] = useState<number>(15);

  const preset = MARKING_PRESETS.find((p) => p.id === presetId) || MARKING_PRESETS[0];

  const attempted = right + wrong;
  const unattempted = Math.max(0, preset.totalQs - attempted);
  const overLimit = attempted > preset.totalQs;

  const positiveMarks = right * preset.plus;
  const negativeLost = wrong * preset.minus;
  const netMarks = Math.max(0, positiveMarks - negativeLost);
  const accuracy = attempted > 0 ? (right / attempted) * 100 : 0;
  const pctScore = (netMarks / preset.maxMarks) * 100;

  // CSAT Calculation
  const csatNet = preset.hasCsat
    ? Math.max(0, csatRight * (preset.csatPlus || 2.5) - csatWrong * (preset.csatMinus || 0.833))
    : 0;
  const csatPassed = !preset.hasCsat || csatNet >= (preset.csatPassMarks || 66.67);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
          <h2 className="text-sm font-extrabold text-[#0B1B3D] uppercase tracking-wider flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[#E60000]" />
            Select Exam &amp; Enter Attempts
          </h2>

          <div>
            <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">Exam Pattern</label>
            <select
              value={presetId}
              onChange={(e) => setPresetId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs sm:text-sm font-bold text-[#0B1B3D]"
            >
              {MARKING_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-extrabold text-emerald-800 mb-1">
                GS Correct Qs (+{preset.plus.toFixed(2)})
              </label>
              <input
                type="number"
                min={0}
                max={preset.totalQs}
                value={right}
                onChange={(e) => setRight(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-extrabold text-[#0B1B3D]"
              />
            </div>
            <div>
              <label className="block text-xs font-extrabold text-rose-700 mb-1">
                GS Wrong Qs (-{preset.minus.toFixed(2)})
              </label>
              <input
                type="number"
                min={0}
                max={preset.totalQs}
                value={wrong}
                onChange={(e) => setWrong(Math.max(0, Number(e.target.value) || 0))}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-extrabold text-[#0B1B3D]"
              />
            </div>
          </div>

          {overLimit && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs font-bold text-rose-700 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Total attempted ({attempted}) exceeds {preset.totalQs} questions!
            </div>
          )}

          {preset.hasCsat && (
            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <div className="text-xs font-extrabold text-[#0B1B3D]">
                CSAT Qualifying Check (33% = {preset.csatPassMarks} marks)
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    CSAT Right (/{preset.csatQs})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={preset.csatQs}
                    value={csatRight}
                    onChange={(e) => setCsatRight(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    CSAT Wrong
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={preset.csatQs}
                    value={csatWrong}
                    onChange={(e) => setCsatWrong(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Analytics Output */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl bg-[#0B1B3D] text-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Final Net GS Score
                </div>
                <div className="text-3xl font-extrabold mt-1">
                  {netMarks.toFixed(2)}{" "}
                  <span className="text-sm font-semibold text-slate-300">/ {preset.maxMarks}</span>
                </div>
              </div>
              <Link
                href={`/student-hub/cut-off-predictor?exam=${preset.cutoffSlug}`}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#E60000] hover:bg-[#c80000] text-xs font-extrabold text-white transition"
              >
                Check Cut-Off With This Score <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-white/10 text-xs">
              <div className="rounded-xl bg-white/10 p-2.5">
                <div className="text-[10px] text-slate-300 uppercase">Positive</div>
                <div className="text-sm font-extrabold text-emerald-300">+{positiveMarks.toFixed(2)}</div>
              </div>
              <div className="rounded-xl bg-white/10 p-2.5">
                <div className="text-[10px] text-slate-300 uppercase">Negative Lost</div>
                <div className="text-sm font-extrabold text-rose-300">-{negativeLost.toFixed(2)}</div>
              </div>
              <div className="rounded-xl bg-white/10 p-2.5">
                <div className="text-[10px] text-slate-300 uppercase">Accuracy</div>
                <div className="text-sm font-extrabold">{accuracy.toFixed(1)}%</div>
              </div>
              <div className="rounded-xl bg-white/10 p-2.5">
                <div className="text-[10px] text-slate-300 uppercase">Unattempted</div>
                <div className="text-sm font-extrabold">{unattempted} Qs</div>
              </div>
            </div>
          </div>

          {/* Diagnostic Insights */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs font-extrabold text-[#0B1B3D] uppercase tracking-wider mb-1.5">
                Negative Marking Diagnostic
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Score percentage is <strong>{pctScore.toFixed(1)}%</strong>. You lost{" "}
                <strong className="text-rose-700">{negativeLost.toFixed(2)} marks</strong> in negative
                marking ({wrong} wrong Qs). Cutting blind guesses in half would raise your score to{" "}
                <strong className="text-emerald-700">
                  {(netMarks + negativeLost * 0.5).toFixed(2)}
                </strong>
                .
              </p>
            </div>

            {preset.hasCsat && (
              <div
                className={`rounded-2xl border p-4 ${
                  csatPassed
                    ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                    : "bg-rose-50 border-rose-200 text-rose-950"
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider">
                  {csatPassed ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                  CSAT Paper-II Status
                </div>
                <div className="text-lg font-extrabold mt-1">
                  {csatNet.toFixed(2)} / 200 — {csatPassed ? "QUALIFIED" : "NOT QUALIFIED"}
                </div>
                <p className="text-[11px] mt-1 opacity-85">
                  Required: {preset.csatPassMarks} marks (33%).{" "}
                  {csatPassed
                    ? "Your GS Paper-I will be evaluated."
                    : `Short by ${(Number(preset.csatPassMarks) - csatNet).toFixed(2)} marks.`}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. EXPERT OFFICIAL AGE, RELAXATION & ATTEMPTS VERIFIER
 * ============================================================================ */

interface ExamAgeRule {
  id: string;
  name: string;
  cutoffMonth: number; // 1-12
  cutoffDay: number;
  minAge: number;
  maxAgeGen: number;
  relax: Record<"GEN" | "EWS" | "OBC" | "SC" | "ST" | "PWBD", number>;
  attempts: Record<"GEN" | "EWS" | "OBC" | "SC" | "ST" | "PWBD", string>;
  ruleNote: string;
}

const AGE_RULES: ExamAgeRule[] = [
  {
    id: "upsc",
    name: "UPSC Civil Services (IAS / IPS / IFS)",
    cutoffMonth: 8,
    cutoffDay: 1,
    minAge: 21,
    maxAgeGen: 32,
    relax: { GEN: 0, EWS: 0, OBC: 3, SC: 5, ST: 5, PWBD: 10 },
    attempts: { GEN: "6 Attempts", EWS: "6 Attempts", OBC: "9 Attempts", SC: "Unlimited (up to age limit)", ST: "Unlimited (up to age limit)", PWBD: "9 Attempts (Gen/EWS/OBC), Unlimited (SC/ST)" },
    ruleNote: "UPSC counts exact age as on 1 August of the examination year.",
  },
  {
    id: "uppsc",
    name: "UPPSC PCS (SDM / DSP / Executive)",
    cutoffMonth: 7,
    cutoffDay: 1,
    minAge: 21,
    maxAgeGen: 40,
    relax: { GEN: 0, EWS: 0, OBC: 5, SC: 5, ST: 5, PWBD: 15 },
    attempts: { GEN: "No Attempt Limit", EWS: "No Attempt Limit", OBC: "No Attempt Limit", SC: "No Attempt Limit", ST: "No Attempt Limit", PWBD: "No Attempt Limit" },
    ruleNote: "UPPSC counts age as on 1 July of the exam year. 5-year OBC/SC/ST relaxation applies to UP domicile candidates.",
  },
  {
    id: "bpsc",
    name: "BPSC Combined Competitive Exam (CCE)",
    cutoffMonth: 8,
    cutoffDay: 1,
    minAge: 20,
    maxAgeGen: 37,
    relax: { GEN: 0, EWS: 0, OBC: 3, SC: 5, ST: 5, PWBD: 10 },
    attempts: { GEN: "No Attempt Limit", EWS: "No Attempt Limit", OBC: "No Attempt Limit", SC: "No Attempt Limit", ST: "No Attempt Limit", PWBD: "No Attempt Limit" },
    ruleNote: "BPSC counts age as on 1 August (Gen Female gets +3 yrs up to 40). Min age is 20/21/22 depending on post.",
  },
  {
    id: "mppsc",
    name: "MPPSC State Service Exam",
    cutoffMonth: 1,
    cutoffDay: 1,
    minAge: 21,
    maxAgeGen: 40,
    relax: { GEN: 0, EWS: 0, OBC: 5, SC: 5, ST: 5, PWBD: 5 },
    attempts: { GEN: "No Attempt Limit", EWS: "No Attempt Limit", OBC: "No Attempt Limit", SC: "No Attempt Limit", ST: "No Attempt Limit", PWBD: "No Attempt Limit" },
    ruleNote: "MPPSC counts age as on 1 January (Non-uniformed posts up to 40 yrs; Uniformed posts like DSP up to 33 yrs).",
  },
];

function computeExactAge(dob: Date, ref: Date) {
  let years = ref.getFullYear() - dob.getFullYear();
  let months = ref.getMonth() - dob.getMonth();
  let days = ref.getDate() - dob.getDate();
  if (days < 0) {
    months -= 1;
    const prevMonth = new Date(ref.getFullYear(), ref.getMonth(), 0);
    days += prevMonth.getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years, months, days };
}

export function ExpertAgeEligibilityTool() {
  const [examId, setExamId] = useState<string>("upsc");
  const [examYear, setExamYear] = useState<number>(2026);
  const [dobStr, setDobStr] = useState<string>("1998-06-15");
  const [cat, setCat] = useState<"GEN" | "EWS" | "OBC" | "SC" | "ST" | "PWBD">("GEN");

  const rule = AGE_RULES.find((r) => r.id === examId) || AGE_RULES[0];

  const result = useMemo(() => {
    const dob = new Date(`${dobStr}T00:00:00`);
    const ref = new Date(examYear, rule.cutoffMonth - 1, rule.cutoffDay);
    if (Number.isNaN(dob.getTime())) return null;
    const exact = computeExactAge(dob, ref);
    const maxAllowed = rule.maxAgeGen + rule.relax[cat];

    const tooYoung = exact.years < rule.minAge;
    const tooOld =
      exact.years > maxAllowed ||
      (exact.years === maxAllowed && (exact.months > 0 || exact.days > 0));
    const eligible = !tooYoung && !tooOld;

    // Last eligible exam year
    const lastEligibleYear = dob.getFullYear() + maxAllowed - (dob.getMonth() + 1 > rule.cutoffMonth || (dob.getMonth() + 1 === rule.cutoffMonth && dob.getDate() > rule.cutoffDay) ? 0 : 1);

    return {
      refDateText: ref.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" }),
      exact,
      maxAllowed,
      eligible,
      tooYoung,
      tooOld,
      lastEligibleYear,
      yearsLeft: Math.max(0, lastEligibleYear - examYear),
    };
  }, [dobStr, examYear, rule, cat]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
        <h2 className="text-sm font-extrabold text-[#0B1B3D] uppercase tracking-wider flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#E60000]" />
          Official Age Verification Inputs
        </h2>

        <div>
          <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">Target Exam</label>
          <select
            value={examId}
            onChange={(e) => setExamId(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs sm:text-sm font-bold text-[#0B1B3D]"
          >
            {AGE_RULES.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">Exam Year</label>
            <select
              value={examYear}
              onChange={(e) => setExamYear(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-[#0B1B3D]"
            >
              {[2026, 2027, 2028, 2029, 2030].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">Category</label>
            <select
              value={cat}
              onChange={(e) => setCat(e.target.value as typeof cat)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-[#0B1B3D]"
            >
              <option value="GEN">General (UR)</option>
              <option value="EWS">EWS</option>
              <option value="OBC">OBC</option>
              <option value="SC">SC</option>
              <option value="ST">ST</option>
              <option value="PWBD">PwBD / Divyang</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-extrabold text-[#0B1B3D] mb-1">
            Date of Birth (जन्म तिथि)
          </label>
          <input
            type="date"
            value={dobStr}
            onChange={(e) => setDobStr(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-extrabold text-[#0B1B3D]"
          />
        </div>

        <p className="text-[11px] text-slate-600 leading-relaxed">{rule.ruleNote}</p>
      </div>

      {result && (
        <div className="lg:col-span-7 space-y-4">
          <div
            className={`rounded-2xl border-2 p-5 shadow-sm ${
              result.eligible
                ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                : "bg-rose-50 border-rose-300 text-rose-950"
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider">
              {result.eligible ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <XCircle className="w-4 h-4" />
              )}
              Official Cut-Off Date: {result.refDateText}
            </div>
            <h3 className="text-xl font-extrabold mt-1">
              {result.eligible
                ? `ELIGIBLE for ${rule.name} (${examYear})`
                : result.tooYoung
                  ? `UNDER-AGE for ${examYear} (Min ${rule.minAge} yrs required)`
                  : `OVER-AGE for ${examYear} (Max ${result.maxAllowed} yrs exceeded)`}
            </h3>

            <div className="grid grid-cols-3 gap-3 mt-4">
              <div className="rounded-xl bg-white/85 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500">Exact Age</div>
                <div className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                  {result.exact.years}y {result.exact.months}m {result.exact.days}d
                </div>
              </div>
              <div className="rounded-xl bg-white/85 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500">Max Limit ({cat})</div>
                <div className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                  {result.maxAllowed} Years
                </div>
              </div>
              <div className="rounded-xl bg-white/85 p-3">
                <div className="text-[10px] font-bold uppercase text-slate-500">Last Eligible Year</div>
                <div className="text-sm sm:text-base font-extrabold text-[#0B1B3D]">
                  {result.lastEligibleYear}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs space-y-1.5">
            <div className="font-extrabold text-[#0B1B3D]">
              Allowed Attempts ({cat}): <span className="text-[#E60000]">{rule.attempts[cat]}</span>
            </div>
            <p className="text-slate-600">
              Age Relaxation Applied: <strong>+{rule.relax[cat]} years</strong> over General limit (
              {rule.maxAgeGen} yrs). Minimum qualifying age is <strong>{rule.minAge} years</strong>.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 4. EXPERT PYQ WEIGHTAGE & SUBJECT PRIORITY ANALYZER (2018–2025)
 * ============================================================================ */

interface SubjectTrendRow {
  subject: string;
  tier: "Tier 1 • High Yield" | "Tier 2 • Core" | "Tier 3 • Moderate";
  counts: number[]; // 2019, 2020, 2021, 2022, 2023, 2024
  highRoiTopics: string;
}

const PYQ_DATA: Record<"upsc" | "uppsc" | "bpsc", { title: string; years: number[]; totalQs: number; rows: SubjectTrendRow[] }> = {
  upsc: {
    title: "UPSC CSE Prelims GS Paper-I (100 Qs)",
    years: [2019, 2020, 2021, 2022, 2023, 2024],
    totalQs: 100,
    rows: [
      { subject: "Indian Polity & Governance", tier: "Tier 1 • High Yield", counts: [15, 17, 18, 11, 15, 18], highRoiTopics: "Fundamental Rights, Parliament, Constitutional Bodies, Anti-Defection, Federalism" },
      { subject: "Indian Economy", tier: "Tier 1 • High Yield", counts: [16, 15, 14, 16, 14, 16], highRoiTopics: "RBI Monetary Policy, Inflation, BoP, Budget/Fiscal Deficit, Capital Markets" },
      { subject: "Environment & Ecology", tier: "Tier 1 • High Yield", counts: [17, 15, 16, 18, 16, 15], highRoiTopics: "Protected Areas, Species in News, Climate Treaties, Pollution Laws" },
      { subject: "History & Art-Culture", tier: "Tier 2 • Core", counts: [17, 19, 20, 16, 13, 11], highRoiTopics: "Buddhism/Jainism, Bhakti-Sufi, Freedom Struggle Acts, Ancient Sites" },
      { subject: "Geography & Mapping", tier: "Tier 2 • Core", counts: [11, 10, 10, 12, 16, 17], highRoiTopics: "Places in News, Rivers/Lakes, Monsoon, Minerals & Crops, World Mapping" },
      { subject: "Science & Technology", tier: "Tier 2 • Core", counts: [11, 12, 11, 13, 12, 11], highRoiTopics: "Biotech, Space/ISRO, AI & Telecom, Defence Missiles, Vaccines" },
      { subject: "IR & Current Affairs", tier: "Tier 3 • Moderate", counts: [13, 12, 11, 14, 14, 12], highRoiTopics: "Global Summits (G20/BRICS), International Groupings, Indices & Reports" },
    ],
  },
  uppsc: {
    title: "UPPSC PCS Prelims GS Paper-I (150 Qs)",
    years: [2019, 2020, 2021, 2022, 2023, 2024],
    totalQs: 150,
    rows: [
      { subject: "Current Affairs & UP Special", tier: "Tier 1 • High Yield", counts: [32, 34, 31, 35, 34, 33], highRoiTopics: "Last 8-Month National/UP CA, UP Budget, GI Tags, Schemes, Summits" },
      { subject: "History (Ancient/Med/Modern)", tier: "Tier 1 • High Yield", counts: [24, 23, 25, 24, 22, 24], highRoiTopics: "Chronology, Congress Sessions, Books/Authors, Mughal & Sultanate Admin" },
      { subject: "Geography & Environment", tier: "Tier 1 • High Yield", counts: [27, 26, 28, 25, 27, 26], highRoiTopics: "Rivers, Passes, Minerals, National Parks, Census 2011, World Deserts" },
      { subject: "Indian Polity", tier: "Tier 2 • Core", counts: [22, 21, 20, 21, 23, 22], highRoiTopics: "Articles, Amendments, Schedules, Committees, Panchayati Raj" },
      { subject: "General Science", tier: "Tier 2 • Core", counts: [22, 21, 22, 20, 21, 21], highRoiTopics: "Vitamins/Diseases, Acids/Salts, Optics, Units, Human Biology" },
      { subject: "Economy & Census/Schemes", tier: "Tier 3 • Moderate", counts: [15, 16, 15, 16, 14, 15], highRoiTopics: "Five-Year Plans, Poverty Committees, Union/UP Budget, SDGs" },
      { subject: "Misc / Agriculture / Static", tier: "Tier 3 • Moderate", counts: [8, 9, 9, 9, 9, 9], highRoiTopics: "Crop Varieties, Research Institutes in UP, Organizations HQ" },
    ],
  },
  bpsc: {
    title: "BPSC CCE Prelims (150 Qs)",
    years: [2019, 2020, 2021, 2022, 2023, 2024],
    totalQs: 150,
    rows: [
      { subject: "History (Modern + Bihar)", tier: "Tier 1 • High Yield", counts: [35, 34, 36, 35, 32, 33], highRoiTopics: "1857 Revolt in Bihar, Champaran, Maurya/Gupta, National Movement" },
      { subject: "General Science", tier: "Tier 1 • High Yield", counts: [30, 30, 30, 30, 30, 30], highRoiTopics: "NCERT Class 6–10 Physics, Chemistry & Biology Conceptual MCQs" },
      { subject: "Current Affairs + Bihar CA", tier: "Tier 1 • High Yield", counts: [30, 31, 29, 30, 31, 30], highRoiTopics: "National/International News, Bihar Budget & Economic Survey, Awards" },
      { subject: "Geography & Bihar Geo", tier: "Tier 2 • Core", counts: [18, 17, 18, 18, 20, 19], highRoiTopics: "Ganga Tributaries, Bihar Soils/Minerals, Indian Physiography" },
      { subject: "Indian Polity", tier: "Tier 2 • Core", counts: [12, 13, 12, 12, 13, 13], highRoiTopics: "Constitution Basics, Governor/CM, Panchayati Raj, Constitutional Amendments" },
      { subject: "Economy", tier: "Tier 3 • Moderate", counts: [15, 15, 15, 15, 14, 15], highRoiTopics: "Bihar Economic Survey, NITI Aayog, Banking & Fiscal Policy" },
      { subject: "Maths & Reasoning", tier: "Tier 3 • Moderate", counts: [10, 10, 10, 10, 10, 10], highRoiTopics: "Percentage, Ratio, Time-Work, Series & Basic Algebra" },
    ],
  },
};

export function ExpertPyqTrendAnalyzerTool() {
  const [examKey, setExamKey] = useState<"upsc" | "uppsc" | "bpsc">("upsc");
  const dataset = PYQ_DATA[examKey];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { k: "upsc", label: "UPSC CSE Prelims" },
              { k: "uppsc", label: "UPPSC PCS Prelims" },
              { k: "bpsc", label: "BPSC CCE Prelims" },
            ] as const
          ).map((item) => (
            <button
              key={item.k}
              type="button"
              onClick={() => setExamKey(item.k)}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold border transition ${
                examKey === item.k
                  ? "bg-[#0B1B3D] text-white border-[#0B1B3D]"
                  : "bg-white text-[#0B1B3D] border-slate-200 hover:border-slate-400"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <Link
          href="/daily-practice-test"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#E60000] hover:bg-[#c80000] text-white text-xs font-extrabold transition"
        >
          <BookOpen className="w-3.5 h-3.5" /> Practice Free NCERT Topic Tests
        </Link>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xs sm:text-sm font-extrabold text-[#0B1B3D] flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#E60000]" />
            {dataset.title} — 6-Year Subject Weightage Matrix
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-[#0B1B3D]">
                <th className="py-2.5 px-4 font-extrabold">Subject &amp; Priority</th>
                {dataset.years.map((y) => (
                  <th key={y} className="py-2.5 px-2.5 font-extrabold text-center">
                    {y}
                  </th>
                ))}
                <th className="py-2.5 px-3 font-extrabold text-center">6-Yr Avg</th>
                <th className="py-2.5 px-3 font-extrabold text-center">Share %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dataset.rows.map((row) => {
                const avg = row.counts.reduce((a, b) => a + b, 0) / row.counts.length;
                const share = (avg / dataset.totalQs) * 100;
                const tierColor = row.tier.startsWith("Tier 1")
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : row.tier.startsWith("Tier 2")
                    ? "bg-blue-50 text-blue-800 border-blue-200"
                    : "bg-slate-100 text-slate-700 border-slate-200";
                return (
                  <tr key={row.subject} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-[#0B1B3D]">{row.subject}</span>
                        <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${tierColor}`}>
                          {row.tier}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{row.highRoiTopics}</div>
                    </td>
                    {row.counts.map((c, idx) => (
                      <td key={idx} className="py-3 px-2.5 text-center font-semibold text-slate-700">
                        {c}
                      </td>
                    ))}
                    <td className="py-3 px-3 text-center font-extrabold text-[#0B1B3D]">
                      {avg.toFixed(1)}
                    </td>
                    <td className="py-3 px-3 text-center font-extrabold text-[#E60000]">
                      {share.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
