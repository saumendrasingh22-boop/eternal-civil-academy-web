import type { Metadata } from "next";

const BASE = "https://www.eternalcivilacademy.com";

export const metadata: Metadata = {
  title: "Contact Us — Student Support & Admissions",
  description:
    "Contact Eternal Civil Academy for UPSC, UPPSC, BPSC & State PCS batches, test series support, and mentorship inquiries.",
  alternates: { canonical: `${BASE}/contact-us` },
  openGraph: {
    title: "Contact Us — Student Support & Admissions | ETERNAL CIVIL ACADEMY",
    description:
      "Contact Eternal Civil Academy for UPSC, UPPSC, BPSC & State PCS batches, test series support, and mentorship inquiries.",
    url: `${BASE}/contact-us`,
    siteName: "ETERNAL CIVIL ACADEMY",
    locale: "hi_IN",
    alternateLocale: ["en_IN"],
    type: "website",
    images: [{ url: "/logo.jpg", width: 1200, height: 630, alt: "Contact Us — Student Support & Admissions" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Contact Us — Student Support & Admissions",
    description:
      "Contact Eternal Civil Academy for UPSC, UPPSC, BPSC & State PCS batches, test series support, and mentorship inquiries.",
    images: ["/logo.jpg"],
  },
};

export default function SectionSeoLayout({ children }: { children: React.ReactNode }) {
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: BASE },
      { "@type": "ListItem", position: 2, name: "Contact Us", item: `${BASE}/contact-us` },
    ],
  };
  const extraLd = {
    "@context": "https://schema.org",
    "@type": "ContactPage",
    name: "Contact Eternal Civil Academy",
    url: `${BASE}/contact-us`,
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(extraLd) }} />
      {children}
    </>
  );
}
