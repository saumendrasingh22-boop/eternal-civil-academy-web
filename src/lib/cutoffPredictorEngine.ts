export type CutoffCategory = "GEN" | "EWS" | "OBC" | "SC" | "ST";
export type CutoffSubCategory = "NONE" | "FEMALE" | "PWBD" | "EX_SERVICEMAN";

export interface HistoricalYearCutoff {
  year: number;
  vacancies?: number;
  gen: number;
  ews?: number;
  obc?: number;
  sc?: number;
  st?: number;
  female?: number;
}

export interface CutoffExamConfig {
  slug: string;
  name: string;
  shortName: string;
  examYear: number;
  conductingBody: string;
  maxMarks: number;
  totalQuestions: number;
  marksPerQuestion: number;
  negativeMarksPerWrong: number;
  currentVacancies: number;
  prevYearVacancies: number;
  /** 1 = Easy, 2 = Easy-Moderate, 3 = Moderate, 4 = Moderate-Tough, 5 = Very Tough */
  expertDifficulty: number;
  active: boolean;
  isDefault?: boolean;
  notes?: string;
  historicalCutoffs: HistoricalYearCutoff[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CutoffSubmission {
  id: string;
  examSlug: string;
  name: string;
  category: CutoffCategory;
  subCategory: CutoffSubCategory;
  marks: number;
  phone?: string;
  difficultyRating?: number; // 1 to 5
  rightCount?: number;
  wrongCount?: number;
  submittedAt: string;
}

export interface CategoryPrediction {
  key: CutoffCategory | "FEMALE";
  label: string;
  labelHi: string;
  predicted: number;
  low: number;
  high: number;
  prevYear: number | null;
  deltaFromPrev: number | null;
  historicalBaseline: number;
  crowdMean: number | null;
  crowdMedian: number | null;
  sampleCount: number;
}

export interface ScoreHistogramBucket {
  rangeLabel: string;
  min: number;
  max: number;
  count: number;
  pct: number;
}

export interface ExamPredictionResult {
  examSlug: string;
  totalSubmissions: number;
  validSubmissions: number;
  outliersFiltered: number;
  confidenceLevel: "Baseline" | "Early Trend" | "Moderate" | "High" | "Very High";
  confidencePct: number;
  marginOfError: number;
  crowdWeightPct: number;
  historicalWeightPct: number;
  vacancyShiftMarks: number;
  difficultyShiftMarks: number;
  avgCrowdDifficulty: number | null;
  overallTrimmedMean: number | null;
  overallMedian: number | null;
  overallP75: number | null;
  overallP85: number | null;
  categories: CategoryPrediction[];
  histogram: ScoreHistogramBucket[];
  aiSummaryEn: string;
  aiSummaryHi: string;
}

export interface CandidateVerdict {
  marks: number;
  category: CutoffCategory;
  subCategory: CutoffSubCategory;
  effectiveCutoffKey: CutoffCategory | "FEMALE";
  predictedCutoff: number;
  cutoffLow: number;
  cutoffHigh: number;
  marginFromCutoff: number;
  zone: "SAFE" | "HIGH_CHANCE" | "BORDERLINE" | "RISKY";
  zoneLabelEn: string;
  zoneLabelHi: string;
  crowdPercentile: number | null;
  categoryRank: number | null;
  categoryTotal: number;
  adviceEn: string;
  adviceHi: string;
}

export const DEFAULT_CUTOFF_EXAMS: CutoffExamConfig[] = [
  {
    slug: "upsc-cse-prelims-2026",
    name: "UPSC CSE Prelims 2026 (GS Paper-I)",
    shortName: "UPSC CSE Prelims 2026",
    examYear: 2026,
    conductingBody: "UPSC",
    maxMarks: 200,
    totalQuestions: 100,
    marksPerQuestion: 2,
    negativeMarksPerWrong: 0.6667,
    currentVacancies: 979,
    prevYearVacancies: 1056,
    expertDifficulty: 3.5,
    active: true,
    isDefault: true,
    notes: "GS Paper-I out of 200 marks (CSAT 33% qualifying separate). Official UPSC trends 2021–2024 included.",
    historicalCutoffs: [
      { year: 2021, vacancies: 712, gen: 87.54, ews: 80.14, obc: 84.85, sc: 75.41, st: 70.71 },
      { year: 2022, vacancies: 1011, gen: 88.22, ews: 82.83, obc: 87.54, sc: 74.08, st: 69.35 },
      { year: 2023, vacancies: 1105, gen: 75.41, ews: 68.02, obc: 74.75, sc: 59.25, st: 47.82 },
      { year: 2024, vacancies: 1056, gen: 87.98, ews: 85.92, obc: 87.28, sc: 79.03, st: 74.23 },
    ],
  },
  {
    slug: "uppsc-pcs-prelims-2026",
    name: "UPPSC PCS Prelims 2026 (GS Paper-I)",
    shortName: "UPPSC PCS Prelims 2026",
    examYear: 2026,
    conductingBody: "UPPSC",
    maxMarks: 200,
    totalQuestions: 150,
    marksPerQuestion: 1.3333,
    negativeMarksPerWrong: 0.4444,
    currentVacancies: 400,
    prevYearVacancies: 220,
    expertDifficulty: 3.3,
    active: true,
    isDefault: true,
    notes: "150 Questions × 1.333 marks = 200 Marks (1/3rd negative marking). Includes Executive Group historical cut-offs.",
    historicalCutoffs: [
      { year: 2021, vacancies: 623, gen: 115, ews: 117, obc: 113, sc: 96, st: 82, female: 110 },
      { year: 2022, vacancies: 383, gen: 111, ews: 114, obc: 114, sc: 99, st: 91, female: 109 },
      { year: 2023, vacancies: 254, gen: 125, ews: 129, obc: 128, sc: 112, st: 109, female: 124 },
      { year: 2024, vacancies: 220, gen: 120, ews: 122, obc: 121, sc: 106, st: 98, female: 117 },
    ],
  },
  {
    slug: "uppsc-ro-aro-prelims-2026",
    name: "UPPSC RO/ARO Prelims 2026 (GS + Hindi)",
    shortName: "UPPSC RO/ARO Prelims 2026",
    examYear: 2026,
    conductingBody: "UPPSC",
    maxMarks: 200,
    totalQuestions: 200,
    marksPerQuestion: 1,
    negativeMarksPerWrong: 0.3333,
    currentVacancies: 411,
    prevYearVacancies: 354,
    expertDifficulty: 3.2,
    active: true,
    isDefault: true,
    notes: "GS Paper-I (140 Qs) + General Hindi (60 Qs) = 200 Marks total with 1/3rd negative marking.",
    historicalCutoffs: [
      { year: 2016, vacancies: 361, gen: 129, obc: 132, sc: 117, st: 102, female: 122 },
      { year: 2017, vacancies: 809, gen: 122, obc: 122, sc: 105, st: 84, female: 112 },
      { year: 2021, vacancies: 354, gen: 126, ews: 124, obc: 126, sc: 112, st: 96, female: 120 },
    ],
  },
  {
    slug: "bpsc-71st-prelims",
    name: "BPSC 71st CCE Prelims (150 Marks)",
    shortName: "BPSC 71st Prelims",
    examYear: 2026,
    conductingBody: "BPSC",
    maxMarks: 150,
    totalQuestions: 150,
    marksPerQuestion: 1,
    negativeMarksPerWrong: 0.3333,
    currentVacancies: 1250,
    prevYearVacancies: 2035,
    expertDifficulty: 3.3,
    active: true,
    isDefault: true,
    notes: "150 Questions × 1 mark = 150 Marks with 1/3rd negative marking (introduced from 69th BPSC onwards).",
    historicalCutoffs: [
      { year: 2023, vacancies: 324, gen: 91, ews: 87.25, obc: 87.75, sc: 79.25, st: 74, female: 84 },
      { year: 2024, vacancies: 475, gen: 91.67, ews: 86.67, obc: 88.67, sc: 75, st: 79.33, female: 84 },
      { year: 2025, vacancies: 2035, gen: 91, ews: 83, obc: 86, sc: 70, st: 65, female: 81 },
    ],
  },
  {
    slug: "mppsc-prelims-2026",
    name: "MPPSC State Service Prelims 2026",
    shortName: "MPPSC Prelims 2026",
    examYear: 2026,
    conductingBody: "MPPSC",
    maxMarks: 200,
    totalQuestions: 100,
    marksPerQuestion: 2,
    negativeMarksPerWrong: 0,
    currentVacancies: 250,
    prevYearVacancies: 110,
    expertDifficulty: 3.1,
    active: true,
    isDefault: true,
    notes: "100 Questions × 2 marks = 200 Marks (No Negative Marking in MPPSC Prelims).",
    historicalCutoffs: [
      { year: 2022, vacancies: 457, gen: 160, ews: 154, obc: 154, sc: 142, st: 130, female: 158 },
      { year: 2023, vacancies: 229, gen: 162, ews: 158, obc: 158, sc: 150, st: 142, female: 160 },
      { year: 2024, vacancies: 110, gen: 158, ews: 154, obc: 154, sc: 146, st: 136, female: 156 },
    ],
  },
];

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

/**
 * Tukey IQR + realistic domain outlier removal so fake "200/200" or troll "0" scores
 * cannot distort the predicted cut-off.
 */
function filterOutliers(scores: number[], maxMarks: number): { clean: number[]; filteredCount: number } {
  const inBounds = scores.filter((s) => Number.isFinite(s) && s >= maxMarks * 0.08 && s <= maxMarks * 0.96);
  let filteredCount = scores.length - inBounds.length;

  if (inBounds.length < 8) {
    return { clean: inBounds, filteredCount };
  }

  const sorted = [...inBounds].sort((a, b) => a - b);
  const q1 = quantile(sorted, 0.25);
  const q3 = quantile(sorted, 0.75);
  const iqr = Math.max(q3 - q1, maxMarks * 0.03);
  const lowFence = q1 - 1.5 * iqr;
  const highFence = q3 + 1.5 * iqr;

  const clean = inBounds.filter((s) => s >= lowFence && s <= highFence);
  filteredCount += inBounds.length - clean.length;
  return { clean: clean.length >= 4 ? clean : inBounds, filteredCount };
}

function computeRecencyWeightedAverage(values: number[]): number | null {
  if (values.length === 0) return null;
  let num = 0;
  let den = 0;
  values.forEach((v, idx) => {
    const w = 1 + idx * 0.65; // Newer years get higher weight
    num += v * w;
    den += w;
  });
  return num / den;
}

const DEFAULT_GAP_PCT: Record<CutoffCategory | "FEMALE", number> = {
  GEN: 0,
  EWS: -0.032,
  OBC: -0.015,
  SC: -0.088,
  ST: -0.125,
  FEMALE: -0.035,
};

const CATEGORY_META: Array<{ key: CutoffCategory | "FEMALE"; label: string; labelHi: string }> = [
  { key: "GEN", label: "General (UR)", labelHi: "सामान्य (UR)" },
  { key: "EWS", label: "EWS", labelHi: "ईडब्ल्यूएस (EWS)" },
  { key: "OBC", label: "OBC", labelHi: "ओबीसी (OBC)" },
  { key: "SC", label: "SC", labelHi: "अनुसूचित जाति (SC)" },
  { key: "ST", label: "ST", labelHi: "अनुसूचित जनजाति (ST)" },
  { key: "FEMALE", label: "Female (UR)", labelHi: "महिला (UR)" },
];

export function predictExamCutoffs(
  exam: CutoffExamConfig,
  submissions: CutoffSubmission[]
): ExamPredictionResult {
  const sortedHistory = [...(exam.historicalCutoffs || [])].sort((a, b) => a.year - b.year);
  const maxM = Math.max(50, exam.maxMarks || 200);

  // 1. Historical baselines (recency-weighted)
  const genHistValues = sortedHistory.map((h) => h.gen).filter((v) => Number.isFinite(v) && v > 0);
  const histGenBase = computeRecencyWeightedAverage(genHistValues) ?? maxM * 0.55;
  const latestHist = sortedHistory[sortedHistory.length - 1];

  // Historical category gaps relative to GEN
  const histGap = (key: CutoffCategory | "FEMALE"): number => {
    if (key === "GEN") return 0;
    const field = key.toLowerCase() as "ews" | "obc" | "sc" | "st" | "female";
    const diffs: number[] = [];
    for (const row of sortedHistory) {
      const val = row[field];
      if (typeof val === "number" && Number.isFinite(val) && val > 0 && row.gen > 0) {
        diffs.push(val - row.gen);
      }
    }
    const avgDiff = computeRecencyWeightedAverage(diffs);
    return avgDiff !== null ? avgDiff : maxM * DEFAULT_GAP_PCT[key];
  };

  // 2. Vacancy elasticity adjustment: more seats => lower cut-off
  const prevVac = Math.max(10, exam.prevYearVacancies || latestHist?.vacancies || exam.currentVacancies || 100);
  const currVac = Math.max(10, exam.currentVacancies || prevVac);
  const vacRatio = currVac / prevVac;
  // ~3.2% of maxMarks per e-fold change in vacancies, clamped safely
  const vacancyShiftMarks = round1(clamp(-Math.log(vacRatio) * (maxM * 0.028), -maxM * 0.035, maxM * 0.035));

  // 3. Paper difficulty calibration (blending Expert difficulty + Crowd difficulty votes)
  const diffVotes = submissions
    .map((s) => s.difficultyRating)
    .filter((d): d is number => typeof d === "number" && d >= 1 && d <= 5);
  const avgCrowdDifficulty = diffVotes.length > 0 ? round1(mean(diffVotes)) : null;
  const expertDiff = clamp(exam.expertDifficulty || 3, 1, 5);
  const crowdDiffWeight = diffVotes.length / (diffVotes.length + 25);
  const effectiveDifficulty =
    avgCrowdDifficulty !== null
      ? expertDiff * (1 - crowdDiffWeight) + avgCrowdDifficulty * crowdDiffWeight
      : expertDiff;
  // Neutral difficulty = 3.2; tougher paper (>3.2) lowers cut-off, easier raises it
  const difficultyShiftMarks = round1(
    clamp((3.2 - effectiveDifficulty) * (maxM * 0.018), -maxM * 0.035, maxM * 0.035)
  );

  // Prior GEN estimate before crowd scores
  const priorGen = clamp(histGenBase + vacancyShiftMarks + difficultyShiftMarks, maxM * 0.25, maxM * 0.9);

  // 4. Crowd distribution with Tukey IQR outlier filtering
  const rawScores = submissions.map((s) => s.marks);
  const { clean: cleanOverall, filteredCount } = filterOutliers(rawScores, maxM);
  const validN = cleanOverall.length;

  const sortedClean = [...cleanOverall].sort((a, b) => a - b);
  const overallTrimmedMean = validN > 0 ? round1(mean(sortedClean)) : null;
  const overallMedian = validN > 0 ? round1(quantile(sortedClean, 0.5)) : null;
  const overallP75 = validN > 0 ? round1(quantile(sortedClean, 0.75)) : null;
  const overallP85 = validN > 0 ? round1(quantile(sortedClean, 0.85)) : null;

  // Bayesian shrinkage weight for crowd scores
  const K_OVERALL = 55;
  const crowdWeight = validN > 0 ? validN / (validN + K_OVERALL) : 0;
  const historicalWeight = 1 - crowdWeight;

  // Self-selection bias correction:
  // Serious aspirants submitting scores online score higher than the full exam pool.
  // Empirically, the GEN Prelims cut-off sits near the ~58th-64th percentile of online respondents
  // (or trimmed mean adjusted slightly downward by ~2.5% of maxMarks for selection bias).
  let crowdGenEstimate = priorGen;
  if (validN > 0 && overallMedian !== null && overallTrimmedMean !== null) {
    const p62 = quantile(sortedClean, 0.62);
    const biasAdjustedCrowd = p62 * 0.65 + overallTrimmedMean * 0.35 - maxM * 0.015;
    // Clamp extreme crowd swings to ±12% of maxMarks from historical prior for stability
    crowdGenEstimate = clamp(biasAdjustedCrowd, priorGen - maxM * 0.12, priorGen + maxM * 0.12);
  }

  const predictedGen = round1(
    clamp(priorGen * historicalWeight + crowdGenEstimate * crowdWeight, maxM * 0.25, maxM * 0.92)
  );

  // Confidence & Margin of Error
  let confidenceLevel: ExamPredictionResult["confidenceLevel"] = "Baseline";
  let confidencePct = 58;
  let marginOfError = round1(maxM * 0.022); // e.g. ±4.4 on 200
  if (validN >= 400) {
    confidenceLevel = "Very High";
    confidencePct = 93;
    marginOfError = round1(maxM * 0.0075); // ±1.5 on 200
  } else if (validN >= 150) {
    confidenceLevel = "High";
    confidencePct = 86;
    marginOfError = round1(maxM * 0.011); // ±2.2 on 200
  } else if (validN >= 45) {
    confidenceLevel = "Moderate";
    confidencePct = 76;
    marginOfError = round1(maxM * 0.015); // ±3.0 on 200
  } else if (validN >= 10) {
    confidenceLevel = "Early Trend";
    confidencePct = 66;
    marginOfError = round1(maxM * 0.019); // ±3.8 on 200
  }

  // 5. Category-wise predictions (blending category crowd shift with historical spread)
  const categories: CategoryPrediction[] = CATEGORY_META.map((meta) => {
    const gap = histGap(meta.key);
    const catPriorFromGen = clamp(predictedGen + gap, maxM * 0.18, maxM * 0.92);

    const catSubs =
      meta.key === "FEMALE"
        ? submissions.filter((s) => s.subCategory === "FEMALE")
        : submissions.filter((s) => s.category === meta.key);

    const { clean: catClean } = filterOutliers(
      catSubs.map((s) => s.marks),
      maxM
    );
    const catN = catClean.length;
    const catSorted = [...catClean].sort((a, b) => a - b);
    const catMean = catN > 0 ? round1(mean(catSorted)) : null;
    const catMedian = catN > 0 ? round1(quantile(catSorted, 0.5)) : null;

    let predicted = catPriorFromGen;
    if (meta.key === "GEN") {
      predicted = predictedGen;
    } else if (catN >= 8 && catMean !== null && overallTrimmedMean !== null) {
      // Measure observed category-to-overall gap in live submissions and shrink smoothly
      const observedGap = catMean - overallTrimmedMean;
      const catW = catN / (catN + 30);
      const blendedGap = gap * (1 - catW) + observedGap * catW;
      predicted = predictedGen + blendedGap;
    }

    // Monotonicity guard for reserved categories (never wildly above GEN; allow up to +2 for UPPSC EWS/OBC historical edge)
    if (meta.key === "SC") predicted = Math.min(predicted, predictedGen - 2);
    if (meta.key === "ST") predicted = Math.min(predicted, predictedGen - 4);
    if (meta.key === "FEMALE") predicted = Math.min(predicted, predictedGen);
    if (meta.key === "EWS" || meta.key === "OBC") {
      predicted = Math.min(predicted, predictedGen + 2.5);
    }

    predicted = round1(clamp(predicted, maxM * 0.15, maxM * 0.92));

    const prevField = meta.key.toLowerCase() as "gen" | "ews" | "obc" | "sc" | "st" | "female";
    const prevVal =
      latestHist && typeof latestHist[prevField] === "number" ? (latestHist[prevField] as number) : null;

    const histBase = round1(histGenBase + gap);

    return {
      key: meta.key,
      label: meta.label,
      labelHi: meta.labelHi,
      predicted,
      low: round1(Math.max(0, predicted - marginOfError)),
      high: round1(Math.min(maxM, predicted + marginOfError)),
      prevYear: prevVal,
      deltaFromPrev: prevVal !== null ? round1(predicted - prevVal) : null,
      historicalBaseline: histBase,
      crowdMean: catMean,
      crowdMedian: catMedian,
      sampleCount: catN,
    };
  });

  // 6. Score distribution histogram (8 clean buckets around active score range)
  const bucketSize = maxM <= 150 ? 15 : 20;
  const bucketCount = Math.ceil(maxM / bucketSize);
  const histogram: ScoreHistogramBucket[] = [];
  for (let i = 0; i < bucketCount; i++) {
    const min = i * bucketSize;
    const max = Math.min(maxM, (i + 1) * bucketSize);
    const count = cleanOverall.filter((s) => (i === bucketCount - 1 ? s >= min && s <= max : s >= min && s < max)).length;
    if (count > 0 || (min >= predictedGen - bucketSize * 2 && min <= predictedGen + bucketSize * 2)) {
      histogram.push({
        rangeLabel: `${min}–${max}`,
        min,
        max,
        count,
        pct: validN > 0 ? round1((count / validN) * 100) : 0,
      });
    }
  }

  const genRow = categories[0];
  const shiftWordEn =
    genRow.deltaFromPrev === null
      ? "aligned with multi-year trends"
      : genRow.deltaFromPrev > 1
        ? `projected +${genRow.deltaFromPrev} marks higher than ${latestHist?.year}`
        : genRow.deltaFromPrev < -1
          ? `projected ${genRow.deltaFromPrev} marks lower than ${latestHist?.year}`
          : `closely aligned with ${latestHist?.year} (${genRow.prevYear})`;

  const shiftWordHi =
    genRow.deltaFromPrev === null
      ? "पिछले वर्षों के औसत के अनुरूप"
      : genRow.deltaFromPrev > 1
        ? `${latestHist?.year} की तुलना में लगभग +${genRow.deltaFromPrev} अंक ऊपर`
        : genRow.deltaFromPrev < -1
          ? `${latestHist?.year} की तुलना में लगभग ${genRow.deltaFromPrev} अंक नीचे`
          : `${latestHist?.year} (${genRow.prevYear}) के लगभग बराबर`;

  const aiSummaryEn =
    validN === 0
      ? `Baseline model active using ${sortedHistory.length} years of official ${exam.conductingBody} cut-offs, vacancy ratio (${currVac} vs ${prevVac}), and expert paper difficulty (${expertDiff}/5). General cut-off is estimated around ${genRow.low}–${genRow.high} (${shiftWordEn}). Live crowd calibration activates automatically as students submit marks.`
      : `Analyzed ${validN} verified student entries (${filteredCount} outliers auto-filtered) blended with ${sortedHistory.length}-year official ${exam.conductingBody} cut-offs, vacancy elasticity (${vacancyShiftMarks >= 0 ? "+" : ""}${vacancyShiftMarks} marks), and difficulty index (${effectiveDifficulty.toFixed(1)}/5). General cut-off is ${shiftWordEn} at ${genRow.low}–${genRow.high} (±${marginOfError}).`;

  const aiSummaryHi =
    validN === 0
      ? `यह बेसलाइन मॉडल ${exam.conductingBody} के पिछले ${sortedHistory.length} वर्षों के ऑफ़िशियल कट-ऑफ़, वैकेंसी (${currVac} बनाम ${prevVac}) और पेपर के स्तर (${expertDiff}/5) पर आधारित है। सामान्य (UR) कट-ऑफ़ ${genRow.low}–${genRow.high} (${shiftWordHi}) संभावित है। जैसे-जैसे छात्र अपने अंक दर्ज करेंगे, मॉडल लाइव कैलिब्रेट होता जाएगा।`
      : `${validN} सत्यापित छात्रों के अंकों (${filteredCount} अवास्तविक एंट्री हटाई गईं), ${exam.conductingBody} के ${sortedHistory.length} वर्षों के ऑफ़िशियल कट-ऑफ़, वैकेंसी प्रभाव (${vacancyShiftMarks >= 0 ? "+" : ""}${vacancyShiftMarks} अंक) और पेपर स्तर (${effectiveDifficulty.toFixed(1)}/5) के विश्लेषण के अनुसार सामान्य (UR) कट-ऑफ़ ${genRow.low}–${genRow.high} (${shiftWordHi}) रहने का अनुमान है।`;

  return {
    examSlug: exam.slug,
    totalSubmissions: submissions.length,
    validSubmissions: validN,
    outliersFiltered: filteredCount,
    confidenceLevel,
    confidencePct,
    marginOfError,
    crowdWeightPct: Math.round(crowdWeight * 100),
    historicalWeightPct: Math.round(historicalWeight * 100),
    vacancyShiftMarks,
    difficultyShiftMarks,
    avgCrowdDifficulty,
    overallTrimmedMean,
    overallMedian,
    overallP75,
    overallP85,
    categories,
    histogram,
    aiSummaryEn,
    aiSummaryHi,
  };
}

export function evaluateCandidate(
  marks: number,
  category: CutoffCategory,
  subCategory: CutoffSubCategory,
  prediction: ExamPredictionResult,
  submissions: CutoffSubmission[]
): CandidateVerdict {
  const effectiveKey: CutoffCategory | "FEMALE" =
    subCategory === "FEMALE" && category === "GEN" ? "FEMALE" : category;

  const catRow =
    prediction.categories.find((c) => c.key === effectiveKey) ||
    prediction.categories[0];

  const margin = round1(marks - catRow.predicted);

  // Category percentile among live submissions
  const peers =
    effectiveKey === "FEMALE"
      ? submissions.filter((s) => s.subCategory === "FEMALE").map((s) => s.marks)
      : submissions.filter((s) => s.category === category).map((s) => s.marks);

  let crowdPercentile: number | null = null;
  let categoryRank: number | null = null;
  if (peers.length > 0) {
    const belowOrEqual = peers.filter((p) => p <= marks).length;
    const strictlyAbove = peers.filter((p) => p > marks).length;
    crowdPercentile = round1((belowOrEqual / peers.length) * 100);
    categoryRank = strictlyAbove + 1;
  }

  let zone: CandidateVerdict["zone"] = "BORDERLINE";
  let zoneLabelEn = "Borderline — Wait & Watch";
  let zoneLabelHi = "बॉर्डरलाइन — मुख्य परीक्षा की तैयारी जारी रखें";
  let adviceEn = "Your score is close to the predicted cut-off range. Start Mains answer writing immediately while monitoring live crowd updates as more candidates submit scores.";
  let adviceHi = "आपका स्कोर संभावित कट-ऑफ़ रेंज के बहुत करीब है। अंतिम कट-ऑफ़ 2–3 अंक ऊपर-नीचे हो सकती है, इसलिए बिना समय गंवाए Mains की तैयारी शुरू कर दें।";

  if (marks >= catRow.high) {
    zone = "SAFE";
    zoneLabelEn = "Safe Zone — Strong Prelims Qualification Chance";
    zoneLabelHi = "सेफ़ ज़ोन — प्रीलिम्स क्वालिफ़ाई होने की प्रबल संभावना";
    adviceEn = "Your score sits comfortably above the upper predicted band. Shift 100% focus to Mains Answer Writing & Optional/GS revision right away.";
    adviceHi = "आपका स्कोर अनुमानित ऊपरी सीमा से सुरक्षित रूप से ऊपर है। अब 100% फोकस Mains उत्तर-लेखन और GS रिवीजन पर लगा दें।";
  } else if (marks >= catRow.predicted) {
    zone = "HIGH_CHANCE";
    zoneLabelEn = "Above Expected Cut-Off — High Chance";
    zoneLabelHi = "संभावित कट-ऑफ़ से ऊपर — अच्छी संभावना";
    adviceEn = "You are above the point estimate and inside the upper qualifying band. Begin Mains preparation immediately without waiting for official results.";
    adviceHi = "आपका स्कोर अनुमानित कट-ऑफ़ से ऊपर है। ऑफ़िशियल रिज़ल्ट का इंतज़ार किए बिना Mains की तैयारी शुरू कर दें।";
  } else if (marks < catRow.low) {
    zone = "RISKY";
    zoneLabelEn = "Below Predicted Band — Focus on Next Attempt";
    zoneLabelHi = "संभावित रेंज से नीचे — अगले प्रयास की रणनीति बनाएं";
    adviceEn = "Your score is currently below the lower predicted band. Analyze your weak GS subjects using daily NCERT & Current Affairs tests to push +15–20 marks higher next cycle.";
    adviceHi = "आपका स्कोर वर्तमान अनुमानित रेंज से नीचे है। निराश न हों — कमज़ोर विषयों की पहचान करें और डेली NCERT व करंट अफेयर्स टेस्ट से अगले प्रयास में 15–20 अंक बढ़ाएं।";
  }

  return {
    marks: round1(marks),
    category,
    subCategory,
    effectiveCutoffKey: effectiveKey,
    predictedCutoff: catRow.predicted,
    cutoffLow: catRow.low,
    cutoffHigh: catRow.high,
    marginFromCutoff: margin,
    zone,
    zoneLabelEn,
    zoneLabelHi,
    crowdPercentile,
    categoryRank,
    categoryTotal: peers.length,
    adviceEn,
    adviceHi,
  };
}
