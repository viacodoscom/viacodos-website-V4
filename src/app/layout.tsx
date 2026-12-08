import type { Metadata } from "next";
import "./globals.css";
import { NavigationLoader } from "@/components/NavigationLoader";
import { JsonLd } from "@/components/JsonLd";
import {
  DEFAULT_KEYWORDS,
  DEFAULT_OG_IMAGE,
  SITE_NAME,
  SITE_SHORT_NAME,
  getSiteUrl,
  organizationJsonLd,
  resolveAbsoluteUrl,
} from "@/lib/seo";

const defaultTitle = `${SITE_NAME} | Enterprise IT, Staff Augmentation & Codos Console`;
const defaultDescription =
  "International IT solutions, custom enterprise software, dedicated engineering & management staff augmentation, legacy modernization, and the Codos Console SaaS platform.";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: defaultTitle,
    template: `%s | ${SITE_SHORT_NAME}`,
  },
  description: defaultDescription,
  applicationName: SITE_SHORT_NAME,
  keywords: DEFAULT_KEYWORDS,
  authors: [{ name: SITE_NAME, url: getSiteUrl() }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  category: "Technology",
  alternates: {
    canonical: "/",
  },
  verification: {
    other: {
      "msvalidate.01": "BCCE261F13268D39A361ABC154C6CA3C",
    },
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: SITE_NAME,
    url: getSiteUrl(),
    title: defaultTitle,
    description: defaultDescription,
    images: [
      {
        url: resolveAbsoluteUrl(DEFAULT_OG_IMAGE),
        width: 1200,
        height: 630,
        alt: defaultTitle,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: defaultTitle,
    description: defaultDescription,
    images: [resolveAbsoluteUrl(DEFAULT_OG_IMAGE)],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-[#0A0F1A] antialiased">
        <JsonLd data={organizationJsonLd()} />
        <NavigationLoader />
        {children}
      </body>
    </html>
  );
}
