export interface StudentToolMeta {
  slug: string;
  title: string;
  shortTitle: string;
  category:
    | "Exam Calculators & Predictors"
    | "Smart Study & Analysis"
    | "Career & Exam Utilities";
  badge: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
}

export const STUDENT_HUB_TOOLS: StudentToolMeta[] = [
  {
    slug: "cut-off-predictor",
    title: "AI Crowd-Sourced Cut-Off Predictor",
    shortTitle: "AI Cut-Off Predictor",
    category: "Exam Calculators & Predictors",
    badge: "FLAGSHIP • LIVE AI",
    description:
      "Submit your exam marks & category to get real-time AI + Statistical cut-off predictions calibrated with multi-year official cut-offs, vacancies & live student scores.",
    seoTitle: "UPSC, UPPSC, BPSC & RO/ARO Live AI Cut-Off Predictor 2026 | ETERNAL CIVIL ACADEMY",
    seoDescription:
      "Free crowd-sourced AI Cut-Off Predictor for UPSC CSE, UPPSC PCS, RO/ARO, BPSC & MPPSC Prelims. Enter your score & category for instant safe-zone analysis.",
    keywords: [
      "UPSC Cut-Off Predictor 2026",
      "UPPSC PCS Cut-Off Predictor",
      "BPSC Prelims Cut-Off Predictor",
      "RO ARO Cut-Off Survey",
      "Category Wise Cut-Off Predictor",
    ],
  },
  {
    slug: "salary-calculator",
    title: "7th CPC Officer Salary & Pay-Slip Calculator",
    shortTitle: "7th CPC Salary Calculator",
    category: "Career & Exam Utilities",
    badge: "IAS • IPS • PCS",
    description:
      "Exact 7th CPC Pay Matrix (Level 4–14, Cell 1–15) monthly Gross, In-Hand Salary, HRA (X/Y/Z), TA, NPS (10% + 14%) & New Regime Tax breakdown with printable Pay-Slip.",
    seoTitle: "IAS, IPS & State PCS 7th CPC Salary & Pay-Slip Calculator | ETERNAL CIVIL ACADEMY",
    seoDescription:
      "Calculate exact 7th Pay Commission Gross and In-Hand Salary for IAS, IPS, SDM, DSP, RO/ARO & Central Govt posts with DA, X/Y/Z HRA, TA, NPS & Income Tax.",
    keywords: [
      "IAS Salary Calculator",
      "7th CPC Salary Calculator",
      "Central Govt Salary Calculator",
      "UPPSC SDM Salary Calculator",
    ],
  },
  {
    slug: "exam-marks-calculator",
    title: "Prelims Score, Accuracy & CSAT Analyzer",
    shortTitle: "Prelims Marks & CSAT",
    category: "Exam Calculators & Predictors",
    badge: "GS + CSAT 33%",
    description:
      "Calculate exact Prelims net marks for UPSC, UPPSC, RO/ARO, BPSC & MPPSC with 1/3rd negative marking, guessing impact diagnostic, and CSAT 33% qualifying verification.",
    seoTitle: "UPSC & State PCS Prelims Marks & CSAT Calculator (+2 / -0.66) | ETERNAL CIVIL ACADEMY",
    seoDescription:
      "Instantly calculate UPSC CSE, UPPSC PCS, RO/ARO & BPSC Prelims net score with negative marking, accuracy %, guessing loss, and CSAT 33% qualifying status.",
    keywords: [
      "UPSC Prelims Score Calculator",
      "Exam Marks Calculator",
      "UPPSC Negative Marking Calculator",
      "CSAT Qualifying Marks Calculator",
    ],
  },
  {
    slug: "age-eligibility-calculator",
    title: "Official Age, Relaxation & Attempts Verifier",
    shortTitle: "Age & Attempts Verifier",
    category: "Exam Calculators & Predictors",
    badge: "Official Cut-Off Dates",
    description:
      "Verify exact Years-Months-Days age on official commission cut-off dates (UPSC 1 Aug, UPPSC 1 Jul, BPSC 1 Aug, MPPSC 1 Jan), category relaxation & last eligible year.",
    seoTitle: "UPSC & State PCS Official Age Eligibility & Attempts Calculator | ETERNAL CIVIL ACADEMY",
    seoDescription:
      "Check exact UPSC IAS, UPPSC PCS, BPSC & MPPSC age eligibility on official commission cut-off dates with category relaxation and remaining attempts.",
    keywords: [
      "UPSC Age Calculator",
      "IAS Eligibility Calculator",
      "UPPSC Age Limit Calculator",
      "BPSC Age Eligibility",
    ],
  },
  {
    slug: "pyq-trend-analyzer",
    title: "PYQ Subject Weightage Matrix (2019–2024)",
    shortTitle: "PYQ Trend Analyzer",
    category: "Smart Study & Analysis",
    badge: "6-Year Official Data",
    description:
      "Analyze 6-year Prelims question weightage across UPSC CSE, UPPSC PCS & BPSC with High-Yield priority tiers and topic-wise ROI breakdown.",
    seoTitle: "UPSC, UPPSC & BPSC PYQ Trend Analyzer (6-Year Weightage) | ETERNAL CIVIL ACADEMY",
    seoDescription:
      "Data-driven 6-year PYQ Trend Analyzer for UPSC CSE, UPPSC PCS & BPSC Prelims showing subject weightage, priority tiers, and high-yield topics.",
    keywords: [
      "UPSC PYQ Trend Analyzer",
      "PYQ Analyzer",
      "Subject Wise Weightage UPSC",
      "UPPSC PYQ Analysis",
    ],
  },
  {
    slug: "omr-sheet-generator-checker",
    title: "Printable OMR Sheet PDF & Digital Checker",
    shortTitle: "OMR Generator & Checker",
    category: "Smart Study & Analysis",
    badge: "Print + Digital",
    description:
      "Generate printable 50/100/150-question UPSC/PCS OMR sheets for offline practice or evaluate marked bubbles digitally against an answer key.",
    seoTitle: "Free UPSC OMR Sheet Generator PDF & Digital OMR Checker | ETERNAL CIVIL ACADEMY",
    seoDescription:
      "Print blank 50, 100, or 150 question UPSC/PCS OMR sheets in PDF or use our free Digital OMR Sheet Checker for instant score calculation.",
    keywords: [
      "OMR Sheet Generator PDF",
      "UPSC OMR Sheet Checker",
      "Practice OMR Sheet Online",
    ],
  },
];

export function getToolBySlug(slug: string): StudentToolMeta | undefined {
  return STUDENT_HUB_TOOLS.find((t) => t.slug === slug);
}
