import type { Metadata } from "next";

const BASE = "https://www.eternalcivilacademy.com";

export const metadata: Metadata = {
  title: "Join Us — Official Telegram, YouTube & Community Channels",
  description:
    "Join Eternal Civil Academy official Telegram, YouTube, and WhatsApp channels for free daily current affairs PDFs, NCERT quizzes, and exam updates.",
  alternates: { canonical: `${BASE}/join-us` },
  openGraph: {
    title: "Join Us — Official Telegram, YouTube & Community Channels | ETERNAL CIVIL ACADEMY",
    description:
      "Join Eternal Civil Academy official Telegram, YouTube, and WhatsApp channels for free daily current affairs PDFs, NCERT quizzes, and exam updates.",
    url: `${BASE}/join-us`,
    siteName: "ETERNAL CIVIL ACADEMY",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    type: "website",
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "Join Us — Official Telegram, YouTube & Community Channels" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Join Us — Official Telegram, YouTube & Community Channels",
    description:
      "Join Eternal Civil Academy official Telegram, YouTube, and WhatsApp channels for free daily current affairs PDFs, NCERT quizzes, and exam updates.",
    images: ["/logo.jpg"],
  },
};

export default function SectionSeoLayout({ children }: { children: React.ReactNode }) {
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: BASE },
      { "@type": "ListItem", position: 2, name: "Join Us", item: `${BASE}/join-us` },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      {children}
    </>
  );
}
