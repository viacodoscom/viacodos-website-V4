import React from "react";
import { prisma } from "@/lib/prisma";
import { safeJsonParse } from "@/lib/sanitize";
import { getAdminSession, getClientSession, getEngineerSession } from "@/lib/auth";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";
import { BackToTopButton } from "./ScrollAnimator";

const CHROME_CACHE_TTL_MS = 10_000;
const globalForChrome = globalThis as unknown as {
  __vcChromeMenuCache?: {
    expiresAt: number;
    menus: Awaited<ReturnType<typeof prisma.menuItem.findMany>>;
    brandJson: string | undefined;
  };
};

async function getCachedChromeCms() {
  const now = Date.now();
  const cached = globalForChrome.__vcChromeMenuCache;
  if (cached && cached.expiresAt > now) {
    return cached;
  }
  const [menus, brandSetting] = await Promise.all([
    prisma.menuItem.findMany({
      where: { isVisible: true },
      orderBy: { sortOrder: "asc" },
    }),
    prisma.siteSetting.findUnique({ where: { key: "brand" } }),
  ]);
  const entry = {
    expiresAt: now + CHROME_CACHE_TTL_MS,
    menus,
    brandJson: brandSetting?.valueJson,
  };
  globalForChrome.__vcChromeMenuCache = entry;
  return entry;
}

export async function getSiteChromeData() {
  const [cms, clientSession, adminSession, engineerSession] = await Promise.all([
    getCachedChromeCms(),
    getClientSession(),
    getAdminSession(),
    getEngineerSession(),
  ]);

  const menus = cms.menus;
  const brand = safeJsonParse<Record<string, string>>(cms.brandJson, {});
  const loggedInUser = clientSession
    ? { name: clientSession.name, href: "/portal", kind: "client" as const }
    : engineerSession
      ? { name: engineerSession.profileCode, href: "/engineer", kind: "engineer" as const }
      : adminSession
        ? { name: adminSession.name, href: "/admin", kind: "admin" as const }
        : null;

  return {
    headerMenus: menus.filter((m) => m.location === "HEADER"),
    footerCompany: menus.filter((m) => m.location === "FOOTER_COMPANY"),
    footerResources: menus.filter((m) => m.location === "FOOTER_RESOURCES"),
    footerLegal: menus.filter((m) => m.location === "FOOTER_LEGAL"),
    brand,
    loggedInUser,
  };
}

export async function PublicShell({ children }: { children: React.ReactNode }) {
  const chrome = await getSiteChromeData();

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0A0F1A]">
      <SiteHeader
        menuItems={chrome.headerMenus}
        consoleUrl={chrome.brand.codosConsoleUrl || "/codos-console"}
        loggedInUser={chrome.loggedInUser}
      />
      <main className="flex-1">{children}</main>
      <SiteFooter
        companyLinks={chrome.footerCompany}
        resourceLinks={chrome.footerResources}
        legalLinks={chrome.footerLegal}
        brand={chrome.brand}
      />
      <BackToTopButton />
    </div>
  );
}

