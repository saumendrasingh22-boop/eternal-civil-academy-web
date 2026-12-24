import type { Metadata } from "next";

const SITE_URL = "https://www.eternalcivilacademy.com";
const PAGE_URL = `${SITE_URL}/monthly-magazine`;

export const metadata: Metadata = {
  title: "Monthly Current Affairs Magazine PDF (Hindi & English)",
  description:
    "UPSC CSE, UPPSC PCS, BPSC, MPPSC और RO/ARO के लिए मासिक करंट अफेयर्स मैगज़ीन PDF (हिन्दी व English) डाउनलोड करें — प्रीलिम्स और मेन्स दोनों के लिए।",
  keywords: [
    "Monthly Current Affairs Magazine PDF Hindi",
    "UPSC Monthly Current Affairs Compilation",
    "UPPSC Monthly Current Affairs PDF",
    "Eternal Civil Academy Magazine",
  ],
  alternates: { canonical: PAGE_URL },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  openGraph: {
    title: "Monthly Current Affairs Magazine PDF (Hindi & English) | Eternal Civil Academy",
    description:
      "UPSC CSE, UPPSC PCS, BPSC, MPPSC और RO/ARO के लिए मासिक करंट अफेयर्स मैगज़ीन PDF (हिन्दी व English) डाउनलोड करें — प्रीलिम्स और मेन्स दोनों के लिए।",
    url: PAGE_URL,
    siteName: "Eternal Civil Academy",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "Monthly Current Affairs Magazine PDF (Hindi & English)" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Monthly Current Affairs Magazine PDF (Hindi & English) | Eternal Civil Academy",
    description:
      "UPSC CSE, UPPSC PCS, BPSC, MPPSC और RO/ARO के लिए मासिक करंट अफेयर्स मैगज़ीन PDF (हिन्दी व English) डाउनलोड करें — प्रीलिम्स और मेन्स दोनों के लिए।",
    images: ["/logo.jpg"],
  },
};

export default function MonthlyMagazineLayout({ children }: { children: React.ReactNode }) {
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Monthly Magazine", item: PAGE_URL },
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
