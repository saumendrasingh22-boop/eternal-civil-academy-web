import type { Metadata } from "next";

const BASE = "https://www.eternalcivilacademy.com";

export const metadata: Metadata = {
  title: "UPSC & State PCS Complete Syllabus (Prelims & Mains PDF)",
  description:
    "Complete updated UPSC CSE, UPPSC, BPSC, RPSC, MPPSC, HPSC & JPSC Prelims and Mains syllabus in English and Hindi.",
  keywords: [
    "UPSC CSE Syllabus PDF",
    "UPPSC PCS Syllabus Hindi",
    "BPSC Syllabus",
    "RO ARO Syllabus",
  ],
  alternates: { canonical: `${BASE}/syllabus` },
  openGraph: {
    title: "UPSC & State PCS Complete Syllabus (Prelims & Mains PDF) | ETERNAL CIVIL ACADEMY",
    description:
      "Complete updated UPSC CSE, UPPSC, BPSC, RPSC, MPPSC, HPSC & JPSC Prelims and Mains syllabus in English and Hindi.",
    url: `${BASE}/syllabus`,
    siteName: "ETERNAL CIVIL ACADEMY",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    type: "website",
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "UPSC & State PCS Complete Syllabus (Prelims & Mains PDF)" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "UPSC & State PCS Complete Syllabus (Prelims & Mains PDF)",
    description:
      "Complete updated UPSC CSE, UPPSC, BPSC, RPSC, MPPSC, HPSC & JPSC Prelims and Mains syllabus in English and Hindi.",
    images: ["/logo.jpg"],
  },
};

export default function SectionSeoLayout({ children }: { children: React.ReactNode }) {
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: BASE },
      { "@type": "ListItem", position: 2, name: "UPSC & State PCS Syllabus", item: `${BASE}/syllabus` },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      {children}
    </>
  );
}
