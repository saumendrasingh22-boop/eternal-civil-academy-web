import type { Metadata } from "next";

const SITE_URL = "https://www.eternalcivilacademy.com";
const PAGE_URL = `${SITE_URL}/notifications`;

export const metadata: Metadata = {
  title: "UPSC & State PCS Exam Notifications, Admit Card & Results",
  description:
    "UPSC CSE, UPPSC PCS, RO/ARO, BPSC, MPPSC और अन्य सिविल सेवा परीक्षाओं के नवीनतम नोटिफिकेशन, आवेदन तिथि, एडमिट कार्ड और रिजल्ट अपडेट।",
  keywords: [
    "UPSC Notification 2026",
    "UPPSC PCS Notification Admit Card Result",
    "State PCS Exam Updates Hindi",
    "Eternal Civil Academy Notifications",
  ],
  alternates: { canonical: PAGE_URL },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  openGraph: {
    title: "UPSC & State PCS Exam Notifications, Admit Card & Results | Eternal Civil Academy",
    description:
      "UPSC CSE, UPPSC PCS, RO/ARO, BPSC, MPPSC और अन्य सिविल सेवा परीक्षाओं के नवीनतम नोटिफिकेशन, आवेदन तिथि, एडमिट कार्ड और रिजल्ट अपडेट।",
    url: PAGE_URL,
    siteName: "Eternal Civil Academy",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "UPSC & State PCS Exam Notifications, Admit Card & Results" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "UPSC & State PCS Exam Notifications, Admit Card & Results | Eternal Civil Academy",
    description:
      "UPSC CSE, UPPSC PCS, RO/ARO, BPSC, MPPSC और अन्य सिविल सेवा परीक्षाओं के नवीनतम नोटिफिकेशन, आवेदन तिथि, एडमिट कार्ड और रिजल्ट अपडेट।",
    images: ["/logo.jpg"],
  },
};

export default function NotificationsLayout({ children }: { children: React.ReactNode }) {
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Exam Notifications", item: PAGE_URL },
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
