import type { Metadata } from "next";

const BASE = "https://www.eternalcivilacademy.com";

export const metadata: Metadata = {
  title: "State Special Current Affairs (UPPSC, BPSC, RPSC, MPPSC, HPSC)",
  description:
    "Daily State Special Current Affairs & State GS notes in English and Hindi for Uttar Pradesh, Bihar, Rajasthan, Madhya Pradesh, Haryana, Jharkhand & Uttarakhand PCS.",
  keywords: [
    "UP Special Current Affairs",
    "Bihar Special Current Affairs",
    "MPPSC Current Affairs",
    "State PCS GS Notes",
  ],
  alternates: { canonical: `${BASE}/state-special` },
  openGraph: {
    title: "State Special Current Affairs (UPPSC, BPSC, RPSC, MPPSC, HPSC) | ETERNAL CIVIL ACADEMY",
    description:
      "Daily State Special Current Affairs & State GS notes in English and Hindi for Uttar Pradesh, Bihar, Rajasthan, Madhya Pradesh, Haryana, Jharkhand & Uttarakhand PCS.",
    url: `${BASE}/state-special`,
    siteName: "ETERNAL CIVIL ACADEMY",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    type: "website",
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "State Special Current Affairs (UPPSC, BPSC, RPSC, MPPSC, HPSC)" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "State Special Current Affairs (UPPSC, BPSC, RPSC, MPPSC, HPSC)",
    description:
      "Daily State Special Current Affairs & State GS notes in English and Hindi for Uttar Pradesh, Bihar, Rajasthan, Madhya Pradesh, Haryana, Jharkhand & Uttarakhand PCS.",
    images: ["/logo.jpg"],
  },
};

export default function SectionSeoLayout({ children }: { children: React.ReactNode }) {
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: BASE },
      { "@type": "ListItem", position: 2, name: "State Special Current Affairs", item: `${BASE}/state-special` },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      {children}
    </>
  );
}
