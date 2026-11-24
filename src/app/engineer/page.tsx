import React from "react";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getEngineerSession } from "@/lib/auth";
import {
  findEngineerAccountById,
  isEngineerAccountUnlocked,
} from "@/lib/engineer-store";
import { PublicShell } from "@/components/SiteChrome";
import { EngineerPortalDashboard } from "@/components/engineer/EngineerPortalDashboard";
import { EngineerOnboardingGate } from "@/components/engineer/EngineerOnboardingGate";
import { buildNoIndexMetadata } from "@/lib/seo";

export const metadata = buildNoIndexMetadata(
  "Engineer Workspace",
  "Private Via Codos engineer portal workspace."
);

export const dynamic = "force-dynamic";

export default async function EngineerPortalPage() {
  const session = await getEngineerSession();
  if (!session) {
    redirect("/engineer/login");
  }

  const account = await findEngineerAccountById(session.engineerId);
  if (!account || account.status === "REJECTED" || account.status === "DISABLED") {
    redirect("/engineer/login");
  }

  const unlocked = await isEngineerAccountUnlocked(account);
  if (!unlocked) {
    const [app, contract] = await Promise.all([
      account.applicationId
        ? prisma.jobApplication.findUnique({
            where: { id: account.applicationId },
            select: { domainName: true, screeningStatus: true },
          })
        : Promise.resolve(null),
      account.applicationId
        ? prisma.signatureRequest.findFirst({
            where: { createdBy: `careers-registration:${account.applicationId}` },
            select: { token: true, status: true },
          })
        : Promise.resolve(null),
    ]);

    return (
      <PublicShell>
        <EngineerOnboardingGate
          name={account.name}
          email={account.email}
          profileCode={account.profileCode}
          domainName={app?.domainName ?? null}
          accountStatus={account.status}
          signToken={contract?.token ?? null}
          contractStatus={contract?.status ?? null}
        />
      </PublicShell>
    );
  }

  return (
    <PublicShell>
      <EngineerPortalDashboard />
    </PublicShell>
  );
}

