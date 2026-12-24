import type { Metadata } from "next";

const BASE = "https://www.eternalcivilacademy.com";

export const metadata: Metadata = {
  title: "UPSC & State PCS Mains Answer Evaluation (Hindi & English)",
  description:
    "Daily UPSC CSE, UPPSC PCS & BPSC Mains answer writing practice and structured evaluation with model feedback in Hindi and English.",
  keywords: [
    "UPSC Mains Answer Evaluation",
    "UPPSC Mains Answer Writing",
    "Daily Mains Practice Hindi English",
  ],
  alternates: { canonical: `${BASE}/answer-evaluation` },
  openGraph: {
    title: "UPSC & State PCS Mains Answer Evaluation (Hindi & English) | ETERNAL CIVIL ACADEMY",
    description:
      "Daily UPSC CSE, UPPSC PCS & BPSC Mains answer writing practice and structured evaluation with model feedback in Hindi and English.",
    url: `${BASE}/answer-evaluation`,
    siteName: "ETERNAL CIVIL ACADEMY",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    type: "website",
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "UPSC & State PCS Mains Answer Evaluation (Hindi & English)" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "UPSC & State PCS Mains Answer Evaluation (Hindi & English)",
    description:
      "Daily UPSC CSE, UPPSC PCS & BPSC Mains answer writing practice and structured evaluation with model feedback in Hindi and English.",
    images: ["/logo.jpg"],
  },
};

export default function SectionSeoLayout({ children }: { children: React.ReactNode }) {
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: BASE },
      { "@type": "ListItem", position: 2, name: "Mains Answer Evaluation", item: `${BASE}/answer-evaluation` },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      {children}
    </>
  );
}
