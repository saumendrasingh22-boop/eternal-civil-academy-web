export type CutoffCategory = "General" | "OBC / EWS" | "SC" | "ST";
export type BottleColorStatus = "green" | "yellow" | "red";
export type PaperDifficulty = "Hard" | "Moderate" | "Easy";

export interface ExamCutoffResult {
  examLabel: string;
  category: CutoffCategory;
  difficulty: PaperDifficulty;
  cutoffLow: number;
  cutoffHigh: number;
  cutoffPct: number;
  bottleStatus: BottleColorStatus;
  gapMarks: number; // positive = above cutoffLow, negative = behind cutoffLow
  isManual?: boolean;
}

const CATEGORY_MULT: Record<CutoffCategory, number> = {
  General: 1.0,
  "OBC / EWS": 0.95,
  SC: 0.87,
  ST: 0.82,
};

/**
 * Determines realistic exam-calibrated General Cut-Off % (+5% to +10% higher than actual exam
 * so students train above real selection threshold), adjusted dynamically by paper difficulty.
 */
function detectBaseExamPct(examHint: string): { examLabel: string; basePct: number } {
  const s = String(examHint || "").toUpperCase();
  if (s.includes("UPSC") || s.includes("IAS") || s.includes("CSE")) {
    // Real UPSC Prelims ~46-50% -> +7% ECA standard = 55%
    return { examLabel: "UPSC CSE", basePct: 55 };
  }
  if (s.includes("RO") && s.includes("ARO")) {
    // Real UPPSC RO/ARO ~64-66% -> +7% ECA standard = 72%
    return { examLabel: "UPPSC RO/ARO", basePct: 72 };
  }
  if (s.includes("UPPSC") || s.includes("UPPCS")) {
    // Real UPPSC PCS ~60-62% -> +7% ECA standard = 68%
    return { examLabel: "UPPSC PCS", basePct: 68 };
  }
  if (s.includes("BPSC") || s.includes("AEDO")) {
    // Real BPSC Prelims ~62-65% -> +7% ECA standard = 70%
    return { examLabel: "BPSC", basePct: 70 };
  }
  if (s.includes("MPPSC") || s.includes("RPSC") || s.includes("RAS") || s.includes("PCS")) {
    return { examLabel: "State PCS", basePct: 73 };
  }
  return { examLabel: "Competitive Exam", basePct: 68 };
}

export function computeExamCutoff(params: {
  score: number;
  maxMarks: number;
  examHint?: string;
  avgScore?: number | null;
  totalParticipants?: number;
  category?: CutoffCategory;
  manualGeneralCutoff?: number | null;
}): ExamCutoffResult {
  const maxMarks = Math.max(1, Number(params.maxMarks || 100));
  const score = Number(params.score || 0);
  const category: CutoffCategory = params.category || "General";

  const { examLabel, basePct } = detectBaseExamPct(params.examHint || "");

  // Dynamic difficulty calibration:
  // If real cohort average exists (>= 3 participants), adjust cut-off smoothly
  // Hard paper -> lower cut-off (-5%), Easy paper -> higher cut-off (+5%)
  let difficulty: PaperDifficulty = "Moderate";
  let diffShift = 0;

  if (
    typeof params.avgScore === "number" &&
    Number.isFinite(params.avgScore) &&
    Number(params.totalParticipants || 0) >= 3
  ) {
    const avgPct = (params.avgScore / maxMarks) * 100;
    if (avgPct < 36) {
      difficulty = "Hard";
      diffShift = -5;
    } else if (avgPct > 64) {
      difficulty = "Easy";
      diffShift = 5;
    }
  } else {
    const hint = String(params.examHint || "").toLowerCase();
    if (hint.includes("hard") || hint.includes("tough") || hint.includes("advanced")) {
      difficulty = "Hard";
      diffShift = -5;
    } else if (hint.includes("easy") || hint.includes("basic") || hint.includes("ncert")) {
      difficulty = "Easy";
      diffShift = 4;
    }
  }

  const manualRaw =
    typeof params.manualGeneralCutoff === "number" &&
    Number.isFinite(params.manualGeneralCutoff) &&
    params.manualGeneralCutoff > 0
      ? params.manualGeneralCutoff
      : null;

  let cutoffLow: number;
  let cutoffHigh: number;
  let isManual = false;

  if (manualRaw !== null) {
    isManual = true;
    const scaled = category === "General" ? manualRaw : manualRaw * CATEGORY_MULT[category];
    const fixedMarks = Math.max(0.5, Math.min(maxMarks, Math.round(scaled * 10) / 10));
    cutoffLow = fixedMarks;
    cutoffHigh = fixedMarks;
  } else {
    const rawPct = Math.max(35, Math.min(86, (basePct + diffShift) * CATEGORY_MULT[category]));
    const midMarks = (rawPct / 100) * maxMarks;
    const spread = Math.max(1, Math.round(maxMarks * 0.015)); // e.g., +-3 on 200 marks, +-1 on 60 marks
    cutoffLow = Math.max(1, Math.round((midMarks - spread) * 10) / 10);
    cutoffHigh = Math.min(maxMarks, Math.round((midMarks + spread) * 10) / 10);
  }

  // Strict 3-color bottle rule requested by user:
  // - Green: score >= cutoffLow (at or above cut-off)
  // - Yellow: within 3 marks below cut-off (cutoffLow - 3 <= score < cutoffLow)
  // - Red: more than 3 marks below cut-off (score < cutoffLow - 3)
  let bottleStatus: BottleColorStatus = "red";
  if (score >= cutoffLow) {
    bottleStatus = "green";
  } else if (score >= cutoffLow - 3) {
    bottleStatus = "yellow";
  } else {
    bottleStatus = "red";
  }

  const gapMarks = Math.round((score - cutoffLow) * 100) / 100;

  return {
    examLabel,
    category,
    difficulty,
    cutoffLow,
    cutoffHigh,
    cutoffPct: Math.round((cutoffLow / maxMarks) * 100),
    bottleStatus,
    gapMarks,
    isManual,
  };
}
