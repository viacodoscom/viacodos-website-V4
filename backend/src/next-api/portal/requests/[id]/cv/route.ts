import path from "node:path";
import { NextRequest, NextResponse } from "../../../../../shims/next-server";
import { prisma } from "../../../../../next-lib/prisma";
import { getAdminSession, getClientSession, hasAdminRole } from "../../../../../next-lib/auth";
import { safeJsonParse } from "../../../../../next-lib/sanitize";
import { readFileBytes } from "../../../../../next-lib/storage";
import {
  generateAnonymizedCustomCvPdf,
  type CustomCvDossierData,
} from "../../../../../next-lib/custom-cv-pdf";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const [adminSession, clientSession] = await Promise.all([
    getAdminSession(),
    getClientSession(),
  ]);

  const isAllowedAdmin =
    Boolean(adminSession) && hasAdminRole(adminSession, ["SUPER_ADMIN", "RECRUITER"]);

  const pipe = await prisma.profileRequest.findUnique({
    where: { id: String(id) },
    include: {
      talent: true,
    },
  });
  if (!pipe) {
    return NextResponse.json({ error: "Profile request not found." }, { status: 404 });
  }

  const isOwningClient = Boolean(clientSession && pipe.clientId === clientSession.clientId);
  if (!isAllowedAdmin && !isOwningClient) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (
    !isAllowedAdmin &&
    (pipe.stage === "REQUESTED" || pipe.stage === "REJECTED" || !pipe.releasedDossierJson)
  ) {
    return NextResponse.json(
      { error: "CV has not been released by Admin yet." },
      { status: 403 }
    );
  }

  const parsedDossier = safeJsonParse<CustomCvDossierData | null>(pipe.releasedDossierJson, null);
  const customCv: CustomCvDossierData = parsedDossier ?? {
    profileCode: pipe.talent.profileCode,
    headline: pipe.talent.roleTitle,
    executiveSummary: pipe.talent.summary,
    yearsExperience: pipe.talent.yearsExperience,
    architectureStrengths: safeJsonParse<string[]>(pipe.talent.skillsJson, []),
    timezoneOverlap: "4–8 hours overlap with US / UK / EU / AU",
    availability: pipe.talent.availability,
    industries: safeJsonParse<string[]>(pipe.talent.industriesJson, []),
    vettingScores: {
      technicalScreening: "95/100",
      systemDesign: "93/100",
      communication: "96/100",
    },
    projects: safeJsonParse<Array<{ title: string; scope: string; outcome: string; stack?: string[] }>>(
      pipe.talent.projectsJson,
      []
    ),
    adminNotes: pipe.adminApprovalNotes || undefined,
  };

  // If Admin uploaded a tailored PDF file directly, serve it securely
  if (customCv.uploadedCustomCvPath) {
    const safeFilename = path.basename(customCv.uploadedCustomCvPath);
    try {
      const fileBytes = await readFileBytes("custom-cvs", safeFilename);
      const downloadMode = req.nextUrl.searchParams.get("download") === "1";
      const safeOutName = `${pipe.talent.profileCode}-CV.pdf`;
      const body = new Uint8Array(fileBytes);
      return new NextResponse(body, {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `${downloadMode ? "attachment" : "inline"}; filename="${safeOutName}"`,
          "Content-Length": String(body.byteLength),
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-store, private, max-age=0",
        },
      });
    } catch {
      // Fall back to generating the branded PDF from structured dossier fields
    }
  }

  const pdfBytes = await generateAnonymizedCustomCvPdf(customCv);
  const body = new Uint8Array(pdfBytes);
  const downloadMode = req.nextUrl.searchParams.get("download") === "1";
  const outName = `${pipe.talent.profileCode}-Released-CV.pdf`;

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${downloadMode ? "attachment" : "inline"}; filename="${outName}"`,
      "Content-Length": String(body.byteLength),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store, private, max-age=0",
    },
  });
}

