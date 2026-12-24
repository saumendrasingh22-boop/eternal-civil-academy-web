import type { Metadata } from "next";

const SITE_URL = "https://www.eternalcivilacademy.com";
const PAGE_URL = `${SITE_URL}/schemes`;

export const metadata: Metadata = {
  title: "प्रमुख सरकारी योजनाएँ (Government Schemes) UPSC Notes",
  description:
    "केंद्र व राज्य सरकार की प्रमुख सरकारी योजनाओं (Government Schemes) के उद्देश्य, मंत्रालय, पात्रता और परीक्षा-उपयोगी तथ्य — UPSC, UPPSC, BPSC व RO/ARO के लिए।",
  keywords: [
    "Government Schemes for UPSC in Hindi",
    "सरकारी योजनाएं UPPSC PCS Notes",
    "Central Government Schemes PDF 2026",
    "Eternal Civil Academy Schemes",
  ],
  alternates: { canonical: PAGE_URL },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  openGraph: {
    title: "प्रमुख सरकारी योजनाएँ (Government Schemes) UPSC Notes | Eternal Civil Academy",
    description:
      "केंद्र व राज्य सरकार की प्रमुख सरकारी योजनाओं (Government Schemes) के उद्देश्य, मंत्रालय, पात्रता और परीक्षा-उपयोगी तथ्य — UPSC, UPPSC, BPSC व RO/ARO के लिए।",
    url: PAGE_URL,
    siteName: "Eternal Civil Academy",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "प्रमुख सरकारी योजनाएँ (Government Schemes) UPSC Notes" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "प्रमुख सरकारी योजनाएँ (Government Schemes) UPSC Notes | Eternal Civil Academy",
    description:
      "केंद्र व राज्य सरकार की प्रमुख सरकारी योजनाओं (Government Schemes) के उद्देश्य, मंत्रालय, पात्रता और परीक्षा-उपयोगी तथ्य — UPSC, UPPSC, BPSC व RO/ARO के लिए।",
    images: ["/logo.jpg"],
  },
};

export default function SchemesLayout({ children }: { children: React.ReactNode }) {
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Government Schemes", item: PAGE_URL },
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
