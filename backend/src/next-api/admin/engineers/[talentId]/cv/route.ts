import path from "node:path";
import { NextRequest, NextResponse } from "../../../../../shims/next-server";
import { prisma } from "../../../../../next-lib/prisma";
import { getAdminSession, hasAdminRole } from "../../../../../next-lib/auth";
import { recordAuditLog } from "../../../../../next-lib/audit";
import { safeJsonParse } from "../../../../../next-lib/sanitize";
import { validateAndScanUploadBuffer } from "../../../../../next-lib/security";
import { readFileBytes, storeFileBytes } from "../../../../../next-lib/storage";
import { ensureEngineerStore } from "../../../../../next-lib/engineer-store";
import { generateAnonymizedCustomCvPdf } from "../../../../../next-lib/custom-cv-pdf";

const PIPELINE_ROLES = ["SUPER_ADMIN", "RECRUITER"];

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
  await ensureEngineerStore();

  const talent = await prisma.talentProfile.findUnique({ where: { id: String(talentId) } });
  if (!talent) {
    return NextResponse.json({ error: "Engineer talent profile not found." }, { status: 404 });
  }

  const accRows = await prisma.$queryRaw<
    Array<{ cvFileUrl: string | null; cvOriginalName: string | null }>
  >`
    SELECT "cvFileUrl", "cvOriginalName" FROM "EngineerAccount" WHERE "talentId" = ${talent.id} LIMIT 1
  `;

  const linkedApp = await prisma.jobApplication.findFirst({
    where: {
      OR: [
        ...(talent.internalCandidateId ? [{ id: talent.internalCandidateId }] : []),
        { convertedProfileId: talent.id },
      ],
    },
    orderBy: { createdAt: "desc" },
  });

  const cvFileUrl = accRows[0]?.cvFileUrl || linkedApp?.cvFileUrl || null;
  const cvOriginalName = accRows[0]?.cvOriginalName || linkedApp?.cvOriginalName || null;
  const downloadMode = req.nextUrl.searchParams.get("download") === "1";

  if (cvFileUrl) {
    const filename = path.basename(cvFileUrl);
    try {
      const buf = await readFileBytes("cvs", filename);
      const isPdf = filename.toLowerCase().endsWith(".pdf");
      return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
          "Content-Type": !downloadMode && isPdf ? "application/pdf" : "application/octet-stream",
          "Content-Disposition": `${!downloadMode && isPdf ? "inline" : "attachment"}; filename="${cvOriginalName || filename}"`,
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
          "Cache-Control": "no-store, private",
        },
      });
    } catch {
      // Fall through to generated CV PDF if stored file is missing
    }
  }

  // Fallback: generate clean PDF from database profile & application data
  const skills = safeJsonParse<string[]>(talent.skillsJson, []);
  const projects = safeJsonParse<
    Array<{ title: string; scope: string; outcome: string; stack?: string[] }>
  >(talent.projectsJson, []);
  const industries = safeJsonParse<string[]>(talent.industriesJson, []);

  const pdfBytes = await generateAnonymizedCustomCvPdf({
    profileCode: talent.profileCode,
    headline: talent.roleTitle,
    executiveSummary: linkedApp?.summary || talent.summary,
    yearsExperience: linkedApp?.yearsExperience || talent.yearsExperience,
    architectureStrengths: skills,
    availability: talent.availability,
    industries,
    projects,
    customHighlights: [
      linkedApp?.linkedinUrl ? `LinkedIn: ${linkedApp.linkedinUrl}` : null,
      linkedApp?.githubUrl ? `GitHub: ${linkedApp.githubUrl}` : null,
      !linkedApp?.linkedinUrl && !linkedApp?.githubUrl && linkedApp?.portfolioUrl
        ? `Portfolio / GitHub: ${linkedApp.portfolioUrl}`
        : null,
    ]
      .filter(Boolean)
      .join(" | ") || undefined,
  });

  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${downloadMode ? "attachment" : "inline"}; filename="${talent.profileCode}-CV.pdf"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store, private",
    },
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ talentId: string }> }
) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!hasAdminRole(session, PIPELINE_ROLES)) {
    return NextResponse.json({ error: "Forbidden: insufficient permissions." }, { status: 403 });
  }

  try {
    const { talentId } = await params;
    await ensureEngineerStore();

    const talent = await prisma.talentProfile.findUnique({ where: { id: String(talentId) } });
    if (!talent) {
      return NextResponse.json({ error: "Engineer profile not found." }, { status: 404 });
    }

    const fd = await req.formData();
    const cvFile = fd.get("cvFile") as File | null;
    if (!cvFile || cvFile.size === 0) {
      return NextResponse.json({ error: "CV file is required." }, { status: 400 });
    }

    const buf = Buffer.from(await cvFile.arrayBuffer());
    const scan = await validateAndScanUploadBuffer(cvFile.name, cvFile.type, buf, "cv");
    if (!scan.ok) {
      return NextResponse.json({ error: scan.error }, { status: 400 });
    }

    await storeFileBytes("cvs", scan.safeFilename, buf, scan.mimeType);

    const cvFileUrl = `/api/careers/cv/${scan.safeFilename}`;
    const cvOriginalName = cvFile.name;
    const now = new Date().toISOString();

    await prisma.$executeRaw`
      UPDATE "EngineerAccount"
      SET "cvFileUrl" = ${cvFileUrl},
          "cvOriginalName" = ${cvOriginalName},
          "updatedAt" = ${now}
      WHERE "talentId" = ${talent.id}
    `;

    await prisma.jobApplication.updateMany({
      where: {
        OR: [
          ...(talent.internalCandidateId ? [{ id: talent.internalCandidateId }] : []),
          { convertedProfileId: talent.id },
        ],
      },
      data: {
        cvFileUrl,
        cvOriginalName,
      },
    });

    await recordAuditLog({
      actorId: session.userId,
      actorEmail: session.email,
      actorRole: session.role,
      action: "UPLOAD_ENGINEER_CV",
      entityType: "TalentProfile",
      entityId: talent.id,
      entityLabel: talent.profileCode,
      summary: `Uploaded CV "${cvOriginalName}" for engineer ${talent.profileCode}.`,
    });

    return NextResponse.json({ cvFileUrl, cvOriginalName });
  } catch (err) {
    console.error("Upload engineer CV error:", err);
    return NextResponse.json({ error: "Failed to upload engineer CV." }, { status: 500 });
  }
}

