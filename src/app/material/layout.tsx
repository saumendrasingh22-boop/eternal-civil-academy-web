import type { Metadata } from "next";

const BASE = "https://www.eternalcivilacademy.com";

export const metadata: Metadata = {
  title: "UPSC & State PCS Study Material, NCERT Books & Daily CA PDFs",
  description:
    "Download free & premium UPSC and State PCS study material, NCERT Books, NCERT Crux, Daily Current Affairs PDFs, Trending Topics & Essay Material in English and Hindi.",
  keywords: [
    "UPSC Study Material PDF",
    "NCERT Books Hindi English",
    "NCERT Crux PDF",
    "UPPSC Study Notes",
  ],
  alternates: { canonical: `${BASE}/material` },
  openGraph: {
    title: "UPSC & State PCS Study Material, NCERT Books & Daily CA PDFs | ETERNAL CIVIL ACADEMY",
    description:
      "Download free & premium UPSC and State PCS study material, NCERT Books, NCERT Crux, Daily Current Affairs PDFs, Trending Topics & Essay Material in English and Hindi.",
    url: `${BASE}/material`,
    siteName: "ETERNAL CIVIL ACADEMY",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    type: "website",
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "UPSC & State PCS Study Material, NCERT Books & Daily CA PDFs" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "UPSC & State PCS Study Material, NCERT Books & Daily CA PDFs",
    description:
      "Download free & premium UPSC and State PCS study material, NCERT Books, NCERT Crux, Daily Current Affairs PDFs, Trending Topics & Essay Material in English and Hindi.",
    images: ["/logo.jpg"],
  },
};

export default function SectionSeoLayout({ children }: { children: React.ReactNode }) {
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: BASE },
      { "@type": "ListItem", position: 2, name: "Study Material", item: `${BASE}/material` },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      {children}
    </>
  );
}
