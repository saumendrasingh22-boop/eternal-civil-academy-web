import dynamic from "next/dynamic";
import Script from "next/script";
import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import MobileBottomNav from "@/components/MobileBottomNav";
import PullToRefresh from "@/components/PullToRefresh";
import Footer from "@/components/Footer";
const AnnouncementAndPopup = dynamic(() => import("@/components/AnnouncementAndPopup"), { ssr: false });
import CloudStateHydrator from "@/components/CloudStateHydrator";
const StudentInquiryWidget = dynamic(() => import("@/components/StudentInquiryWidget"), { ssr: false });
const IosInstallBanner = dynamic(() => import("@/components/IosInstallBanner"), { ssr: false });
const SiteAnalyticsBeacon = dynamic(() => import("@/components/SiteAnalyticsBeacon"), { ssr: false });
import GlobalBackGuard from "@/components/GlobalBackGuard";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const notoDevanagari = Noto_Sans_Devanagari({ subsets: ["devanagari"], weight: ["400", "500", "600", "700", "800"], variable: "--font-devanagari", display: "swap" });
const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.eternalcivilacademy.com").replace(/\/$/, "");
const gaMeasurementId = (process.env.NEXT_PUBLIC_GA_ID || "G-WC9S0T4JXB").trim();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "ETERNAL CIVIL ACADEMY — UPSC, UPPSC, BPSC Test Series & Daily Current Affairs PDF",
    template: "%s | ETERNAL CIVIL ACADEMY",
  },
  description:
    "ETERNAL CIVIL ACADEMY — Daily Current Affairs (National & State PCS), New Batches, Free Live CBT Test Series, NCERT Books & Crux, PYQ, State Special, Schemes & Answer Evaluation.",
  keywords: [
    "ETERNAL CIVIL ACADEMY",
    "UPSC Current Affairs",
    "UPPSC PCS Current Affairs",
    "BPSC Current Affairs",
    "RPSC MPPSC HPSC JPSC",
    "Free Live UPSC Test Series",
    "NCERT Crux PDF",
    "State Special Current Affairs",
  ],
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "ETERNAL CIVIL ACADEMY",
    statusBarStyle: "black-translucent",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
  alternates: {
    types: { "application/rss+xml": `${siteUrl}/rss.xml` },
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icons/icon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/icons/apple-touch-icon.png",
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: siteUrl,
    siteName: "ETERNAL CIVIL ACADEMY",
    title: "ETERNAL CIVIL ACADEMY — UPSC, UPPSC, BPSC Test Series & Daily Current Affairs PDF",
    description:
      "Daily Structured Current Affairs, New UPSC & State PCS Batches, Free Live Test Series, NCERT Crux & Bilingual PDFs.",
    images: [
      {
        url: "/logo.jpg",
        width: 1200,
        height: 630,
        alt: "ETERNAL CIVIL ACADEMY",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "ETERNAL CIVIL ACADEMY — UPSC, UPPSC, BPSC Test Series & Daily Current Affairs PDF",
    description:
      "Daily Structured Current Affairs, New UPSC & State PCS Batches, Free Live Test Series & Bilingual PDFs.",
    images: ["/logo.jpg"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export const viewport: Viewport = {
  themeColor: "#122344",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const orgSchema = {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    name: "ETERNAL CIVIL ACADEMY",
    slogan: "Your Success, Our Commitment",
    url: siteUrl,
    logo: `${siteUrl}/logo.jpg`,
    sameAs: [
      "https://t.me/EternalCivilAcademy",
      "https://youtube.com/@EternalCivilAcademy",
    ],
  };

  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "ETERNAL CIVIL ACADEMY",
    alternateName: "Eternal Civil Academy — UPSC & State PCS Portal",
    url: siteUrl,
    inLanguage: ["en-IN", "hi-IN"],
    publisher: {
      "@type": "EducationalOrganization",
      name: "ETERNAL CIVIL ACADEMY",
      logo: `${siteUrl}/logo.jpg`,
    },
  };

  return (
    <html lang="en" className={`${inter.variable} ${notoDevanagari.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(localStorage.getItem("eca_theme_mode_v1")==="dark"){var r=document.documentElement;r.classList.add("eca-dark");r.style.backgroundColor="#0E1420";r.style.colorScheme="dark";}var p=window.location.pathname||"/";var alive=sessionStorage.getItem("eca_session_alive_v1");if(!alive){var cbtRaw=localStorage.getItem("eca_active_cbt_session_v1");if(cbtRaw){var s=JSON.parse(cbtRaw);if(s&&typeof s.url==="string"&&s.url.indexOf("/test-series/live-cbt")===0){if(p==="/"||(p+window.location.search)!==s.url){sessionStorage.setItem("eca_session_alive_v1","1");window.location.replace(s.url);return;}}}else if(p!=="/"&&p.indexOf("/test-series/live-cbt")!==0&&p.indexOf("/admin")!==0&&!document.referrer){var exRaw=localStorage.getItem("eca_last_exited_tab_v1");if(exRaw){var ex=JSON.parse(exRaw);var curFull=p+(window.location.search||"");if(ex&&(ex.full===curFull||ex.path===p)){localStorage.removeItem("eca_last_exited_tab_v1");sessionStorage.setItem("eca_session_alive_v1","1");window.location.replace("/");return;}}}}sessionStorage.setItem("eca_session_alive_v1","1");window.addEventListener("pageshow",function(){try{document.documentElement.style.visibility="";}catch(e){}});}catch(e){}})();`,
          }}
        />
        <link rel="preload" as="image" href="/hero/aspirant-circle.webp" />
        <link rel="preload" as="image" href="/logo.jpg" />
      </head>
      <body className={`${inter.className} ${notoDevanagari.variable} bg-[#F2F4F7] text-[#162238] antialiased pb-16 lg:pb-0`}>
        {gaMeasurementId ? (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${gaMeasurementId}`}
              strategy="afterInteractive"
            />
            <Script id="google-analytics-ga4" strategy="afterInteractive">
              {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${gaMeasurementId}');`}
            </Script>
          </>
        ) : null}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(orgSchema) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteSchema) }}
        />
        <CloudStateHydrator />
        <SiteAnalyticsBeacon />
        <AnnouncementAndPopup />
        <PullToRefresh />
        <Navbar />
        <main className="min-h-screen">{children}</main>
        <Footer />
        <StudentInquiryWidget />
        <GlobalBackGuard />
        <MobileBottomNav />
              <IosInstallBanner />
      </body>
    </html>
  );
}
