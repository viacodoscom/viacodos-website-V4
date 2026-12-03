import React from "react";
import { prisma } from "@/lib/prisma";
import { safeJsonParse } from "@/lib/sanitize";
import { getAdminSession, getClientSession, getEngineerSession } from "@/lib/auth";
import { getOrSetTtlCache } from "@/lib/ttl-cache";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";
import { BackToTopButton } from "./ScrollAnimator";

async function getCachedChromeCms() {
  try {
    return await getOrSetTtlCache("chrome_cms", 120_000, async () => {
      const [menus, brandSetting] = await Promise.all([
        prisma.menuItem.findMany({
          where: { isVisible: true },
          orderBy: { sortOrder: "asc" },
        }),
        prisma.siteSetting.findUnique({ where: { key: "brand" } }),
      ]);
      return {
        menus,
        brandJson: brandSetting?.valueJson,
      };
    });
  } catch (err) {
    console.warn("SiteChrome fallback used after transient DB error:", err);
    return {
      menus: [] as Awaited<ReturnType<typeof prisma.menuItem.findMany>>,
      brandJson: undefined,
    };
  }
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

