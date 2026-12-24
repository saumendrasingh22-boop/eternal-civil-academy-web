import type { Metadata } from "next";

const SITE_URL = "https://www.eternalcivilacademy.com";
const PAGE_URL = `${SITE_URL}/pyq`;

export const metadata: Metadata = {
  title: "UPSC & State PCS Previous Year Papers (PYQ) PDF",
  description:
    "UPSC CSE, UPPSC PCS, BPSC, MPPSC और RO/ARO के पिछले वर्षों के प्रश्न पत्र (PYQ) हल सहित हिन्दी व English में डाउनलोड करें।",
  keywords: [
    "UPSC PYQ PDF Hindi English",
    "UPPSC PCS Previous Year Question Paper",
    "BPSC MPPSC RO ARO PYQ",
    "Eternal Civil Academy PYQ",
  ],
  alternates: { canonical: PAGE_URL },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  openGraph: {
    title: "UPSC & State PCS Previous Year Papers (PYQ) PDF | Eternal Civil Academy",
    description:
      "UPSC CSE, UPPSC PCS, BPSC, MPPSC और RO/ARO के पिछले वर्षों के प्रश्न पत्र (PYQ) हल सहित हिन्दी व English में डाउनलोड करें।",
    url: PAGE_URL,
    siteName: "Eternal Civil Academy",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "UPSC & State PCS Previous Year Papers (PYQ) PDF" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "UPSC & State PCS Previous Year Papers (PYQ) PDF | Eternal Civil Academy",
    description:
      "UPSC CSE, UPPSC PCS, BPSC, MPPSC और RO/ARO के पिछले वर्षों के प्रश्न पत्र (PYQ) हल सहित हिन्दी व English में डाउनलोड करें।",
    images: ["/logo.jpg"],
  },
};

export default function PyqLayout({ children }: { children: React.ReactNode }) {
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Previous Year Papers (PYQ)", item: PAGE_URL },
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
