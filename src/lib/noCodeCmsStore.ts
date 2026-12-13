import { getAdminAuthHeaders, syncCmsKeyToCloud } from "@/lib/adminTokenHelper";
import {
  STATES_LIST,
  COMMISSIONS_LIST,
  BilingualCbtQuestion,
} from "@/lib/siteData";

export interface NavTabItem {
  id: string;
  label: string;
  href: string;
  visible: boolean;
  highlight?: boolean;
}

export interface HomeSectionsConfig {
  coverHero: boolean;
  quickTiles: boolean;
  examCountdown: boolean;
  testSeriesShowcase: boolean;
  newBatches: boolean;
  dashboardColumns: boolean;
  materialShowcase: boolean;
}

export interface ExamCountdownItem {
  id: string;
  title: string;
  examDate: string; // YYYY-MM-DD
  active: boolean;
}

export interface AnnouncementTickerConfig {
  enabled: boolean;
  badge: string;
  text: string;
  linkLabel: string;
  linkHref: string;
}

export interface PopupBannerConfig {
  enabled: boolean;
  badge: string;
  title: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
  imageUrl: string;
}

export interface CustomPageItem {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  category: string;
  content: string;
  pdfUrl: string;
  youtubeUrl: string;
  active: boolean;
  createdAt: string;
}

export interface DiscountCouponItem {
  id: string;
  code: string;
  discountPercent: number;
  active: boolean;
}

export interface PaymentConfig {
  upiId: string;
  merchantName: string;
  coupons: DiscountCouponItem[];
}

export interface DynamicNotificationItem {
  id: string;
  commission: string;
  title: string;
  date: string;
  pdfUrl: string;
}

export interface StudentInquiryItem {
  id: string;
  studentName: string;
  contact: string;
  targetExam: string;
  message: string;
  status: "New" | "Contacted" | "Resolved";
  createdAt: string;
}

export interface NoCodeCmsState {
  navItems: NavTabItem[];
  homeSections: HomeSectionsConfig;
  examCountdowns: ExamCountdownItem[];
  announcementTicker: AnnouncementTickerConfig;
  popupBanner: PopupBannerConfig;
  customPages: CustomPageItem[];
  paymentConfig: PaymentConfig;
  states: string[];
  commissions: string[];
  notifications: DynamicNotificationItem[];
  dailyMcqs: BilingualCbtQuestion[];
  inquiries: StudentInquiryItem[];
  testSeriesExamTabs?: string[];
}

// Required primary navigation order:
// 1. Home -> 2. Daily Current Affairs -> 3. Test Series -> 4. Material -> 5. Batch
export const PRIORITY_NAV_HREFS = [
  "/",
  "/current-affairs",
  "/test-series",
  "/material",
  "/batches",
] as const;

export const DEFAULT_NAV_ITEMS: NavTabItem[] = [
  { id: "nav-home", href: "/", label: "Home", visible: true },
  { id: "nav-ca", href: "/current-affairs", label: "Daily Current Affairs", visible: true },
  { id: "nav-test-series", href: "/test-series", label: "Test Series", visible: true, highlight: true },
  { id: "nav-material", href: "/material", label: "Material", visible: true },
  { id: "nav-batches", href: "/batches", label: "Batch", visible: true },
  { id: "nav-state", href: "/state-special", label: "State Special Current Affairs", visible: true },
  { id: "nav-syllabus", href: "/syllabus", label: "Syllabus", visible: true },
  { id: "nav-pyq", href: "/pyq", label: "PYQ", visible: true },
  { id: "nav-mag", href: "/monthly-magazine", label: "Monthly Magazine", visible: true },
  { id: "nav-schemes", href: "/schemes", label: "Schemes", visible: true },
  { id: "nav-toppers", href: "/toppers-copy", label: "Toppers' Copy", visible: true },
  { id: "nav-eval", href: "/answer-evaluation", label: "Answer Evaluation", visible: true },
  { id: "nav-student-hub", href: "/student-hub", label: "Student Hub", visible: true },
];

export function normalizeNavItems(items?: NavTabItem[] | null): NavTabItem[] {
  const source = Array.isArray(items) && items.length > 0 ? items : DEFAULT_NAV_ITEMS;
  const byHref = new Map<string, NavTabItem>();
  for (const item of source) {
    if (item && typeof item.href === "string" && !byHref.has(item.href)) {
      byHref.set(item.href, item);
    }
  }

  const ordered: NavTabItem[] = [];
  const usedHrefs = new Set<string>();

  for (const href of PRIORITY_NAV_HREFS) {
    const existing = byHref.get(href) || DEFAULT_NAV_ITEMS.find((d) => d.href === href);
    if (existing) {
      ordered.push(existing);
      usedHrefs.add(href);
    }
  }

  for (const item of source) {
    if (item && typeof item.href === "string" && !usedHrefs.has(item.href)) {
      ordered.push(item);
      usedHrefs.add(item.href);
    }
  }

  return ordered;
}

export const DEFAULT_EXAM_COUNTDOWNS: ExamCountdownItem[] = [];

export const DEFAULT_TEST_SERIES_EXAM_TABS: string[] = [
  "UPSC",
  "UPPCS",
  "UPPSC RO/ARO",
  "BPSC",
  "MPPSC",
  "RAS",
  "UKPSC",
  "JPSC",
];

export const DEFAULT_NOCODE_CMS: NoCodeCmsState = {
  navItems: DEFAULT_NAV_ITEMS,
  homeSections: {
    coverHero: true,
    quickTiles: false,
    examCountdown: true,
    testSeriesShowcase: true,
    newBatches: false,
    dashboardColumns: true,
    materialShowcase: true,
  },
  examCountdowns: DEFAULT_EXAM_COUNTDOWNS,
  announcementTicker: {
    enabled: false,
    badge: "NEW",
    text: "UPSC CSE 2027 & UPPSC PCS 2026 New Batches Admissions Open — Free Live Test Series Live Now!",
    linkLabel: "Explore Batches →",
    linkHref: "/batches",
  },
  popupBanner: {
    enabled: false,
    badge: "SPECIAL ANNOUNCEMENT",
    title: "New Batches Admissions Open",
    description:
      "Join ETERNAL CIVIL ACADEMY's Bilingual Foundation & Target Batches with Daily Current Affairs & CBT Mock Tests.",
    ctaLabel: "View Batches",
    ctaHref: "/batches",
    imageUrl: "/covers/indian-polity.jpg",
  },
  customPages: [],
  paymentConfig: {
    upiId: process.env.NEXT_PUBLIC_UPI_ID || "eternalcivilacademy@upi",
    merchantName: "ETERNAL CIVIL ACADEMY",
    coupons: [],
  },
  states: [...STATES_LIST],
  commissions: [...COMMISSIONS_LIST],
  notifications: [],
  dailyMcqs: [],
  inquiries: [],
  testSeriesExamTabs: [...DEFAULT_TEST_SERIES_EXAM_TABS],
};

const STORAGE_KEY = "eca_nocode_cms_state_v2";

export function loadNoCodeCms(): NoCodeCmsState {
  if (typeof window === "undefined") return DEFAULT_NOCODE_CMS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_NOCODE_CMS;
    const parsed = JSON.parse(raw) as Partial<NoCodeCmsState>;
    return {
      navItems: normalizeNavItems(parsed.navItems),
      homeSections: {
        ...DEFAULT_NOCODE_CMS.homeSections,
        ...(parsed.homeSections || {}),
      },
      examCountdowns:
        Array.isArray(parsed.examCountdowns) && parsed.examCountdowns.length > 0
          ? parsed.examCountdowns
          : DEFAULT_NOCODE_CMS.examCountdowns,
      announcementTicker: {
        ...DEFAULT_NOCODE_CMS.announcementTicker,
        ...(parsed.announcementTicker || {}),
      },
      popupBanner: {
        ...DEFAULT_NOCODE_CMS.popupBanner,
        ...(parsed.popupBanner || {}),
      },
      customPages: Array.isArray(parsed.customPages)
        ? parsed.customPages
        : DEFAULT_NOCODE_CMS.customPages,
      paymentConfig: {
        ...DEFAULT_NOCODE_CMS.paymentConfig,
        ...(parsed.paymentConfig || {}),
        coupons: Array.isArray(parsed.paymentConfig?.coupons)
          ? parsed.paymentConfig.coupons
          : DEFAULT_NOCODE_CMS.paymentConfig.coupons,
      },
      states:
        Array.isArray(parsed.states)
          ? parsed.states
          : DEFAULT_NOCODE_CMS.states,
      commissions:
        Array.isArray(parsed.commissions)
          ? parsed.commissions
          : DEFAULT_NOCODE_CMS.commissions,
      notifications: Array.isArray(parsed.notifications)
        ? parsed.notifications
        : DEFAULT_NOCODE_CMS.notifications,
      dailyMcqs:
        Array.isArray(parsed.dailyMcqs)
          ? parsed.dailyMcqs
          : DEFAULT_NOCODE_CMS.dailyMcqs,
      inquiries: Array.isArray(parsed.inquiries)
        ? parsed.inquiries
        : DEFAULT_NOCODE_CMS.inquiries,
      testSeriesExamTabs:
        Array.isArray(parsed.testSeriesExamTabs) && parsed.testSeriesExamTabs.length > 0
          ? parsed.testSeriesExamTabs
          : DEFAULT_TEST_SERIES_EXAM_TABS,
    };
  } catch {
    return DEFAULT_NOCODE_CMS;
  }
}

export function saveNoCodeCms(state: NoCodeCmsState) {
  if (typeof window === "undefined") return;
  const normalizedState: NoCodeCmsState = {
    ...state,
    navItems: normalizeNavItems(state.navItems),
  };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizedState));
  window.dispatchEvent(new Event("eca-nocode-cms-updated"));
  // Non-blocking cloud sync to Supabase for cross-device updates
  syncCmsKeyToCloud("nocode_cms", normalizedState, 400);
}

export function submitStudentInquiry(
  inquiry: Omit<StudentInquiryItem, "id" | "status" | "createdAt">
): StudentInquiryItem {
  const cms = loadNoCodeCms();
  const newItem: StudentInquiryItem = {
    ...inquiry,
    id: `INQ-${Date.now().toString().slice(-5)}`,
    status: "New",
    createdAt: new Date().toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
  saveNoCodeCms({
    ...cms,
    inquiries: [newItem, ...cms.inquiries],
  });
  return newItem;
}
