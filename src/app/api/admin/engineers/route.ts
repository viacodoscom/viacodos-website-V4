import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, hasAdminRole } from "@/lib/auth";
import { ensureEngineerStore, listEngineerPortalAccounts } from "@/lib/engineer-store";

const PIPELINE_ROLES = ["SUPER_ADMIN", "RECRUITER"];

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, PIPELINE_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  await ensureEngineerStore();
  const [accounts, talents, requests, taskRows, regContracts] = await Promise.all([
    listEngineerPortalAccounts(),
    prisma.talentProfile.findMany({
      orderBy: [{ placementStatus: "asc" }, { profileCode: "asc" }],
    }),
    prisma.profileRequest.findMany({
      where: { stage: { notIn: ["REJECTED"] } },
      include: {
        client: {
          select: {
            id: true,
            name: true,
            email: true,
            companyName: true,
            companyWebsite: true,
            companyCountry: true,
          },
        },
        interviews: { select: { id: true, status: true, overallScore: true } },
        meetings: { select: { id: true, status: true } },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.$queryRaw<Array<{ talentId: string; status: string }>>`
      SELECT "talentId", "status" FROM "EngineerTask"
    `,
    prisma.signatureRequest.findMany({
      where: { createdBy: { startsWith: "careers-registration:" } },
      select: { createdBy: true, status: true, token: true },
    }),
  ]);

  const accountByTalentId = new Map(accounts.map((a) => [a.talentId, a]));
  const contractByAppId = new Map(
    regContracts.map((c) => [
      String(c.createdBy || "").replace("careers-registration:", ""),
      { status: c.status, token: c.token },
    ])
  );

  // Include every talent that has a Portal Account OR an active client assignment
  const assignedTalentIds = new Set(requests.map((r) => r.talentId));
  const engineers = talents
    .filter((t) => accountByTalentId.has(t.id) || assignedTalentIds.has(t.id))
    .map((t) => {
      const acc = accountByTalentId.get(t.id) ?? null;
      const empTasks = taskRows.filter((row) => row.talentId === t.id);
      const assignments = requests
        .filter((r) => r.talentId === t.id)
        .map((r) => ({
          pipelineRequestId: r.id,
          stage: r.stage,
          clientName: r.client.name,
          clientEmail: r.client.email,
          clientCompany: r.client.companyName,
          clientWebsite: r.client.companyWebsite,
          clientCountry: r.client.companyCountry,
          interviewsCount: r.interviews.length,
          meetingsCount: r.meetings.length,
        }));
      const appId = acc?.applicationId || t.internalCandidateId;
      const contract = appId ? contractByAppId.get(appId) ?? null : null;

      return {
        talentId: t.id,
        profileCode: t.profileCode,
        name: acc?.name || t.displayName || t.profileCode,
        email: acc?.email || "No portal email",
        portalStatus: acc?.status || "UNPROVISIONED",
        roleTitle: t.roleTitle,
        domainName: t.domainName,
        placementStatus: t.placementStatus,
        visibilityFlag: t.visibilityFlag,
        contractStatus: contract?.status ?? null,
        taskStats: {
          total: empTasks.length,
          done: empTasks.filter((x) => x.status === "DONE").length,
          inProgress: empTasks.filter(
            (x) => x.status === "IN_PROGRESS" || x.status === "IN_REVIEW"
          ).length,
          todo: empTasks.filter((x) => x.status === "TODO").length,
        },
        assignments,
      };
    });

  return NextResponse.json({ engineers });
}

