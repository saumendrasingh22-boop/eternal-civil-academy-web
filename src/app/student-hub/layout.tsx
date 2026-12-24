import type { Metadata } from "next";

const SITE_URL = "https://www.eternalcivilacademy.com";
const PAGE_URL = `${SITE_URL}/student-hub`;

export const metadata: Metadata = {
  title: "Student Hub — Free AI Cut-Off Predictor & UPSC Tools",
  description:
    "UPSC CSE, UPPSC PCS, BPSC, MPPSC और RO/ARO के लिए फ्री एक्सपर्ट टूल्स: AI Cut-Off Predictor, 7th CPC Salary Calculator, Prelims Marks & CSAT Analyzer और Age/Attempts Verifier।",
  keywords: [
    "UPSC Cut Off Predictor AI",
    "UPPSC PCS Cut Off Predictor 2026",
    "7th CPC IAS PCS Salary Calculator",
    "UPSC Age Limit and Attempts Calculator",
  ],
  alternates: { canonical: PAGE_URL },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  openGraph: {
    title: "Student Hub — Free AI Cut-Off Predictor & UPSC Tools | Eternal Civil Academy",
    description:
      "UPSC CSE, UPPSC PCS, BPSC, MPPSC और RO/ARO के लिए फ्री एक्सपर्ट टूल्स: AI Cut-Off Predictor, 7th CPC Salary Calculator, Prelims Marks & CSAT Analyzer और Age/Attempts Verifier।",
    url: PAGE_URL,
    siteName: "Eternal Civil Academy",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "Student Hub — Free AI Cut-Off Predictor & UPSC Tools" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Student Hub — Free AI Cut-Off Predictor & UPSC Tools | Eternal Civil Academy",
    description:
      "UPSC CSE, UPPSC PCS, BPSC, MPPSC और RO/ARO के लिए फ्री एक्सपर्ट टूल्स: AI Cut-Off Predictor, 7th CPC Salary Calculator, Prelims Marks & CSAT Analyzer और Age/Attempts Verifier।",
    images: ["/logo.jpg"],
  },
};

export default function StudentHubLayout({ children }: { children: React.ReactNode }) {
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Student Hub", item: PAGE_URL },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      {children}
    </>
  );
}
