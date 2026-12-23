import type { Metadata } from "next";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");

export const metadata: Metadata = {
  title: "Free Daily NCERT Live Quiz (UPSC & State PCS Bilingual CBT) | Eternal Civil Academy",
  description:
    "Attempt free daily subject-wise NCERT MCQs (20 Questions, Bilingual English & Hindi) with instant scorecard, detailed explanations, and free PDF downloads for UPSC, UPPCS, BPSC & RO/ARO.",
  alternates: {
    canonical: `${siteUrl}/daily-practice-test`,
  },
  openGraph: {
    title: "Free Daily NCERT Live Quiz — UPSC & State PCS | Eternal Civil Academy",
    description:
      "Daily bilingual NCERT MCQs with live CBT exam interface, detailed explanations, and downloadable English & Hindi PDFs.",
    url: `${siteUrl}/daily-practice-test`,
    type: "website",
  },
};

export default function DailyPracticeTestLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
