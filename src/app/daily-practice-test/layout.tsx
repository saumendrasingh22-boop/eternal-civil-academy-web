import type { Metadata } from "next";

const BASE = "https://www.eternalcivilacademy.com";

export const metadata: Metadata = {
  title: "Free Daily NCERT Live Quiz — UPSC & State PCS Bilingual CBT",
  description:
    "Attempt free daily subject-wise NCERT MCQs (20 Questions, Bilingual English & Hindi) with instant scorecard, detailed explanations, and free PDF downloads for UPSC, UPPSC, BPSC & RO/ARO.",
  keywords: [
    "Free Daily NCERT Quiz",
    "UPSC Daily MCQ",
    "UPPSC NCERT Live Test",
    "Bilingual CBT Quiz",
  ],
  alternates: { canonical: `${BASE}/daily-practice-test` },
  openGraph: {
    title: "Free Daily NCERT Live Quiz — UPSC & State PCS Bilingual CBT | ETERNAL CIVIL ACADEMY",
    description:
      "Attempt free daily subject-wise NCERT MCQs (20 Questions, Bilingual English & Hindi) with instant scorecard, detailed explanations, and free PDF downloads for UPSC, UPPSC, BPSC & RO/ARO.",
    url: `${BASE}/daily-practice-test`,
    siteName: "ETERNAL CIVIL ACADEMY",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    type: "website",
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "Free Daily NCERT Live Quiz — UPSC & State PCS Bilingual CBT" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Free Daily NCERT Live Quiz — UPSC & State PCS Bilingual CBT",
    description:
      "Attempt free daily subject-wise NCERT MCQs (20 Questions, Bilingual English & Hindi) with instant scorecard, detailed explanations, and free PDF downloads for UPSC, UPPSC, BPSC & RO/ARO.",
    images: ["/logo.jpg"],
  },
};

export default function SectionSeoLayout({ children }: { children: React.ReactNode }) {
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: BASE },
      { "@type": "ListItem", position: 2, name: "Daily NCERT Live Quiz", item: `${BASE}/daily-practice-test` },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      {children}
    </>
  );
}
