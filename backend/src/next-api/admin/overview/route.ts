import { NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getAdminSession, hasAdminRole } from "../../../next-lib/auth";

export async function GET() {
  const session = await getAdminSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminRecord = await prisma.adminUser.findUnique({
    where: { id: session.userId },
    select: { id: true, role: true, isActive: true },
  });
  if (!adminRecord || !adminRecord.isActive) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const effectiveSession = { ...session, role: adminRecord.role };
  const canContent = hasAdminRole(effectiveSession, ["SUPER_ADMIN", "CONTENT_EDITOR"]);
  const canRecruit = hasAdminRole(effectiveSession, ["SUPER_ADMIN", "RECRUITER"]);
  const canLegalAudit = hasAdminRole(effectiveSession, ["SUPER_ADMIN", "LEGAL_ADMIN"]);

  const [
    servicesCount,
    saasCount,
    talentGroups,
    pendingScreeningCount,
    clientsCount,
    legalDocsCount,
    signedAgreementsCount,
    auditCount,
    recentAuditLogs,
  ] = await Promise.all([
    canContent ? prisma.service.count() : Promise.resolve(0),
    canContent ? prisma.saasProduct.count() : Promise.resolve(0),
    canRecruit
      ? prisma.talentProfile.groupBy({
          by: ["visibilityFlag"],
          where: { status: "PUBLISHED" },
          _count: { _all: true },
        })
      : Promise.resolve([]),
    canRecruit
      ? prisma.jobApplication.count({ where: { screeningStatus: { not: "CONVERTED" } } })
      : Promise.resolve(0),
    canRecruit ? prisma.clientUser.count() : Promise.resolve(0),
    canLegalAudit ? prisma.legalDocument.count() : Promise.resolve(0),
    canLegalAudit
      ? prisma.signatureRequest.count({ where: { status: "SIGNED" } })
      : Promise.resolve(0),
    canLegalAudit ? prisma.auditLog.count() : Promise.resolve(0),
    canLegalAudit
      ? prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8 })
      : Promise.resolve([]),
  ]);

  let realCount = 0;
  let sampleCount = 0;
  let totalPublished = 0;
  for (const grp of talentGroups) {
    const count = grp._count._all;
    totalPublished += count;
    if (grp.visibilityFlag === "REAL") realCount += count;
    else if (grp.visibilityFlag === "SAMPLE") sampleCount += count;
  }
  const realRatioPct = totalPublished > 0 ? Math.round((realCount / totalPublished) * 100) : 0;

  return NextResponse.json({
    stats: {
      servicesCount,
      saasCount,
      talentMetrics: {
        totalPublished,
        realCount,
        sampleCount,
        realRatioPct,
      },
      pendingScreeningCount,
      clientsCount,
      legalDocsCount,
      signedAgreementsCount,
      auditCount,
    },
    recentAuditLogs,
  });
}
