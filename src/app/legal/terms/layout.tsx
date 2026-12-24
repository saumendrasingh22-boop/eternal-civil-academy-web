import type { Metadata } from "next";

const BASE = "https://www.eternalcivilacademy.com";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description:
    "Terms and Conditions governing use of Eternal Civil Academy website, study material, current affairs PDFs, and test series.",
  alternates: { canonical: `${BASE}/legal/terms` },
  openGraph: {
    title: "Terms & Conditions | ETERNAL CIVIL ACADEMY",
    description:
      "Terms and Conditions governing use of Eternal Civil Academy website, study material, current affairs PDFs, and test series.",
    url: `${BASE}/legal/terms`,
    siteName: "ETERNAL CIVIL ACADEMY",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    type: "website",
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "Terms & Conditions" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Terms & Conditions",
    description:
      "Terms and Conditions governing use of Eternal Civil Academy website, study material, current affairs PDFs, and test series.",
    images: ["/logo.jpg"],
  },
};

export default function SectionSeoLayout({ children }: { children: React.ReactNode }) {
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: BASE },
      { "@type": "ListItem", position: 2, name: "Terms & Conditions", item: `${BASE}/legal/terms` },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      {children}
    </>
  );
}
