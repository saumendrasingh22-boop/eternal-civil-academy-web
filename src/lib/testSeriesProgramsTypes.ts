export type PdfStorageMode = "private" | "github";
export type TestManualOverride = "auto" | "force_locked" | "force_unlocked";
export type TestLanguageMode = "bilingual" | "hi_only" | "en_only";

export interface TestSeriesSubjectTab {
  id: string;
  name: string;
  hasSubSubjects: boolean;
  subSubjects: string[];
}

export interface ScheduledSeriesTest {
  id: string;
  testNumber: number;
  titleEn: string;
  titleHi: string;
  syllabus: string;
  scheduledAtIso: string; // ISO timestamp (IST stored as ISO)
  isDemoFree: boolean; // true = Free Demo (anyone can access once scheduled time arrives)
  manualOverride?: TestManualOverride;
  storageMode: PdfStorageMode;
  durationMinutes: number;
  totalQuestions: number;
  linkedSmartQuizSlug?: string;
  testCode?: string;
  bookletSeries?: string;
  maxMarks?: number;
  cutoffMarks?: number | null;
  negativeMarks?: number;
  negativeFraction?: "1/3" | "1/4" | "none";
  testType?: "sectional" | "full";
  subjectTabId?: string;
  subSubjectName?: string;
  languageMode?: TestLanguageMode;
  pdfBuildStatus?: "idle" | "queued" | "building" | "ready" | "error";
  pdfBuildMessage?: string;
  pdfBuildJobId?: string;
  questionPdfEnUrl?: string;
  questionPdfHiUrl?: string;
  solutionPdfEnUrl?: string;
  solutionPdfHiUrl?: string;
  rawTxtArchiveUrl?: string;
  // Safe public availability flags when URLs are stripped for locked/upcoming tests
  hasQuestionPdfEn?: boolean;
  hasQuestionPdfHi?: boolean;
  hasSolutionPdfEn?: boolean;
  hasSolutionPdfHi?: boolean;
}

export interface TestSeriesProgram {
  id: string;
  slug: string;
  titleEn: string;
  titleHi: string;
  examTag: string;
  bannerUrl?: string;
  introEn: string;
  introHi: string;
  highlights: string[];
  priceInr: number;
  originalPriceInr?: number;
  totalPlannedTests?: number;
  sectionalTestsCount?: number;
  fullLengthTestsCount?: number;
  customPaymentUrl?: string;
  purchaseOpenAtIso?: string;
  schedulePdfUrl?: string;
  scheduleStorage?: PdfStorageMode;
  subjectTabs?: TestSeriesSubjectTab[];
  isPublished: boolean;
  tests: ScheduledSeriesTest[];
  createdAt: string;
  updatedAt: string;
}

export const SCHEDULE_SOON_VALUE = "SOON";

export function isScheduleSoon(iso?: string): boolean {
  return String(iso || "").trim().toUpperCase() === SCHEDULE_SOON_VALUE;
}

export function isProgramPurchaseOpen(
  program: Pick<TestSeriesProgram, "purchaseOpenAtIso">,
  nowMs: number = Date.now()
): boolean {
  const raw = String(program?.purchaseOpenAtIso || "").trim();
  if (!raw) return true;
  const ts = Date.parse(raw);
  if (Number.isNaN(ts)) return true;
  return nowMs >= ts;
}

export function isTestTimeReached(test: ScheduledSeriesTest, nowMs: number = Date.now()): boolean {
  if (test.manualOverride === "force_unlocked") return true;
  if (test.manualOverride === "force_locked") return false;
  if (isScheduleSoon(test.scheduledAtIso)) return false;
  if (!test.scheduledAtIso) return true;
  const ts = Date.parse(test.scheduledAtIso);
  if (Number.isNaN(ts)) return true;
  return nowMs >= ts;
}

export function formatIstDateTime(iso: string): string {
  if (isScheduleSoon(iso)) return "Coming Soon (Date TBA)";
  if (!iso) return "Immediate";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }) + " IST";
  } catch {
    return d.toISOString();
  }
}

export function formatIstDateOnly(iso: string): string {
  if (isScheduleSoon(iso)) return "Coming Soon";
  if (!iso) return "Live";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return d.toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function computeMarkingScheme(
  maxMarks: number,
  totalQuestions: number,
  negativeFraction?: "1/3" | "1/4" | "none"
): { positiveMarks: number; negativeMarks: number; fractionLabel: string } {
  const q = Math.max(1, Number(totalQuestions) || 150);
  const m = Math.max(1, Number(maxMarks) || q);
  const pos = Number((m / q).toFixed(4));
  const frac = negativeFraction || "1/3";
  if (frac === "none") return { positiveMarks: pos, negativeMarks: 0, fractionLabel: "No Negative" };
  if (frac === "1/4") return { positiveMarks: pos, negativeMarks: Number((pos / 4).toFixed(4)), fractionLabel: "1/4" };
  return { positiveMarks: pos, negativeMarks: Number((pos / 3).toFixed(4)), fractionLabel: "1/3" };
}
