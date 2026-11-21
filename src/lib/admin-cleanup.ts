import { prisma } from "@/lib/prisma";

async function safeExec(fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch {
    // Ignore when optional dynamic SQLite tables have not been initialized yet
  }
}

/**
 * Permanently deletes a client company user and cascades or cleans up all
 * associated pipeline requests, billing records, tasks, rooms, messages, and signatures.
 * Engineers placed solely by this client are automatically returned to AVAILABLE.
 */
export async function deleteClientCompletely(clientId: string): Promise<{
  id: string;
  companyName: string;
  email: string;
} | null> {
  const client = await prisma.clientUser.findUnique({
    where: { id: clientId },
    include: {
      profileRequests: {
        include: {
          interviews: { select: { id: true } },
        },
      },
    },
  });
  if (!client) return null;

  const reqIds = client.profileRequests.map((r) => r.id);
  const interviewIds = client.profileRequests.flatMap((r) => r.interviews.map((i) => i.id));
  const candidateTalentIds = Array.from(new Set(client.profileRequests.map((r) => r.talentId)));

  // Release any placed engineers who have no other HIRED requests with other clients
  for (const tId of candidateTalentIds) {
    const otherHired = await prisma.profileRequest.findFirst({
      where: {
        talentId: tId,
        clientId: { not: clientId },
        stage: "HIRED",
      },
      select: { id: true },
    });
    if (!otherHired) {
      await prisma.talentProfile.updateMany({
        where: { id: tId, placementStatus: "PLACED" },
        data: { placementStatus: "AVAILABLE" },
      });
    }
  }

  if (reqIds.length > 0) {
    await prisma.signatureRequest.deleteMany({
      where: { pipelineRequestId: { in: reqIds } },
    });
    for (const rid of reqIds) {
      await prisma.signatureRequest.deleteMany({
        where: { createdBy: { startsWith: `engineer-engagement:${rid}:` } },
      });
    }
  }

  for (const ivId of interviewIds) {
    await safeExec(() =>
      prisma.$executeRaw`DELETE FROM "InterviewMetadata" WHERE "interviewId" = ${ivId}`
    );
  }

  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "ClientEngineerMessage" WHERE "clientId" = ${clientId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "EngineerTask" WHERE "clientId" = ${clientId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "BillingInvoice" WHERE "clientId" = ${clientId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "MonthlyBillingPlan" WHERE "clientId" = ${clientId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "PaymentTransaction" WHERE "clientId" = ${clientId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "ProjectTaskUnit" WHERE "clientId" = ${clientId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "ManagementThreadMessage" WHERE "clientId" = ${clientId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "ManagementPortalRoom" WHERE "clientId" = ${clientId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "E2eeUserKey" WHERE "actorId" = ${`client:${clientId}`}`
  );

  await prisma.clientUser.delete({ where: { id: clientId } });

  return {
    id: client.id,
    companyName: client.companyName,
    email: client.email,
  };
}

/**
 * Releases an engineer from any active placement or in-progress pipeline requests
 * back to the AVAILABLE bench so new clients can request them again.
 */
export async function releaseEngineerToAvailableBench(talentId: string) {
  const releasedTalent = await prisma.talentProfile.update({
    where: { id: talentId },
    data: { placementStatus: "AVAILABLE", status: "PUBLISHED" },
  });

  await prisma.profileRequest.updateMany({
    where: {
      talentId,
      stage: { notIn: ["REJECTED", "RELEASED"] },
    },
    data: {
      stage: "RELEASED",
    },
  });

  await safeExec(async () => {
    const now = new Date().toISOString();
    await prisma.$executeRaw`
      UPDATE "MonthlyBillingPlan"
      SET "status" = 'PAUSED',
          "updatedAt" = ${now}
      WHERE "talentId" = ${talentId}
        AND "status" = 'ACTIVE'
    `;
  });

  return releasedTalent;
}

/**
 * Permanently deletes an engineer's TalentProfile, portal account, linked job application,
 * tasks, messages, meetings, signatures, and pipeline requests.
 */
export async function deleteEngineerCompletely(talentId: string): Promise<{
  id: string;
  profileCode: string;
  name: string | null;
} | null> {
  const talent = await prisma.talentProfile.findUnique({
    where: { id: talentId },
    include: {
      profileRequests: {
        include: {
          interviews: { select: { id: true } },
        },
      },
    },
  });
  if (!talent) return null;

  const reqIds = talent.profileRequests.map((r) => r.id);
  const interviewIds = talent.profileRequests.flatMap((r) => r.interviews.map((i) => i.id));

  let accountId: string | null = null;
  let accountAppId: string | null = null;
  await safeExec(async () => {
    const accRows = await prisma.$queryRaw<
      Array<{ id: string; applicationId: string | null }>
    >`SELECT "id", "applicationId" FROM "EngineerAccount" WHERE "talentId" = ${talentId} LIMIT 1`;
    if (accRows[0]) {
      accountId = accRows[0].id;
      accountAppId = accRows[0].applicationId;
    }
  });

  if (reqIds.length > 0) {
    await prisma.signatureRequest.deleteMany({
      where: { pipelineRequestId: { in: reqIds } },
    });
  }
  await prisma.signatureRequest.deleteMany({
    where: { createdBy: { endsWith: `:${talentId}` } },
  });

  const linkedAppIds = new Set<string>();
  if (talent.internalCandidateId) linkedAppIds.add(talent.internalCandidateId);
  if (accountAppId) linkedAppIds.add(accountAppId);
  const convertedApps = await prisma.jobApplication.findMany({
    where: { convertedProfileId: talentId },
    select: { id: true },
  });
  for (const ca of convertedApps) linkedAppIds.add(ca.id);

  for (const appId of linkedAppIds) {
    await prisma.signatureRequest.deleteMany({
      where: { createdBy: `careers-registration:${appId}` },
    });
  }

  for (const ivId of interviewIds) {
    await safeExec(() =>
      prisma.$executeRaw`DELETE FROM "InterviewMetadata" WHERE "interviewId" = ${ivId}`
    );
  }

  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "EngineerTask" WHERE "talentId" = ${talentId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "ClientEngineerMessage" WHERE "talentId" = ${talentId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "ManagementThreadMessage" WHERE "talentId" = ${talentId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "ManagementPortalRoom" WHERE "talentId" = ${talentId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "MonthlyBillingPlan" WHERE "talentId" = ${talentId}`
  );
  await safeExec(() =>
    prisma.$executeRaw`DELETE FROM "EngineerAccount" WHERE "talentId" = ${talentId}`
  );
  if (accountId) {
    await safeExec(() =>
      prisma.$executeRaw`DELETE FROM "E2eeUserKey" WHERE "actorId" = ${`engineer:${accountId}`}`
    );
  }

  if (linkedAppIds.size > 0) {
    await prisma.jobApplication.deleteMany({
      where: { id: { in: Array.from(linkedAppIds) } },
    });
  }

  await prisma.talentProfile.delete({ where: { id: talentId } });

  return {
    id: talent.id,
    profileCode: talent.profileCode,
    name: talent.displayName,
  };
}

/**
 * Permanently deletes a candidate JobApplication along with any linked draft/converted
 * TalentProfile and EngineerAccount.
 */
export async function deleteApplicationCompletely(applicationId: string): Promise<{
  id: string;
  applicantName: string;
  applicantEmail: string;
} | null> {
  const app = await prisma.jobApplication.findUnique({ where: { id: applicationId } });
  if (!app) return null;

  let linkedTalentId = app.convertedProfileId;
  if (!linkedTalentId) {
    const draft = await prisma.talentProfile.findFirst({
      where: { internalCandidateId: app.id },
      select: { id: true },
    });
    linkedTalentId = draft?.id ?? null;
  }

  if (linkedTalentId) {
    await deleteEngineerCompletely(linkedTalentId);
  } else {
    await prisma.signatureRequest.deleteMany({
      where: { createdBy: `careers-registration:${app.id}` },
    });
    await prisma.jobApplication.delete({ where: { id: app.id } });
  }

  return {
    id: app.id,
    applicantName: app.applicantName,
    applicantEmail: app.applicantEmail,
  };
}

