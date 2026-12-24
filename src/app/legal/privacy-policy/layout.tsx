import type { Metadata } from "next";

const BASE = "https://www.eternalcivilacademy.com";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "Privacy Policy of Eternal Civil Academy outlining how student data, login details, and test analytics are protected.",
  alternates: { canonical: `${BASE}/legal/privacy-policy` },
  openGraph: {
    title: "Privacy Policy | ETERNAL CIVIL ACADEMY",
    description:
      "Privacy Policy of Eternal Civil Academy outlining how student data, login details, and test analytics are protected.",
    url: `${BASE}/legal/privacy-policy`,
    siteName: "ETERNAL CIVIL ACADEMY",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    type: "website",
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "Privacy Policy" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Privacy Policy",
    description:
      "Privacy Policy of Eternal Civil Academy outlining how student data, login details, and test analytics are protected.",
    images: ["/logo.jpg"],
  },
};

export default function SectionSeoLayout({ children }: { children: React.ReactNode }) {
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: BASE },
      { "@type": "ListItem", position: 2, name: "Privacy Policy", item: `${BASE}/legal/privacy-policy` },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      {children}
    </>
  );
}
