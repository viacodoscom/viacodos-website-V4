import type { Metadata } from "next";

export const SITE_NAME = "Via Codos (PVT) LTD";
export const SITE_SHORT_NAME = "Via Codos";
export const DEFAULT_OG_IMAGE = "/assets/hero-image.jpg";
export const DEFAULT_LOGO_IMAGE = "/assets/via-codos-logo.jpg";

export const DEFAULT_KEYWORDS = [
  "Via Codos",
  "Via Codos PVT LTD",
  "IT staff augmentation Sri Lanka",
  "dedicated software engineers",
  "remote engineering teams",
  "legacy systems modernization",
  "mainframe COBOL engineers",
  "AS400 IBM i MultiValue developers",
  "enterprise software development",
  "Codos Console SaaS",
  "NDA vetted remote talent",
  "offshore engineering Sri Lanka",
];

export function getSiteUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_SITE_URL || "").trim();
  if (configured) {
    const withProto = /^https?:\/\//i.test(configured) ? configured : `https://${configured}`;
    return withProto.replace(/\/+$/, "");
  }
  if (process.env.VERCEL_ENV === "preview") {
    const vercelUrl = (process.env.VERCEL_URL || "").trim();
    if (vercelUrl) {
      return `https://${vercelUrl.replace(/\/+$/, "")}`;
    }
  }
  return "https://www.viacodos.com";
}

export function resolveAbsoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const normalized = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${getSiteUrl()}${normalized}`;
}

export function buildPageMetadata(input: {
  title: string;
  description: string;
  path: string;
  keywords?: string[];
  image?: string | null;
  type?: "website" | "article";
  publishedTime?: string;
  modifiedTime?: string;
  noIndex?: boolean;
}): Metadata {
  const canonicalPath = input.path.startsWith("/") ? input.path : `/${input.path}`;
  const fullUrl = resolveAbsoluteUrl(canonicalPath);
  const ogImage = resolveAbsoluteUrl(input.image || DEFAULT_OG_IMAGE);

  return {
    title: input.title,
    description: input.description,
    keywords: input.keywords || DEFAULT_KEYWORDS,
    alternates: input.noIndex ? undefined : { canonical: canonicalPath },
    robots: input.noIndex
      ? {
          index: false,
          follow: false,
          nocache: true,
          googleBot: {
            index: false,
            follow: false,
            noimageindex: true,
          },
        }
      : {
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
      type: input.type || "website",
      siteName: SITE_NAME,
      locale: "en_US",
      url: fullUrl,
      title: input.title,
      description: input.description,
      ...(input.type === "article" && input.publishedTime
        ? { publishedTime: input.publishedTime }
        : {}),
      ...(input.type === "article" && input.modifiedTime
        ? { modifiedTime: input.modifiedTime }
        : {}),
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: input.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: input.title,
      description: input.description,
      images: [ogImage],
    },
  };
}

export function buildNoIndexMetadata(title: string, description: string): Metadata {
  return {
    title,
    description,
    robots: {
      index: false,
      follow: false,
      nocache: true,
      googleBot: {
        index: false,
        follow: false,
        noimageindex: true,
      },
    },
  };
}

const BRAND_NAME_VARIANTS = [SITE_SHORT_NAME, "ViaCodos", "viacodos.com"];

export function organizationJsonLd() {
  const url = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": ["Organization", "ProfessionalService"],
    name: SITE_NAME,
    alternateName: BRAND_NAME_VARIANTS,
    url,
    logo: resolveAbsoluteUrl(DEFAULT_LOGO_IMAGE),
    email: "info@viacodos.com",
    telephone: "+94 76 904 7552",
    address: {
      "@type": "PostalAddress",
      streetAddress: "Ginthota",
      addressLocality: "Galle",
      addressRegion: "Southern Province",
      addressCountry: "LK",
    },
    sameAs: [
      "https://www.linkedin.com/company/via-codos",
      "https://github.com/viacodos",
    ],
    description:
      "International IT solutions, custom enterprise software, legacy systems engineering, dedicated engineering & management staff augmentation, and the Codos Console SaaS platform.",
    contactPoint: [
      {
        "@type": "ContactPoint",
        contactType: "sales",
        telephone: "+94 76 904 7552",
        email: "info@viacodos.com",
        availableLanguage: ["English"],
      },
    ],
  };
}

export function websiteJsonLd() {
  const url = getSiteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    alternateName: BRAND_NAME_VARIANTS,
    url,
    potentialAction: {
      "@type": "SearchAction",
      target: `${url}/talent?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };
}

export function breadcrumbJsonLd(items: Array<{ name: string; path: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: resolveAbsoluteUrl(item.path),
    })),
  };
}

export function serviceJsonLd(input: {
  name: string;
  description: string;
  path: string;
  category?: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: input.name,
    description: input.description,
    url: resolveAbsoluteUrl(input.path),
    serviceType: input.category || "Enterprise IT & Software Engineering",
    provider: {
      "@type": "Organization",
      name: SITE_NAME,
      url: getSiteUrl(),
    },
    areaServed: "Worldwide",
  };
}

export function articleJsonLd(input: {
  title: string;
  description: string;
  path: string;
  image?: string | null;
  publishedAt?: Date;
  updatedAt?: Date;
  section?: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.title,
    description: input.description,
    url: resolveAbsoluteUrl(input.path),
    mainEntityOfPage: resolveAbsoluteUrl(input.path),
    image: [resolveAbsoluteUrl(input.image || DEFAULT_OG_IMAGE)],
    ...(input.section ? { articleSection: input.section } : {}),
    ...(input.publishedAt ? { datePublished: input.publishedAt.toISOString() } : {}),
    ...(input.updatedAt ? { dateModified: input.updatedAt.toISOString() } : {}),
    author: {
      "@type": "Organization",
      name: SITE_NAME,
      url: getSiteUrl(),
    },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      logo: {
        "@type": "ImageObject",
        url: resolveAbsoluteUrl(DEFAULT_LOGO_IMAGE),
      },
    },
  };
}

export function softwareJsonLd(input: {
  name: string;
  description: string;
  path: string;
  image?: string | null;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: input.name,
    description: input.description,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: resolveAbsoluteUrl(input.path),
    image: resolveAbsoluteUrl(input.image || DEFAULT_OG_IMAGE),
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
      availability: "https://schema.org/OnlineOnly",
    },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      url: getSiteUrl(),
    },
  };
}

export function jobPostingJsonLd(input: {
  title: string;
  description: string;
  employmentType: string;
  location: string;
  datePosted: Date;
  validThrough?: Date;
  skills: string[];
}) {
  const validThroughDate =
    input.validThrough ?? new Date(input.datePosted.getTime() + 90 * 24 * 60 * 60 * 1000);
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: input.title,
    description: input.description,
    datePosted: input.datePosted.toISOString(),
    validThrough: validThroughDate.toISOString(),
    employmentType: input.employmentType.toUpperCase().includes("PART") ? "PART_TIME" : "FULL_TIME",
    hiringOrganization: {
      "@type": "Organization",
      name: SITE_NAME,
      sameAs: getSiteUrl(),
      logo: resolveAbsoluteUrl(DEFAULT_LOGO_IMAGE),
    },
    jobLocationType: "TELECOMMUTE",
    applicantLocationRequirements: {
      "@type": "Country",
      name: "Sri Lanka",
    },
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressLocality: input.location,
        addressCountry: "LK",
      },
    },
    skills: input.skills.join(", "),
  };
}

export function faqJsonLd(
  faqs: Array<{ question: string; answer: string }>
) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

