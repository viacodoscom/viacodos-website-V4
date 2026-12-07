import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { resolveAbsoluteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticRoutes: Array<{
    path: string;
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
    priority: number;
  }> = [
    { path: "/", changeFrequency: "weekly", priority: 1.0 },
    { path: "/services", changeFrequency: "weekly", priority: 0.9 },
    { path: "/talent", changeFrequency: "daily", priority: 0.9 },
    { path: "/industries", changeFrequency: "monthly", priority: 0.85 },
    { path: "/portfolio", changeFrequency: "monthly", priority: 0.85 },
    { path: "/saas", changeFrequency: "weekly", priority: 0.85 },
    { path: "/codos-console", changeFrequency: "weekly", priority: 0.85 },
    { path: "/insights", changeFrequency: "weekly", priority: 0.8 },
    { path: "/company/careers", changeFrequency: "daily", priority: 0.85 },
    { path: "/company/about", changeFrequency: "monthly", priority: 0.75 },
    { path: "/company/team", changeFrequency: "monthly", priority: 0.75 },
    { path: "/contact", changeFrequency: "monthly", priority: 0.8 },
    { path: "/why/why-us", changeFrequency: "monthly", priority: 0.7 },
    { path: "/why/how-we-work", changeFrequency: "monthly", priority: 0.7 },
    { path: "/why/our-promise", changeFrequency: "monthly", priority: 0.7 },
    { path: "/why/sri-lanka-advantage", changeFrequency: "monthly", priority: 0.7 },
    { path: "/why/feedback", changeFrequency: "monthly", priority: 0.7 },
    { path: "/legal", changeFrequency: "monthly", priority: 0.5 },
    { path: "/staff-augmentation-sri-lanka", changeFrequency: "weekly", priority: 0.9 },
    { path: "/hire-developers-sri-lanka", changeFrequency: "weekly", priority: 0.9 },
    { path: "/hire-engineers-from-asia", changeFrequency: "weekly", priority: 0.9 },
    { path: "/outsourcing-sri-lanka", changeFrequency: "weekly", priority: 0.9 },
    { path: "/cobol-mainframe-developers", changeFrequency: "weekly", priority: 0.9 },
    { path: "/outsourcing-asia", changeFrequency: "weekly", priority: 0.9 },
  ];

  const entries: MetadataRoute.Sitemap = staticRoutes.map((r) => ({
    url: resolveAbsoluteUrl(r.path),
    lastModified: now,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));

  try {
    const [services, industries, domains, caseStudies, products, insights, legalDocs, cmsPages] =
      await Promise.all([
        prisma.service.findMany({
          where: { status: "PUBLISHED" },
          select: { slug: true, updatedAt: true },
        }),
        prisma.industry.findMany({
          where: { status: "PUBLISHED" },
          select: { slug: true, updatedAt: true },
        }),
        prisma.talentDomain.findMany({
          select: { slug: true, updatedAt: true },
        }),
        prisma.caseStudy.findMany({
          where: { status: "PUBLISHED" },
          select: { slug: true, updatedAt: true },
        }),
        prisma.saasProduct.findMany({
          where: { status: "PUBLISHED", slug: { not: "thumbs-up-apis" } },
          select: { slug: true, updatedAt: true },
        }),
        prisma.insightArticle.findMany({
          where: { status: "PUBLISHED" },
          select: { slug: true, updatedAt: true },
        }),
        prisma.legalDocument.findMany({
          where: { status: "PUBLISHED", isPublic: true },
          select: { slug: true, updatedAt: true },
        }),
        prisma.cmsPage.findMany({
          where: { status: "PUBLISHED" },
          select: { slug: true, updatedAt: true },
        }),
      ]);

    for (const s of services) {
      entries.push({
        url: resolveAbsoluteUrl(`/services/${s.slug}`),
        lastModified: s.updatedAt,
        changeFrequency: "monthly",
        priority: 0.85,
      });
    }
    for (const ind of industries) {
      entries.push({
        url: resolveAbsoluteUrl(`/industries/${ind.slug}`),
        lastModified: ind.updatedAt,
        changeFrequency: "monthly",
        priority: 0.8,
      });
    }
    for (const dom of domains) {
      entries.push({
        url: resolveAbsoluteUrl(`/talent/${dom.slug}`),
        lastModified: dom.updatedAt,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
    for (const cs of caseStudies) {
      entries.push({
        url: resolveAbsoluteUrl(`/portfolio/${cs.slug}`),
        lastModified: cs.updatedAt,
        changeFrequency: "monthly",
        priority: 0.75,
      });
    }
    for (const prod of products) {
      entries.push({
        url: resolveAbsoluteUrl(`/saas/${prod.slug}`),
        lastModified: prod.updatedAt,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
    for (const art of insights) {
      entries.push({
        url: resolveAbsoluteUrl(`/insights/${art.slug}`),
        lastModified: art.updatedAt,
        changeFrequency: "monthly",
        priority: 0.75,
      });
    }
    for (const doc of legalDocs) {
      entries.push({
        url: resolveAbsoluteUrl(`/legal/${doc.slug}`),
        lastModified: doc.updatedAt,
        changeFrequency: "yearly",
        priority: 0.4,
      });
    }
    for (const page of cmsPages) {
      entries.push({
        url: resolveAbsoluteUrl(`/p/${page.slug}`),
        lastModified: page.updatedAt,
        changeFrequency: "monthly",
        priority: 0.65,
      });
    }
  } catch {
    // Gracefully return static sitemap entries if database is unreachable during build
  }

  return entries;
}

