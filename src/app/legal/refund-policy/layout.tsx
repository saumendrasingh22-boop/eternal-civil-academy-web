import type { Metadata } from "next";

const BASE = "https://www.eternalcivilacademy.com";

export const metadata: Metadata = {
  title: "Refund & Cancellation Policy",
  description:
    "Official Refund and Cancellation Policy for Eternal Civil Academy online courses, batches, and test series.",
  alternates: { canonical: `${BASE}/legal/refund-policy` },
  openGraph: {
    title: "Refund & Cancellation Policy | ETERNAL CIVIL ACADEMY",
    description:
      "Official Refund and Cancellation Policy for Eternal Civil Academy online courses, batches, and test series.",
    url: `${BASE}/legal/refund-policy`,
    siteName: "ETERNAL CIVIL ACADEMY",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    type: "website",
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "Refund & Cancellation Policy" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Refund & Cancellation Policy",
    description:
      "Official Refund and Cancellation Policy for Eternal Civil Academy online courses, batches, and test series.",
    images: ["/logo.jpg"],
  },
};

export default function SectionSeoLayout({ children }: { children: React.ReactNode }) {
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: BASE },
      { "@type": "ListItem", position: 2, name: "Refund Policy", item: `${BASE}/legal/refund-policy` },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      {children}
    </>
  );
}
