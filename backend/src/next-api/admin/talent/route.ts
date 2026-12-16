import { NextRequest, NextResponse } from "../../../shims/next-server";
import { prisma } from "../../../next-lib/prisma";
import { getAdminSession, hasAdminRole } from "../../../next-lib/auth";
import { recordAuditLog } from "../../../next-lib/audit";
import { invalidateTtlCacheByPrefix } from "../../../next-lib/ttl-cache";

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, ["SUPER_ADMIN", "RECRUITER"])) {
    return NextResponse.json({ error: "Insufficient role permissions for talent profiles." }, { status: 403 });
  }

  const [profiles, domains] = await Promise.all([
    prisma.talentProfile.findMany({ orderBy: [{ visibilityFlag: "desc" }, { profileCode: "asc" }] }),
    prisma.talentDomain.findMany({ orderBy: { sortOrder: "asc" } }),
  ]);

  const published = profiles.filter((p) => p.status === "PUBLISHED");
  const realCount = published.filter((p) => p.visibilityFlag === "REAL").length;
  const sampleCount = published.filter((p) => p.visibilityFlag === "SAMPLE").length;
  const totalPublished = published.length;
  const realRatioPct = totalPublished > 0 ? Math.round((realCount / totalPublished) * 100) : 0;

  return NextResponse.json({
    profiles,
    domains,
    metrics: { totalPublished, realCount, sampleCount, realRatioPct },
  });
}

export async function POST(req: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, ["SUPER_ADMIN", "RECRUITER"])) {
    return NextResponse.json({ error: "Insufficient role permissions for talent updates." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const domainSlug = typeof body.domainSlug === "string" ? body.domainSlug.trim() : "";
    const domain = domainSlug
      ? await prisma.talentDomain.findUnique({ where: { slug: domainSlug } })
      : null;
    if (!domain) {
      return NextResponse.json({ error: "Select a valid talent domain." }, { status: 400 });
    }

    const submittedName =
      typeof body.domainName === "string" ? body.domainName.trim().toLowerCase() : null;
    const submittedCategory =
      typeof body.category === "string" ? body.category.trim().toUpperCase() : null;
    if (
      (submittedName && submittedName !== domain.name.trim().toLowerCase()) ||
      (submittedCategory && submittedCategory !== domain.category.trim().toUpperCase())
    ) {
      return NextResponse.json(
        { error: "Talent domain name and category must match the selected domain." },
        { status: 400 }
      );
    }

    const saved = body.id
      ? await prisma.talentProfile.update({
          where: { id: body.id },
          data: {
            displayName: body.displayName ?? null,
            category: domain.category,
            domainSlug: domain.slug,
            domainName: domain.name,
            roleTitle: body.roleTitle,
            summary: body.summary,
            skillsJson: JSON.stringify(body.skills || []),
            yearsExperience: Number(body.yearsExperience || 0),
            industriesJson: JSON.stringify(body.industries || []),
            availability: body.availability || "IMMEDIATE",
            hourlyRateUsd: Number(body.hourlyRateUsd || 30),
            monthlyRateUsd: Number(body.monthlyRateUsd || 4500),
            visibilityFlag: body.visibilityFlag || "SAMPLE",
            placementStatus: body.placementStatus || "AVAILABLE",
            status: body.status || "PUBLISHED",
          },
        })
      : await prisma.talentProfile.create({
          data: {
            profileCode: body.profileCode,
            displayName: body.displayName ?? null,
            category: domain.category,
            domainSlug: domain.slug,
            domainName: domain.name,
            roleTitle: body.roleTitle,
            summary: body.summary,
            skillsJson: JSON.stringify(body.skills || []),
            yearsExperience: Number(body.yearsExperience || 0),
            projectsJson: JSON.stringify(body.projects || []),
            industriesJson: JSON.stringify(body.industries || []),
            availability: body.availability || "IMMEDIATE",
            hourlyRateUsd: Number(body.hourlyRateUsd || 30),
            monthlyRateUsd: Number(body.monthlyRateUsd || 4500),
            visibilityFlag: body.visibilityFlag || "REAL",
            placementStatus: "AVAILABLE",
            status: body.status || "PUBLISHED",
          },
        });

    await recordAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      actorRole: session.role,
      action: body.id ? "UPDATE" : "CREATE",
      entityType: "TalentProfile",
      entityId: saved.id,
      entityLabel: saved.profileCode,
      summary: `${body.id ? "Updated" : "Created"} talent profile ${saved.profileCode} (${saved.visibilityFlag})`,
    });

    invalidateTtlCacheByPrefix("public:");
    return NextResponse.json({ profile: saved });
  } catch (err) {
    console.error("Admin talent error:", err);
    return NextResponse.json({ error: "Failed to save talent profile." }, { status: 500 });
  }
}

