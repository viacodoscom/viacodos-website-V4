import { NextRequest, NextResponse } from "../../../../../shims/next-server";
import { getAdminSession, hasAdminRole } from "../../../../../next-lib/auth";
import { recordAuditLog } from "../../../../../next-lib/audit";
import {
  generateEngineerWorkPdf,
  type EngineerReportType,
} from "../../../../../next-lib/engineer-reports-pdf";

const PIPELINE_ROLES = ["SUPER_ADMIN", "RECRUITER"];
const VALID_TYPES = new Set<EngineerReportType>([
  "ONBOARDING",
  "OFFBOARDING",
  "MONTHLY_REPORT",
  "FULL_WORK_DOSSIER",
]);

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ talentId: string }> }
) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, PIPELINE_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  const { talentId } = await params;
  const { searchParams } = new URL(req.url);
  const rawType = String(searchParams.get("type") || "FULL_WORK_DOSSIER").toUpperCase() as EngineerReportType;
  const reportType: EngineerReportType = VALID_TYPES.has(rawType)
    ? rawType
    : "FULL_WORK_DOSSIER";
  const month = searchParams.get("month");
  const offboardingReason = searchParams.get("reason");

  const generated = await generateEngineerWorkPdf(talentId, reportType, {
    month,
    offboardingReason,
  });
  if (!generated) {
    return NextResponse.json({ error: "Engineer talent profile not found." }, { status: 404 });
  }

  await recordAuditLog({
    actorId: session.userId,
    actorEmail: session.email,
    actorRole: session.role,
    action: "DOWNLOAD_ENGINEER_REPORT",
    entityType: "TalentProfile",
    entityId: talentId,
    entityLabel: generated.context.talent.profileCode,
    summary: `Downloaded ${reportType} PDF report for ${generated.context.talent.profileCode}`,
  });

  return new NextResponse(Buffer.from(generated.bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${generated.filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

