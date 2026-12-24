import type { Metadata } from "next";

const SITE_URL = "https://www.eternalcivilacademy.com";
const PAGE_URL = `${SITE_URL}/toppers-copy`;

export const metadata: Metadata = {
  title: "UPSC & UPPSC Toppers Answer Copies PDF (Hindi & English)",
  description:
    "UPSC CSE और UPPSC PCS टॉपर्स की मेन्स उत्तर पुस्तिकाएँ (GS, Essay और Optional) हिन्दी व English माध्यम में देखें और उत्तर लेखन कौशल सुधारें।",
  keywords: [
    "UPSC Toppers Copy PDF Hindi Medium",
    "UPPSC PCS Toppers Answer Sheet",
    "Mains Answer Writing Toppers Copy",
    "Eternal Civil Academy Toppers Copy",
  ],
  alternates: { canonical: PAGE_URL },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  openGraph: {
    title: "UPSC & UPPSC Toppers Answer Copies PDF (Hindi & English) | Eternal Civil Academy",
    description:
      "UPSC CSE और UPPSC PCS टॉपर्स की मेन्स उत्तर पुस्तिकाएँ (GS, Essay और Optional) हिन्दी व English माध्यम में देखें और उत्तर लेखन कौशल सुधारें।",
    url: PAGE_URL,
    siteName: "Eternal Civil Academy",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "UPSC & UPPSC Toppers Answer Copies PDF (Hindi & English)" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "UPSC & UPPSC Toppers Answer Copies PDF (Hindi & English) | Eternal Civil Academy",
    description:
      "UPSC CSE और UPPSC PCS टॉपर्स की मेन्स उत्तर पुस्तिकाएँ (GS, Essay और Optional) हिन्दी व English माध्यम में देखें और उत्तर लेखन कौशल सुधारें।",
    images: ["/logo.jpg"],
  },
};

export default function ToppersCopyLayout({ children }: { children: React.ReactNode }) {
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Toppers Copy", item: PAGE_URL },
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
